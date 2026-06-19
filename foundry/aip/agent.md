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

## Example session (demo script)

1. *"Which severe crises were worst funded in 2024?"* → agent queries
   `Crisis` (year=2024, severity >= 4, sort by coverage), answers with a
   grounded table.
2. *"What would you do about it?"* → agent runs `proposeReallocations(2024)`,
   summarizes: donors, recipients, amounts, equity delta.
3. *"Approve the Ethiopia one."* → agent surfaces the proposal and triggers
   `decide-reallocation`, which requires the analyst's confirmation; the
   decision lands in the action log.
4. The Decision Center UI (local: `/operations`; Foundry: Workshop module or
   the OSDK app) reflects the new status immediately.

## Voice layer

The ElevenLabs push-to-talk front end from the hackathon build stays as-is —
its client tools simply call the same endpoints/OSDK actions, so "Pablo, fix
Ethiopia's funding gap" flows voice → agent → Logic function → human-approved
action.
