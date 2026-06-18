# 🌐 Crisis Topography — a multi-domain intelligence platform

[![Hacklytics 2026 — 3rd Overall](https://img.shields.io/badge/Hacklytics%202026-3rd%20Overall-blueviolet?style=for-the-badge)](https://hacklytics.io)
[![Palantir AIP](https://img.shields.io/badge/Built%20for-Palantir%20AIP-0a0a0a?style=for-the-badge)](https://build.palantir.com/)
[![tests](https://github.com/GodlyDonuts/Hacklytics-GoldenByte/actions/workflows/test.yml/badge.svg)](https://github.com/GodlyDonuts/Hacklytics-GoldenByte/actions/workflows/test.yml)

> **The signals don't connect themselves.** A geospatial intelligence
> platform that fuses humanitarian crises, armed conflict, and global trade
> into one operating picture — then turns the fusion into governed,
> human-approved decisions.

The original hackathon build (3rd overall, Hacklytics 2026) proved one
claim: **humanitarian funding follows attention, not need.** This revision
keeps that engine and asks the next question — *what does a crisis look like
when you stop looking at it in isolation?*

A severity-4.6 emergency in Yemen is a humanitarian catastrophe. It is also
sitting on **Bab-el-Mandeb**, through which ~12% of world trade and 6.2 Mb/d
of oil transit. A funding feed sees the first fact. A maritime feed sees the
second. **Neither sees that they are the same place** — and that fusion is
the whole point of the platform.

![Synthesis Watch-Floor — Composite Threat Index + trade-disruption simulator](docs/screenshots/synthesis.png)

## The thesis, made operational

The platform reasons over a typed **ontology** (`Crisis`,
`ResponsePlanAllocation`, `ReallocationProposal`) and fuses it with a second
domain — a curated **geospatial intelligence layer** of maritime
chokepoints, shipping lanes, ports, commodities, and active armed conflicts
([`backend/services/geo_intel.py`](backend/services/geo_intel.py)). A
deterministic **synthesizer**
([`backend/services/synthesizer.py`](backend/services/synthesizer.py))
produces four products no single feed reveals:

| Product | What it computes |
|---|---|
| **Composite Threat Index** | One 0–1 score per country fused from five orthogonal signals — humanitarian severity, funding deficit, **attention deficit**, conflict intensity, and maritime-chokepoint exposure. Surfaces the severe-but-unwatched crises funding misses. |
| **Chokepoint supply-chain risk** | Each strategic strait scored *live* by the instability of its littoral states, with annual cargo value-at-risk and the lanes that depend on it. Yemen's war drives Bab-el-Mandeb to **CRITICAL**. |
| **Trade-disruption simulator** | Close one or more straits and the engine cascades the closure across lanes (stranded vs. rerouted + added transit days), oil throughput, commodity mix, and — when the Black Sea grain corridor is severed — the active crises that lose food access. |
| **Entity graph** | Countries, crises, plans, conflicts, chokepoints, lanes, and commodities as one linked, queryable graph — the same object model the platform reasons over. |

Every number is computed by deterministic code. An LLM, when configured,
*only narrates* the already-computed figures
([`backend/services/llm.py`](backend/services/llm.py)); without one, a
templated brief is generated from the same factors. The engine picks the
numbers; the model only explains them.

![CTI signal decomposition](docs/screenshots/threat-composition.png)

*Each bar is one country's fused threat, decomposed into its five weighted
signal contributions. Yemen is the only one carrying a maritime segment — the
fusion is what the ranking sees.*

## Five modules, one console

| Module | Route | What it is |
|---|---|---|
| **Globe** | `/globe` | 3D command globe. Country severity / funding-gap / overlooked / **Composite Threat** topography, an independent **maritime layer** (animated trade lanes, risk-colored chokepoint bars, ports), live capital-flow arcs, and a voice agent. |
| **Synthesis** | `/synthesis` | The watch-floor: composite threat board with per-signal fingerprints, the severe-but-under-watched finding, live chokepoint risk, and the interactive trade-disruption simulator. |
| **Network** | `/network` | A Gotham-style force-directed entity graph with a link-tracing inspector — trace a response plan to the crises it funds, a chokepoint to the lanes that depend on it. |
| **Operations** | `/operations` | The Decision Center — approve/reject bounded funding reallocations with an immutable, audited ledger. |
| **Analytics** | `/dashboard` | The **Attention Gap** evidence: public attention vs. severity, split by funding coverage. |

| | |
|---|---|
| ![Globe with maritime layer](docs/screenshots/globe-maritime.png) *Globe — crisis topography + maritime trade arteries* | ![Entity network graph](docs/screenshots/network.png) *Network — the fused ontology as a graph* |
| ![Decision Center](docs/screenshots/operations.png) *Decision Center — approve/reject with audit log* | ![Trade disruption simulator](docs/screenshots/disruption.png) *What-if: close a strait, watch the cascade* |

## The decision loop still closes

The synthesizer ranks the world; the **reallocation engine**
([`backend/services/reallocation.py`](backend/services/reallocation.py))
acts inside the humanitarian domain. It finds recipient crises (severe +
underfunded or overlooked) and donor plan allocations (well-funded, no
severe linked crisis), and proposes bounded transfers that must **strictly
increase a severity-weighted, diminishing-returns equity utility** — the
score cannot go down. Proposals are resolved only through a human
approve/reject **Action** with an audit log (locally at `/operations`, on
Foundry via the `decide-reallocation` ontology Action). The 2024 fixture:
**8 proposals, equity 0.7616 → 0.8056**.

```mermaid
graph LR
    subgraph Domains
        H[Humanitarian ontology<br/>ACAPS · HPC · HDX · World Bank]
        G[Geo-intel layer<br/>chokepoints · lanes · conflicts]
    end
    H --> SYN[Synthesizer<br/>fusion · deterministic]
    G --> SYN
    SYN --> CTI[Composite Threat Index]
    SYN --> CP[Chokepoint risk]
    SYN --> SIM[Disruption simulator]
    SYN --> GR[Entity graph]
    CTI --> GLOBE[3D Globe]
    CP --> GLOBE
    H --> ENG[Reallocation engine<br/>utility-positive]
    ENG --> DC[Decision Center]
    DC -- approve / reject --> AUDIT[(Action audit log)]
```

## Run it

```bash
# Backend — runs fully offline (Databricks / OpenRouter / Foundry all optional)
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# Frontend
cd frontend && npm install && npm run dev
```

Open [localhost:3000/synthesis](http://localhost:3000/synthesis) for the
watch-floor, [/globe](http://localhost:3000/globe) for the command globe,
[/network](http://localhost:3000/network) for the entity graph, and
[/operations](http://localhost:3000/operations) for the Decision Center.

Rebuild the dataset from raw sources:
`python3 databricks/build_crisis_hrp_funding.py`, then
`python3 foundry/datasets/build_ontology_datasets.py`.

## Intelligence API

All endpoints are deterministic and run without credentials.

| Method | Endpoint | Returns |
|---|---|---|
| `GET` | `/api/intel/summary` | Watch-floor rollup: totals, band counts, top threats, top chokepoint risks, most-overlooked |
| `GET` | `/api/intel/threats` | Composite Threat Index across all countries with the five-signal breakdown |
| `GET` | `/api/intel/chokepoints` | Live supply-chain risk per strait, with value-at-risk |
| `GET` | `/api/intel/scenario?close=hormuz,suez` | Trade-disruption cascade for a chokepoint closure |
| `GET` | `/api/intel/graph` | Fused entity node-link graph |
| `GET` | `/api/intel/brief?iso3=YEM` | Narrated (or templated) intelligence brief for one country |
| `GET` | `/api/intel/trajectory?iso3=YEM` | A country's Composite Threat Index across every reporting year |
| `GET` | `/api/intel/feed` | Synthesized intelligence event stream for the watch-floor ticker |
| `GET` | `/api/intel/maritime` | Static maritime layer (chokepoints, ports, lanes, conflicts) for the globe |

Verify the engines: `cd backend && python3 -m pytest -q` (30 tests — the
same invariants an AIP Logic port must reproduce).

## Data

ACAPS INFORM Severity (2022–2026 monthly), OCHA HPC humanitarian response
plans and funding flows, HDX HAPI, World Bank population, and Wikimedia
pageviews as a public-attention signal — merged into 866 crisis-year
snapshots linked to 332 plan-country allocations
([merge logic](docs/HRP_CRISIS_FUNDING_MERGE_PLAN.md)). The geospatial
intelligence layer (chokepoints, lanes, ports, commodities, conflicts) is
curated from public EIA / UNCTAD / Lloyd's-class reporting and encoded as
static reference so the platform runs fully offline.

## Deploying to Palantir AIP

The full packaging — ontology spec, PySpark transforms for lineage, Logic
function spec with a port-verification fixture, Agent Studio config, and the
OSDK swap for the frontend — lives in [`foundry/`](foundry/README.md). The
local app is a faithful mirror: same objects, same engine output, so a
Logic-function port can be verified number-for-number.

## Repo map

| Path | What |
|---|---|
| `backend/services/synthesizer.py` | **Multi-domain fusion engine** — CTI, chokepoint risk, disruption sim, entity graph |
| `backend/services/geo_intel.py` | Curated maritime + conflict reference layer |
| `backend/services/reallocation.py` | Deterministic, utility-positive funding-reallocation engine |
| `backend/services/ontology.py` | Local ontology store (mirrors the Foundry ontology) |
| `backend/routers/intel.py` | The intelligence API |
| `frontend/` | Next.js 16: globe, Synthesis watch-floor, Network graph, Decision Center |
| `databricks/` | Source data + merge pipeline + original notebooks |
| `foundry/` | **Palantir AIP packaging** — ontology, transforms, Logic, agent |

---

> The hackathon version made one funding gap visible.
> This version fuses the domains that gap lives inside — and makes acting on
> it a decision someone can sign.
