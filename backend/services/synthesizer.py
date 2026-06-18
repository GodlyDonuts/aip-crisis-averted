"""Multi-domain intelligence synthesizer.

This is the platform's fusion core. The reallocation engine reasons inside
one domain (humanitarian funding). The synthesizer reasons *across* domains:
it joins the crisis ontology (services/ontology.py) to the geospatial
intelligence layer (services/geo_intel.py — maritime chokepoints, shipping
lanes, active conflicts) and produces a family of deterministic products:

  1. Composite Threat Index (CTI) per country — a single fused score from
     five orthogonal signals: humanitarian severity, funding deficit,
     attention deficit, conflict intensity, and maritime-chokepoint exposure.
  2. Chokepoint supply-chain risk — each strategic strait scored live by the
     instability of its littoral states, with annual cargo value-at-risk.
  3. Trade-disruption scenarios — the cascade of closing one or more straits
     across lanes, oil, commodities, and the grain corridor feeding crises.
  4. An entity graph — countries, crises, plans, conflicts, chokepoints,
     lanes and commodities as nodes with typed links (Gotham-style).
  5. Supporting reads — a CTI trajectory across years, a synthesized event
     feed, and a global situation top-line.

Everything is deterministic from the data. An LLM (when configured) only
narrates the already-computed numbers; without one, a templated brief is
generated from the same factors. This mirrors the project's governing
principle: the engine picks every number, the model only explains it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from services import geo_intel
from services.ontology import Crisis, OntologyStore, get_store

# CTI signal weights — sum to 1.0. Tuned so that no single domain dominates;
# the platform's thesis is that *fusion* (not any one axis) ranks strategic
# exposure. Documented for the AIP Logic-function port.
W_SEVERITY = 0.26
W_FUNDING = 0.20
W_ATTENTION = 0.16
W_CONFLICT = 0.22
W_MARITIME = 0.16

THREAT_BANDS = [
    (0.70, "CRITICAL"),
    (0.55, "SEVERE"),
    (0.40, "ELEVATED"),
    (0.0, "GUARDED"),
]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _band(score: float) -> str:
    for threshold, label in THREAT_BANDS:
        if score >= threshold:
            return label
    return "GUARDED"


def _chokepoint_criticality(cp: geo_intel.Chokepoint) -> float:
    """0-1 standing importance of a chokepoint, before live instability.

    Blends share of global trade, oil throughput and baseline geopolitical
    risk. ~21 Mb/d (Hormuz) anchors the oil scale.
    """
    trade = min(cp.trade_share / 0.30, 1.0)          # Malacca anchors 1.0
    oil = min(cp.oil_transit_mbd / 21.0, 1.0)        # Hormuz anchors 1.0
    return round(0.45 * trade + 0.35 * oil + 0.20 * cp.baseline_risk, 4)


def _attention_percentiles(crises: list[Crisis]) -> dict[str, float]:
    """Per-country attention percentile (0-1) for the year.

    Public attention is the country-year Wikipedia pageview signal already
    on each Crisis. A country at the 0.9 percentile is more watched than 90%
    of countries with crises that year.
    """
    by_iso: dict[str, float] = {}
    for c in crises:
        if c.attention_views and c.attention_views > 0:
            by_iso[c.iso3] = max(by_iso.get(c.iso3, 0.0), c.attention_views)
    if not by_iso:
        return {}
    ordered = sorted(by_iso.values())
    n = len(ordered)

    def pct(v: float) -> float:
        # fraction of countries with attention <= v
        lo = 0
        for x in ordered:
            if x <= v:
                lo += 1
        return lo / n

    return {iso: round(pct(v), 4) for iso, v in by_iso.items()}


# ---------------------------------------------------------------------------
# Country threat profile
# ---------------------------------------------------------------------------

@dataclass
class CountryThreat:
    iso3: str
    country: str
    cti: float
    band: str
    signals: dict[str, float]           # the five 0-1 axes
    severity: float
    coverage: float
    funding_gap_usd: float
    total_affected: float
    attention_percentile: float | None
    conflict: dict | None
    chokepoints: list[dict]             # strategic straits this country sits on
    crises: list[dict]
    headline: str
    factors: list[str]

    def to_dict(self) -> dict:
        return {
            "iso3": self.iso3,
            "country": self.country,
            "cti": self.cti,
            "band": self.band,
            "signals": self.signals,
            "severity": self.severity,
            "coverage": self.coverage,
            "funding_gap_usd": self.funding_gap_usd,
            "total_affected": self.total_affected,
            "attention_percentile": self.attention_percentile,
            "conflict": self.conflict,
            "chokepoints": self.chokepoints,
            "crises": self.crises,
            "headline": self.headline,
            "factors": self.factors,
        }


def _country_signals(
    iso3: str,
    country: str,
    crises: list[Crisis],
    attention_pct: dict[str, float],
) -> CountryThreat:
    sev_norm = max(((c.severity or 0.0) / 5.0) for c in crises)
    worst_sev = max((c.severity or 0.0) for c in crises)

    # Funding deficit: severity-weighted average shortfall across the
    # country's crises (overlooked crises count as fully unfunded).
    num = den = 0.0
    total_gap = 0.0
    total_affected = 0.0
    for c in crises:
        w = (c.severity or 0.0) / 5.0
        cov = 0.0 if c.overlooked else c.coverage
        num += w * (1.0 - cov)
        den += w
        gap = max(c.requirements_usd - c.funding_usd, 0.0)
        if c.overlooked and gap == 0:
            gap = max(c.requirements_usd, 0.0)
        total_gap += gap
        total_affected += c.total_affected or 0.0
    funding_deficit = (num / den) if den > 0 else 0.0
    avg_cov = 1.0 - funding_deficit

    # Attention deficit: severe but unwatched. High when a high-severity
    # country sits low on the attention distribution.
    apct = attention_pct.get(iso3)
    if apct is None:
        attention_deficit = sev_norm * 0.5   # unknown attention → neutral-ish
    else:
        attention_deficit = sev_norm * (1.0 - apct)

    # Conflict intensity from the geo-intel layer
    conflict_obj = geo_intel.conflict_by_iso3().get(iso3)
    conflict_intensity = conflict_obj.intensity if conflict_obj else 0.0

    # Maritime exposure: criticality of any chokepoint this country borders,
    # taking the most important one.
    cps = geo_intel.chokepoints_by_littoral().get(iso3, [])
    maritime = max((_chokepoint_criticality(cp) for cp in cps), default=0.0)

    signals = {
        "severity": round(sev_norm, 4),
        "funding_deficit": round(funding_deficit, 4),
        "attention_deficit": round(attention_deficit, 4),
        "conflict": round(conflict_intensity, 4),
        "maritime": round(maritime, 4),
    }

    # Compute CTI from the rounded, *displayed* signals so the published score
    # exactly equals the weighted blend an auditor can recompute by hand.
    cti = round(
        W_SEVERITY * signals["severity"]
        + W_FUNDING * signals["funding_deficit"]
        + W_ATTENTION * signals["attention_deficit"]
        + W_CONFLICT * signals["conflict"]
        + W_MARITIME * signals["maritime"],
        4,
    )

    # Factor narrative (deterministic)
    factors: list[str] = [f"max crisis severity {worst_sev:.1f}/5"]
    if any(c.overlooked for c in crises):
        factors.append("has an overlooked crisis with no funded response plan")
    else:
        factors.append(f"funding coverage ~{avg_cov * 100:.0f}% of requirements")
    if apct is not None:
        factors.append(f"public-attention percentile {apct * 100:.0f}%")
    if conflict_obj:
        factors.append(
            f"active {conflict_obj.kind} conflict — {conflict_obj.name} (intensity {conflict_intensity:.2f})"
        )
    if cps:
        names = ", ".join(cp.name for cp in cps)
        factors.append(f"borders strategic chokepoint(s): {names}")

    headline = _headline(country, signals, conflict_obj, cps, worst_sev)

    return CountryThreat(
        iso3=iso3,
        country=country,
        cti=cti,
        band=_band(cti),
        signals=signals,
        severity=round(worst_sev, 2),
        coverage=round(avg_cov, 4),
        funding_gap_usd=round(total_gap, 2),
        total_affected=round(total_affected, 0),
        attention_percentile=apct,
        conflict=geo_intel.serialize_conflict(conflict_obj) if conflict_obj else None,
        chokepoints=[
            {
                "id": cp.id,
                "name": cp.name,
                "criticality": _chokepoint_criticality(cp),
                "trade_share": cp.trade_share,
                "oil_transit_mbd": cp.oil_transit_mbd,
            }
            for cp in cps
        ],
        crises=[
            {
                "crisis_id": c.crisis_id,
                "crisis_name": c.crisis_name,
                "severity": c.severity,
                "coverage": round(c.coverage, 4),
                "overlooked": c.overlooked,
                "total_affected": c.total_affected,
            }
            for c in sorted(crises, key=lambda c: c.severity or 0, reverse=True)
        ],
        headline=headline,
        factors=factors,
    )


def _headline(country, signals, conflict_obj, cps, worst_sev) -> str:
    """One-line synthesized assessment from the dominant signals."""
    dominant = max(signals, key=signals.get)
    if cps and signals["maritime"] >= 0.4 and (signals["conflict"] >= 0.5 or signals["severity"] >= 0.7):
        cp = cps[0]
        return (
            f"{country} couples a severity-{worst_sev:.1f} humanitarian crisis with "
            f"control of {cp.name} — a humanitarian emergency that is simultaneously a "
            f"global supply-chain exposure."
        )
    if dominant == "attention_deficit" and signals["attention_deficit"] >= 0.45:
        return (
            f"{country} is severe yet under-watched — a high-severity crisis sitting in "
            f"the bottom of the global attention distribution."
        )
    if conflict_obj and signals["conflict"] >= 0.7:
        return (
            f"{country} is shaped by an active {conflict_obj.kind} conflict "
            f"({conflict_obj.name}) layered on a humanitarian emergency."
        )
    if signals["funding_deficit"] >= 0.7:
        return (
            f"{country} carries a severe, badly underfunded humanitarian load with a "
            f"large unmet funding gap."
        )
    return (
        f"{country} registers a fused threat profile led by its "
        f"{dominant.replace('_', ' ')} signal."
    )


def synthesize_threats(store: OntologyStore | None = None, year: int | None = None,
                       limit: int | None = None) -> dict:
    """Composite Threat Index across all countries with crises that year."""
    store = store or get_store()
    year = year or _default_year(store)
    crises = store.crises_for_year(year)
    attention_pct = _attention_percentiles(crises)

    by_country: dict[str, list[Crisis]] = {}
    names: dict[str, str] = {}
    for c in crises:
        if (c.severity or 0.0) <= 0:
            continue
        by_country.setdefault(c.iso3, []).append(c)
        names[c.iso3] = c.country

    threats = [
        _country_signals(iso3, names[iso3], cs, attention_pct)
        for iso3, cs in by_country.items()
    ]
    threats.sort(key=lambda t: t.cti, reverse=True)
    if limit:
        threats = threats[:limit]

    bands: dict[str, int] = {}
    for t in threats:
        bands[t.band] = bands.get(t.band, 0) + 1

    return {
        "year": year,
        "weights": {
            "severity": W_SEVERITY, "funding_deficit": W_FUNDING,
            "attention_deficit": W_ATTENTION, "conflict": W_CONFLICT,
            "maritime": W_MARITIME,
        },
        "band_counts": bands,
        "count": len(threats),
        "threats": [t.to_dict() for t in threats],
    }


# ---------------------------------------------------------------------------
# Chokepoint supply-chain risk
# ---------------------------------------------------------------------------

def chokepoint_risk(store: OntologyStore | None = None, year: int | None = None) -> dict:
    """Live risk per strategic strait, fused from littoral-state instability."""
    store = store or get_store()
    year = year or _default_year(store)
    crises = store.crises_for_year(year)

    # Worst standing severity / conflict by ISO3 for quick lookup
    sev_by_iso: dict[str, float] = {}
    for c in crises:
        sev_by_iso[c.iso3] = max(sev_by_iso.get(c.iso3, 0.0), c.severity or 0.0)
    conflict_by_iso = geo_intel.conflict_by_iso3()

    # Annual cargo value depending on each chokepoint
    val_by_cp: dict[str, float] = {}
    lanes_by_cp: dict[str, list[str]] = {}
    for lane in geo_intel.LANES:
        for cp_id in lane.chokepoints:
            val_by_cp[cp_id] = val_by_cp.get(cp_id, 0.0) + lane.annual_value_usd
            lanes_by_cp.setdefault(cp_id, []).append(lane.name)

    out = []
    for cp in geo_intel.CHOKEPOINTS:
        littoral_sev = max((sev_by_iso.get(iso, 0.0) for iso in cp.littoral_iso3), default=0.0)
        littoral_conflict = max(
            (conflict_by_iso[iso].intensity for iso in cp.littoral_iso3 if iso in conflict_by_iso),
            default=0.0,
        )
        # Live risk: baseline plus pressure from littoral instability, capped.
        live = cp.baseline_risk + 0.45 * littoral_conflict + 0.06 * littoral_sev
        live = round(min(live, 0.99), 4)
        out.append({
            "id": cp.id,
            "name": cp.name,
            "lat": cp.lat,
            "lng": cp.lng,
            "littoral_iso3": cp.littoral_iso3,
            "criticality": _chokepoint_criticality(cp),
            "baseline_risk": cp.baseline_risk,
            "live_risk": live,
            "risk_delta": round(live - cp.baseline_risk, 4),
            "littoral_max_severity": round(littoral_sev, 2),
            "littoral_max_conflict": round(littoral_conflict, 4),
            "oil_transit_mbd": cp.oil_transit_mbd,
            "trade_share": cp.trade_share,
            "value_at_risk_usd": round(val_by_cp.get(cp.id, 0.0), 0),
            "dependent_lanes": lanes_by_cp.get(cp.id, []),
            "note": cp.note,
            "reroute": cp.reroute,
            "band": _band(live),
        })
    out.sort(key=lambda c: (c["live_risk"], c["value_at_risk_usd"]), reverse=True)
    return {"year": year, "chokepoints": out}


# ---------------------------------------------------------------------------
# Trade-disruption scenario synthesizer ("what if this strait closes?")
# ---------------------------------------------------------------------------

# Reroute knowledge per chokepoint: can traffic divert, and at what cost in
# added transit days. Stranded (non-reroutable) closures destroy access;
# reroutable ones add cost and delay but preserve the cargo.
REROUTE: dict[str, dict] = {
    "hormuz": {"reroutable": False, "added_days": 0,
               "via": "No seaborne bypass — only partial Gulf pipelines"},
    "bab_el_mandeb": {"reroutable": True, "added_days": 12, "via": "Cape of Good Hope"},
    "suez": {"reroutable": True, "added_days": 12, "via": "Cape of Good Hope"},
    "malacca": {"reroutable": True, "added_days": 3, "via": "Sunda / Lombok Straits"},
    "panama": {"reroutable": True, "added_days": 14, "via": "Strait of Magellan / US land bridge"},
    "bosphorus": {"reroutable": False, "added_days": 0, "via": "Black Sea has no other outlet"},
    "taiwan": {"reroutable": True, "added_days": 1, "via": "East of Taiwan"},
    "gibraltar": {"reroutable": False, "added_days": 0, "via": "Sole Mediterranean–Atlantic gate"},
    "danish": {"reroutable": False, "added_days": 0, "via": "Baltic has no other outlet"},
    "dover": {"reroutable": True, "added_days": 3, "via": "North-about Scotland"},
    "good_hope": {"reroutable": False, "added_days": 0, "via": "It is itself the reroute"},
}


def disruption_scenario(closed_ids: list[str], store: OntologyStore | None = None,
                        year: int | None = None) -> dict:
    """Cascade impact of closing one or more maritime chokepoints.

    Joins the maritime layer to the humanitarian ontology: a closed strait
    strands lanes (and cargo value), removes oil throughput, and — when the
    Black Sea grain corridor is hit — chokes food access to the very crises
    the platform already tracks.
    """
    store = store or get_store()
    year = year or _default_year(store)
    cps = geo_intel.chokepoints_by_id()
    closed = [cid for cid in closed_ids if cid in cps]

    closed_set = set(closed)
    affected_lanes = []
    value_stranded = 0.0
    value_rerouted = 0.0
    max_added_days = 0
    commodity_value: dict[str, float] = {}
    grain_hit = False

    for lane in geo_intel.LANES:
        hit = [c for c in lane.chokepoints if c in closed_set]
        if not hit:
            continue
        # Worst reroute among the chokepoints this lane needs
        reroutable = all(REROUTE.get(c, {}).get("reroutable", True) for c in hit)
        added = sum(REROUTE.get(c, {}).get("added_days", 0) for c in hit)
        max_added_days = max(max_added_days, added if reroutable else 30)
        if reroutable:
            value_rerouted += lane.annual_value_usd
        else:
            value_stranded += lane.annual_value_usd
        if lane.commodity == "grain":
            grain_hit = True
        commodity_value[lane.commodity] = commodity_value.get(lane.commodity, 0.0) + lane.annual_value_usd
        affected_lanes.append({
            "id": lane.id,
            "name": lane.name,
            "commodity": lane.commodity,
            "annual_value_usd": lane.annual_value_usd,
            "hit_chokepoints": [cps[c].name for c in hit],
            "reroutable": reroutable,
            "added_days": added if reroutable else None,
            "reroute_via": "; ".join(
                REROUTE.get(c, {}).get("via", "—") for c in hit
            ),
        })

    total_value = value_stranded + value_rerouted
    oil_removed = sum(cps[c].oil_transit_mbd for c in closed)
    trade_share = sum(cps[c].trade_share for c in closed)

    # Food-security linkage: severe, food-insecure recipient crises that lean
    # on the grain corridor when it is among the hit lanes.
    food_exposed = []
    if grain_hit:
        by_iso: dict[str, dict] = {}
        for c in store.crises_for_year(year):
            if (c.severity or 0) >= 3.5 and (c.overlooked or c.coverage < 0.6):
                prev = by_iso.get(c.iso3)
                if prev is None or (c.severity or 0) > (prev["severity"] or 0):
                    by_iso[c.iso3] = {
                        "iso3": c.iso3, "country": c.country,
                        "crisis_name": c.crisis_name, "severity": c.severity,
                    }
        food_exposed = sorted(
            by_iso.values(), key=lambda x: x["severity"] or 0, reverse=True
        )[:8]

    # Global impact score (0-1): value at stake, oil shock, stranded share,
    # and a humanitarian multiplier when the grain corridor is severed.
    val_norm = min(total_value / 1.5e12, 1.0)
    oil_norm = min(oil_removed / 21.0, 1.0)
    stranded_frac = (value_stranded / total_value) if total_value > 0 else 0.0
    impact = 0.40 * val_norm + 0.30 * oil_norm + 0.20 * stranded_frac
    if grain_hit:
        impact += 0.10
    impact = round(min(impact, 1.0), 4)

    headline = _scenario_headline(closed, cps, total_value, oil_removed,
                                  value_stranded, grain_hit, max_added_days)

    return {
        "year": year,
        "closed": [{"id": c, "name": cps[c].name} for c in closed],
        "impact_score": impact,
        "band": _band(impact),
        "total_value_at_risk_usd": round(total_value, 0),
        "value_stranded_usd": round(value_stranded, 0),
        "value_rerouted_usd": round(value_rerouted, 0),
        "oil_removed_mbd": round(oil_removed, 1),
        "trade_share_disrupted": round(trade_share, 3),
        "max_added_transit_days": max_added_days,
        "commodity_breakdown": [
            {"commodity": k, "value_usd": round(v, 0)}
            for k, v in sorted(commodity_value.items(), key=lambda x: -x[1])
        ],
        "affected_lanes": sorted(affected_lanes, key=lambda l: -l["annual_value_usd"]),
        "grain_corridor_hit": grain_hit,
        "food_security_exposed": food_exposed,
        "headline": headline,
    }


def _scenario_headline(closed, cps, total_value, oil_removed, stranded,
                       grain_hit, added_days) -> str:
    if not closed:
        return "No chokepoint selected — select one or more straits to simulate a closure."
    names = ", ".join(cps[c].name for c in closed)
    parts = [f"Closing {names} puts ${total_value/1e12:.2f}T/yr of seaborne cargo at risk"]
    if oil_removed > 0:
        parts.append(f"removes ~{oil_removed:.1f} Mb/d of oil transit")
    if stranded > 0:
        parts.append(f"strands ${stranded/1e12:.2f}T with no reroute")
    elif added_days > 0:
        parts.append(f"forces reroutes adding up to {added_days} transit days")
    if grain_hit:
        parts.append("and severs the Black Sea grain corridor feeding active crises")
    return " · ".join(parts) + "."


# ---------------------------------------------------------------------------
# Entity graph (Gotham-style node-link)
# ---------------------------------------------------------------------------

def entity_graph(store: OntologyStore | None = None, year: int | None = None,
                 top_n: int = 14) -> dict:
    """Typed node-link graph fusing the humanitarian and maritime domains.

    Built around the top-N countries by Composite Threat Index so the graph
    is legible. Node types: country, crisis, plan, conflict, chokepoint,
    lane, commodity. Edge types describe the relation.
    """
    store = store or get_store()
    year = year or _default_year(store)
    synth = synthesize_threats(store, year, limit=top_n)
    top = synth["threats"]
    top_iso = {t["iso3"] for t in top}

    nodes: list[dict] = []
    edges: list[dict] = []
    seen: set[str] = set()

    def add_node(nid: str, **attrs) -> None:
        if nid in seen:
            return
        seen.add(nid)
        nodes.append({"id": nid, **attrs})

    def add_edge(src: str, dst: str, rel: str, **attrs) -> None:
        edges.append({"source": src, "target": dst, "rel": rel, **attrs})

    # Country + crisis + conflict + chokepoint nodes
    for t in top:
        cn = f"country:{t['iso3']}"
        add_node(cn, type="country", label=t["country"], iso3=t["iso3"],
                 cti=t["cti"], band=t["band"])
        for c in t["crises"][:3]:
            ci = f"crisis:{c['crisis_id']}"
            add_node(ci, type="crisis", label=c["crisis_name"],
                     severity=c["severity"], overlooked=c["overlooked"])
            add_edge(cn, ci, "has_crisis")
        if t["conflict"]:
            kf = f"conflict:{t['conflict']['id']}"
            add_node(kf, type="conflict", label=t["conflict"]["name"],
                     intensity=t["conflict"]["intensity"], kind=t["conflict"]["kind"])
            add_edge(cn, kf, "theatre_of")
        for cp in t["chokepoints"]:
            cpn = f"chokepoint:{cp['id']}"
            add_node(cpn, type="chokepoint", label=cp["name"],
                     criticality=cp["criticality"])
            add_edge(cn, cpn, "controls")

    # Plans funding the surfaced crises (cross-country donor links matter)
    crisis_ids = {c["crisis_id"] for t in top for c in t["crises"][:3]}
    for plan in store.plans_for_year(year):
        linked = [cid for cid in plan.linked_crisis_ids if cid in crisis_ids]
        if not linked:
            continue
        pn = f"plan:{plan.plan_key}"
        add_node(pn, type="plan", label=plan.hrp_name, iso3=plan.iso3,
                 percent_funding=plan.percent_funding)
        for cid in linked:
            add_edge(pn, f"crisis:{cid}", "funds")

    # Lanes + the chokepoints they transit + commodity nodes
    surfaced_cp = {n["id"].split(":", 1)[1] for n in nodes if n["type"] == "chokepoint"}
    for lane in geo_intel.LANES:
        if not (set(lane.chokepoints) & surfaced_cp):
            continue
        ln = f"lane:{lane.id}"
        add_node(ln, type="lane", label=lane.name, commodity=lane.commodity,
                 value=lane.annual_value_usd)
        com = f"commodity:{lane.commodity}"
        add_node(com, type="commodity", label=lane.commodity)
        add_edge(ln, com, "carries")
        for cp_id in lane.chokepoints:
            cpn = f"chokepoint:{cp_id}"
            if cpn in seen:
                add_edge(ln, cpn, "transits")

    type_counts: dict[str, int] = {}
    for n in nodes:
        type_counts[n["type"]] = type_counts.get(n["type"], 0) + 1

    return {
        "year": year,
        "node_count": len(nodes),
        "edge_count": len(edges),
        "type_counts": type_counts,
        "nodes": nodes,
        "edges": edges,
    }


# ---------------------------------------------------------------------------
# Global situation brief — the watch-floor's top-line synthesized read
# ---------------------------------------------------------------------------

def global_situation(store: OntologyStore | None = None, year: int | None = None) -> dict:
    """Deterministic facts for a one-paragraph global situation brief.

    Returns the structured spine; the router narrates it (LLM or template).
    """
    store = store or get_store()
    year = year or _default_year(store)
    synth = synthesize_threats(store, year)
    threats = synth["threats"]
    cps = chokepoint_risk(store, year)["chokepoints"]

    critical = [t for t in threats if t["band"] == "CRITICAL"]
    top = threats[0] if threats else None
    worst_cp = cps[0] if cps else None
    overlooked = sorted(
        [t for t in threats if t["signals"]["attention_deficit"] >= 0.4],
        key=lambda t: t["signals"]["attention_deficit"], reverse=True,
    )[:3]
    total_gap = sum(t["funding_gap_usd"] or 0 for t in threats)

    return {
        "year": year,
        "countries": len(threats),
        "critical": [t["country"] for t in critical],
        "top": {"country": top["country"], "cti": top["cti"], "headline": top["headline"]} if top else None,
        "worst_chokepoint": {
            "name": worst_cp["name"], "live_risk": worst_cp["live_risk"],
            "band": worst_cp["band"], "var_usd": worst_cp["value_at_risk_usd"],
        } if worst_cp else None,
        "overlooked": [t["country"] for t in overlooked],
        "unmet_funding_usd": total_gap,
        "active_conflicts": len(geo_intel.CONFLICTS),
    }


def global_brief_template(g: dict) -> str:
    """Templated global brief from the deterministic facts (offline fallback)."""
    parts = [
        f"As of the {g['year']} reporting cycle, the platform is tracking "
        f"{g['countries']} countries in crisis across {g['active_conflicts']} active "
        f"armed conflicts, against ${g['unmet_funding_usd']/1e9:.0f}B in unmet funding."
    ]
    if g["critical"] and g["top"]:
        parts.append(
            f"{len(g['critical'])} register CRITICAL on the fused index, led by "
            f"{g['top']['country']} at CTI {g['top']['cti']:.2f}"
        )
        parts.append(g["top"]["headline"])
    elif g["top"]:
        parts.append(f"The highest fused threat is {g['top']['country']} (CTI {g['top']['cti']:.2f})")
    if g["worst_chokepoint"]:
        wc = g["worst_chokepoint"]
        parts.append(
            f"At sea, {wc['name']} is the most exposed artery — live risk "
            f"{wc['live_risk']*100:.0f} ({wc['band']}), ${wc['var_usd']/1e12:.2f}T/yr of cargo dependent"
        )
    if g["overlooked"]:
        parts.append(
            f"The platform's standing watch item: {', '.join(g['overlooked'])} are severe "
            f"yet sit low in the global attention distribution — the crises funding tends to miss"
        )
    # Normalize so a part that already ends in a period doesn't double up
    return " ".join(p.rstrip(".") + "." for p in parts)


# ---------------------------------------------------------------------------
# Threat trajectory — a country's Composite Threat Index across the years
# ---------------------------------------------------------------------------

def threat_trajectory(iso3: str, store: OntologyStore | None = None) -> dict:
    """Composite Threat Index for one country across every reporting year."""
    store = store or get_store()
    iso3 = iso3.upper()
    series = []
    for y in sorted(store.years()):
        synth = synthesize_threats(store, y)
        t = next((x for x in synth["threats"] if x["iso3"] == iso3), None)
        if t:
            series.append({
                "year": y, "cti": t["cti"], "band": t["band"],
                "signals": t["signals"],
            })
    return {"iso3": iso3, "series": series}


# ---------------------------------------------------------------------------
# Intelligence feed — a synthesized event stream for the watch-floor ticker
# ---------------------------------------------------------------------------

def intel_feed(store: OntologyStore | None = None, year: int | None = None) -> list[dict]:
    """Deterministic stream of synthesized intelligence lines.

    Interleaves the highest-signal facts across all domains so the watch-floor
    ticker reads like a live ops feed. Ordering is deterministic; the router
    stamps wall-clock timestamps.
    """
    store = store or get_store()
    year = year or _default_year(store)
    synth = synthesize_threats(store, year)
    threats = synth["threats"]
    cps = chokepoint_risk(store, year)["chokepoints"]

    events: list[dict] = []

    for t in threats[:6]:
        events.append({
            "kind": "THREAT", "level": t["band"],
            "text": f"{t['country']} — Composite Threat Index {t['cti']:.2f} ({t['band']})",
        })
    for c in cps[:6]:
        delta = f" ▲{c['risk_delta']*100:.0f} vs baseline" if c["risk_delta"] > 0.02 else ""
        events.append({
            "kind": "MARITIME", "level": c["band"],
            "text": f"{c['name']} live risk {c['live_risk']*100:.0f} ({c['band']}) · "
                    f"${c['value_at_risk_usd']/1e12:.2f}T/yr at risk{delta}",
        })
    for k in sorted(geo_intel.CONFLICTS, key=lambda x: x.intensity, reverse=True)[:5]:
        events.append({
            "kind": "CONFLICT", "level": "SEVERE" if k.intensity >= 0.8 else "ELEVATED",
            "text": f"{k.name} — {k.kind} conflict, intensity {k.intensity*100:.0f}, active since {k.since}",
        })
    overlooked = sorted(
        [t for t in threats if t["signals"]["attention_deficit"] >= 0.4],
        key=lambda t: t["signals"]["attention_deficit"], reverse=True,
    )
    for t in overlooked[:5]:
        apct = t["attention_percentile"]
        pct = f"{apct*100:.0f}th attention pct" if apct is not None else "no attention signal"
        events.append({
            "kind": "OVERLOOKED", "level": "ELEVATED",
            "text": f"{t['country']} severe ({t['severity']:.1f}/5) yet under-watched · {pct}",
        })

    # Interleave kinds so the ticker doesn't run in blocks
    buckets: dict[str, list[dict]] = {}
    for e in events:
        buckets.setdefault(e["kind"], []).append(e)
    interleaved: list[dict] = []
    while any(buckets.values()):
        for kind in ("THREAT", "MARITIME", "CONFLICT", "OVERLOOKED"):
            if buckets.get(kind):
                interleaved.append(buckets[kind].pop(0))
    return interleaved


# ---------------------------------------------------------------------------
# Shared
# ---------------------------------------------------------------------------

def _default_year(store: OntologyStore) -> int:
    """Most recent year that has enough crisis coverage to be interesting."""
    for y in sorted(store.years(), reverse=True):
        cs = [c for c in store.crises_for_year(y) if (c.severity or 0) > 0]
        if len(cs) >= 20:
            return y
    return store.latest_year()
