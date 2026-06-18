# Crisis Topography — 3-Minute Demo Video Script

Target: Palantir AIP reviewers. One continuous screen recording, voice-over.
Before recording: start backend (`uvicorn main:app --port 8000` in `backend/`)
and frontend (`npm run dev` in `frontend/`), and delete
`backend/data/reallocation_state.json` so all proposals start PENDING.

Rule of the edit: every sentence pairs with something moving on screen.

---

### 0:00 – 0:20 · The problem (landing page)

**On screen:** `localhost:3000` — hero. Slow scroll as you speak.

> "In 2024, a refugee response plan in Kenya was funded at 119% of its
> requirements. Ethiopia — severity 4.3 out of 5 — had 28% of its needs met.
> Humanitarian funding follows attention, not need. We built the system that
> fixes that — and we built it the way Palantir builds: ontology first."

Click **Open the Decision Center**? No — click **Explore the Globe**.

### 0:20 – 1:00 · See the problem (globe)

**On screen:** `/globe`, Severity mode. Let the globe breathe for 2 seconds.
Drag to Africa. Hover Ethiopia (tooltip shows funding + people in need).

> "Every object here comes from a crisis ontology — 866 crisis snapshots,
> 332 response-plan allocations, linked many-to-many — built from ACAPS,
> OCHA, and World Bank data. Severity literally rises off the planet."

Click **Funding Gap** tab. Colors flip; red = critical gaps.

> "Flip to funding gaps and the mismatch is everywhere. But seeing the
> problem isn't the product. Watch this."

### 1:00 – 1:40 · See the answer (Capital Flows)

**On screen:** click **Capital Flows**. Camera auto-glides to East Africa /
Asia; blue dashed arcs start streaming; flows panel slides in on the right.

> "Our reallocation engine reads the ontology and proposes bounded transfers —
> from plans funded beyond their requirements, toward severe, underfunded
> crises. Twenty-four million dollars from Kenya's surplus to Ethiopia.
> Seventeen million from Iraq's regional plan to Iran's displacement crisis.
> Every number is deterministic. Every transfer must strictly increase a
> severity-weighted equity utility. The LLM narrates — it never picks the
> numbers."

Point at the panel: "8 transfers, every one pending — because money doesn't
move until a human says so."

Click **Decision Center →** in the flows panel.

### 1:40 – 2:35 · Decide (operations console)

**On screen:** `/operations`. Stat strip: $57.2M proposed, equity
0.762 → 0.806. Scroll one proposal into view.

> "This is the Decision Center — ontology actions with a human in the loop.
> The top proposal: Kenya's South Sudan Regional Refugee Response Plan,
> 119% funded, no linked crisis above severity 3.5 — reallocate $23.9M to
> Ethiopia at 28% coverage. Rationale, factors, and the gap it closes."

Click **Approve** → type a note: *"Verified against ACAPS severity data."*
→ **Confirm approve**. Card flips green; audit log records analyst + note;
stat strip ticks to 1 approved. Within a few seconds the blue strip atop the
audit log updates: **LEDGER → FOUNDRY · TXN …** Point at it, then at the
"FOUNDRY: LIVE · USW-22" pill in the command bar.

> "Approved — immutable, attributed, audited. And that decision just
> committed to Palantir Foundry as a transaction — the ledger's system of
> record is the platform itself."

(Optional 5-second cut: click **VIEW DATASET →** to show the decision_log
dataset on the enrollment with the approval row.)

Switch to the globe tab, click **Capital Flows** again — the Kenya→Ethiopia
arc is now **green**.

> "And the decision is live on the planet."

### 2:35 – 3:00 · The Palantir story (close)

**On screen:** quick cut to `/dashboard` (coverage-distribution chart:
critical crises stuck in the 0–10% bucket), then the `foundry/` folder in an
editor — `ontology.yml`, `transforms/`, `aip/agent.md`.

> "Everything you just saw is specified as a Foundry deployment: the ontology
> with object types, links, and actions; PySpark transforms for lineage; the
> engine as an AIP Logic function; the agent in Agent Studio — with approval
> locked to humans by submission criteria. The local app is a faithful
> mirror: same objects, same eight proposals, same equity delta — so the AIP
> port verifies number for number. The hackathon version made the funding gap
> visible. This makes closing it a decision someone can sign."

**End card:** Crisis Topography — an ontology-first decision system.
`github.com/GodlyDonuts/Hacklytics-GoldenByte`

---

## Recording tips

- 1440×900 browser window, hide bookmarks bar; the console chrome reads
  best at this density.
- The globe auto-glides on Capital Flows activation — don't fight it; start
  speaking as it moves.
- If a take goes wrong after approving, `rm backend/data/reallocation_state.json`
  resets every proposal to pending.
- Voice agent (Hold Space / Pablo) is a bonus beat if a take runs short:
  "Take me to Ethiopia" during the globe segment.
