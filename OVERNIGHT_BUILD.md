# Overnight build — read me first

While you slept, Crisis Topography grew from a humanitarian-funding tool into
a **multi-domain geospatial intelligence platform**. The thesis you asked for —
lean into the "global surveillance" idea, a data-driven globe of *everything*,
with synthesizers for trade routes and cargo — is now real, and it's wired to
the project's existing Palantir/AIP story so it reads as one coherent system,
not a flashy bolt-on.

**The new core idea:** a funding feed sees Yemen as a humanitarian crisis; a
maritime feed sees Bab-el-Mandeb as a shipping chokepoint. *Neither sees they're
the same place.* The platform fuses the domains and ranks what the fusion
reveals. That's the most Palantir-shaped thing it could do.

## What's new

**A fusion engine** (`backend/services/synthesizer.py`, fully deterministic,
10 passing tests in `backend/test_synthesizer.py`):
- **Composite Threat Index** — one score per country from five orthogonal
  signals: severity, funding deficit, attention deficit, conflict, maritime
  exposure.
- **Chokepoint supply-chain risk** — every strait scored live by its littoral
  states' instability, with annual cargo value-at-risk.
- **Trade-disruption simulator** — close a strait, watch the cascade across
  lanes, oil, commodities, and the Black Sea grain corridor feeding active
  crises.
- **Entity graph**, **intel feed**, **threat trajectory** across years.

**Three new front-end surfaces** (all in the existing Palantir console theme):
- `/synthesis` — the **Synthesis Watch-Floor**: live intel ticker, composite
  threat board with signal fingerprints, per-country brief (radar + CTI
  trajectory sparkline + narrated assessment), the severe-but-under-watched
  finding, and the interactive trade-disruption simulator.
- `/network` — a **Gotham-style entity graph** (force-directed, dependency-free
  canvas) with a link-tracing inspector.
- The **globe** gained: a maritime layer (animated trade lanes, risk-colored
  chokepoint bars, ports), an armed-conflict layer, a **Composite Threat**
  view mode, a **2022–2026 timeline playback**, clickable markers, and
  deep-link focus from the Synthesis briefs.

**Palantir/AIP packaging** — the new domain is expressed as Foundry ontology
objects (`MaritimeChokepoint`, `ShippingLane`, `ArmedConflict`,
`ThreatAssessment`) with an AIP Logic spec (`foundry/aip/synthesizer_functions.md`)
so it ports number-for-number, and the voice agent (Pablo) can now drive it.

**All five modules tie into the fusion engine** — the globe, Synthesis,
Network, Operations, and now Analytics (a CTI signal-decomposition chart).
Cross-module deep-links connect them both ways (a Synthesis brief → the
focused globe; a globe chokepoint → the pre-loaded disruption simulator). The
timeline is anchored with real events (Ukraine, Sudan, Gaza, the Red Sea
campaign). Briefs carry a CTI-trajectory sparkline; the simulator has
one-click scenario presets.

**Verified & gated.** `cd backend && python3 -m pytest` → 23 tests pass
(deterministic engine + API contract). `cd frontend && npm run build` →
type-checks clean, all routes prerender. A GitHub Actions workflow gates the
engine tests on every push. Every page and interaction was screenshot- and
click-verified.

## Try it (90 seconds)

```bash
cd backend && uvicorn main:app --reload --port 8000     # runs fully offline
cd frontend && npm run dev
```

- [/synthesis](http://localhost:3000/synthesis) — click **Yemen**, then scroll
  to the **simulator** and close Bab-el-Mandeb + Hormuz + the Bosphorus.
- [/globe](http://localhost:3000/globe) — hit **Threat Index**, toggle the
  layers, press **play** on the timeline.
- [/network](http://localhost:3000/network) — click a node, trace its links.

**[`DEMO_INTELLIGENCE.md`](DEMO_INTELLIGENCE.md)** is a tight 5-minute,
click-driven script for the hiring-manager demo. The rewritten
[`README.md`](README.md) tells the full story; the git log
(`git log 7a07e5f..HEAD`) is 17 focused commits.

## What I deliberately kept

Everything that already worked — the deterministic reallocation engine, the
Decision Center with its audited human-in-the-loop actions, the ontology, the
Foundry mirror. The new engine *ranks the world*; the old engine still *acts*
inside the humanitarian domain. The governing principle held throughout: **the
engine picks every number, the LLM only narrates.**

Nothing requires credentials — Databricks, OpenRouter, and Foundry are all
optional enhancement layers, so the demo can't break on a missing key.
