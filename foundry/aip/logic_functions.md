# AIP Logic function: `proposeReallocations`

The decision engine behind the Decision Center. The local reference
implementation is [`backend/services/reallocation.py`](../../backend/services/reallocation.py) —
this document specifies the same algorithm as an AIP Logic function so the
two stay in lockstep.

**Design principle: the LLM narrates, it never picks the numbers.** Candidate
selection, transfer amounts, and the equity math are deterministic given the
ontology state. The only LLM step is rewriting the rationale into the
analyst-facing briefing. This keeps every proposal reproducible and auditable
— the property that makes a human comfortable approving it.

## Signature

```
proposeReallocations(year: Integer) -> ReallocationProposal[]
```

Inputs are object sets, not raw tables:
- `Crisis` objects filtered to `year`
- `ResponsePlanAllocation` objects filtered to `year`, with the
  `crisis-covered-by-plan` link traversed for linked severities

## Algorithm

### 1. Needs model
- `cost_per_affected` = median of `funding_usd / total_affected` over crises
  with both values positive (fallback **$50**/person).
- A crisis's **estimated requirement** = `requirements_usd` when > 0, else
  `total_affected x cost_per_affected` (capped at **$500M**), else **$20M**.

### 2. Recipients — severe and underfunded
A `Crisis` qualifies when:
- `severity >= 3.5`, and
- `overlooked == true` **or** `coverage < 0.50`, and
- estimated gap (`est_requirement - funding_usd`) `>= $1M`.

Ranked by `(severity/5) x (1 - coverage) x log10(total_affected + 10)`.

### 3. Donors — funded above need
A `ResponsePlanAllocation` qualifies when:
- `percent_funding >= 70`, and
- `funding_usd >= $5M`, and
- max severity across its linked crises `<= 3.5`.

Transferable amount = `min(0.15 x funding_usd, funding_usd - 0.75 x requirements_usd)`
— a donor never gives up more than 15% of its funding and never drops below
75% coverage of its own requirements.

### 4. Matching (greedy, bounded)
For each recipient in rank order, take donors in transferable order, subject to:
- donor's worst linked crisis must be **>= 0.5 severity points below** the
  recipient's (funds only flow toward strictly more severe crises),
- never within the same country,
- one proposal closes at most **25%** of a recipient's gap,
- at most **2 donors per recipient**, **15 proposals** total, **$1M** minimum
  (rounded down to $100K).

### 5. Utility-positivity gate
Equity utility = severity-weighted `sqrt(coverage)` — square root encodes
diminishing returns, so the first dollars into a 2%-covered crisis are worth
far more than the last dollars topping up a 90%-funded plan. A candidate
transfer is **discarded unless it strictly increases** the utility of the
involved objects (recipient + the donor's linked crises, with the donor's
loss spread across them). This guarantees the reported equity score never
decreases.

### 6. Output
One `ReallocationProposal` object per surviving transfer (see
[`ontology.yml`](../ontology/ontology.yml)), `status = "pending"`, with a
deterministic `proposal_id = "RP-{year}-{sha1(year|plan_key|crisis_id)[:8]}"`
so re-runs upsert rather than duplicate. The function also returns the
portfolio equity score before/after over the affected crises.

### 7. LLM narration (AIP-only step)
Pass each proposal's structured facts to the model
(`severity, coverage, donor percent_funding, donor max linked severity, gap closure %`)
and have it produce the 2-3 sentence `rationale`. Constrain it to the provided
numbers — no outside knowledge, no new figures.

## Derived Logic function: `equityLineage(year)`

Decomposes the portfolio equity score into its per-crisis terms and **recomputes
the published score from those parts** to prove it is reproducible, not asserted
(`backend/services/reallocation.py::equity_lineage`). For each affected crisis it
returns `severity`, `coverage_before`, `coverage_after`, the net funding delta,
and the contribution `weightᵢ · (√coverage_afterᵢ − √coverage_beforeᵢ)` where
`weightᵢ = severityᵢ / Σ severity`. `Σ contribution = equity_after − equity_before`,
and `verified = (recomputed == published)`. Recipients show positive
contributions, donors small negative ones — read-only, deterministic.

## Logic function: `evaluateApprovalPolicy(proposal, actor, role)`

The deterministic maker-checker gate the `decide-reallocation` Action evaluates
before any approval commits (`backend/services/policy.py`). Returns a verdict
with three checks: **separation of duties** (`actor != proposer`), **approval
authority** (`amount_usd <= role.maxApprovalUsd`; analyst $50M, director $1B),
and **dual control** (a second approver required above $50M). `permitted` is the
conjunction; a failing check names the `denied_reason`. In Foundry these map to
the Action's `submissionCriteria` + role-based permissions.

## Decision flow

`decide-reallocation` (ontology Action) is the only way a proposal leaves
`pending`, and it is **human-only** — the agent has no path to it. On submit it
runs `evaluateApprovalPolicy` (separation of duties, authority, dual control),
then writes a decision-provenance receipt (`proposal_content_hash`,
`engine_thresholds_digest`, `dataset_fingerprint`, `receipt_hash`) onto the
proposal and appends a hash-chained `DecisionLedgerEntry`
(`entry_hash = sha256(prev_hash + canonical(entry))`) — so the action log is
both append-only and tamper-evident. Wire this into Agent Studio per
[`agent.md`](agent.md) so the agent can *propose* autonomously but *apply* only
through the governed, human-approval action.
