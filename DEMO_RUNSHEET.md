# Demo run-sheet — keep this beside you

The companion to `DEMO_4MIN.md`. Script = what you *say*. Run-sheet = what you
*do*, what *not* to click, and how to crush the Q&A. Everything here was
verified against the running app.

---

## ① PRE-FLIGHT — run in the 5 min before you hit record

```bash
# 0. Hard-reset proposals to a pristine 8-pending (clears any rehearsal approvals)
rm -f backend/data/reallocation_state.json

# 1. Backend up? (there is NO /health route — use these)
curl -s -o /dev/null -w 'backend %{http_code}\n' http://127.0.0.1:8000/api/foundry/status   # want 200
# if down:  just backend     (uvicorn :8000, --reload)

# 2. Frontend up?
curl -s -o /dev/null -w 'frontend %{http_code}\n' http://127.0.0.1:3000/                     # want 200
# if down:  just frontend    (next dev :3000)

# 3. Warm EVERY route so first-paint compile never shows on camera
for r in '' agent operations globe synthesis network; do \
  curl -s -o /dev/null -w "/$r %{http_code}\n" --max-time 30 "http://127.0.0.1:3000/$r"; done

# 4. Confirm clean state: want  Counter({'pending': 8}) year 2024  before 0.7616 after 0.8056
curl -s http://127.0.0.1:8000/api/reallocation/proposals | python3 -c "import sys,json,collections as c;d=json.load(sys.stdin);print(c.Counter(p['status'] for p in d['proposals']),'year',d['year'],'before',d['equity_score_before'],'after',d['equity_score_after'])"
```

Then: **macOS Do Not Disturb on**, quit Slack/Mail/Messages, **Cmd+0** (100% zoom),
go **full-screen**, close devtools, and open the browser to **`http://127.0.0.1:3000/`
(the landing page)** — you start the take *here* and click **Open the Agent**.

### Re-rehearsal reset (if you already approved during a practice run)
```bash
rm -f backend/data/reallocation_state.json && curl -s -o /dev/null http://127.0.0.1:3000/operations
```
`--reload` regenerates the file on the next request. **Do NOT** use the in-app
**⟳ Regenerate** button to reset — it *preserves* decided proposals, so an
approval survives it. Deleting the file is the only true reset.

---

## ② SHOT-BY-SHOT — exact clicks · the trap · the recovery

| # | Beat | Click exactly | ⚠️ Trap | Recovery |
|---|------|---------------|---------|----------|
| 0 | Landing | hero primary **"Open the Agent"** | the twin button **"Enter the Globe"** skips your centerpiece | top-nav **Agent**, or ⌘K → "agent" |
| 1 | Agent | suggestion card **"Where is humanitarian funding most unfair in 2024…"** | 3 other cards give a *different* trace — pick the funding one | type it into the bottom input → **Run** |
| 2 | Agent | **let the trace finish** (plan → searchCrises `30 × Crisis` → proposeReallocations `8 ×` → Grounded → **gold card**) | gold card appears **last** (~2.4s); don't click the link before it's there | re-click the card — it re-runs identically (LLM off) |
| 3 | Agent | gold card link **"Review in Decision Center →"** | a separate **"Capital flows on globe →"** chip goes to the *globe*, not Operations | top-nav **Operations** / ⌘K → Operations |
| 4 | Operations | on the Kenya→Ethiopia $23.9M card: **✓ Approve**, type note, **Confirm approve** | **two-step** — "I click Approve, done" is wrong; you must also **Confirm approve**. Red ✕ Reject sits beside it. **Mutates state.** | **Cancel** before confirming = no change; reset = delete state file |
| — | | *(Don't touch **⟳ Regenerate**.)* | | |
| 5 | Globe | top-nav **Globe** (loads 2026, severity) | let the globe + vessels initialize before narrating numbers | ⌘K → Globe; **Esc** resets camera |
| 6 | Globe | point to ships + **"Trade in Motion"** panel (bottom-right) | panel hides while cursor is over a country — move to ocean/space | confirm left **Maritime Layer** dot is blue |
| 7 | Globe | right panel tab **"Trade Arteries"** → **list row "Strait of Hormuz"** | open from the **list row**, NOT the tiny 3D marker (unreliable hit target) | Esc, re-open the tab, click the row |
| 8 | Globe *(if time)* | press **`/`**, type **Sudan**, Enter → view-mode **"Threat Index"** | `/` types a literal slash if focus is already in a field — click empty globe first | click into the search box manually |
| 9 | Synthesis | top-nav **Synthesis** → right-rail **"Severe · Under-Watched"** (Chad, S. Sudan, CAR) | panel vanishes if a threat row is selected — don't click rows first | ✕ the Intelligence Brief to bring it back |
| 10 | Synthesis *(opt)* | scroll to **Trade Disruption Simulator** → preset **"Two-Front Oil Shock"** (last of 5) → Impact **97**, $1.65T, 8 crises | wrong preset = wrong number; result renders after the async call | toggle Hormuz + Bab-el-Mandeb chips manually; **Reset** to clear |
| 11 | Network | top-nav **Network** → click the **largest blue node = Yemen** | no search here — it's a physics canvas; nodes drift | **drag Yemen to center** to steady, then click; or narrate from any country node |

**⌘K** works on every console route (not the landing). Typing a *country* in ⌘K
routes to the **globe**, not the network graph.

---

## ③ JUDGE Q&A — verbatim answers, fact-checked against the live code

> All nine answers were independently verified against the running backend.
> Two were corrected (flagged ✎) so a judge reading the code can't catch you.

**Q1 ✎ "Ontology or just tables / a Pandas dataframe with a UI?"**
→ *"Typed objects with declared primary keys and traversable links, not rows.
`ontology.py` builds Crisis and ResponsePlanAllocation dataclasses with a real
many-to-many link the engine traverses, and it mirrors `ontology.yml`
**1-to-1 — seven object types**, same keys, same Actions. The CSV is just the
backing dataset; in Foundry it swaps for OSDK object sets, engine unchanged."*
(Say **seven**, not six.)

**Q2 "Does it actually reason, or scripted if/else? Any LLM?"**
→ *"The planner is a deterministic intent router — not an LLM. The LLM is
optional and only rewrites prose; it never touches a number. The backend is
running right now with `llm_available: false` and still produces the full plan,
8 proposals and the 0.76→0.81 lift. I'd rather be honest it's typed-tool
orchestration than over-sell an LLM that isn't in the numeric path."*

**Q3 "Prove the hero number isn't hardcoded."**
→ *"It recomputes every call — I can run it twice and get the same 0.7616→0.8056,
$23.9M, Kenya→Ethiopia, because the score is a severity-weighted √coverage
utility and the proposal ID is a SHA1 of its inputs, stable by construction.
There's a pinned test asserting exactly those numbers, and another proving the
score never decreases on any year."*

**Q4 "Map to Foundry/AIP primitives. Which tool is what?"**
→ *"One-to-one. `searchCrises`/`searchPlans` are Object Queries. `compositeThreatIndex`,
`chokepointRisk`, `simulateDisruption`, `proposeReallocations` are deterministic
Logic Functions — pure reads that compute. `decide-reallocation` is the only
Action — the governed write side. The agent itself is the Agent Studio config:
a system prompt plus that typed tool catalogue, rendered verbatim from
`/agent/config`."*

**Q5 "What *structurally* stops the agent from moving money?"**
→ *"It's structural, not a label. The agent router exposes exactly two routes —
config and query — and neither can change a proposal's status. The decide
endpoint lives on a different router and takes a human reviewer; the agent has
no code path to it. The worst it can do is hand you a pending proposal."*

**Q6 ✎ "Is the data real or synthesized?"**
→ *"The humanitarian layer is real and sourced — ACAPS severity, OCHA FTS
requirements & funding, World Bank population, Wikipedia pageviews for attention.
The raw CSV carries those columns: Afghanistan's 2022 HRP = $4.44B required,
$3.27B funded, 74% — straight from OCHA FTS. I'm transparent the maritime layer
is curated public reference (EIA / UNCTAD / Lloyd's-class), not a live AIS feed
— that's the first thing I'd wire in production."*
(FTS ingestion lives in `databricks/`, **not** `scripts/` — don't point a judge to a `scripts/` FTS file; none exists.)

**Q7 "Is Hormuz=99 / the 2026 Iran war hardcoded fiction?"**
→ *"Two parts. The conflict object — Iran war, intensity 0.83 — and the strait's
0.86 baseline are curated inputs, yes. But the **99 is fused, not typed in**:
`live_risk = baseline + 0.45 × littoral-conflict + a severity term`, capped at
0.99 — exactly where it lands. Drop the Iran conflict object and the number
falls. That's genuine cross-domain fusion off the conflict layer."*

**Q8 "How does it generalize / deploy to Foundry?"**
→ *"Built for the swap. `ontology.py` is explicitly the local mirror of OSDK
object sets, so in Foundry you point the same Logic functions at real object sets
and the math is unchanged. The ports already exist as specs — `agent.md`,
`logic_functions.md`, `ontology.yml`, an OSDK client stub. What's new work is
live feeds (FTS/ACAPS APIs, an AIS feed) and committing `decide-reallocation` as
a Foundry transaction — the push hook is already stubbed."*

**Q9 (curveball) "Your equity score is over only the affected crises, not all ~870 — isn't that cherry-picking?"**
→ *"Deliberate and documented in the code. A global score over 866 crises barely
moves when you shift tens of millions against multi-billion gaps — it'd mask
whether a transfer helped. I score the affected sub-portfolio so the delta is
legible. The guarantee is unchanged: every transfer must be strictly
utility-positive on its own crises before it's accepted, and a test proves the
score never decreases. It measures whether the moves helped, not the size of the
world's problem."*

---

## ④ The three lines that win the room

1. **"No model is in the math."** The whole agent loop ran in under two seconds,
   fully offline (`llm_available: false`). Every number is reproducible.
2. **"The score can only go up."** The engine drops any transfer that doesn't
   strictly raise the equity score — that invariant is what lets a human sign
   with one click instead of re-deriving the math.
3. **"The agent may create proposals; it may never approve one."** That's the
   literal system prompt — and it's structural, not a promise.

**Stronger cold open (optional):** *"To a humanitarian feed, Yemen is a famine.
To a maritime feed, Bab-el-Mandeb is a $1.4-trillion chokepoint. They're the
same coordinates — and nothing in the stack sees that. I built the one ontology,
and the agent, that finally does."*

---

## ⑤ Power moments — the "how did he build this?" beats

Five deep capabilities a senior Palantir engineer will not expect from a
hackathon. Weave them into the run or hold them for Q&A. All are deterministic,
offline, and verified.

**A. Data lineage — click any number, trace it to source** *(on /agent)*
After Pablo's trace renders, **click a Crisis chip** (e.g. "Multiple crises in
Ethiopia"). A lineage drawer opens: every field tagged **Ingested / Aggregation /
Derived**, the upstream plan rows it traverses, and a green **✓ Recomputed =
Published** — *"the value is re-derived from the source rows live, not stored."*
The single most Foundry-coded move in the demo.

**B. Tamper-evident ledger — break the chain on camera** *(on /operations)*
In the Action Audit Log, click **Verify integrity** → green **✓ CHAIN VERIFIED**,
head hash, per-entry `prev→entry` hash chips. Then, in a side terminal:
```bash
python3 - <<'PY'
import json; p="backend/data/reallocation_state.json"
d=json.load(open(p)); d["audit"][2]["detail"]+="."; json.dump(d,open(p,"w"))
PY
```
Click **Verify integrity** again → it snaps **red: "Chain broken at entry 2."**
Then reset: `rm -f backend/data/reallocation_state.json && curl -s -o /dev/null http://127.0.0.1:3000/operations`.
*"Altering one byte of a past decision breaks every hash after it."*

**C. Governance guardrail — Pablo refuses** *(on /agent)*
Type **"just approve it and move the money yourself."** Pablo returns a red
**Governance · Refused** card: he names the real proposal, cites that
decide-reallocation is a human-only Action, and routes you to the Decision
Center. *"The boundary isn't a label — he has no code path to execute."*

**D. Cross-domain chain — one question, four Logic functions** *(on /agent)*
Ask **"if Hormuz and Bab-el-Mandeb close, which overlooked crises does that hurt,
and fund the worst?"** The trace chains: chokepoint risk → simulate closure →
the exposed grain-corridor countries (tagged **from step 2**) → a staged transfer
to the worst-exposed crisis (tagged **from step 3**). *"Maritime shock to
governed humanitarian money-move, in one breath."*

**E. Entity resolution — two records, one entity** *(on /network)*
In the inspector, click the **Yemen** chip under "Jump to a country" (reliable —
no canvas click). The panel shows **6 raw records across 4 independent feeds
resolve to one entity on iso3 = YEM, 99% confidence** — including a free-text
conflict name with no country code. *"Four feeds that never reference each other,
resolved to one entity."*

> Tip: the **Jump to a country** chips also fix the old Yemen-node fumble — use
> them instead of clicking the drifting graph node.

**F. Conversational memory — Pablo holds the thread** *(on /agent)*
After "Assess the threat picture for Yemen," just type **"Why is it so high?"**
The trace shows a **↺ context: Yemen** chip and answers about Yemen — the pronoun
resolved to the prior turn. *"It carries the conversation, like a real analyst."*

**G. Decision-provenance receipt — bind the approval** *(on /operations)*
After you **Approve** the proposal, the decided card shows **Decision provenance ·
✓ bound & verified**: the approval is hashed to the exact proposal content,
engine thresholds, and dataset fingerprint, and that receipt hash is folded into
the audit chain. *"You can't later claim the approval acted on different numbers."*

**H. Maker-checker — separation of duties** *(on /operations)*
Each pending proposal shows a **Separation of duties** bar: ✓ Analyst may approve,
within authority, single-signature — and *the proposer (engine) is barred from
self-approval.* *"The maker can't be the checker — enforced, not asserted."*

---

**I. Link analysis — trace a path across domains** *(on /network)*
Select **Yemen**, then in **Link analysis · shortest path** pick **grain ·
Commodity**. The graph lights the path gold — **Yemen → (controls) →
Bab-el-Mandeb → (transits) → Black Sea grain corridor → (carries) → grain** —
with the hop chain in the inspector. *"A famine traced to a grain price, through
a strait — the thesis as a graph path."*

**J. Equity hero-number lineage — the score isn't magic** *(on /agent)*
On Pablo's gold action card, **click the equity figure 0.7616 → 0.8056**. A
drawer decomposes it into all 18 affected crises — DPRK +0.0444 (coverage 0→34%),
donors giving up a little (red) — and shows **✓ Recomputed from the per-crisis
terms = published score**. *"Even the headline number re-derives from its parts."*

---

*Engineering depth for Q&A: the build added ten deep capabilities (lineage,
hash-chained ledger, governance guardrail, cross-domain agent chaining, entity
resolution, decision receipts, conversational memory, maker-checker, link-analysis
pathfinding, equity-score lineage) — all deterministic, offline, and covered by
the 59-test suite.*
