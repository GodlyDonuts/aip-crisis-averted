# Demo script — the intelligence platform (5 minutes, click-driven)

A tight, voice-free walkthrough that tells the fusion story end to end. Built
for a live screen-share with a technical interviewer. Every number on screen
is computed by deterministic code — say that out loud; it's the point.

**Setup:** backend on `:8000`, frontend on `:3000`. Open
[localhost:3000](http://localhost:3000).

---

## 0. The one-sentence thesis (15s)

> "Every intelligence feed sees its own slice of the world. A funding feed
> sees Yemen as a humanitarian crisis. A maritime feed sees Bab-el-Mandeb as a
> shipping chokepoint. **Neither sees that they are the same place.** This
> platform fuses the domains and ranks what the fusion reveals."

Click **Enter the Globe**.

---

## 1. The globe — one map, every domain (75s)

The globe loads in **Severity** mode, Jan 2024. Then layer the story up:

- Point out the **raised, colored countries** — ACAPS crisis severity as 3D
  topography.
- Point out the **maritime layer** (left toggle): animated trade lanes by
  commodity, chokepoint bars rising off the sea, ports. The **Trade Artery
  Risk** panel (right) is live — *"Bab-el-Mandeb is at 99, CRITICAL, because
  Yemen's war is on its shoreline. No maritime feed knows that; ours does
  because it's fused to the crisis ontology."*
- Toggle the **Conflict Layer** — crimson markers at active-conflict
  epicenters.
- Click **Threat Index** in the mode bar. *"Now the globe is painted by the
  Composite Threat Index — one fused score. Watch the Sahel and Sudan glow."*
- Hit **play** on the timeline (bottom) at 2×. *"Same data, 2022 to 2026,
  month by month — the world evolving."* Watch the event callouts pass
  (Ukraine invasion, Gaza war, the Red Sea campaign). Pause it.
- *(Optional)* Click **Predictive Risks** — runs fully offline, deriving the
  forecast from the fused threat index (no credentials needed).

---

## 2. Synthesis watch-floor — the fusion, ranked (90s)

Top nav → **Synthesis**.

- The **live intel ticker** scrolls synthesized events across all domains, and
  the **Global Situation** top-line gives the duty-analyst read of the whole
  picture in one synthesized paragraph.
- The **Composite Threat Board**: *"One score from five orthogonal signals —
  severity, funding deficit, attention deficit, conflict, maritime exposure.
  The little bars are each country's fusion fingerprint."*
- Click **Yemen** → the brief panel: the five-axis **radar**, the metrics, and
  the synthesized assessment. *"Yemen is #1 because it's the only country that
  lights up all five axes — including maritime. That's the fusion working."*
- Right rail → **Severe · Under-Watched**: *"This is the project's founding
  claim, made operational. Chad, South Sudan, CAR — severe but sitting at the
  bottom of the global attention distribution. These are the crises funding
  misses."*

---

## 3. The trade-disruption simulator — what-if (75s)

Scroll to **Trade Disruption Simulator**.

- Hit the **Two-Front Oil Shock** preset (or click **Bab-el-Mandeb**, **Strait
  of Hormuz**, and **Turkish Straits (Bosphorus)** by hand).
- *"Global Impact jumps to 90, CRITICAL. $2T a year of cargo at risk. Hormuz
  strands — there's no seaborne bypass. And here's the punchline:"* point to
  **Humanitarian Cascade** — *"closing the Bosphorus severs the Black Sea grain
  corridor, and the engine joins straight back to the crisis ontology to tell
  me Sudan, Yemen, and Afghanistan lose food access. Maritime disruption
  cascading into humanitarian collapse, in one number."*

---

## 4. The network — the fused ontology as a graph (45s)

Top nav → **Network**.

- *"This is the same object model the engine reasons over — countries, crises,
  response plans, conflicts, chokepoints, trade lanes, commodities — as one
  linked graph."*
- Click **Yemen** → trace its links: its crises, its conflict, **Bab-el-Mandeb**.
- Click a **response plan** node → *"trace it to the crises it funds. This is
  Gotham-style entity resolution."*

---

## 5. The decision loop — propose, never approve (45s)

Top nav → **Operations**.

- *"The synthesizer ranks the world; the reallocation engine acts inside the
  humanitarian domain. Every proposal must strictly increase a
  severity-weighted equity score — it can't make things worse."*
- **Approve** one proposal with a note. *"Immutable, audited. The agent can
  propose all day; only a human approves. That boundary is the whole point of
  governed AI."*

---

## 6. Close — why it's Palantir-shaped (30s)

> "Three things matter here. **One: it's an ontology, not tables** — typed
> objects with links, mirrored 1:1 between the local backend and the Foundry
> spec in `foundry/`. **Two: the engine decides, the LLM only narrates** —
> every score is deterministic and reproducible, which is what makes a human
> comfortable signing off. **Three: it fuses domains** — the strategic risk
> isn't in any one feed; it's in the join. That's the platform thesis, and
> it's portable to AIP Logic functions number-for-number — there's a test that
> proves it."

---

### Backup one-liners if asked

- **"Is the data real?"** — ACAPS INFORM Severity, OCHA HPC funding flows, HDX,
  World Bank, Wikimedia pageviews; 866 crisis-year snapshots. The maritime
  layer is curated public reference (EIA / UNCTAD / Lloyd's-class).
- **"Does it need credentials?"** — No. It runs fully offline; Databricks,
  OpenRouter, and Foundry are all optional enhancement layers.
- **"How do I know the numbers are right?"** — `cd backend && python3
  test_synthesizer.py` — 10 tests pin the fusion math, including that the
  published CTI equals the blend of the displayed signals exactly.
