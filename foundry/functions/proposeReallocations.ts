/**
 * Foundry TypeScript Function: the reallocation engine.
 *
 * Drop into a "TypeScript Functions" Code Repository on the enrollment,
 * with the ontology from foundry/ontology/ontology.yml imported
 * (Crisis, ResponsePlanAllocation object types + crisis-covered-by-plan link).
 *
 * This is a line-for-line port of backend/services/reallocation.py
 * (generate_proposals). Port-verification fixture — for the bundled dataset,
 * year 2024 MUST yield:
 *   - exactly 8 candidates
 *   - equityBefore 0.7616, equityAfter 0.8056
 *   - top candidate: KEN plan -> ETH crisis, $23,900,000
 * Run `python3 backend/test_reallocation_engine.py` locally to see the
 * reference output. Same inputs, same numbers, or the port is wrong.
 *
 * Design rule carried over: this function is DETERMINISTIC. The LLM step
 * (narrating each candidate's rationale) lives in AIP Logic on top of this
 * function's output — the model never picks the numbers.
 */

import { Function, Double, Integer } from "@foundry/functions-api";
import { Objects, Crisis, ResponsePlanAllocation } from "@foundry/ontology-api";

// Engine thresholds — keep identical to backend/services/reallocation.py
const RECIPIENT_MIN_SEVERITY = 3.5;
const RECIPIENT_MAX_COVERAGE = 0.5;
const DONOR_MIN_PERCENT_FUNDED = 70.0;
const DONOR_MAX_LINKED_SEVERITY = 3.5;
const DONOR_SEVERITY_MARGIN = 0.5;
const DONOR_MIN_FUNDING_USD = 5_000_000;
const DONOR_TRANSFER_CAP_FRAC = 0.15;
const RECIPIENT_GAP_FRAC = 0.25;
const MIN_PROPOSAL_USD = 1_000_000;
const MAX_PROPOSALS = 15;
const MAX_DONORS_PER_RECIPIENT = 2;
const FALLBACK_GAP_USD = 20_000_000;
const EST_GAP_CAP_USD = 500_000_000;

export interface ReallocationCandidate {
  proposalKey: string; // deterministic: year|planKey|crisisId (hash in action)
  donorPlanKey: string;
  recipientCrisisKey: string;
  amountUsd: number;
  recipientSeverity: number;
  recipientCoverage: number;
  donorPercentFunding: number;
  donorMaxLinkedSeverity: number;
  gapUsd: number;
  gapClosedPct: number;
  equityBefore: number;
  equityAfter: number;
}

export class ReallocationEngine {
  /**
   * Generate utility-positive reallocation candidates for a cycle year.
   * Wire the output into the propose-reallocations action (creates pending
   * ReallocationProposal objects) via AIP Logic, which adds the LLM-written
   * rationale constrained to these numbers.
   */
  @Function()
  public async proposeReallocations(year: Integer): Promise<ReallocationCandidate[]> {
    const crises = await Objects.search()
      .crisis()
      .filter((c) => c.year.exactMatch(year))
      .allAsync();
    const plans = await Objects.search()
      .responsePlanAllocation()
      .filter((p) => p.year.exactMatch(year))
      .allAsync();

    const costPerAffected = medianCostPerAffected(crises);
    const linkedSeverity = await maxLinkedSeverityByPlan(plans, year);

    // Recipients: severe and badly covered (or with no funded plan at all)
    const recipients = crises
      .map((c) => {
        const req = estimatedRequirement(c, costPerAffected);
        const gap = Math.max(req - (c.fundingUsd ?? 0), 0);
        const need =
          ((c.severity ?? 0) / 5) *
          (1 - coverage(c)) *
          Math.log10((c.totalAffected ?? 1) + 10);
        return { c, req, gap, need };
      })
      .filter(
        ({ c, gap }) =>
          (c.severity ?? 0) >= RECIPIENT_MIN_SEVERITY &&
          (c.overlooked || coverage(c) < RECIPIENT_MAX_COVERAGE) &&
          gap >= MIN_PROPOSAL_USD
      )
      .sort((a, b) => b.need - a.need);

    // Donors: well-funded plan allocations with no severe linked crisis
    const donors = plans
      .map((p) => ({
        p,
        maxSev: linkedSeverity.get(p.planKey) ?? 0,
        remaining: Math.min(
          DONOR_TRANSFER_CAP_FRAC * (p.fundingUsd ?? 0),
          Math.max((p.fundingUsd ?? 0) - 0.75 * (p.requirementsUsd ?? 0), 0)
        ),
      }))
      .filter(
        (d) =>
          (d.p.percentFunding ?? 0) >= DONOR_MIN_PERCENT_FUNDED &&
          (d.p.fundingUsd ?? 0) >= DONOR_MIN_FUNDING_USD &&
          d.maxSev <= DONOR_MAX_LINKED_SEVERITY &&
          d.remaining >= MIN_PROPOSAL_USD
      )
      .sort((a, b) => b.remaining - a.remaining);

    const out: ReallocationCandidate[] = [];
    const delta = new Map<string, number>(); // crisisId -> USD adjustment
    const planLinks = await linkedCrisisIdsByPlan(plans, year);

    for (const r of recipients) {
      if (out.length >= MAX_PROPOSALS) break;
      let used = 0;
      let gapRemaining = r.gap;
      for (const d of donors) {
        if (used >= MAX_DONORS_PER_RECIPIENT || out.length >= MAX_PROPOSALS) break;
        if (d.remaining < MIN_PROPOSAL_USD) continue;
        if (d.maxSev > (r.c.severity ?? 0) - DONOR_SEVERITY_MARGIN) continue;
        if (d.p.iso3 === r.c.iso3) continue;

        let amount = Math.min(d.remaining, gapRemaining * RECIPIENT_GAP_FRAC);
        amount = Math.floor(amount / 100_000) * 100_000;
        if (amount < MIN_PROPOSAL_USD) continue;

        // Utility-positivity gate: sqrt-coverage utility of the involved
        // objects must strictly increase, or the transfer is discarded.
        const links = planLinks.get(d.p.planKey) ?? [];
        const trial = new Map(delta);
        bump(trial, r.c.crisisId, amount);
        for (const cid of links) bump(trial, cid, -amount / Math.max(links.length, 1));
        const involved = crises.filter(
          (c) => c.crisisId === r.c.crisisId || links.includes(c.crisisId)
        );
        if (
          equityScore(involved, costPerAffected, trial) <=
          equityScore(involved, costPerAffected, delta)
        )
          continue;

        d.remaining -= amount;
        gapRemaining -= amount;
        used += 1;
        for (const [k, v] of trial) delta.set(k, v);

        out.push({
          proposalKey: `${year}|${d.p.planKey}|${r.c.crisisId}`,
          donorPlanKey: d.p.planKey,
          recipientCrisisKey: r.c.crisisKey,
          amountUsd: amount,
          recipientSeverity: r.c.severity ?? 0,
          recipientCoverage: coverage(r.c),
          donorPercentFunding: d.p.percentFunding ?? 0,
          donorMaxLinkedSeverity: round2(d.maxSev),
          gapUsd: round2(r.gap),
          gapClosedPct: round1((100 * amount) / r.gap),
          equityBefore: 0, // filled below over the affected portfolio
          equityAfter: 0,
        });
      }
    }

    const affected = crises.filter((c) => delta.has(c.crisisId));
    const scored = affected.length > 0 ? affected : crises;
    const before = equityScore(scored, costPerAffected, new Map());
    const after = equityScore(scored, costPerAffected, delta);
    for (const cand of out) {
      cand.equityBefore = before;
      cand.equityAfter = after;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Helpers — identical math to the Python reference implementation
// ---------------------------------------------------------------------------

function coverage(c: Crisis): number {
  const req = c.requirementsUsd ?? 0;
  return req > 0 ? Math.min((c.fundingUsd ?? 0) / req, 1) : 0;
}

function estimatedRequirement(c: Crisis, costPerAffected: number): number {
  if ((c.requirementsUsd ?? 0) > 0) return c.requirementsUsd!;
  if ((c.totalAffected ?? 0) > 0)
    return Math.min(c.totalAffected! * costPerAffected, EST_GAP_CAP_USD);
  return FALLBACK_GAP_USD;
}

function medianCostPerAffected(crises: readonly Crisis[]): number {
  const ratios = crises
    .filter((c) => (c.fundingUsd ?? 0) > 0 && (c.totalAffected ?? 0) > 0)
    .map((c) => c.fundingUsd! / c.totalAffected!)
    .sort((a, b) => a - b);
  return ratios.length ? ratios[Math.floor(ratios.length / 2)] : 50;
}

/** Severity-weighted sqrt(coverage) utility — diminishing returns. */
function equityScore(
  crises: readonly Crisis[],
  costPerAffected: number,
  delta: Map<string, number>
): number {
  let num = 0;
  let den = 0;
  for (const c of crises) {
    const sev = (c.severity ?? 0) / 5;
    if (sev <= 0) continue;
    const req = estimatedRequirement(c, costPerAffected);
    const funding = Math.max((c.fundingUsd ?? 0) + (delta.get(c.crisisId) ?? 0), 0);
    const cov = req > 0 ? Math.min(funding / req, 1) : 0;
    num += sev * Math.sqrt(cov);
    den += sev;
  }
  return den > 0 ? round4(num / den) : 0;
}

async function maxLinkedSeverityByPlan(
  plans: readonly ResponsePlanAllocation[],
  year: number
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const p of plans) {
    const linked = await p.crisisCoveredByPlan.allAsync();
    out.set(
      p.planKey,
      Math.max(0, ...linked.filter((c) => c.year === year).map((c) => c.severity ?? 0))
    );
  }
  return out;
}

async function linkedCrisisIdsByPlan(
  plans: readonly ResponsePlanAllocation[],
  year: number
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const p of plans) {
    const linked = await p.crisisCoveredByPlan.allAsync();
    out.set(p.planKey, linked.filter((c) => c.year === year).map((c) => c.crisisId));
  }
  return out;
}

function bump(m: Map<string, number>, k: string, v: number): void {
  m.set(k, (m.get(k) ?? 0) + v);
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 10_000) / 10_000;
