# Deploying Crisis Topography to Palantir AIP

This directory is the Foundry/AIP packaging of the project. Everything the
local app does — the ontology, the reallocation engine, the human-in-the-loop
decision flow — is specified here so it can be stood up on an AIP enrollment
and verified against the locally running mirror.

| Piece | Local mirror | Foundry equivalent |
|---|---|---|
| Object model | `backend/services/ontology.py` | [`ontology/ontology.yml`](ontology/ontology.yml) via Ontology Manager |
| Data pipeline | `databricks/build_crisis_hrp_funding.py` + [`datasets/build_ontology_datasets.py`](datasets/build_ontology_datasets.py) | [`transforms/ontology_datasets.py`](transforms/ontology_datasets.py) in Code Repositories |
| Decision engine | `backend/services/reallocation.py` | [`functions/proposeReallocations.ts`](functions/proposeReallocations.ts) (TypeScript Function) + AIP Logic narration per [`aip/logic_functions.md`](aip/logic_functions.md) |
| Fusion synthesizer | `backend/services/synthesizer.py` + `geo_intel.py` | AIP Logic functions per [`aip/synthesizer_functions.md`](aip/synthesizer_functions.md) (Composite Threat Index, chokepoint risk, disruption cascade, entity graph) + `assess-threats` action |
| Agent | ElevenLabs Pablo + FastAPI RAG | Agent Studio per [`aip/agent.md`](aip/agent.md) |
| Approve/reject | `/api/reallocation/.../decision` + JSON audit log | `decide-reallocation` ontology Action + Foundry action log |
| Frontend data | FastAPI fetch (`frontend/src/lib/api.ts`) | OSDK TypeScript client (same components) |

## Step-by-step

### 0. Enrollment
Sign up for the free developer tier at [build.palantir.com](https://build.palantir.com/)
(or use the enrollment provided by your Palantir contact — ask them; sponsored
enrollments have fewer model/feature limits than the public dev tier).

### 1. Data
Two options:
- **Fast:** run `python3 datasets/build_ontology_datasets.py` locally and
  upload the three CSVs in `datasets/out/` as Foundry datasets.
- **Lineage-complete (recommended for the demo):** upload
  `databricks/data/crisis_hrp_funding.csv` as a raw dataset, create a Python
  transforms Code Repository, and add `transforms/ontology_datasets.py`
  (adjust the namespace paths). Build the pipeline — Foundry now shows full
  lineage from raw CSV → ontology backing datasets.

### 2. Ontology
In **Ontology Manager**, create the object types, links, and actions exactly
as specified in [`ontology/ontology.yml`](ontology/ontology.yml):
- `Crisis` ← `crisis_snapshots` (primary key `crisis_key`)
- `ResponsePlanAllocation` ← `plan_allocations` (primary key `plan_key`)
- `crisis-covered-by-plan` many-to-many link ← `crisis_plan_links`
- `ReallocationProposal` — action-backed, starts empty; carries the
  decision-provenance receipt fields (content/thresholds/dataset hashes)
- `DecisionLedgerEntry` — append-only, hash-chained audit ledger
  (`entry_hash = sha256(prev_hash + canonical(entry))`)
- Actions `propose-reallocations` and `decide-reallocation` (the latter
  human-only, with maker-checker submission criteria — separation of duties,
  role authority, and dual control above $50M — writing the receipt and a
  ledger entry on approval)

### 3. Logic function
The engine is already written as a Foundry TypeScript Function:
[`functions/proposeReallocations.ts`](functions/proposeReallocations.ts) —
drop it into a "TypeScript Functions" Code Repository with the ontology
imported, and adjust property accessors to your generated API names.
Wrap it in AIP Logic only for step 7 of
[`aip/logic_functions.md`](aip/logic_functions.md) (LLM rationale narration,
constrained to the function's numbers). Sanity check: for the bundled dataset, year 2024 must yield
**8 proposals** with equity **0.7616 → 0.8056**; matching the local engine's
output proves the port is faithful. The fixture is executable —
`python3 backend/test_reallocation_engine.py` also asserts determinism,
utility-positivity for every year, and the transfer bounds.

### 4. Agent
Create the Agent Studio agent per [`aip/agent.md`](aip/agent.md): system
prompt, the two object-query tools, the Logic function tool, and the
`decide-reallocation` action tool **with user confirmation required**.

### 5. Frontend via OSDK
- In **Developer Console**, register an app, grant it the three object types
  and both actions, and generate the **TypeScript OSDK**.
- The frontend's data layer is isolated in `frontend/src/lib/api.ts`; the
  Decision Center components consume the `ReallocationProposal` shape defined
  there. The OSDK replacement for the four reallocation functions is already
  written: [`osdk/reallocation-client.ts`](osdk/reallocation-client.ts) —
  move it to `frontend/src/lib/foundry.ts` once the SDK is generated and
  follow the setup comment at the top. Component code is unchanged.

### 6. Demo
Run the 4-step script at the bottom of [`aip/agent.md`](aip/agent.md):
question → grounded answer → generated proposals → human-approved action,
then show the action log and the pipeline lineage graph. That sequence
exercises ontology, pipeline, Logic, Agent, and Actions — the full AIP stack.

## Why the local mirror exists

The repo runs the entire decision loop without any Foundry credentials
(`backend/services/{ontology,reallocation}.py` + the `/operations` page).
That keeps the demo resilient, makes the Logic-function port testable
(same inputs → same proposals), and means reviewers can run the project
in two terminals with zero setup.
