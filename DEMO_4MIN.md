# 4-minute demo script

A tight, click-driven walkthrough built to show **Palantir AIP at its core**:
an agent that reasons over a typed **ontology**, calls **Logic functions**,
and proposes a **governed Action** a human approves — wrapped around a globe
that fuses humanitarian, conflict, and maritime domains. Every number on
screen is computed by deterministic code; the LLM only narrates. Say that out
loud once — it's the whole point.

**Before you start:** backend on `:8000`, frontend on `:3000`. Open the app
to the landing page. Paths you'll touch: `/agent`, `/operations`, `/globe`,
`/synthesis`, `/network`.

---

## 0:00 – 0:20 · The thesis (20s)

> "Every intelligence feed sees its own slice of the world. A humanitarian
> feed sees Yemen as a crisis. A maritime feed sees Bab-el-Mandeb as a
> shipping chokepoint. **Neither sees they're the same place.** I built this
> on Palantir AIP: one ontology that fuses the domains, and an agent that
> reasons over it and acts — under human control."

Click **Open the Agent** (the hero's primary CTA — it lands directly on the
agent console).

---

## 0:20 – 1:30 · The AIP agent (70s) — *the centerpiece*

This is `/agent`: "Pablo, Crisis Funding Analyst." On the right is its
**Agent Studio configuration** — system prompt, and seven typed tools tagged
**Object Query / Logic Function / Action**.

Click the suggested mission **"Where is humanitarian funding most unfair in
2024, and what would you do?"** Narrate the trace as it streams in:

- **Reasoning.** *"It plans: query the crises, run the engine, surface a
  governed action."*
- **`searchCrises` — Object Query.** *"It doesn't retrieve text chunks. It
  queries typed **Crisis objects** — 30 severe and underfunded — and shows me
  the exact ones, with severity, coverage, and funding gap."*
- **`proposeReallocations` — Logic Function.** *"Then it runs a deterministic
  AIP Logic function — not the model — that finds eight utility-positive
  transfers and lifts the portfolio equity score from 0.76 to 0.81."*
- **Grounded Assessment.** *"Its answer is written from those numbers — tagged
  'engine-computed.' It never invents a figure."*
- **The governed Action.** Point to the gold card. *"Here's the AIP
  principle. It stages a **decide-reallocation** action — $23.9M from Kenya to
  Ethiopia — but look: **'requires human approval. Pablo cannot approve it.'**
  The agent analyzes and proposes all day; only a human moves money."*

Click **Review in Decision Center →**.

---

## 1:30 – 2:00 · The governed write-back (30s)

You're now on `/operations` — the same proposal the agent staged, waiting.

> "This is the Action's write side. Every proposed reallocation must strictly
> increase a severity-weighted equity score — by construction it can't make
> things worse, which is exactly what lets a human sign off."

**Approve** the proposal with a note. *"Immutable, audited, and — when the
enrollment is connected — committed straight to a Foundry dataset as a
transaction. That boundary, agent proposes / human approves, is the whole
point of governed AI."*

---

## 2:00 – 3:00 · The fused ontology, on the globe (60s)

Top nav → **Globe**. *"This is the ontology the agent was reasoning over —
rendered."*

- **Crisis topography.** *"Countries raised and colored by crisis severity —
  the Sahel and Sudan glow."*
- **Trade surveillance.** Point to the moving ships and **Trade in Motion**
  (bottom-right). *"Live maritime traffic, $5T+/yr by commodity. And it's
  current — the main Asia–Europe lane runs **around the Cape**, not the Red
  Sea: the Houthi diversion, in the data."*
- **Inspect a chokepoint.** Right panel → **Trade Arteries** → **Strait of
  Hormuz**. *"Every strait is a first-class object: live risk 99, $1.4T of
  cargo dependent, 21 Mb/d of oil, the Iran conflict on its shoreline, the
  lanes that need it — one click to simulate closing it. This is the live
  picture: the 2026 Iran war pushed Hormuz to a near-closure, and the fusion
  reads it straight off the conflict layer."*
- **Navigate.** Press `/`, type **Sudan**, Enter. Then the **Threat Index**
  view-mode — *"the same globe, painted by the fused Composite Threat Index."*

---

## 3:00 – 3:35 · Synthesis + network (35s)

Top nav → **Synthesis**. *"The watch-floor. One score — the same
`compositeThreatIndex` the agent called — from five orthogonal signals:
severity, funding deficit, attention deficit, conflict, maritime exposure."*
Point to **Severe · Under-Watched**: *"Chad, South Sudan, CAR — severe but at
the bottom of the world's attention. The crises funding misses."*

*(Optional)* Scroll to the **Trade Disruption Simulator** → **Two-Front Oil
Shock**: *"Close Hormuz and Bab-el-Mandeb — global impact 97, $1.65 trillion in
cargo at risk, and the Persian Gulf lanes strand with no reroute. And the
punchline: severing the grain corridor cascades into food insecurity across
eight active crises — Sudan, Yemen, Afghanistan and five more. Maritime
disruption becoming humanitarian collapse, in one number."*

Top nav → **Network**. Click **Yemen**. *"And the whole ontology as a graph —
Gotham-style entity resolution. Trace Yemen to its crises, its conflict, and
Bab-el-Mandeb."*

---

## 3:35 – 4:00 · Why it's Palantir-shaped (25s)

> "Three things. **It's an ontology, not tables** — typed objects with links,
> mirrored 1-to-1 to a Foundry spec. **The engine decides, the LLM only
> narrates** — every score is deterministic and reproducible, which is what
> lets a human sign off. And the AIP loop is the spine: the agent **reasons
> over objects, calls Logic functions, and proposes a governed Action** that
> only a human can apply. It ports to AIP Logic and Agent Studio number-for-
> number — and there's a test suite that proves it."

---

### Backup one-liners

- **"Is the data real?"** — ACAPS severity, OCHA funding flows, HDX, World
  Bank, Wikimedia attention; the maritime layer is curated public reference
  (EIA / UNCTAD / Lloyd's-class).
- **"Does it need credentials / does the agent use an LLM?"** — No. The agent
  runs fully offline: a deterministic planner routes the tools, the tools run
  against the local ontology mirror, and an LLM (if a key is set) only
  rewrites the prose. Databricks / OpenRouter / Foundry are optional layers.
- **"Prove the numbers."** — `cd backend && python3 -m pytest -q` → 39 tests,
  including that the agent never reports a number without a tool call and that
  it can propose but never execute the money-moving Action.
- **"Show me the AIP spec."** — `foundry/aip/agent.md` (the agent),
  `foundry/aip/logic_functions.md` (the Logic function), `foundry/ontology/
  ontology.yml` (the object types + Actions). The running app mirrors them.
- **⌘K** anywhere opens a command palette — jump to any module, country, or
  scenario. Good recovery if you lose your place.
