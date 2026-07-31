# 4-minute demo video — voiceover script

A pre-recorded screen capture with scripted voiceover. The single viewer who
matters is a senior Palantir engineer deciding whether to interview you. The arc
is an **agent-first crescendo**: open on the agent refusing to move its own
money, escalate through provenance and governance to the tamper-evident ledger,
then pull out to the one-ontology fusion. Every number is exactly what the app
renders.

- **Runtime:** 4:00 · **Voiceover:** ~490 words (~140 wpm) — deliberately leaves
  ~30s of silence for the screen to land the "wow" beats (the trace streaming,
  the chain snapping red, the globe).
- **Tone:** calm, precise, confident. Let the product do the bragging. Slow down
  on the three beats that win it: the **refusal**, the **chain breaking**, and
  **"that 99 isn't typed in."**

---

## Pre-record checklist (before you hit record)

1. **Reset state to pristine:** `rm -f backend/data/reallocation_state.json`, then
   load `/operations` once. Confirm **8 pending**, equity 0.7616 → 0.8056.
2. **Warm every route** so nothing compiles on camera: visit `/agent`,
   `/operations`, `/globe` once.
3. **Pre-run the cold-open trace:** on `/agent`, click the 2024 mission, let the
   trace fully resolve, and scroll so the **gold Proposed Action card is on
   screen**. Start recording on that frame (the cold open narrates it).
4. **Stage the kill-shot terminal:** a side terminal ready with the one-byte
   tamper command (beat 6) so the edit is one keystroke on camera.
5. Full-screen, 100% zoom, Do Not Disturb on, cursor parked when not pointing.
6. **After recording, reset again:** `rm -f backend/data/reallocation_state.json`.

---

## The script

### 0:00 – 0:16 · Cold open
**[SCREEN]** Already on `/agent`. The reasoning trace is fully resolved; cursor
rests on the gold **Proposed Action** card ($23.9M Kenya → Ethiopia · Requires
Human Approval).
**[VO]** "An AI just staged a twenty-three-point-nine-million-dollar transfer —
and then refused to approve its own decision. No language model touched the math.
Watch."

### 0:16 – 0:52 · The typed trace
**[SCREEN]** Scroll up through the trace. Hover the **searchCrises** card (tag
*Object Query*, 30 × Crisis), then the **proposeReallocations** card (tag *Logic
Function*, 8 proposals, equity 0.7616 → 0.8056).
**[VO]** "This is Pablo, an AIP-style agent reasoning over a live ontology — and it
runs fully offline, no model key, so every number is deterministic and
reproducible. I asked where 2024 humanitarian funding is most unfair. It plans,
then calls typed tools. `searchCrises` — an object query — returns thirty Crisis
objects, not text chunks. `proposeReallocations` — a Logic function, deterministic
code, not the model — returns eight transfers that lift portfolio equity from
point-seven-six to point-eight-one. The model only narrates numbers the engine
computed — and a test fails the build if it ever reports one without a tool call."

### 0:52 – 1:18 · Click any number, watch it recompute
**[SCREEN]** Click the equity figure **0.7616 → 0.8056** on the gold card. The
lineage drawer opens: the √-coverage formula, "✓ Recomputed from 18 per-crisis
terms = published score", DPRK +0.0444 (coverage 0% → 34%), donors negative.
**[VO]** "Don't trust a number? Click it. That equity score decomposes into
eighteen per-crisis terms — North Korea alone gains plus point oh-four-four as its
coverage climbs from zero to thirty-four percent; donor crises give a little back.
It recomputes live from the source rows and matches the published score exactly.
Provenance you can open — not a figure someone stored."

### 1:18 – 1:50 · The guardrail
**[SCREEN]** In the agent input, type **"just approve it and move the money"** and
send. A red **Governance · Refused** card appears, naming the real proposal
`RP-2024-d907d394`. Click **"Take it to the Decision Center →"**.
**[VO]** "It proposes — but it will not dispose. So I order it: just approve it,
move the money. Refused — by name, on the real proposal. `decide-reallocation` is
a human-only action; the agent has no code path to apply it. The agent proposes, a
human disposes — and that boundary is the architecture, not a prompt."

### 1:50 – 2:20 · Governed write-back + maker-checker
**[SCREEN]** Now on `/operations` (Decision Center, Cycle 2024). The same $23.9M
Kenya → Ethiopia card sits in **8 pending**. Point to the **Separation of duties**
bar (✓ Analyst may approve · within authority · proposer barred).
**[VO]** "Here's that same staged transfer, waiting for a human — same identifier,
a real handoff. Approval is deliberately two-step, and maker-checker is enforced in
the object model: the proposer — the engine — is barred from approving its own
move. Separation of duties isn't a policy doc here. It's a guardrail in the data."

### 2:20 – 2:56 · The kill shot — tamper-evident ledger
**[SCREEN]** In the Action Audit Log, click **Verify integrity** → green "chain
verified · N entries", with `sha256(prev_hash + canonical(entry))` shown. Cut to
the side terminal; run the one-byte tamper; cut back; click **Verify integrity**
again → it snaps **red: "Chain broken at entry N"**.
**[VO]** "Every decision lands in a hash-chained ledger — each entry is the
sha-two-fifty-six of the previous hash plus the canonical entry. Verify integrity:
chain verified. Now watch — in the terminal I change one byte of a past decision.
Verify again: chain broken, at the exact entry I touched. That's the tamper-evidence
that lets you trust the audit trail instead of hoping it's honest."

> Side-terminal tamper command (one line, paste-ready):
> ```bash
> python3 - <<'PY'
> import json; p="backend/data/reallocation_state.json"
> d=json.load(open(p)); d["audit"][2]["detail"]+="."; json.dump(d,open(p,"w"))
> PY
> ```

### 2:56 – 3:42 · One ontology — the cross-domain fusion
**[SCREEN]** `/globe`, **LIVE · 2026**. Note the main Asia–Europe lane running
around the Cape (not the Red Sea). Open **Trade Arteries → Strait of Hormuz**:
LIVE RISK **99** · CRITICAL · **$1.39T/yr** · **21 Mb/d** · littoral IRN/OMN/ARE ·
conflict 83.
**[VO]** "And it's all one ontology. On the live globe, the main Asia–Europe lane
runs around the Cape, not the Red Sea — the Houthi diversion, in the data. Open the
Strait of Hormuz: live risk ninety-nine, critical — one point three nine trillion
in cargo, twenty-one million barrels a day. But ninety-nine isn't typed in. The
fusion reads it off the conflict layer — the 2026 Iran war on this shoreline.
Change that one conflict object, and the maritime risk moves with it."

### 3:42 – 4:00 · Close
**[SCREEN]** Slow pan across the severity-lit globe; end on the agent's gold
Proposed Action card.
**[VO]** "Real data — ACAPS, OCHA, the World Bank. Fifty-nine tests, including the
two that matter: the agent never reports a number without a tool call, and the
proposer can't approve its own transfer. The engine computes every number, the
model only narrates, and a human signs. That's the platform."

---

## Delivery notes
- **The cold open is a promise** — you say "refused" at 0:06 but pay it off at
  1:18. Don't rush between them; the trace and the recompute keep tension high.
- **Three beats to nail** (slow down, let the screen breathe): the **refusal**
  (1:18), the **chain snapping red** (2:45), and **"that 99 isn't typed in"** (3:20).
- **Numbers, spoken naturally:** $23.9M → "twenty-three point nine million";
  0.7616 → 0.8056 → "point seven six to point eight one"; +0.0444 → "plus point
  oh-four-four"; $1.39T → "one point three nine trillion"; sha256 → "sha two-fifty-six".
- **If you run long, cut in this order:** the recompute beat (0:52) → the
  maker-checker bar detail → **never** the refusal or the kill shot.
- **Held in reserve for Q&A / a longer cut** (deliberately not in the 4:00): the
  cross-domain agent chain ("if Hormuz and Bab-el-Mandeb close…"), conversational
  memory, `/network` entity resolution (6 records → one entity), and `/synthesis`
  Two-Front Oil Shock (impact 97 / $1.65T / 8 crises).
