# backend/services/reallocation.py
"""Funding-equity reallocation engine.

Local reference implementation of the AIP Logic function specified in
foundry/aip/logic_functions.md. Given the ontology's crisis and plan
objects for a year, it:

  1. scores every crisis on severity-weighted funding coverage,
  2. finds recipient crises (severe + underfunded or overlooked),
  3. finds donor plan allocations (well-funded, no severe linked crisis),
  4. proposes bounded transfers and quantifies the equity improvement.

Proposals are deterministic for a given dataset, so the same inputs in
Foundry produce the same candidate set — the LLM in AIP only narrates,
it never picks the numbers. Decisions (approve/reject) are the
human-in-the-loop Action; here they persist to a local JSON audit state,
in Foundry they are ontology Actions with full provenance.
"""

import hashlib
import json
import logging
import math
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock

from services.ontology import Crisis, OntologyStore, ResponsePlanAllocation, get_store

logger = logging.getLogger(__name__)

STATE_PATH = Path(__file__).resolve().parents[1] / "data" / "reallocation_state.json"

# Engine thresholds (documented in foundry/aip/logic_functions.md)
RECIPIENT_MIN_SEVERITY = 3.5
RECIPIENT_MAX_COVERAGE = 0.50
DONOR_MIN_PERCENT_FUNDED = 70.0
DONOR_MAX_LINKED_SEVERITY = 3.5
DONOR_SEVERITY_MARGIN = 0.5      # donor's worst crisis must be this far below recipient's
DONOR_MIN_FUNDING_USD = 5_000_000
DONOR_TRANSFER_CAP_FRAC = 0.15   # never move more than 15% of a donor's funding
RECIPIENT_GAP_FRAC = 0.25        # one proposal closes at most 25% of a gap
MIN_PROPOSAL_USD = 1_000_000
MAX_PROPOSALS = 15
MAX_DONORS_PER_RECIPIENT = 2
FALLBACK_GAP_USD = 20_000_000    # overlooked crisis with no affected-pop data
EST_GAP_CAP_USD = 500_000_000

_lock = Lock()


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

def _estimated_requirement(crisis: Crisis, cost_per_affected: float) -> float:
    """Needs estimate for crises with no (or zero-requirement) plan."""
    if crisis.requirements_usd > 0:
        return crisis.requirements_usd
    if crisis.total_affected and crisis.total_affected > 0:
        return min(crisis.total_affected * cost_per_affected, EST_GAP_CAP_USD)
    return FALLBACK_GAP_USD


def _median_cost_per_affected(crises: list[Crisis]) -> float:
    ratios = [
        c.funding_usd / c.total_affected
        for c in crises
        if c.funding_usd > 0 and c.total_affected and c.total_affected > 0
    ]
    if not ratios:
        return 50.0
    ratios.sort()
    return ratios[len(ratios) // 2]


def _equity_score(crises: list[Crisis], cost_per_affected: float,
                  funding_delta: dict[str, float] | None = None) -> float:
    """Severity-weighted funding utility across all crises (0-1).

    Uses sqrt(coverage) as a diminishing-returns utility: the first dollars
    into a near-zero-coverage crisis are worth far more than the last
    dollars topping up a 90%-funded plan. funding_delta maps
    crisis_id -> USD adjustment, used to evaluate the counterfactual after
    proposed transfers.
    """
    delta = funding_delta or {}
    num = 0.0
    den = 0.0
    for c in crises:
        sev = (c.severity or 0.0) / 5.0
        if sev <= 0:
            continue
        req = _estimated_requirement(c, cost_per_affected)
        funding = max(c.funding_usd + delta.get(c.crisis_id, 0.0), 0.0)
        coverage = min(funding / req, 1.0) if req > 0 else 0.0
        num += sev * math.sqrt(coverage)
        den += sev
    return round(num / den, 4) if den > 0 else 0.0


# ---------------------------------------------------------------------------
# Proposal generation
# ---------------------------------------------------------------------------

def _proposal_id(year: int, plan_key: str, crisis_id: str) -> str:
    digest = hashlib.sha1(f"{year}|{plan_key}|{crisis_id}".encode()).hexdigest()[:8]
    return f"RP-{year}-{digest}"


def _fmt_usd(v: float) -> str:
    if v >= 1e9:
        return f"${v / 1e9:.1f}B"
    if v >= 1e6:
        return f"${v / 1e6:.1f}M"
    return f"${v / 1e3:.0f}K"


def generate_proposals(store: OntologyStore, year: int) -> dict:
    crises = store.crises_for_year(year)
    plans = store.plans_for_year(year)
    cost_per_affected = _median_cost_per_affected(crises)

    # Recipients: severe and badly covered (or with no funded plan at all)
    recipients = []
    for c in crises:
        if (c.severity or 0.0) < RECIPIENT_MIN_SEVERITY:
            continue
        if not c.overlooked and c.coverage >= RECIPIENT_MAX_COVERAGE:
            continue
        req = _estimated_requirement(c, cost_per_affected)
        gap = max(req - c.funding_usd, 0.0)
        if gap < MIN_PROPOSAL_USD:
            continue
        affected = c.total_affected or 1.0
        need_score = ((c.severity or 0.0) / 5.0) * (1.0 - c.coverage) * math.log10(affected + 10.0)
        recipients.append((need_score, gap, req, c))
    recipients.sort(key=lambda t: t[0], reverse=True)

    # Donors: well-funded plan allocations with no severe linked crisis
    donors = []
    for p in plans:
        if (p.percent_funding or 0.0) < DONOR_MIN_PERCENT_FUNDED:
            continue
        if p.funding_usd < DONOR_MIN_FUNDING_USD:
            continue
        max_sev = store.max_linked_severity(p)
        if max_sev > DONOR_MAX_LINKED_SEVERITY:
            continue
        transferable = min(
            DONOR_TRANSFER_CAP_FRAC * p.funding_usd,
            max(p.funding_usd - 0.75 * p.requirements_usd, 0.0),
        )
        if transferable < MIN_PROPOSAL_USD:
            continue
        donors.append({"plan": p, "max_sev": max_sev, "remaining": transferable})
    donors.sort(key=lambda d: d["remaining"], reverse=True)

    proposals: list[dict] = []
    funding_delta: dict[str, float] = {}

    for need_score, gap, req, crisis in recipients:
        if len(proposals) >= MAX_PROPOSALS:
            break
        used = 0
        gap_remaining = gap
        for donor in donors:
            if used >= MAX_DONORS_PER_RECIPIENT or len(proposals) >= MAX_PROPOSALS:
                break
            if donor["remaining"] < MIN_PROPOSAL_USD:
                continue
            if donor["max_sev"] > (crisis.severity or 0.0) - DONOR_SEVERITY_MARGIN:
                continue  # only move funds toward strictly more severe crises
            plan: ResponsePlanAllocation = donor["plan"]
            if plan.iso3 == crisis.iso3:
                continue  # never reshuffle within the same country
            amount = min(donor["remaining"], gap_remaining * RECIPIENT_GAP_FRAC)
            amount = math.floor(amount / 100_000) * 100_000
            if amount < MIN_PROPOSAL_USD:
                continue

            # Every proposal must be utility-positive: the recipient's gain
            # under sqrt-coverage utility must exceed the donor-side loss.
            trial_delta = dict(funding_delta)
            trial_delta[crisis.crisis_id] = trial_delta.get(crisis.crisis_id, 0.0) + amount
            for cid in plan.linked_crisis_ids:
                trial_delta[cid] = trial_delta.get(cid, 0.0) - amount / max(len(plan.linked_crisis_ids), 1)
            involved = [
                c for c in crises
                if c.crisis_id == crisis.crisis_id or c.crisis_id in plan.linked_crisis_ids
            ]
            if (_equity_score(involved, cost_per_affected, trial_delta)
                    <= _equity_score(involved, cost_per_affected, funding_delta)):
                continue

            donor["remaining"] -= amount
            gap_remaining -= amount
            used += 1
            funding_delta = trial_delta

            pct_funded = round(crisis.coverage * 100, 1)
            factors = [
                f"recipient severity {crisis.severity:.1f}/5",
                "recipient has no funded response plan" if crisis.overlooked
                else f"recipient covered at {pct_funded}% of requirements",
                f"donor plan funded at {plan.percent_funding:.0f}%",
                f"donor max linked-crisis severity {donor['max_sev']:.1f}/5",
                f"closes {round(100 * amount / gap, 1)}% of estimated {_fmt_usd(gap)} gap",
            ]
            rationale = (
                f"{crisis.country} — {crisis.crisis_name} — is at severity "
                f"{crisis.severity:.1f}/5 with "
                f"{'no funded humanitarian response plan' if crisis.overlooked else f'only {pct_funded}% of requirements funded'}. "
                f"{plan.hrp_name} ({plan.iso3}) is {plan.percent_funding:.0f}% funded and none of its "
                f"linked crises exceed severity {donor['max_sev']:.1f}. Reallocating {_fmt_usd(amount)} "
                f"closes {round(100 * amount / gap, 1)}% of the estimated funding gap."
            )

            proposals.append({
                "proposal_id": _proposal_id(year, plan.plan_key, crisis.crisis_id),
                "status": "pending",
                "amount_usd": float(amount),
                "donor": {
                    "plan_key": plan.plan_key,
                    "hrp_code": plan.hrp_code,
                    "hrp_name": plan.hrp_name,
                    "iso3": plan.iso3,
                    "country": plan.country,
                    "requirements_usd": plan.requirements_usd,
                    "funding_usd": plan.funding_usd,
                    "percent_funding": plan.percent_funding,
                    "max_linked_severity": round(donor["max_sev"], 2),
                },
                "recipient": {
                    "crisis_id": crisis.crisis_id,
                    "crisis_name": crisis.crisis_name,
                    "iso3": crisis.iso3,
                    "country": crisis.country,
                    "severity": crisis.severity,
                    "total_affected": crisis.total_affected,
                    "funding_usd": crisis.funding_usd,
                    "requirements_usd": crisis.requirements_usd,
                    "funding_gap_usd": round(gap, 2),
                    "percent_funding": pct_funded,
                    "overlooked": crisis.overlooked,
                },
                "rationale": rationale,
                "factors": factors,
                "created_at": _now(),
                "decided_at": None,
                "decided_by": None,
                "decision_note": None,
            })

    # Score equity over the affected portfolio (donor-linked + recipient
    # crises). A global score over all ~870 crises barely moves when
    # transferring tens of millions against multi-billion-dollar gaps.
    affected = [c for c in crises if c.crisis_id in funding_delta] or crises
    equity_before = _equity_score(affected, cost_per_affected)
    equity_after = _equity_score(affected, cost_per_affected, funding_delta)

    return {
        "year": year,
        "generated_at": _now(),
        "equity_score_before": equity_before,
        "equity_score_after": equity_after,
        "funding_delta": funding_delta,
        "proposals": proposals,
    }


def equity_lineage(year: int | None = None) -> dict:
    """Decompose the portfolio equity lift into per-crisis contributions, and
    recompute the published score from those parts to prove it is reproducible.

    equity = Σ(severityᵢ × √coverageᵢ) ÷ Σ severityᵢ over the affected portfolio.
    """
    store = get_store()
    y = year if year is not None else _default_year(store)
    res = generate_proposals(store, y)
    delta = res.get("funding_delta", {})
    crises = store.crises_for_year(y)
    cost = _median_cost_per_affected(crises)
    affected = [c for c in crises if c.crisis_id in delta] or crises

    sev_sum = sum((c.severity or 0.0) / 5.0 for c in affected if (c.severity or 0.0) > 0)
    terms, rb, ra = [], 0.0, 0.0
    for c in affected:
        sev = (c.severity or 0.0) / 5.0
        if sev <= 0:
            continue
        req = _estimated_requirement(c, cost)
        cov_b = min(c.funding_usd / req, 1.0) if req > 0 else 0.0
        cov_a = (min(max(c.funding_usd + delta.get(c.crisis_id, 0.0), 0.0) / req, 1.0)
                 if req > 0 else 0.0)
        weight = sev / sev_sum if sev_sum > 0 else 0.0
        rb += weight * math.sqrt(cov_b)
        ra += weight * math.sqrt(cov_a)
        terms.append({
            "crisis_id": c.crisis_id, "label": c.crisis_name, "iso3": c.iso3,
            "severity": round(c.severity, 1) if c.severity else None,
            "coverage_before": round(cov_b, 3), "coverage_after": round(cov_a, 3),
            "net_delta_usd": round(delta.get(c.crisis_id, 0.0), 0),
            "contribution": round(weight * (math.sqrt(cov_a) - math.sqrt(cov_b)), 4),
        })
    terms.sort(key=lambda t: abs(t["contribution"]), reverse=True)
    eb, ea = res["equity_score_before"], res["equity_score_after"]
    return {
        "year": y,
        "formula": "equity = Σ(severityᵢ × √coverageᵢ) ÷ Σ severityᵢ  ·  affected portfolio",
        "equity_before": eb,
        "equity_after": ea,
        "delta": round(ea - eb, 4),
        "affected_count": len(terms),
        "terms": terms,
        # The score recomputed from the per-crisis terms matches the published one.
        "verified": abs(round(rb, 4) - eb) < 1e-3 and abs(round(ra, 4) - ea) < 1e-3,
    }


# ---------------------------------------------------------------------------
# State: proposals + decisions + audit log (mirrors ontology Actions)
# ---------------------------------------------------------------------------

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_state() -> dict:
    if STATE_PATH.exists():
        try:
            return json.loads(STATE_PATH.read_text())
        except json.JSONDecodeError:
            logger.warning("Corrupt reallocation state, starting fresh")
    return {"year": None, "generated_at": None,
            "equity_score_before": None, "equity_score_after": None,
            "proposals": {}, "audit": []}


def _save_state(state: dict) -> None:
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, indent=2))


# Hash-chained, tamper-evident audit log. Each entry commits to the entire
# history before it: entry_hash = sha256(prev_hash + canonical(entry)). Altering
# any past entry changes its hash, which breaks every link after it — so the
# chain can be re-walked to prove no decision was edited after the fact. This is
# the same transaction-provenance guarantee Foundry gives its Action log.
GENESIS_HASH = "0" * 64

# Only these fields are committed to the hash. All are strings, so canonical
# serialization is byte-stable (no float/None repr drift between write & verify).
_LEDGER_FIELDS = ("timestamp", "proposal_id", "action", "actor", "detail")


def _canonical(event: dict) -> str:
    return json.dumps(
        {k: event.get(k, "") for k in _LEDGER_FIELDS},
        sort_keys=True, separators=(",", ":"),
    )


def _entry_hash(prev_hash: str, event: dict) -> str:
    return hashlib.sha256((prev_hash + _canonical(event)).encode()).hexdigest()


def _audit(state: dict, proposal_id: str, action: str, actor: str, detail: str) -> None:
    prev_hash = state["audit"][-1]["entry_hash"] if state["audit"] else GENESIS_HASH
    event = {
        "timestamp": _now(),
        "proposal_id": proposal_id,
        "action": action,
        "actor": actor,
        "detail": detail,
        "prev_hash": prev_hash,
    }
    event["entry_hash"] = _entry_hash(prev_hash, event)
    state["audit"].append(event)


def verify_ledger() -> dict:
    """Re-walk the audit chain and prove no entry was altered after it was
    written. Returns the chain length, head hash, and the index of the first
    broken link (None if the whole chain verifies)."""
    with _lock:
        events = _load_state().get("audit", [])
    expected_prev = GENESIS_HASH
    broken_at = None
    checked = 0
    for i, e in enumerate(events):
        if "entry_hash" not in e:
            # Pre-hash (genesis-era) entry: not part of the committed chain.
            continue
        recomputed = _entry_hash(e.get("prev_hash", ""), e)
        link_ok = e.get("prev_hash") == expected_prev
        content_ok = recomputed == e["entry_hash"]
        if not (link_ok and content_ok):
            broken_at = i
            break
        expected_prev = e["entry_hash"]
        checked += 1
    head_hash = events[-1].get("entry_hash") if events else GENESIS_HASH
    return {
        "valid": broken_at is None,
        "length": len(events),
        "checked": checked,
        "head_hash": head_hash,
        "broken_at": broken_at,
        "algorithm": "sha256(prev_hash + canonical(entry))",
    }


# Decision provenance — bind every approval to the exact inputs it acted on.
# A receipt commits, by hash, to (a) the proposal's content, (b) the engine
# thresholds that produced it, and (c) a fingerprint of the dataset snapshot.
# The receipt hash is folded into the audit entry, so it inherits the ledger's
# tamper-evidence: you cannot later claim an approval acted on different numbers.
_ENGINE_THRESHOLDS = {
    "recipient_min_severity": RECIPIENT_MIN_SEVERITY,
    "recipient_max_coverage": RECIPIENT_MAX_COVERAGE,
    "donor_min_percent_funded": DONOR_MIN_PERCENT_FUNDED,
    "donor_max_linked_severity": DONOR_MAX_LINKED_SEVERITY,
    "donor_transfer_cap_frac": DONOR_TRANSFER_CAP_FRAC,
    "recipient_gap_frac": RECIPIENT_GAP_FRAC,
    "min_proposal_usd": MIN_PROPOSAL_USD,
}


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def _thresholds_digest() -> str:
    return _sha(json.dumps(_ENGINE_THRESHOLDS, sort_keys=True, separators=(",", ":")))


def _dataset_fingerprint(store) -> str:
    total_req = sum(p.requirements_usd for p in store.plans.values())
    total_fund = sum(p.funding_usd for p in store.plans.values())
    return _sha(f"crises={len(store.crises)}|plans={len(store.plans)}|"
                f"req={total_req:.0f}|fund={total_fund:.0f}")


def _decision_receipt(proposal: dict, state: dict, store) -> dict:
    eb, ea = state.get("equity_score_before"), state.get("equity_score_after")
    content = "|".join([
        proposal["proposal_id"],
        proposal.get("donor", {}).get("iso3", ""),
        proposal.get("recipient", {}).get("iso3", ""),
        f"{proposal['amount_usd']:.2f}",
        f"{(eb or 0):.6f}", f"{(ea or 0):.6f}",
    ])
    content_hash = _sha(content)
    thresholds = _thresholds_digest()
    dataset = _dataset_fingerprint(store)
    receipt_hash = _sha(f"{content_hash}{thresholds}{dataset}{state.get('year')}")
    return {
        "proposal_content_hash": content_hash,
        "engine_thresholds_digest": thresholds,
        "dataset_fingerprint": dataset,
        "year": state.get("year"),
        "equity_before": eb,
        "equity_after": ea,
        "receipt_hash": receipt_hash,
    }


def proposal_provenance(proposal_id: str) -> dict:
    """Return the decision receipt for a decided proposal, re-deriving it from
    the stored content + current engine/dataset to prove it still binds."""
    with _lock:
        state = _load_state()
        proposal = state["proposals"].get(proposal_id)
        if proposal is None:
            raise KeyError(proposal_id)
        stored = proposal.get("provenance")
        if not stored:
            return {"bound": False, "reason": "Proposal has no decision (pending)."}
        recomputed = _decision_receipt(proposal, state, get_store())
        return {
            "bound": True,
            "decided_by": proposal.get("decided_by"),
            "decided_at": proposal.get("decided_at"),
            "status": proposal.get("status"),
            "receipt": stored,
            "verified": recomputed["receipt_hash"] == stored.get("receipt_hash"),
        }


def _response(state: dict) -> dict:
    return {
        "year": state["year"],
        "generated_at": state["generated_at"],
        "equity_score_before": state["equity_score_before"],
        "equity_score_after": state["equity_score_after"],
        "proposals": sorted(
            state["proposals"].values(),
            key=lambda p: (p["status"] != "pending", -p["amount_usd"]),
        ),
    }


def _default_year(store) -> int:
    """Most recent year with a meaningful candidate set.

    The in-progress year often has too little reported funding for any
    plan to qualify as a donor, which would make the Decision Center
    open empty.
    """
    for y in sorted(store.years(), reverse=True):
        if len(generate_proposals(store, y)["proposals"]) >= 3:
            return y
    return store.latest_year()


def get_or_generate(year: int | None = None, force: bool = False) -> dict:
    """Return current proposals, generating (or regenerating) when needed.

    Regeneration preserves decided proposals by proposal_id — decisions are
    the durable record, pending candidates are recomputed.
    """
    with _lock:
        store = get_store()
        target_year = year or _default_year(store)
        state = _load_state()

        if force or state["year"] != target_year or not state["proposals"]:
            decided = {
                pid: p for pid, p in state.get("proposals", {}).items()
                if p["status"] != "pending" and state.get("year") == target_year
            }
            fresh = generate_proposals(store, target_year)
            merged: dict[str, dict] = {
                p["proposal_id"]: decided.get(p["proposal_id"], p)
                for p in fresh["proposals"]
            }
            merged.update(decided)  # keep decided proposals even if no longer candidates

            new_ids = {p["proposal_id"] for p in fresh["proposals"]} - set(state.get("proposals", {}))
            state.update({
                "year": target_year,
                "generated_at": fresh["generated_at"],
                "equity_score_before": fresh["equity_score_before"],
                "equity_score_after": fresh["equity_score_after"],
                "proposals": merged,
            })
            for pid in sorted(new_ids):
                _audit(state, pid, "proposed", "reallocation-engine",
                       f"Proposal generated for year {target_year}")
            _save_state(state)

        return _response(state)


def policy_check(proposal_id: str, actor: str = "analyst", role: str = "analyst") -> dict:
    """Evaluate the maker-checker policy for one actor approving one proposal."""
    from services import policy
    with _lock:
        proposal = _load_state()["proposals"].get(proposal_id)
        if proposal is None:
            raise KeyError(proposal_id)
        return policy.evaluate(proposal, actor, role)


class PolicyDenied(Exception):
    """A decision was blocked by the separation-of-duties policy."""


def decide(proposal_id: str, decision: str, note: str | None, reviewer: str | None,
           role: str = "analyst") -> dict:
    """Apply a human decision to a proposal. Raises KeyError / ValueError /
    PolicyDenied (maker-checker)."""
    from services import policy
    with _lock:
        state = _load_state()
        proposal = state["proposals"].get(proposal_id)
        if proposal is None:
            raise KeyError(proposal_id)
        if proposal["status"] != "pending":
            raise ValueError(f"Proposal already {proposal['status']}")

        actor = reviewer or "analyst"

        # Maker-checker gate: the proposer cannot approve, the actor must be
        # within authority, and large transfers need a second signature.
        prior = tuple(p.get("decided_by") for p in state["proposals"].values()
                      if p.get("status") == "approved" and p.get("decided_by"))
        verdict = policy.evaluate(proposal, actor, role, prior)
        if not verdict["permitted"]:
            raise PolicyDenied(verdict["denied_reason"] or "Policy denied")
        proposal["approved_role"] = role
        proposal["status"] = "approved" if decision == "approve" else "rejected"
        proposal["decided_at"] = _now()
        proposal["decided_by"] = actor
        proposal["decision_note"] = note
        # Bind the decision to the exact proposal content, engine thresholds, and
        # dataset snapshot it acted on; fold the receipt hash into the audit chain.
        receipt = _decision_receipt(proposal, state, get_store())
        proposal["provenance"] = receipt
        detail = note or f"{proposal['status'].capitalize()} via Decision Center"
        _audit(state, proposal_id, proposal["status"], actor,
               f"{detail} · receipt {receipt['receipt_hash'][:8]}")
        _save_state(state)

        # Commit the ledger to Foundry (async, never blocks or breaks the app)
        from services import foundry_sync
        foundry_sync.push_ledger(state["proposals"], state["audit"])

        return proposal


def audit_log() -> dict:
    with _lock:
        state = _load_state()
        return {"events": list(reversed(state["audit"]))}
