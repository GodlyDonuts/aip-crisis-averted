/**
 * OSDK v2 (TypeScript) replacement for the four reallocation functions in
 * frontend/src/lib/api.ts — the exact swap described in foundry/README.md
 * step 5. Component code (Decision Center, Capital Flows) is untouched;
 * only the data layer changes.
 *
 * Setup on the enrollment:
 *   1. Developer Console -> new app -> grant Crisis, ResponsePlanAllocation,
 *      ReallocationProposal + both actions -> generate the TypeScript SDK
 *      (package name assumed "@crisis-topography/sdk" below).
 *   2. npm i @osdk/client @osdk/oauth @crisis-topography/sdk
 *   3. Move this file to frontend/src/lib/foundry.ts and set:
 *        NEXT_PUBLIC_DATA_MODE=foundry
 *        NEXT_PUBLIC_FOUNDRY_URL=https://<enrollment>.palantirfoundry.com
 *        NEXT_PUBLIC_FOUNDRY_CLIENT_ID=<dev console client id>
 *        NEXT_PUBLIC_FOUNDRY_ONTOLOGY_RID=<ontology rid>
 *   4. In api.ts, re-export these when DATA_MODE === "foundry".
 *
 * Note how decideReallocationProposal becomes an ontology ACTION apply —
 * Foundry enforces the submission criteria (status must be "pending") and
 * writes the action log, so the audit trail comes from the platform, not
 * from app code.
 */

import { createClient, type Osdk } from "@osdk/client";
import { createPublicOauthClient } from "@osdk/oauth";
import {
  ReallocationProposal,
  decideReallocation,
  proposeReallocations,
} from "@crisis-topography/sdk";

const FOUNDRY_URL = process.env.NEXT_PUBLIC_FOUNDRY_URL!;
const CLIENT_ID = process.env.NEXT_PUBLIC_FOUNDRY_CLIENT_ID!;
const ONTOLOGY_RID = process.env.NEXT_PUBLIC_FOUNDRY_ONTOLOGY_RID!;
const REDIRECT_URL = `${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback`;

const auth = createPublicOauthClient(CLIENT_ID, FOUNDRY_URL, REDIRECT_URL);
const client = createClient(FOUNDRY_URL, ONTOLOGY_RID, auth);

// Shapes match frontend/src/lib/api.ts so components don't change.
import type {
  AuditResponse,
  ReallocationProposal as ProposalShape,
  ReallocationProposalsResponse,
} from "../../frontend/src/lib/api";

function toShape(o: Osdk.Instance<ReallocationProposal>): ProposalShape {
  return {
    proposal_id: o.proposalId,
    status: o.status as ProposalShape["status"],
    amount_usd: o.amountUsd ?? null,
    donor: JSON.parse(o.donorSnapshot ?? "{}"),
    recipient: JSON.parse(o.recipientSnapshot ?? "{}"),
    rationale: o.rationale ?? "",
    factors: JSON.parse(o.factors ?? "[]"),
    created_at: o.createdAt ?? null,
    decided_at: o.decidedAt ?? null,
    decided_by: o.decidedBy ?? null,
    decision_note: o.decisionNote ?? null,
  } as ProposalShape;
}

export async function getReallocationProposals(
  year?: number
): Promise<ReallocationProposalsResponse> {
  const page = await client(ReallocationProposal).fetchPage({ $pageSize: 100 });
  const proposals = page.data
    .filter((o) => year == null || o.proposalId.startsWith(`RP-${year}-`))
    .map(toShape)
    .sort(
      (a, b) =>
        Number(a.status !== "pending") - Number(b.status !== "pending") ||
        (b.amount_usd ?? 0) - (a.amount_usd ?? 0)
    );
  const first = page.data[0];
  return {
    year: year ?? null,
    generated_at: first?.createdAt ?? null,
    equity_score_before: first?.equityBefore ?? null,
    equity_score_after: first?.equityAfter ?? null,
    proposals,
  } as ReallocationProposalsResponse;
}

export async function decideReallocationProposal(
  proposalId: string,
  decision: "approve" | "reject",
  note?: string
): Promise<ProposalShape> {
  // Ontology action: Foundry validates status === "pending" (409-equivalent
  // is a submission-criteria failure) and records the actor + timestamp.
  const result = await client(decideReallocation).applyAction(
    { proposal: proposalId, decision, note },
    { $returnEdits: true }
  );
  const edited = result.editedObjectTypes?.length
    ? await client(ReallocationProposal).fetchOne(proposalId)
    : await client(ReallocationProposal).fetchOne(proposalId);
  return toShape(edited);
}

export async function regenerateReallocationProposals(
  year: number
): Promise<ReallocationProposalsResponse> {
  // Logic function (foundry/functions/proposeReallocations.ts) behind the
  // propose-reallocations action: creates/updates pending candidates,
  // decided proposals are immutable.
  await client(proposeReallocations).applyAction({ year });
  return getReallocationProposals(year);
}

export async function getReallocationAudit(): Promise<AuditResponse> {
  // On Foundry the audit trail is the platform's action log; expose it via
  // a small read-only Function (or the action log API) rather than app
  // state. Until that's wired, derive a minimal view from decided objects.
  const page = await client(ReallocationProposal).fetchPage({ $pageSize: 100 });
  return {
    events: page.data
      .filter((o) => o.decidedAt)
      .sort((a, b) => (b.decidedAt! < a.decidedAt! ? -1 : 1))
      .map((o) => ({
        timestamp: o.decidedAt!,
        proposal_id: o.proposalId,
        action: o.status as "approved" | "rejected",
        actor: o.decidedBy ?? "analyst",
        detail: o.decisionNote ?? "",
      })),
  };
}
