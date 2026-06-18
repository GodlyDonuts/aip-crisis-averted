# Deployment status — saicharanramineni.usw-22.palantirfoundry.com

Last updated: 2026-06-12. Datasets deployed via `upload_datasets.py`
(token in gitignored `.env.foundry`, expires 2026-06-20).

## Live on the enrollment ✅

Folder: `YearAtPalantir / Crisis Topography`
(`ri.compass.main.folder.20ab1a30-a895-48e5-b1ed-a49aa0f1b47a`)

| Dataset | RID | Contents |
|---|---|---|
| `raw_crisis_hrp_funding` | `ri.foundry.main.dataset.80cb7f3f-db05-4568-8fd2-f4752c2da4a3` | full merge table (2.3 MB) |
| `crisis_snapshots` | `ri.foundry.main.dataset.b93038ff-34ff-4e34-b7fd-c87c8d6f49e4` | 866 Crisis objects |
| `plan_allocations` | `ri.foundry.main.dataset.4576f608-d323-4a40-ad15-3c76fd3433be` | 332 ResponsePlanAllocation objects |
| `crisis_plan_links` | `ri.foundry.main.dataset.fd08078b-f7c2-45f0-93bd-e93cccaafe22` | 811 link rows |

All four verified on branch `master` with committed transactions.

Target ontology: **saicharanramineni Ontology**
(`ri.ontology.main.ontology.fe16e535-a6d5-46d7-9168-1d218e5cc733`)

## Remaining (UI-only on the free tier — APIs return 404 for these writes)

1. **Apply schema** — open each dataset link above → "Apply schema"
   (column types are inferred; reference list in `apply_schemas.py`).
2. **Ontology Manager** — create per [`../ontology/ontology.yml`](../ontology/ontology.yml):
   `Crisis` ← crisis_snapshots (pk `crisis_key`, title `crisis_name`),
   `ResponsePlanAllocation` ← plan_allocations (pk `plan_key`),
   many-to-many link ← crisis_plan_links, then the `ReallocationProposal`
   action-backed type and the two actions.
3. **Code Repository** (TypeScript Functions) — add
   [`../functions/proposeReallocations.ts`](../functions/proposeReallocations.ts).
   Port check: 2024 ⇒ 8 candidates, equity 0.7616 → 0.8056, top KEN→ETH $23.9M.
4. **Agent Studio** — per [`../aip/agent.md`](../aip/agent.md);
   `decide-reallocation` action tool must require user confirmation.
5. (Optional) **Developer Console** — register the OSDK app and swap the
   frontend data layer per [`../osdk/reallocation-client.ts`](../osdk/reallocation-client.ts).

## API findings on this tier (for reference)

- ✅ filesystem spaces/folders/children, folder create, dataset create,
  file upload (v2), dataset/branch/file reads, ontology + object type reads
- ❌ project create requires an owner-like role grant for a principal the
  token can't resolve (`users/me` not permitted) — folder-in-existing-project
  is the path
- ❌ schema writes (`/v2/datasets/{rid}/schema`, legacy `/metadata/schemas/...`)
  and object-type creation (`/v2/ontologies/{rid}/objectTypes`) → 404

## Live decision ledger ✅ (added after initial deployment)

| Dataset | RID |
|---|---|
| `decision_log` | `ri.foundry.main.dataset.ee2f7065-533b-4b8e-8b52-f91d2ec512cc` |

Every approve/reject in the Decision Center commits the full ledger to this
dataset as a SNAPSHOT transaction (backend/services/foundry_sync.py — async,
fails soft). Round-trip verified: ledger uploaded on decision, read back via
`GET /v2/datasets/{rid}/files/decision_log.csv/content`. The console chrome
shows the live link ("Foundry: Live · USW-22") via /api/foundry/status.
