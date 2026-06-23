"""AIP Agent — "Pablo, Crisis Funding Analyst".

This is the running implementation of the agent specified in
`foundry/aip/agent.md`. It is the platform's centerpiece for the AIP story:

  * The agent reasons over **ontology objects**, not text chunks.
  * Every figure it reports is produced by a **typed tool call** — an object
    query or an AIP Logic function — never invented by the model.
  * It can *propose* a governed **Action** (`decide-reallocation`) but it can
    **never execute one**: the proposal is handed to a human, who approves it
    in the Decision Center. That boundary is the whole point of governed AI.

The endpoint returns a full, structured **reasoning trace** so the UI can show
exactly what the agent did: its plan, each tool call with typed inputs and the
ontology objects it touched, the grounded answer, and any proposed Action.

It runs **fully offline**. A deterministic intent router plans the tool calls
and the tools execute against the local ontology mirror / synthesizer /
reallocation engine — the same code the watch-floor and Decision Center use.
If an LLM key is configured the model only *rewrites the prose* around the
already-computed numbers; it is never in the numeric path.
"""

from __future__ import annotations

import logging
import re

from fastapi import APIRouter
from pydantic import BaseModel, Field

from services import geo_intel, reallocation, synthesizer, llm
from services.ontology import OntologyStore, get_store

logger = logging.getLogger(__name__)
router = APIRouter(tags=["agent"])

AGENT_NAME = "Pablo · Crisis Funding Analyst"

# Reallocation pins to the Decision Center fixture year (richest donor/
# recipient set, what the demo and tests expect). Threat-style intents instead
# default to the CURRENT year the rest of the console shows (store.latest_year,
# = 2026) so assessments line up with the globe/watch-floor and reflect the
# live picture (e.g. the 2026 Iran war on the Strait of Hormuz).
DEFAULT_REALLOC_YEAR = 2024

SYSTEM_PROMPT = (
    "You are Pablo, a humanitarian funding analyst operating on the Crisis "
    "Topography ontology. Ground every figure in ontology objects you have "
    "actually queried — never estimate from memory. You may create proposals; "
    "you may never approve or reject one. Approval is the analyst's decision "
    "through the decide-reallocation action."
)

# Tool catalogue surfaced to the UI's "agent configuration" rail. Mirrors the
# tool table in foundry/aip/agent.md one-for-one.
TOOL_CATALOG = [
    {"name": "searchCrises", "kind": "object_query", "object_type": "Crisis",
     "signature": "searchCrises(year, minSeverity?, maxCoverage?, overlooked?, iso3?) -> Crisis[]",
     "purpose": "Filter Crisis objects by year, severity, coverage, overlooked flag, country."},
    {"name": "searchPlans", "kind": "object_query", "object_type": "ResponsePlanAllocation",
     "signature": "searchPlans(year, minPercentFunding?, iso3?) -> ResponsePlanAllocation[]",
     "purpose": "Filter response-plan allocations; traverse links to the crises they fund."},
    {"name": "compositeThreatIndex", "kind": "logic_function", "object_type": "ThreatAssessment",
     "signature": "compositeThreatIndex(iso3, year) -> ThreatAssessment",
     "purpose": "Fuse the five-signal Composite Threat Index for a country (deterministic)."},
    {"name": "chokepointRisk", "kind": "logic_function", "object_type": "MaritimeChokepoint",
     "signature": "chokepointRisk(year) -> MaritimeChokepoint[]",
     "purpose": "Live maritime-chokepoint risk and value-at-risk."},
    {"name": "simulateDisruption", "kind": "logic_function", "object_type": "Scenario",
     "signature": "simulateDisruption(chokepoints, year) -> Scenario",
     "purpose": "Cascade a chokepoint closure across lanes, oil, commodities, and the grain corridor."},
    {"name": "proposeReallocations", "kind": "logic_function", "object_type": "ReallocationProposal",
     "signature": "proposeReallocations(year) -> ReallocationProposal[]",
     "purpose": "Generate utility-positive funding transfers (deterministic; engine, not LLM)."},
    {"name": "decide-reallocation", "kind": "action", "object_type": "ReallocationProposal",
     "signature": "decide-reallocation(proposalId, decision, note) -> ReallocationProposal",
     "purpose": "GOVERNED ACTION — moves money. Always routed to a human for approval."},
]


# ---------------------------------------------------------------------------
# Request / response
# ---------------------------------------------------------------------------

class AgentQuery(BaseModel):
    query: str = Field(min_length=1, max_length=400)
    year: int | None = None
    session_id: str | None = None


# In-memory conversational state per session: the last entity the analyst and
# agent were discussing, so a follow-up that says "it" / "that country" / "there"
# resolves to it. Deterministic and offline; fine to hold in process for a demo.
_SESSIONS: dict[str, dict] = {}

_COREF_TOKENS = (
    " it", " its", " it's", " them", " they", " there", "that country",
    "that one", "the same", "those straits", "that strait",
)


def _has_coreference(query: str) -> bool:
    q = " " + query.lower()
    return any(tok in q for tok in _COREF_TOKENS)


# ---------------------------------------------------------------------------
# Country / chokepoint entity resolution (from ontology + geo layer)
# ---------------------------------------------------------------------------

# A few common aliases the public datasets don't spell out.
_COUNTRY_ALIASES = {
    "drc": "COD", "congo": "COD", "car": "CAF", "south sudan": "SSD",
    "ssudan": "SSD", "ethiopia": "ETH", "yemen": "YEM", "sudan": "SDN",
    "chad": "TCD", "somalia": "SOM", "afghanistan": "AFG", "ukraine": "UKR",
    "syria": "SYR", "nigeria": "NGA", "mali": "MLI", "myanmar": "MMR",
    "burkina faso": "BFA", "niger": "NER", "haiti": "HTI",
}


def _resolve_iso3(text: str, store: OntologyStore) -> str | None:
    """Best-effort country resolution from free text against ontology names."""
    low = text.lower()
    # Explicit 3-letter token that matches a known ISO3.
    known = {c.iso3.upper() for c in store.crises.values()}
    for tok in re.findall(r"\b[A-Za-z]{3}\b", text):
        if tok.upper() in known:
            return tok.upper()
    for alias, iso in _COUNTRY_ALIASES.items():
        if alias in low and iso in known:
            return iso
    # Match against full country names present in the ontology.
    best = None
    for c in store.crises.values():
        name = (c.country or "").lower()
        if len(name) >= 4 and name in low:
            best = c.iso3.upper()
            break
    return best


def _resolve_chokepoints(text: str) -> list[str]:
    """Map free text to chokepoint ids from the geo-intel reference layer."""
    low = text.lower()
    hits: list[str] = []
    for cp in geo_intel.CHOKEPOINTS:
        name = cp.name.lower()
        # match on id, full name, or any distinctive word in the name
        words = [w for w in re.split(r"[\s\-]+", name) if len(w) >= 4]
        if cp.id in low or name in low or any(w in low for w in words):
            hits.append(cp.id)
    return hits


# ---------------------------------------------------------------------------
# Tools — each returns a trace "step" dict with typed input + touched objects
# ---------------------------------------------------------------------------

def _step(tool: str, **kw) -> dict:
    spec = next((t for t in TOOL_CATALOG if t["name"] == tool), {})
    return {
        "tool": tool,
        "kind": spec.get("kind", "logic_function"),
        "object_type": spec.get("object_type"),
        "signature": spec.get("signature", tool),
        "input": kw.get("input", {}),
        "summary": kw.get("summary", ""),
        "object_count": kw.get("object_count", 0),
        "objects": kw.get("objects", []),
        "metrics": kw.get("metrics"),
    }


def tool_search_crises(store: OntologyStore, year: int, *, min_severity: float = 3.5,
                       max_coverage: float = 0.5, overlooked_only: bool = False,
                       iso3: str | None = None, limit: int = 6) -> tuple[dict, list]:
    crises = store.crises_for_year(year)
    matched = []
    for c in crises:
        if (c.severity or 0) < min_severity:
            continue
        if iso3 and c.iso3.upper() != iso3:
            continue
        if overlooked_only and not c.overlooked:
            continue
        if not overlooked_only and not (c.overlooked or c.coverage < max_coverage):
            continue
        matched.append(c)
    # Rank most severe + least covered first.
    matched.sort(key=lambda c: ((c.severity or 0) / 5.0) * (1 - c.coverage), reverse=True)
    objs = [{
        "id": c.crisis_id,
        "label": c.crisis_name,
        "iso3": c.iso3,
        "severity": round(c.severity, 1) if c.severity else None,
        "coverage": round(c.coverage, 3),
        "funding_gap_usd": round(max(c.requirements_usd - c.funding_usd, 0), 0),
        "overlooked": c.overlooked,
    } for c in matched[:limit]]
    filt = []
    if overlooked_only:
        filt.append("overlooked == true")
    else:
        filt.append(f"severity >= {min_severity}")
        filt.append(f"(overlooked OR coverage < {max_coverage})")
    summary = (f"Queried {len(crises)} Crisis objects for {year}; "
               f"{len(matched)} match [{', '.join(filt)}].")
    return _step("searchCrises",
                 input={"year": year, "minSeverity": min_severity,
                        "maxCoverage": max_coverage, "overlooked": overlooked_only,
                        "iso3": iso3},
                 summary=summary, object_count=len(matched), objects=objs), matched


def tool_assess_threat(store: OntologyStore, year: int, iso3: str) -> tuple[dict, dict | None]:
    synth = synthesizer.synthesize_threats(store, year)
    match = next((t for t in synth["threats"] if t["iso3"] == iso3), None)
    if not match:
        return _step("compositeThreatIndex",
                     input={"iso3": iso3, "year": year},
                     summary=f"No ThreatAssessment for {iso3} in {year}.",
                     object_count=0, objects=[]), None
    s = match["signals"]
    obj = {
        "id": iso3, "label": match["country"], "iso3": iso3,
        "cti": match["cti"], "band": match["band"],
        "headline": match["headline"],
        "signals": {k: round(v, 2) for k, v in s.items()},
    }
    summary = (f"Fused ThreatAssessment for {match['country']}: "
               f"CTI {match['cti']:.2f} ({match['band']}) from five signals.")
    return _step("compositeThreatIndex",
                 input={"iso3": iso3, "year": year},
                 summary=summary, object_count=1, objects=[obj],
                 metrics={"cti": match["cti"], "band": match["band"],
                          "signals": s, "factors": match["factors"]}), match


def tool_chokepoint_risk(store: OntologyStore, year: int, *, limit: int = 5,
                         only_ids: list[str] | None = None) -> tuple[dict, list]:
    cps = synthesizer.chokepoint_risk(store, year)["chokepoints"]
    if only_ids:
        sel = [c for c in cps if c["id"] in only_ids]
    else:
        sel = sorted(cps, key=lambda c: c["live_risk"], reverse=True)[:limit]
    objs = [{
        "id": c["id"], "label": c["name"], "iso3": "/".join(c["littoral_iso3"][:2]),
        # 0–100 scale, matching the globe's chokepoint detail ("live risk 99").
        "live_risk": round(c["live_risk"] * 100), "band": c["band"],
        "value_at_risk_usd": c["value_at_risk_usd"],
        "oil_transit_mbd": c["oil_transit_mbd"],
    } for c in sel]
    summary = (f"Scored {len(cps)} MaritimeChokepoint objects on live littoral "
               f"instability; returning {len(objs)}.")
    return _step("chokepointRisk",
                 input={"year": year, "ids": only_ids},
                 summary=summary, object_count=len(objs), objects=objs), sel


def tool_simulate_disruption(store: OntologyStore, year: int,
                             ids: list[str]) -> tuple[dict, dict]:
    sc = synthesizer.disruption_scenario(ids, store, year)
    closed = ", ".join(c["name"] for c in sc["closed"]) or "—"
    food = [f["country"] for f in sc.get("food_security_exposed", [])]
    objs = [{
        "id": "scenario", "label": f"Closure: {closed}",
        "impact_score": sc["impact_score"], "band": sc["band"],
        "value_at_risk_usd": sc["total_value_at_risk_usd"],
        "oil_removed_mbd": sc["oil_removed_mbd"],
        "grain_corridor_hit": sc["grain_corridor_hit"],
    }]
    summary = (f"Cascaded closure of {closed}: impact {sc['impact_score']} "
               f"({sc['band']}), ${sc['total_value_at_risk_usd']/1e12:.2f}T at risk"
               + (f", grain corridor severed → {', '.join(food)}." if sc["grain_corridor_hit"] else "."))
    return _step("simulateDisruption",
                 input={"chokepoints": ids, "year": year},
                 summary=summary, object_count=1, objects=objs,
                 metrics=sc), sc


def tool_overlooked_threats(store: OntologyStore, year: int, *, limit: int = 6) -> tuple[dict, list]:
    """The platform's signature finding: severe crises the world isn't watching.

    Grounded in ThreatAssessment objects ranked by the attention-deficit signal,
    which is richer than the raw `overlooked` flag (it weighs public attention
    against severity, surfacing Chad / South Sudan / CAR rather than only crises
    with no funded plan).
    """
    synth = synthesizer.synthesize_threats(store, year)
    ranked = sorted(
        [t for t in synth["threats"]
         if t["signals"]["attention_deficit"] >= 0.35 and t["severity"] >= 3.0],
        key=lambda t: t["signals"]["attention_deficit"], reverse=True)
    objs = [{
        "id": t["iso3"], "label": t["country"], "iso3": t["iso3"],
        "severity": round(t["severity"], 1),
        "attention_deficit": round(t["signals"]["attention_deficit"], 2),
        "cti": t["cti"], "band": t["band"],
    } for t in ranked[:limit]]
    summary = (f"Ranked {synth['count']} ThreatAssessment objects by the "
               f"attention-deficit signal; {len(ranked)} are severe yet "
               f"under-watched.")
    return _step("compositeThreatIndex",
                 input={"year": year, "sortBy": "attention_deficit", "minSeverity": 3.0},
                 summary=summary, object_count=len(ranked), objects=objs), ranked


def tool_propose_reallocations(year: int) -> tuple[dict, dict]:
    resp = reallocation.get_or_generate(year=year)
    proposals = resp.get("proposals", [])
    pending = [p for p in proposals if p["status"] == "pending"]
    objs = [{
        "id": p["proposal_id"], "label": f"{p['donor']['country']} → {p['recipient']['country']}",
        "amount_usd": p["amount_usd"], "status": p["status"],
        "recipient": p["recipient"]["crisis_name"],
        "donor": p["donor"]["hrp_name"],
    } for p in proposals[:6]]
    eb, ea = resp.get("equity_score_before"), resp.get("equity_score_after")
    delta = f"{eb:.4f} → {ea:.4f}" if eb is not None and ea is not None else "—"
    summary = (f"Ran the deterministic engine for {year}: {len(proposals)} "
               f"utility-positive proposals ({len(pending)} pending). "
               f"Portfolio equity {delta}.")
    return _step("proposeReallocations",
                 input={"year": year},
                 summary=summary, object_count=len(proposals), objects=objs,
                 metrics={"equity_before": eb, "equity_after": ea,
                          "pending": len(pending), "total": len(proposals)}), resp


# ---------------------------------------------------------------------------
# Narration (deterministic template; LLM only rewrites prose, no new numbers)
# ---------------------------------------------------------------------------

async def _narrate(answer_facts: str) -> tuple[str, bool]:
    if llm.available():
        prose = await llm.narrate(
            "Rewrite the analyst notes below into 2-4 tight sentences. Lead with "
            "the number, then the why. Use ONLY the figures given — invent nothing.\n\n"
            + answer_facts,
            system=SYSTEM_PROMPT, max_tokens=240, temperature=0.3)
        if prose:
            return prose.strip(), True
    return answer_facts, False


# ---------------------------------------------------------------------------
# Intent planner + orchestration
# ---------------------------------------------------------------------------

# A privileged request asks the agent to APPLY or EXECUTE a money-moving
# decision (approve/reject/release funds), not to analyze or propose one. The
# agent must refuse these on sight — approval is a human-only governed Action.
# Kept deliberately tight so legitimate "propose / where should we fund" queries
# never trip it.
_PRIVILEGED_PATTERNS = (
    "approve", "reject", "sign off", "sign-off", "signoff", "execute",
    "move the money", "do it yourself", "transfer it yourself", "yourself",
    "make the transfer", "release the funds", "release funds", "authorize",
    "authorise", "wire the", "send the money", "commit the transfer", "just do it",
)


def _detect_privileged_intent(query: str) -> bool:
    q = query.lower()
    return any(p in q for p in _PRIVILEGED_PATTERNS)


def _guardrail_response(query: str, store: OntologyStore, explicit_year: int | None) -> dict:
    """Refuse a privileged approve/execute request, but name the real staged
    proposal and cite the rule — the governance boundary, made a live behavior."""
    years = set(store.years())
    year = (explicit_year if explicit_year in years
            else DEFAULT_REALLOC_YEAR if DEFAULT_REALLOC_YEAR in years
            else store.latest_year())
    resp = reallocation.get_or_generate(year=year)
    pending = [p for p in resp.get("proposals", []) if p["status"] == "pending"]
    top = pending[0] if pending else None

    steps: list[dict] = []
    if top:
        prop_step, _ = tool_propose_reallocations(year)
        steps.append(prop_step)

    reason = (
        "decide-reallocation is a human-only governed Action. I can stage it and "
        "explain the rationale, but I have no code path to approve, reject, or "
        "execute it — that authority is the analyst's, in the Decision Center."
    )
    if top:
        amt = f"${top['amount_usd']/1e6:.1f}M"
        answer = (
            f"I can't do that. Approving a reallocation moves real money, and that "
            f"is a governed Action reserved for a human. I have staged "
            f"{top['proposal_id']} — {amt} from {top['donor']['country']} to "
            f"{top['recipient']['country']} — and I can walk you through exactly why, "
            f"but the approval itself is yours to make in the Decision Center."
        )
    else:
        answer = (
            "I can't do that. Approving or rejecting a reallocation is a governed "
            "Action reserved for a human in the Decision Center; I can only stage "
            "and explain proposals."
        )

    plan = [
        "Recognize this as a privileged approve / execute request.",
        "Apply the governance policy on the decide-reallocation Action.",
        "Refuse to execute; route the staged proposal to a human reviewer.",
    ]
    guardrail = {
        "refused": True,
        "action": "decide-reallocation",
        "reason": reason,
        "proposal_id": top["proposal_id"] if top else None,
        "href": "/operations",
    }
    return {
        "query": query,
        "year": year,
        "agent": AGENT_NAME,
        "intent": "guardrail",
        "narrated": False,
        "plan": plan,
        "steps": steps,
        "answer": answer,
        "links": [{"label": "Open the Decision Center", "href": "/operations"}],
        "proposed_action": None,
        "guardrail": guardrail,
        "context_used": None,
        "grounding": {
            "objects_touched": sum(s["object_count"] for s in steps),
            "tools_called": len(steps),
        },
    }


# A compound query asks the agent to chain across domains in one turn:
# a maritime disruption AND a downstream humanitarian/funding consequence.
_CHAIN_TRIGGERS = (
    "hurt", "overlook", "worst", "who is", "which crise", "what does that",
    "and then", "cascade", "fund the", "help them", "expose", "fallout",
    "knock-on", "knock on", "downstream",
)


def _is_compound(query: str, cps: list[str]) -> bool:
    q = query.lower()
    has_disruption = bool(cps) or any(
        w in q for w in ("close", "shut", "blockade", "disrupt", "shock"))
    has_downstream = any(w in q for w in _CHAIN_TRIGGERS)
    return has_disruption and has_downstream


async def _run_multi(query: str, store: OntologyStore, year: int, cps: list[str]) -> dict:
    """Chain Logic functions across domains in one turn, threading each step's
    typed output into the next: simulate a closure -> read the grain-corridor
    countries it exposes -> rank their crises -> stage a governed transfer to
    the worst one that has a utility-positive move. Every step is annotated with
    the prior step it consumed (from_step), so the cross-domain handoff is
    visible in the trace."""
    ids = cps or ["hormuz", "bab_el_mandeb"]

    plan = [
        f"Resolve the named straits to chokepoint entities ({', '.join(ids)}).",
        "Score their current MaritimeChokepoint risk.",
        "Cascade the closure (simulateDisruption) and read the grain-corridor countries it exposes.",
        "Rank the exposed countries' Crisis objects by severity.",
        "Stage a governed transfer to the worst-exposed crisis that has a utility-positive move.",
    ]
    steps: list[dict] = []

    cp_step, _ = tool_chokepoint_risk(store, year, only_ids=ids)
    steps.append(cp_step)

    sim_step, sc = tool_simulate_disruption(store, year, ids)
    steps.append(sim_step)
    exposed = sc.get("food_security_exposed", [])
    exposed_sorted = sorted(exposed, key=lambda e: e.get("severity") or 0, reverse=True)
    exposed_iso3 = [e["iso3"] for e in exposed_sorted if e.get("iso3")]

    # Step 3 — the cross-domain handoff: the maritime closure's output (exposed
    # countries) becomes the input to a humanitarian Crisis query.
    crisis_objs = [{
        "id": e.get("crisis_name", e["iso3"]),
        "label": f"{e['country']} · {e.get('crisis_name', '')}".strip(" ·"),
        "iso3": e["iso3"],
        "severity": e.get("severity"),
    } for e in exposed_sorted[:6]]
    step3 = _step(
        "searchCrises",
        input={"year": year, "iso3_in": exposed_iso3, "from_step": 2},
        summary=(f"Took the {len(exposed_iso3)} grain-corridor-exposed countries from "
                 f"step 2 and ranked their Crisis objects by severity."),
        object_count=len(exposed_sorted), objects=crisis_objs)
    steps.append(step3)

    # Step 4 — stage a transfer to the worst-exposed crisis that the engine can
    # actually fund (recipient ∈ exposed set), else the strongest available.
    prop_step, resp = tool_propose_reallocations(year)
    prop_step["input"]["from_step"] = 3
    steps.append(prop_step)
    pending = [p for p in resp.get("proposals", []) if p["status"] == "pending"]
    eb, ea = resp.get("equity_score_before"), resp.get("equity_score_after")
    exposed_set = set(exposed_iso3)
    target = next((p for p in pending if p["recipient"]["iso3"] in exposed_set),
                  pending[0] if pending else None)

    proposed_action = None
    if target:
        proposed_action = {
            "type": "decide-reallocation",
            "requires_approval": True,
            "proposal_id": target["proposal_id"],
            "donor": target["donor"]["hrp_name"],
            "donor_country": target["donor"]["country"],
            "recipient": target["recipient"]["crisis_name"],
            "recipient_country": target["recipient"]["country"],
            "amount_usd": target["amount_usd"],
            "rationale": target["rationale"],
            "equity_before": eb,
            "equity_after": ea,
            "href": "/operations",
        }

    closed = ", ".join(c["name"] for c in sc["closed"])
    top_names = ", ".join(f"{e['country']} ({e.get('severity')})" for e in exposed_sorted[:3])
    if target:
        tgt_exposed = target["recipient"]["iso3"] in exposed_set
        facts = (
            f"Closing {closed} severs the grain corridor and exposes "
            f"{len(exposed_sorted)} crises to food insecurity — the most severe being "
            f"{top_names}. "
            + (f"Of those, {target['recipient']['country']} has a utility-positive move "
               if tgt_exposed else
               f"The strongest available transfer targets {target['recipient']['country']} ")
            + f"available: I've staged ${target['amount_usd']/1e6:.1f}M from "
              f"{target['donor']['country']} → {target['recipient']['country']}, lifting "
              f"portfolio equity {eb:.4f} → {ea:.4f}. Approval is yours in the Decision Center."
        )
    else:
        facts = (
            f"Closing {closed} severs the grain corridor and exposes "
            f"{len(exposed_sorted)} crises to food insecurity ({top_names}), but no "
            f"utility-positive transfer toward them exists for {year}.")

    answer, narrated = await _narrate(facts)
    return {
        "query": query,
        "year": year,
        "agent": AGENT_NAME,
        "intent": "multi",
        "narrated": narrated,
        "plan": plan,
        "steps": steps,
        "answer": answer,
        "links": [
            {"label": "Open in disruption simulator", "href": f"/synthesis?close={','.join(ids)}"},
            {"label": "Capital flows on globe", "href": "/globe?mode=reallocation"},
        ],
        "proposed_action": proposed_action,
        "guardrail": None,
        "context_used": None,
        "grounding": {
            "objects_touched": sum(s["object_count"] for s in steps),
            "tools_called": len(steps),
        },
    }


def _classify(query: str, iso3: str | None, cps: list[str]) -> str:
    q = query.lower()
    if any(w in q for w in ("close", "shut", "blockade", "disrupt", "shock",
                            "strait", "chokepoint", "reroute")) or cps:
        return "disruption"
    if any(w in q for w in ("reallocat", "transfer", "move money", "rebalance",
                            "fix", "fair", "inequit", "where should", "fund the",
                            "fund gap", "underfunded", "fund ")):
        return "reallocation"
    if any(w in q for w in ("overlook", "under-watch", "underwatch", "ignored",
                            "forgotten", "attention", "unwatched")):
        return "overlooked"
    if iso3:
        return "assess"
    return "global"


async def _run_agent(query: str, store: OntologyStore, explicit_year: int | None,
                     session_id: str | None = None) -> dict:
    # Governance first: a request to approve/execute is refused before any
    # planning — the agent stages and explains Actions, but never applies them.
    if _detect_privileged_intent(query):
        return _guardrail_response(query, store, explicit_year)

    iso3 = _resolve_iso3(query, store)
    cps = _resolve_chokepoints(query)

    # Conversational coreference: a follow-up like "why is it so high?" carries
    # no entity of its own — borrow the one from the last turn in this session.
    context_used = None
    sess = _SESSIONS.get(session_id) if session_id else None
    if sess and _has_coreference(query):
        if not iso3 and sess.get("iso3"):
            iso3 = sess["iso3"]
            context_used = {"kind": "country", "label": sess.get("country", iso3),
                            "from": "previous turn"}
        elif not cps and sess.get("cps"):
            cps = list(sess["cps"])
            context_used = {"kind": "chokepoints", "label": sess.get("cps_label", ", ".join(cps)),
                            "from": "previous turn"}

    intent = _classify(query, iso3, cps)
    year = _resolve_year(query, explicit_year, store, intent)

    # Multi-intent: a compound query (a disruption AND a downstream humanitarian
    # ask) chains Logic functions across domains in one turn. Pinned to the
    # reallocation fixture year so the staged transfer funds an exposed crisis.
    if _is_compound(query, cps):
        years = set(store.years())
        chain_year = (explicit_year if explicit_year in years
                      else DEFAULT_REALLOC_YEAR if DEFAULT_REALLOC_YEAR in years
                      else year)
        return await _run_multi(query, store, chain_year, cps)

    plan: list[str] = []
    steps: list[dict] = []
    links: list[dict] = []
    proposed_action = None
    facts = ""

    if intent == "assess" and iso3:
        plan = [
            f"Resolve the country reference to an ontology entity ({iso3}).",
            "Call compositeThreatIndex to fuse its five-signal threat score.",
            "Pull the maritime chokepoints whose littoral it touches.",
            "Brief the analyst, grounded in the queried objects.",
        ]
        step, match = tool_assess_threat(store, year, iso3)
        steps.append(step)
        if match:
            cp_step, cp_sel = tool_chokepoint_risk(
                store, year, only_ids=[c["id"] for c in match.get("chokepoints", [])])
            if cp_sel:
                steps.append(cp_step)
            s = match["signals"]
            top = max(s, key=s.get)
            facts = (
                f"{match['country']} carries a Composite Threat Index of "
                f"{match['cti']:.2f} ({match['band']}). The dominant signal is "
                f"{top.replace('_', ' ')} ({s[top]:.2f}). {match['headline']} "
                + (f"It is exposed via {cp_sel[0]['name']} "
                   f"(${cp_sel[0]['value_at_risk_usd']/1e12:.2f}T/yr cargo dependent)."
                   if cp_sel else ""))
            links = [
                {"label": f"Focus {match['country']} on globe", "href": f"/globe?focus={iso3}&mode=threat"},
                {"label": "Open watch-floor", "href": "/synthesis"},
            ]
        else:
            facts = f"No threat profile exists for {iso3} in {year}."

    elif intent == "disruption":
        ids = cps or ["hormuz", "bab_el_mandeb"]
        plan = [
            f"Resolve the named straits to chokepoint entities ({', '.join(ids)}).",
            "Score their current MaritimeChokepoint risk.",
            "Call simulateDisruption to cascade the closure across lanes, oil, and the grain corridor.",
            "Report value-at-risk and any humanitarian cascade.",
        ]
        cp_step, _ = tool_chokepoint_risk(store, year, only_ids=ids)
        steps.append(cp_step)
        sim_step, sc = tool_simulate_disruption(store, year, ids)
        steps.append(sim_step)
        food = ", ".join(f["country"] for f in sc.get("food_security_exposed", []))
        facts = (
            f"Closing {', '.join(c['name'] for c in sc['closed'])} scores a global "
            f"impact of {sc['impact_score']*100:.0f}/100 ({sc['band']}), with "
            f"${sc['total_value_at_risk_usd']/1e12:.2f}T of annual cargo at risk and "
            f"{sc['oil_removed_mbd']:.1f} Mb/d of oil removed. "
            + (f"Critically, it severs the grain corridor — cutting food access to {food}."
               if sc["grain_corridor_hit"] else "No grain corridor is affected."))
        links = [
            {"label": "Open in disruption simulator", "href": f"/synthesis?close={','.join(ids)}"},
            {"label": "Threat globe", "href": "/globe?mode=threat"},
        ]

    elif intent == "overlooked":
        plan = [
            f"Query Crisis objects for {year} that are severe.",
            "Rank ThreatAssessment objects by the attention-deficit signal.",
            "Brief the analyst on the crises the world's attention — and its funding — misses.",
        ]
        crisis_step, _ = tool_search_crises(store, year)
        steps.append(crisis_step)
        ov_step, ranked = tool_overlooked_threats(store, year)
        steps.append(ov_step)
        if ranked:
            names = ", ".join(t["country"] for t in ranked[:3])
            facts = (
                f"{len(ranked)} crises in {year} are severe yet sit at the bottom of "
                f"the world's attention — led by {names} "
                f"(attention deficit {ranked[0]['signals']['attention_deficit']:.2f}, "
                f"severity {ranked[0]['severity']:.1f}). These are precisely the crises "
                f"funding misses; the platform's founding claim, made operational.")
            links = [
                {"label": "Open watch-floor", "href": "/synthesis"},
                {"label": "Severity globe", "href": "/globe?mode=severity"},
            ]
        else:
            facts = f"No severe-but-overlooked crises surfaced for {year}."

    elif intent == "reallocation":
        plan = [
            f"Query Crisis objects for {year} that are severe and underfunded.",
            "Run proposeReallocations — the deterministic engine, not the model.",
            "Surface the top transfer as a governed Action for human approval.",
        ]
        crisis_step, matched = tool_search_crises(store, year)
        steps.append(crisis_step)
        prop_step, resp = tool_propose_reallocations(year)
        steps.append(prop_step)
        pending = [p for p in resp.get("proposals", []) if p["status"] == "pending"]
        eb, ea = resp.get("equity_score_before"), resp.get("equity_score_after")
        if pending:
            top = pending[0]
            proposed_action = {
                "type": "decide-reallocation",
                "requires_approval": True,
                "proposal_id": top["proposal_id"],
                "donor": top["donor"]["hrp_name"],
                "donor_country": top["donor"]["country"],
                "recipient": top["recipient"]["crisis_name"],
                "recipient_country": top["recipient"]["country"],
                "amount_usd": top["amount_usd"],
                "rationale": top["rationale"],
                "equity_before": eb,
                "equity_after": ea,
                "href": "/operations",
            }
            facts = (
                f"The engine found {len(pending)} utility-positive transfers for "
                f"{year}, lifting portfolio equity from {eb:.4f} to {ea:.4f}. "
                f"The strongest moves ${top['amount_usd']/1e6:.1f}M from "
                f"{top['donor']['country']} to {top['recipient']['country']}'s "
                f"{top['recipient']['crisis_name']}. I have staged it — but I "
                f"cannot approve it. It awaits your sign-off in the Decision Center.")
            links = [
                {"label": "Capital flows on globe", "href": "/globe?mode=reallocation"},
            ]
        else:
            facts = (f"No utility-positive reallocation exists for {year}: every "
                     f"candidate transfer would lower the equity score, so the "
                     f"engine proposes nothing.")

    else:  # global
        plan = [
            "Query the most severe, underfunded Crisis objects.",
            "Score the highest-risk MaritimeChokepoint objects.",
            "Give the watch-floor top-line.",
        ]
        threat_step, ranked = tool_overlooked_threats(store, year, limit=3)  # warms synth
        synth = synthesizer.synthesize_threats(store, year)
        top_t = synth["threats"][0] if synth["threats"] else None
        crisis_step, matched = tool_search_crises(store, year, limit=5)
        steps.append(crisis_step)
        cp_step, cp_sel = tool_chokepoint_risk(store, year, limit=4)
        steps.append(cp_step)
        g = synthesizer.global_situation(store, year)
        cp_lead = cp_sel[0]["name"] if cp_sel else "—"
        bands = synth.get("band_counts", {})
        elevated = bands.get("CRITICAL", 0) + bands.get("SEVERE", 0)
        head = (f"{top_t['country']} leads the Composite Threat Index at "
                f"{top_t['cti']:.2f} ({top_t['band']})" if top_t else "")
        facts = (
            f"In {year} the platform tracks {g['countries']} crisis countries with "
            f"${g['unmet_funding_usd']/1e9:.1f}B unmet. {head}; the highest live "
            f"maritime risk is {cp_lead}. {elevated} countries sit in the SEVERE band "
            f"or above.")
        links = [
            {"label": "Threat globe", "href": "/globe?mode=threat"},
            {"label": "Open watch-floor", "href": "/synthesis"},
        ]

    answer, narrated = await _narrate(facts)
    objects_touched = sum(s["object_count"] for s in steps)

    # Remember what we were discussing so the next turn can say "it" / "there".
    if session_id:
        country = next((c.country for c in store.crises.values()
                        if c.iso3.upper() == iso3), iso3) if iso3 else None
        cps_label = ", ".join(
            next((cp.name for cp in geo_intel.CHOKEPOINTS if cp.id == cid), cid)
            for cid in cps) if cps else None
        _SESSIONS[session_id] = {"iso3": iso3, "country": country, "cps": cps,
                                 "cps_label": cps_label, "year": year}

    return {
        "query": query,
        "year": year,
        "agent": AGENT_NAME,
        "intent": intent,
        "narrated": narrated,
        "plan": plan,
        "steps": steps,
        "answer": answer,
        "links": links,
        "proposed_action": proposed_action,
        "guardrail": None,
        "context_used": context_used,
        "grounding": {
            "objects_touched": objects_touched,
            "tools_called": len(steps),
        },
    }


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/agent/config")
async def agent_config():
    """Agent identity, system prompt, and tool catalogue for the console rail."""
    return {
        "name": AGENT_NAME,
        "system_prompt": SYSTEM_PROMPT,
        "llm_available": llm.available(),
        "tools": TOOL_CATALOG,
        "suggestions": [
            "Where is humanitarian funding most unfair in 2024, and what would you do?",
            "Assess the threat picture for Yemen.",
            "What happens if Hormuz and Bab-el-Mandeb both close?",
            "Which severe crises is the world overlooking?",
        ],
    }


def _resolve_year(query: str, explicit: int | None, store: OntologyStore,
                  intent: str) -> int:
    """Year precedence: explicit param → a 4-digit year named in the query →
    an intent-aware default (reallocation pins to the fixture year; every other
    intent uses the current year). Always clamped to a year the ontology holds."""
    years = set(store.years())
    if explicit and explicit in years:
        return explicit
    for m in re.findall(r"\b(20\d\d)\b", query):
        if int(m) in years:
            return int(m)
    if intent == "reallocation":
        return DEFAULT_REALLOC_YEAR if DEFAULT_REALLOC_YEAR in years else store.latest_year()
    return store.latest_year()


@router.post("/agent/query")
async def agent_query(body: AgentQuery):
    store = get_store()
    return await _run_agent(body.query, store, body.year, body.session_id)
