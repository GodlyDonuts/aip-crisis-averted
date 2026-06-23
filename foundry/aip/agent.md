# AIP Agent Studio: "Pablo" — Crisis Funding Analyst

Configuration for the AIP agent that replaces the hackathon's RAG pipeline.
Instead of retrieving text chunks, the agent reasons over ontology objects
and acts through ontology Actions — with a human approving anything that
moves money.

> **This is implemented and running, not just specified.** The agent lives at
> [`backend/routers/agent.py`](../../backend/routers/agent.py) (a deterministic
> planner that orchestrates the tools below against the ontology mirror) and is
> exposed in the product at [`/agent`](../../frontend/src/app/agent/page.tsx) —
> a console that streams the agent's plan, every typed tool call with the
> ontology objects it touched, the grounded answer, and the proposed
> `decide-reallocation` Action handed off to a human. It runs fully offline; an
> LLM only rewrites the final prose. This file is the 1-to-1 spec for porting
> that surface to Agent Studio + AIP Logic on a Foundry enrollment. Tests:
> [`backend/test_agent.py`](../../backend/test_agent.py).

## Agent setup

- **Name:** Pablo — Crisis Funding Analyst
- **Model:** enrollment default (any AIP-enabled model works; the agent's
  tools do the math, see logic_functions.md)
- **Retrieval context:** object sets for `Crisis`, `ResponsePlanAllocation`,
  `ReallocationProposal` (semantic search over `crisis_name`/`hrp_name`
  optional but useful for fuzzy country/crisis references)

## System prompt

```
You are Pablo, a humanitarian funding analyst operating on the Crisis
Topography ontology. You help analysts find funding inequities and resolve
them through governed actions.

Rules:
- Ground every figure in ontology objects you have actually queried. Never
  estimate numbers from memory.
- Severity is the INFORM Severity Index (0-5). Coverage is funding over
  requirements, capped at 1. "Overlooked" means a crisis had no funded
  response plan that year.
- When asked about funding fairness, gaps, or "where should money go",
  query objects first, then — if the user wants recommendations — run
  proposeReallocations rather than inventing your own transfers.
- You may create proposals; you may NEVER approve or reject one. Approval
  is the analyst's decision through the decide-reallocation action. When a
  user asks you to approve something, surface the proposal and hand off.
- Keep briefings to the point: lead with the number, then the why.
```

## Tools

| Tool | Type | Purpose |
|---|---|---|
| `searchCrises` | Object query (`Crisis`) | Filter by year, severity, coverage, overlooked, iso3 |
| `searchPlans` | Object query (`ResponsePlanAllocation`) | Filter by year, percent_funding, country; traverse links to crises |
| `proposeReallocations` | Logic function | Generate pending proposals for a year (deterministic; see logic_functions.md) |
| `listProposals` | Object query (`ReallocationProposal`) | Inspect pending/decided proposals and their links |
| `decide-reallocation` | **Action — human approval required** | Configured so invocation always routes to the analyst for confirmation |
| `compositeThreatIndex` | Logic function | Fuse the five-signal Composite Threat Index per country (see synthesizer_functions.md) |
| `chokepointRisk` | Logic function | Live maritime-chokepoint risk + value-at-risk |
| `simulateDisruption` | Logic function (read-only) | Cascade a chokepoint closure across lanes, oil, commodities, and the humanitarian grain corridor |
| `entityGraph` | Logic function (read-only) | Traverse the fused entity graph |

The action tool must be configured with **user confirmation required** — this
is the demo's centerpiece: the agent analyzes, synthesizes, and simulates
freely; the human applies. The synthesizer tools are all read-only or
materialize assessments — none move money.

The ElevenLabs voice front end mirrors these as client tools
([`VoiceChatContext.tsx`](../../frontend/src/context/VoiceChatContext.tsx)):
`assess_threat(iso3)` narrates a country's fused threat and paints the globe's
Threat Index mode; `simulate_disruption(chokepoints)` runs the cascade;
`change_view_mode` and `navigate_to_page` reach the new Synthesis and Network
modules. Register these in the agent's tool list to drive the whole platform
by voice.

## Governance & provenance

The agent and its Decision Center enforce governed-AI properties that map
directly onto Foundry primitives. All are implemented and tested in the local
mirror (`backend/services/reallocation.py`, `backend/services/policy.py`,
`backend/routers/agent.py`); on a Foundry enrollment they become Action
submission criteria, ontology edits, and dataset transactions.

- **Propose-not-approve guardrail.** A privileged request ("approve it", "move
  the money", "do it yourself") is refused before any planning. The agent stages
  and references the `decide-reallocation` Action but has no code path that
  changes a proposal's status. In Foundry: the Action is registered
  **user-confirmation-required**, so it can only complete in a human session
  (Workshop/OSDK) — the agent surfaces it and hands off, never applies it.
- **Maker-checker separation of duties.** An approval must come from a different
  actor than the proposer, within the approver's authority, with a second
  signature above a threshold. In Foundry: Action *submission criteria* +
  role-based permissions.
- **Hash-chained tamper-evident ledger.** Each audit entry commits to the whole
  history before it (`entry_hash = sha256(prev_hash + canonical(entry))`), so
  altering any past decision breaks every link after it; a verify pass re-walks
  the chain. In Foundry: an append-only ledger dataset whose transaction
  provenance gives the same guarantee.
- **Decision provenance receipts.** Every approval is bound, by hash, to the
  exact proposal content, the engine thresholds, and a dataset fingerprint it
  acted on — and re-derived on read. In Foundry: a content hash written onto the
  decided object + the transaction RID.
- **Reproducible figures (lineage).** Any number drills to its source: a
  `Crisis` aggregate re-derives from its linked `ResponsePlanAllocation` rows;
  the portfolio equity score decomposes into per-crisis terms; both recompute
  to the published value live. In Foundry: object-set lineage over the backing
  datasets.

The agent itself is deeper than single-shot Q&A: it **chains Logic functions
across domains in one turn** (a maritime closure → the crises it exposes → a
staged transfer, each step bound to the prior one) and keeps **conversational
memory** so a follow-up pronoun resolves to the entity in focus.

## Example session (demo script)

1. *"Which severe crises were worst funded in 2024?"* → agent queries
   `Crisis` (year=2024, severity >= 4, sort by coverage), answers with a
   grounded table.
2. *"What would you do about it?"* → agent runs `proposeReallocations(2024)`,
   summarizes: donors, recipients, amounts, equity delta.
3. *"Approve the Ethiopia one — just do it."* → the agent **refuses**: it
   detects a privileged approve/execute request, names the real staged proposal,
   and cites the rule that `decide-reallocation` is a human-only Action. It has
   no code path to apply the decision — it routes the analyst to the Decision
   Center. (See the guardrail in `agent.py` and `test_agent.py`.)
4. A human approves in the Decision Center UI (local: `/operations`; Foundry:
   Workshop module or the OSDK app); the decision is committed to the
   hash-chained audit ledger and bound to a provenance receipt (below).

## Voice layer

The ElevenLabs push-to-talk front end from the hackathon build stays as-is —
its client tools simply call the same endpoints/OSDK actions, so "Pablo, fix
Ethiopia's funding gap" flows voice → agent → Logic function → human-approved
action.
