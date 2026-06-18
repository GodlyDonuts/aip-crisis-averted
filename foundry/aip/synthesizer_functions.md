# AIP Logic functions: the multi-domain synthesizer

The fusion engine behind the Synthesis watch-floor, the globe's Threat Index
mode, and the trade-disruption simulator. The local reference implementation
is [`backend/services/synthesizer.py`](../../backend/services/synthesizer.py);
the maritime + conflict reference layer it joins is
[`backend/services/geo_intel.py`](../../backend/services/geo_intel.py). This
document specifies the same algorithms as AIP Logic functions so the platform
ports to a Foundry enrollment number-for-number.

**Same governing principle as the reallocation engine: the engine picks every
number, the LLM only narrates.** Every score below is deterministic given the
ontology state. The only model step is writing the country brief from the
already-computed signals.

Inputs are object sets, not raw tables: `Crisis`, `ResponsePlanAllocation`,
`MaritimeChokepoint`, `ShippingLane`, and `ArmedConflict` (filtered to `year`,
links traversed). See [`ontology.yml`](../ontology/ontology.yml).

---

## 1. `compositeThreatIndex(year) -> ThreatAssessment[]`

One assessment per country with at least one severity-bearing crisis. Five
orthogonal signals, each normalized to 0-1:

| Signal | Definition |
|---|---|
| `severity` | max crisis severity in the country / 5 |
| `funding_deficit` | severity-weighted mean of `(1 - coverage)` across the country's crises; overlooked crises count as fully unfunded |
| `attention_deficit` | `severity x (1 - attention_percentile)` — high when a severe country sits low in the global Wikipedia-attention distribution |
| `conflict` | intensity of the strongest `ArmedConflict` linked by `conflict-in-country`, else 0 |
| `maritime` | criticality of the most important `MaritimeChokepoint` the country borders, else 0 |

**Chokepoint criticality** (standing importance, pre-instability):
`0.45 x min(trade_share/0.30, 1) + 0.35 x min(oil_transit_mbd/21, 1) + 0.20 x baseline_risk`
(Malacca anchors the trade term at 1.0; Hormuz the oil term).

**Composite Threat Index** — fixed weights, summing to 1.0:

```
CTI = 0.26·severity + 0.20·funding_deficit + 0.16·attention_deficit
    + 0.22·conflict + 0.16·maritime
```

Weights are tuned so no single domain dominates — the platform's thesis is
that *fusion* ranks strategic exposure, not any one axis. Band thresholds:
`CRITICAL >= 0.70`, `SEVERE >= 0.55`, `ELEVATED >= 0.40`, else `GUARDED`.

Materialized by the **assess-threats** action as `ThreatAssessment` objects
(`assessment_key = "{iso3}-{year}"`, so re-runs upsert). LLM narration: pass
the five signals + factors and have the model write the one-line `headline` —
constrained to the provided numbers.

---

## 2. `chokepointRisk(year) -> ChokepointRiskRow[]`

Each `MaritimeChokepoint` scored *live* from the instability of its littoral
states:

```
live_risk = min(baseline_risk + 0.45·littoral_max_conflict + 0.06·littoral_max_severity, 0.99)
```

where the littoral terms are the max conflict intensity / crisis severity over
the chokepoint's `littoral_iso3`. **Value-at-risk** = sum of `annual_value_usd`
over the `ShippingLane` objects that transit it (via `lane-transits-chokepoint`).
This is the join that turns "Yemen is at war" into "Bab-el-Mandeb is CRITICAL,
$1.39T/yr at risk" — a fact no single feed holds.

---

## 3. `simulateDisruption(closedChokepoints: String[], year) -> DisruptionImpact`

A read-only Logic function (an AIP **Function**, not an Action — it mutates
nothing). Cascades a chokepoint closure:

1. **Affected lanes** = `ShippingLane`s transiting any closed chokepoint.
2. Each lane is **rerouted** (cost: `added_days`, cargo preserved) or
   **stranded** (no reroute) per the reroute table — e.g. Hormuz and the
   Bosphorus have no seaborne bypass; Suez / Bab-el-Mandeb reroute via the
   Cape at +12 days.
3. Aggregate `value_stranded`, `value_rerouted`, `oil_removed_mbd`,
   `trade_share_disrupted`, `max_added_transit_days`, commodity breakdown.
4. **Humanitarian cascade**: if the Black Sea grain corridor lane is hit,
   join back to `Crisis` to list the severe, food-insecure crises that lose
   food access — the maritime→humanitarian fusion in one number.

```
impact = 0.40·min(total_value/1.5T,1) + 0.30·min(oil_removed/21,1)
       + 0.20·stranded_fraction + (0.10 if grain corridor severed)
```

Banded on the same `CRITICAL/SEVERE/ELEVATED/GUARDED` thresholds.

---

## 4. `entityGraph(year, topN) -> { nodes, edges }`

A read-only Function that materializes the fused ontology as a typed
node-link graph around the top-N countries by CTI: nodes of type `country`,
`crisis`, `plan`, `conflict`, `chokepoint`, `lane`, `commodity`; edges
`has_crisis`, `theatre_of`, `controls`, `funds`, `transits`, `carries`. This
is the object model the Network module renders and the agent traverses.

---

## Wiring into Agent Studio

Expose `compositeThreatIndex`, `chokepointRisk`, and `simulateDisruption` as
read-only agent tools, and `assess-threats` as an action. Per
[`agent.md`](agent.md), the agent can *synthesize and simulate* freely but
can only *apply* funding changes through the human-approval
`decide-reallocation` action — the same propose-but-never-approve boundary.
