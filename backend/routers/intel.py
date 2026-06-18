"""Multi-domain intelligence API.

Exposes the synthesizer (services/synthesizer.py) and the geospatial
intelligence reference layer (services/geo_intel.py):

  GET /api/intel/maritime      static maritime layer (chokepoints, ports,
                               lanes, conflicts) for the globe
  GET /api/intel/threats       Composite Threat Index across countries
  GET /api/intel/chokepoints   live supply-chain risk per strategic strait
  GET /api/intel/graph         entity node-link graph (Gotham-style)
  GET /api/intel/brief         narrated intelligence brief for one country
  GET /api/intel/summary       one-call rollup for the command watch-floor
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Query

from services import geo_intel, synthesizer, llm
from services.ontology import get_store

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/intel/maritime")
async def maritime_layer():
    """Static maritime intelligence layer for globe rendering."""
    return {
        "chokepoints": [geo_intel.serialize_chokepoint(c) for c in geo_intel.CHOKEPOINTS],
        "ports": [geo_intel.serialize_port(p) for p in geo_intel.PORTS],
        "lanes": [geo_intel.serialize_lane(l) for l in geo_intel.LANES],
        "conflicts": [geo_intel.serialize_conflict(c) for c in geo_intel.CONFLICTS],
    }


@router.get("/intel/threats")
async def threats(year: int | None = None, limit: int | None = Query(None, ge=1, le=200)):
    """Composite Threat Index across all countries with crises that year."""
    try:
        return synthesizer.synthesize_threats(get_store(), year, limit=limit)
    except Exception as e:
        logger.exception("threat synthesis failed")
        raise HTTPException(500, f"Threat synthesis failed: {e}") from e


@router.get("/intel/chokepoints")
async def chokepoints(year: int | None = None):
    """Live supply-chain risk for every strategic strait."""
    try:
        return synthesizer.chokepoint_risk(get_store(), year)
    except Exception as e:
        logger.exception("chokepoint risk failed")
        raise HTTPException(500, f"Chokepoint risk failed: {e}") from e


@router.get("/intel/scenario")
async def scenario(close: str = Query("", description="comma-separated chokepoint ids"),
                   year: int | None = None):
    """Simulate closing one or more chokepoints; return the cascade impact."""
    ids = [c.strip() for c in close.split(",") if c.strip()]
    try:
        return synthesizer.disruption_scenario(ids, get_store(), year)
    except Exception as e:
        logger.exception("scenario failed")
        raise HTTPException(500, f"Scenario failed: {e}") from e


@router.get("/intel/graph")
async def graph(year: int | None = None, top_n: int = Query(14, ge=4, le=40)):
    """Entity node-link graph fusing humanitarian + maritime domains."""
    try:
        return synthesizer.entity_graph(get_store(), year, top_n=top_n)
    except Exception as e:
        logger.exception("entity graph failed")
        raise HTTPException(500, f"Entity graph failed: {e}") from e


@router.get("/intel/summary")
async def summary(year: int | None = None):
    """Compact rollup for the command watch-floor: top threats, top
    chokepoint risks, and global aggregates — one request."""
    try:
        store = get_store()
        synth = synthesizer.synthesize_threats(store, year)
        cps = synthesizer.chokepoint_risk(store, year)
        threats = synth["threats"]
        year_val = synth["year"]

        total_affected = sum(t["total_affected"] or 0 for t in threats)
        total_gap = sum(t["funding_gap_usd"] or 0 for t in threats)
        critical = [t for t in threats if t["band"] == "CRITICAL"]
        # The platform's signature finding: severe but unwatched.
        overlooked = sorted(
            [t for t in threats if t["signals"]["attention_deficit"] >= 0.4],
            key=lambda t: t["signals"]["attention_deficit"], reverse=True,
        )

        return {
            "year": year_val,
            "totals": {
                "countries_tracked": synth["count"],
                "people_affected": total_affected,
                "unmet_funding_usd": total_gap,
                "critical_count": len(critical),
                "active_conflicts": len(geo_intel.CONFLICTS),
                "chokepoints_tracked": len(geo_intel.CHOKEPOINTS),
            },
            "band_counts": synth["band_counts"],
            "top_threats": threats[:8],
            "top_chokepoint_risks": cps["chokepoints"][:5],
            "most_overlooked": overlooked[:5],
        }
    except Exception as e:
        logger.exception("summary failed")
        raise HTTPException(500, f"Summary failed: {e}") from e


@router.get("/intel/global-brief")
async def global_brief(year: int | None = None):
    """A synthesized one-paragraph global situation brief for the watch-floor."""
    try:
        g = synthesizer.global_situation(get_store(), year)
        template = synthesizer.global_brief_template(g)
        prose = None
        if llm.available():
            prompt = (
                "You are the duty intelligence analyst giving the watch floor its "
                "top-line read. Rewrite the brief below into 3-4 tight sentences — "
                "sober, specific, no new numbers, no hedging.\n\n" + template
            )
            prose = await llm.narrate(prompt, max_tokens=260,
                                      system="You write precise strategic intelligence top-lines.")
        return {
            "year": g["year"],
            "facts": g,
            "narrated": prose is not None and llm.available(),
            "brief": prose or template,
        }
    except Exception as e:
        logger.exception("global brief failed")
        raise HTTPException(500, f"Global brief failed: {e}") from e


@router.get("/intel/trajectory")
async def trajectory(iso3: str = Query(..., min_length=3, max_length=3)):
    """A country's Composite Threat Index across every reporting year."""
    try:
        return synthesizer.threat_trajectory(iso3, get_store())
    except Exception as e:
        logger.exception("trajectory failed")
        raise HTTPException(500, f"Trajectory failed: {e}") from e


@router.get("/intel/feed")
async def feed(year: int | None = None):
    """Synthesized intelligence event stream for the watch-floor ticker."""
    from datetime import datetime, timezone
    try:
        events = synthesizer.intel_feed(get_store(), year)
        now = datetime.now(timezone.utc)
        for i, e in enumerate(events):
            e["ts"] = now.replace(microsecond=0).isoformat()
            e["seq"] = i
        return {"events": events}
    except Exception as e:
        logger.exception("feed failed")
        raise HTTPException(500, f"Feed failed: {e}") from e


@router.get("/intel/brief")
async def brief(iso3: str = Query(..., min_length=3, max_length=3), year: int | None = None):
    """Narrated, sourced intelligence brief for one country.

    Deterministic engine output (CTI + factors) is the spine; an LLM only
    writes the prose. Without an LLM key, a templated brief is returned from
    the same factors — `narrated` reports which path produced it.
    """
    iso3 = iso3.upper()
    try:
        store = get_store()
        synth = synthesizer.synthesize_threats(store, year)
        match = next((t for t in synth["threats"] if t["iso3"] == iso3), None)
        if match is None:
            raise HTTPException(404, f"No threat profile for {iso3} in {synth['year']}")
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("brief failed")
        raise HTTPException(500, f"Brief failed: {e}") from e

    cps = synthesizer.chokepoint_risk(store, synth["year"])
    relevant_cp = [c for c in cps["chokepoints"] if iso3 in c["littoral_iso3"]]

    prose = await _narrate_brief(match, relevant_cp, synth["year"])
    return {
        "year": synth["year"],
        "iso3": iso3,
        "country": match["country"],
        "cti": match["cti"],
        "band": match["band"],
        "signals": match["signals"],
        "headline": match["headline"],
        "factors": match["factors"],
        "chokepoints": relevant_cp,
        "narrated": prose is not None and llm.available(),
        "brief": prose or _template_brief(match, relevant_cp),
    }


# ---------------------------------------------------------------------------
# Brief narration
# ---------------------------------------------------------------------------

def _template_brief(t: dict, cps: list[dict]) -> str:
    s = t["signals"]
    lines = [
        f"ASSESSMENT — {t['country']} ({t['iso3']})",
        f"Composite Threat Index {t['cti']:.2f} ({t['band']}). {t['headline']}",
        "",
        "Signal breakdown:",
        f"  • Humanitarian severity   {s['severity']:.2f}",
        f"  • Funding deficit         {s['funding_deficit']:.2f}",
        f"  • Attention deficit       {s['attention_deficit']:.2f}",
        f"  • Conflict intensity      {s['conflict']:.2f}",
        f"  • Maritime exposure       {s['maritime']:.2f}",
        "",
        "Key factors:",
    ]
    lines += [f"  - {f}" for f in t["factors"]]
    if cps:
        lines.append("")
        lines.append("Maritime exposure:")
        for c in cps:
            lines.append(
                f"  - {c['name']}: live risk {c['live_risk']:.2f} "
                f"({c['band']}), ~${c['value_at_risk_usd']/1e12:.2f}T/yr cargo dependent."
            )
    return "\n".join(lines)


async def _narrate_brief(t: dict, cps: list[dict], year: int) -> str | None:
    if not llm.available():
        return None
    cp_lines = "\n".join(
        f"- {c['name']}: live risk {c['live_risk']:.2f}, value-at-risk "
        f"${c['value_at_risk_usd']/1e12:.2f}T/yr, dependent lanes: "
        f"{', '.join(c['dependent_lanes'])}"
        for c in cps
    ) or "- none"
    s = t["signals"]
    prompt = f"""You are a strategic intelligence analyst writing a concise brief for a
geospatial command center. Use ONLY the computed figures below — do not invent
numbers. Write 2 tight paragraphs (no headers, ~130 words total): first the
strategic assessment, then the so-what for global supply chains and
humanitarian response. Be sober and specific.

COUNTRY: {t['country']} ({t['iso3']}), reporting year {year}
COMPOSITE THREAT INDEX: {t['cti']:.2f} band {t['band']}
SIGNALS (0-1): severity {s['severity']:.2f}, funding_deficit {s['funding_deficit']:.2f},
attention_deficit {s['attention_deficit']:.2f}, conflict {s['conflict']:.2f},
maritime_exposure {s['maritime']:.2f}
PEOPLE AFFECTED: {t['total_affected']:.0f}; UNMET FUNDING: ${t['funding_gap_usd']/1e6:.0f}M
FACTORS: {'; '.join(t['factors'])}
MARITIME CHOKEPOINTS CONTROLLED:
{cp_lines}
"""
    return await llm.narrate(
        prompt,
        system="You write precise, sourced strategic intelligence. No hedging, no fluff.",
        max_tokens=400,
    )
