# 🌐 Crisis Topography — an AIP-native multi-domain intelligence platform

[![Palantir AIP](https://img.shields.io/badge/Architecture-Palantir%20AIP-0a0a0a?style=for-the-badge)](https://build.palantir.com/)
[![Hacklytics 2026 — 3rd Overall](https://img.shields.io/badge/Hacklytics%202026-3rd%20Overall-blueviolet?style=for-the-badge)](https://hacklytics.io)
[![tests](https://github.com/GodlyDonuts/Hacklytics-GoldenByte/actions/workflows/test.yml/badge.svg)](https://github.com/GodlyDonuts/Hacklytics-GoldenByte/actions/workflows/test.yml)
[![runs offline](https://img.shields.io/badge/runs-fully%20offline-2d72d2?style=flat-square)](#run-it)

> **The signals don't connect themselves.** A typed **ontology** spanning
> humanitarian crisis, armed conflict, and global maritime trade — with an
> **agent** that reasons over it, a **deterministic engine** that computes
> every number, and a **governed Action** that only a human can apply.

This is built the way Palantir AIP is built. Not a dashboard with an LLM bolted
on: an **ontology** of typed objects and links, **deterministic Logic
functions** that decide, and an **agent** that may *propose* a money-moving
Action but can never *execute* one. Every shape maps one-to-one to
[`foundry/`](foundry/README.md) and ports to Foundry number-for-number.

A severity-4.6 emergency in Yemen is a humanitarian catastrophe. It also sits on
**Bab-el-Mandeb**, and Iran's 2026 war just pushed neighbouring **Hormuz** to a
near-closure. A funding feed sees the first fact; a maritime feed sees the
others. **Neither sees they are the same map** — and that join is the platform.

---

## The AIP agent — *the centerpiece*

`/agent` is **Pablo, a Crisis Funding Analyst**: an in-app agent modelled on AIP
Agent Studio. Ask it a question and it returns a full, typed **reasoning trace**
— no RAG, no text chunks.

![The AIP agent — typed tool trace ending in a governed Action](docs/screenshots/agent.png)

It does three things that matter to anyone who has shipped AI into production:

- **It reasons over objects, not text.** Each step is a typed tool call —
  tagged **Object Query** (`searchCrises` → `Crisis` objects), **Logic
  Function** (`proposeReallocations`, `compositeThreatIndex`,
  `simulateDisruption`), or **Action** — and shows the exact ontology objects it
  touched.
- **It cannot invent a number.** Every figure comes from a tool. A test asserts
  `objects_touched == Σ per-tool object counts`, so the LLM is *structurally*
  on the narration path — never the numeric path. The answer is tagged
  *engine-computed*.
- **It proposes, it never disposes.** It stages a `decide-reallocation` Action
  — "$23.9M, Kenya → Ethiopia" — and stops: **"requires human approval. Pablo
  cannot approve it."** The agent has no path to execute a state-changing
  Action. That boundary is the whole point of governed AI, enforced
  server-side, not by prompt.

And it has depth beyond single-shot Q&A:

- **It chains across domains in one turn.** "If Hormuz and Bab-el-Mandeb close,
  which overlooked crises does that hurt, and fund the worst?" runs a typed
  pipeline — score the chokepoints → cascade the closure → the grain-corridor
  countries it exposes → a governed transfer to the worst-exposed crisis — each
  step bound to the one it consumed.
- **It holds the thread.** A follow-up — "why is it so high?" — resolves the
  pronoun to the entity from the prior turn (conversational coreference).
- **Every number drills to source.** Click a Crisis chip or the equity score in
  the trace and a lineage drawer recomputes it from its source rows / per-crisis
  terms, live — *recomputed == published*.

The agent also **drives the console**: every answer carries "take me there"
deep-links — assessing Yemen flies the [globe](docs/screenshots/globe-maritime.png)
to Yemen in Threat mode; a disruption query opens the simulator pre-loaded. One
reasoning surface navigating the operator to the evidence.

It runs **fully offline** — a deterministic planner routes the tools; an LLM, if
configured, only rewrites the final prose
([`backend/services/llm.py`](backend/services/llm.py)).

## The principle: the engine decides, the model only narrates

Candidate selection, transfer amounts, threat scores, and the equity math are
**deterministic given the ontology state**. The LLM never picks a number — and
that reproducibility is *exactly* what makes a human comfortable approving the
result. It is the property AIP is designed to preserve, made the central
constraint of the build.

## The fusion no single feed reveals

The platform reasons over a typed **ontology** (`Crisis`,
`ResponsePlanAllocation`, `ReallocationProposal`) and fuses it with a curated
**geospatial intelligence layer** — maritime chokepoints, shipping lanes, ports,
commodities, and active armed conflicts
([`backend/services/geo_intel.py`](backend/services/geo_intel.py)). A
deterministic **synthesizer**
([`backend/services/synthesizer.py`](backend/services/synthesizer.py)) produces
four products:

| Product | What it computes |
|---|---|
| **Composite Threat Index** | One 0–1 score per country, a fixed-weight blend of five orthogonal signals — severity, funding deficit, **attention deficit**, conflict intensity, maritime exposure. Signals are rounded *before* blending, so the published index equals the blend of the bars on screen (there's a unit test for that). Surfaces the severe-but-unwatched crises funding misses. |
| **Chokepoint supply-chain risk** | Each strait scored *live*: `baseline + 0.45·littoral_conflict + 0.06·littoral_severity`. The 2026 Iran war is one conflict object on Iran — because Iran is a Hormuz littoral state, the fusion drives Hormuz to **CRITICAL** automatically. Change one object, the maritime risk moves. |
| **Trade-disruption simulator** | Close one or more straits and the engine walks the lane graph: stranded vs. rerouted cargo, added transit days, oil throughput, commodity mix, and — when the Black Sea grain corridor is severed — the active `Crisis` objects that lose food access. Maritime disruption cascading into humanitarian collapse, in one number. |
| **Entity graph** | Countries, crises, plans, conflicts, chokepoints, lanes, commodities as one linked, queryable graph — the same object model the agent reasons over. Select a country to see **cross-domain entity resolution** (the separate humanitarian / attention / conflict / maritime records that resolve to one entity on an ISO3 join, including a free-text conflict name with no code), or trace a **shortest-path link analysis** across domains — Yemen → Bab-el-Mandeb → grain corridor → grain. |

![CTI signal decomposition](docs/screenshots/threat-composition.png)

*Each bar is one country's fused threat, decomposed into its five weighted
signal contributions — the fusion the ranking actually sees.*

## Five modules, one console

| Module | Route | What it is |
|---|---|---|
| **Agent** | `/agent` | Pablo — reasons over the ontology, calls typed Logic-function tools, proposes a governed `decide-reallocation` Action a human approves. The AIP loop, on screen. |
| **Globe** | `/globe` | 3D command globe: severity / funding-gap / overlooked / **Composite Threat** topography, an independent maritime layer (animated lanes, risk-colored chokepoints, ports, live vessels), capital-flow arcs. |
| **Synthesis** | `/synthesis` | The watch-floor: composite threat board with per-signal fingerprints, the severe-but-under-watched finding, live chokepoint risk, and the trade-disruption simulator. |
| **Network** | `/network` | A Gotham-style force-directed entity graph with a link-tracing inspector — trace a plan to the crises it funds, a chokepoint to the lanes that depend on it. |
| **Operations** | `/operations` | The Decision Center — where the agent's proposals are applied as governed Actions with an immutable, audited ledger. |

| | |
|---|---|
| ![Globe with maritime layer](docs/screenshots/globe-maritime.png) *Globe — crisis topography + maritime trade arteries* | ![Entity network graph](docs/screenshots/network.png) *Network — the fused ontology as a graph* |
| ![Decision Center](docs/screenshots/operations.png) *Decision Center — the governed write-back* | ![Trade disruption simulator](docs/screenshots/disruption.png) *What-if: close a strait, watch the cascade* |

## The governed decision loop

The synthesizer ranks the world; the **reallocation engine**
([`backend/services/reallocation.py`](backend/services/reallocation.py)) acts
inside the humanitarian domain. It finds recipient crises (severe + underfunded
or overlooked) and donor plan allocations (well-funded, no severe linked
crisis), and proposes bounded transfers that must **strictly increase a
severity-weighted, diminishing-returns (√coverage) equity utility** — the score
cannot go down. Proposals resolve only through a human approve/reject **Action**
with an audit log (locally at `/operations`; on Foundry the `decide-reallocation`
ontology Action). Proposal ids are deterministic
(`RP-{year}-{sha1(year|plan|crisis)[:8]}`) so re-runs upsert.

The 2024 fixture, reproducible to the dollar: **8 proposals, equity
0.7616 → 0.8056, top = Kenya → Ethiopia $23.9M (`RP-2024-d907d394`)**.

The decision loop is governed end to end, the way an FDE would expect:

- **The agent proposes but cannot apply.** Ask Pablo to "just approve it and move
  the money" and he *refuses* — he names the real proposal, cites the rule, and
  routes you to the Decision Center. The boundary is structural: the agent has no
  code path to the apply-side Action.
- **Maker-checker separation of duties.** The proposer can never approve; an
  approver acts within their authority; transfers above $50M need a second
  signature ([`policy.py`](backend/services/policy.py)).
- **Tamper-evident audit ledger.** Every decision is a hash-chained entry
  (`entry_hash = sha256(prev_hash + canonical(entry))`); altering one past entry
  breaks the chain, and a Verify pass proves it.
- **Decision-provenance receipts.** Each approval is bound by hash to the exact
  proposal content, engine thresholds, and dataset snapshot it acted on — and
  re-derived on read.
- **Everything drills to source.** Click any number — a crisis aggregate or the
  portfolio equity score — and it decomposes to its inputs and recomputes to the
  published value, live.

```mermaid
graph LR
    subgraph Ontology
        H[Humanitarian objects<br/>Crisis · ResponsePlanAllocation]
        G[Geo-intel objects<br/>chokepoints · lanes · conflicts]
    end
    H --> AGENT[AIP Agent · Pablo<br/>reasons over objects]
    G --> AGENT
    AGENT -- typed tool calls --> SYN[Synthesizer + engine<br/>deterministic Logic functions]
    SYN --> CTI[Composite Threat Index]
    SYN --> CP[Chokepoint risk]
    SYN --> SIM[Disruption simulator]
    SYN --> PROP[Reallocation proposals<br/>utility-positive]
    AGENT -. proposes .-> ACT{{decide-reallocation<br/>Action}}
    ACT -- human approves --> AUDIT[(Audited ledger<br/>→ Foundry transaction)]
```

## Run it

```bash
# Backend — runs fully offline (Databricks / OpenRouter / Foundry all optional)
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# Frontend
cd frontend && npm install && npm run dev
```

Open [/agent](http://localhost:3000/agent) for the agent,
[/synthesis](http://localhost:3000/synthesis) for the watch-floor,
[/globe](http://localhost:3000/globe) for the command globe,
[/network](http://localhost:3000/network) for the entity graph, and
[/operations](http://localhost:3000/operations) for the Decision Center.

**Verify the engines:** `cd backend && python3 -m pytest -q` → **59 tests**,
including the ones that matter — the agent can never report a number without a
tool call, a proposed Action can be staged but never self-executed, the audit
ledger detects a one-byte tamper at its exact entry, and the proposer is barred
from approving its own transfer. These are the same invariants an AIP Logic /
Agent Studio port must reproduce.

## How it ports to Palantir AIP

The design constraint throughout: **nothing that can't port.** The local
services are the reference implementation of the [`foundry/`](foundry/README.md)
specs; five source datasets are already live on a Foundry dev enrollment
([`foundry/deploy/DEPLOYED.md`](foundry/deploy/DEPLOYED.md)).

| Running locally | AIP / Foundry primitive | Spec |
|---|---|---|
| `services/ontology.py` object store + links | Ontology **object types** + link types | [`foundry/ontology/ontology.yml`](foundry/ontology/ontology.yml) |
| `services/reallocation.py` optimizer | **AIP Logic function** `proposeReallocations` | [`foundry/aip/logic_functions.md`](foundry/aip/logic_functions.md) · [`proposeReallocations.ts`](foundry/functions/proposeReallocations.ts) |
| `services/synthesizer.py` (CTI / chokepoint / cascade) | **AIP Logic functions** | [`foundry/aip/synthesizer_functions.md`](foundry/aip/synthesizer_functions.md) |
| `routers/agent.py` orchestrator (Pablo) | **AIP Agent Studio** agent + tools | [`foundry/aip/agent.md`](foundry/aip/agent.md) |
| `POST …/decision` (approve/reject) | Ontology **Action** `decide-reallocation` (user-confirm) | [`foundry/ontology/ontology.yml`](foundry/ontology/ontology.yml) |
| Decision ledger → dataset transaction | Foundry **dataset write transaction** | [`services/foundry_sync.py`](backend/services/foundry_sync.py) |
| `frontend/lib/api.ts` | **OSDK** client | [`foundry/osdk/reallocation-client.ts`](foundry/osdk/reallocation-client.ts) |

## API

Every endpoint is deterministic and runs without credentials.

| Method | Endpoint | Returns |
|---|---|---|
| `POST` | `/api/agent/query` | The agent's full reasoning trace: plan, typed tool calls + touched objects, grounded answer, proposed Action |
| `GET` | `/api/agent/config` | Agent identity, system prompt, and the typed tool catalogue |
| `GET` | `/api/intel/threats` | Composite Threat Index across countries with the five-signal breakdown |
| `GET` | `/api/intel/chokepoints` | Live supply-chain risk per strait, with value-at-risk |
| `GET` | `/api/intel/scenario?close=hormuz,bab_el_mandeb` | Trade-disruption cascade for a chokepoint closure |
| `GET` | `/api/intel/graph` | Fused entity node-link graph |
| `GET` | `/api/intel/summary` | Watch-floor rollup: totals, band counts, top threats + chokepoints, most-overlooked |
| `GET` | `/api/reallocation/proposals` · `POST …/{id}/decision` | The governed reallocation Action + its audit log |

## Data

ACAPS INFORM Severity (2022–2026 monthly), OCHA HPC response plans and funding
flows, HDX HAPI, World Bank population, and Wikimedia pageviews as a
public-attention signal — merged into 866 crisis-year snapshots linked to 332
plan-country allocations
([merge logic](docs/HRP_CRISIS_FUNDING_MERGE_PLAN.md)). The geospatial layer
(chokepoints, lanes, ports, commodities, conflicts) is curated public reference
(EIA / UNCTAD / Lloyd's / ACLED-class), refreshed to mid-2026, and encoded as
static objects so the platform runs fully offline.

## Repo map

| Path | What |
|---|---|
| `backend/routers/agent.py` | **AIP agent orchestrator** — typed tool trace, grounding invariant, governed Action |
| `backend/services/synthesizer.py` | **Multi-domain fusion engine** — CTI, chokepoint risk, disruption sim, entity graph |
| `backend/services/reallocation.py` | Deterministic, utility-positive funding-reallocation engine |
| `backend/services/ontology.py` | Local ontology store (mirrors the Foundry ontology) |
| `backend/services/geo_intel.py` | Curated maritime + conflict reference layer |
| `frontend/` | Next.js 16: agent console, globe, watch-floor, network graph, Decision Center |
| `foundry/` | **Palantir AIP packaging** — ontology, transforms, Logic functions, Agent Studio, OSDK |

---

> The hackathon version made one funding gap visible. This version models the
> three domains that gap lives inside as one ontology, puts an agent on top of
> it — and makes acting on it a decision a human signs.
