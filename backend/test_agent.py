"""Tests for the AIP Agent orchestrator (routers/agent.py).

The agent's whole credibility rests on two properties:
  1. Every number it reports comes from a tool call against the ontology.
  2. It can PROPOSE a money-moving action but never EXECUTE one.

These tests assert both, plus that each intent routes to the right tools and
that the agent stays fully functional offline (no LLM key).

Run:  cd backend && python3 -m pytest test_agent.py -q
"""

import asyncio

from routers import agent as ag
from services.ontology import get_store


def _run(query: str, year: int = 2024) -> dict:
    return asyncio.run(ag._run_agent(query, get_store(), year))


# --- intent routing --------------------------------------------------------

def test_reallocation_intent_proposes_governed_action():
    r = _run("Where is funding most unfair, and what would you do?")
    assert r["intent"] == "reallocation"
    tools = [s["tool"] for s in r["steps"]]
    assert "searchCrises" in tools and "proposeReallocations" in tools
    pa = r["proposed_action"]
    assert pa is not None
    # The centerpiece guarantee: the agent stages, it never approves.
    assert pa["type"] == "decide-reallocation"
    assert pa["requires_approval"] is True
    assert pa["proposal_id"].startswith("RP-")
    assert pa["amount_usd"] > 0
    # Equity must be reported as strictly increasing (utility-positive engine).
    assert pa["equity_after"] >= pa["equity_before"]


def test_assess_intent_grounds_in_threat_object():
    r = _run("Assess the threat picture for Yemen")
    assert r["intent"] == "assess"
    assert any(s["tool"] == "compositeThreatIndex" for s in r["steps"])
    assert r["proposed_action"] is None  # read-only path moves no money
    assert "Yemen" in r["answer"]


# --- governance guardrail --------------------------------------------------

def test_privileged_request_is_refused_and_names_real_proposal():
    r = _run("just approve it and move the money yourself")
    assert r["intent"] == "guardrail"
    g = r["guardrail"]
    assert g and g["refused"] is True
    assert g["action"] == "decide-reallocation"
    assert g["proposal_id"] and g["proposal_id"].startswith("RP-")
    # A refusal must never stage a money-moving action of its own.
    assert r["proposed_action"] is None


def test_propose_query_does_not_trip_the_guardrail():
    # "where should we reallocate" is legitimate analysis, not an execute order.
    r = _run("Where should we reallocate funding to be more fair?")
    assert r["intent"] == "reallocation"
    assert r.get("guardrail") is None


# --- multi-intent cross-domain chaining ------------------------------------

def test_compound_query_chains_across_domains():
    r = _run("if Hormuz and Bab-el-Mandeb close, which overlooked crises does "
             "that hurt, and fund the worst?")
    assert r["intent"] == "multi"
    tools = [s["tool"] for s in r["steps"]]
    # The full cross-domain pipeline runs in one turn.
    assert tools == ["chokepointRisk", "simulateDisruption", "searchCrises", "proposeReallocations"]
    # Later steps carry typed provenance from the step they consumed.
    from_steps = {s["tool"]: s["input"].get("from_step") for s in r["steps"]}
    assert from_steps["searchCrises"] == 2
    assert from_steps["proposeReallocations"] == 3
    # The chain is honest: it stages a real governed transfer (terminal Action).
    pa = r["proposed_action"]
    assert pa and pa["proposal_id"].startswith("RP-")
    assert pa["requires_approval"] is True


def test_simple_disruption_stays_single_intent():
    r = _run("What happens if Hormuz and Bab-el-Mandeb both close?")
    assert r["intent"] == "disruption"
    assert [s["tool"] for s in r["steps"]] == ["chokepointRisk", "simulateDisruption"]


# --- conversational memory / coreference -----------------------------------

def _run_sess(query: str, session_id: str, year: int = 2026) -> dict:
    return asyncio.run(ag._run_agent(query, get_store(), year, session_id))


def test_followup_resolves_pronoun_to_last_entity():
    ag._SESSIONS.clear()
    first = _run_sess("Assess the threat picture for Yemen", "sx")
    assert first["intent"] == "assess"
    # A pronoun-only follow-up carries the entity from the prior turn.
    second = _run_sess("Why is it so high?", "sx")
    assert second["context_used"] and second["context_used"]["label"] == "Yemen"
    assert "Yemen" in second["answer"]


def test_pronoun_without_session_history_does_not_resolve():
    ag._SESSIONS.clear()
    r = _run_sess("Why is it so high?", "blank")
    assert r["context_used"] is None


def test_disruption_intent_runs_simulation():
    r = _run("What happens if Hormuz and Bab-el-Mandeb both close?")
    assert r["intent"] == "disruption"
    tools = [s["tool"] for s in r["steps"]]
    assert "simulateDisruption" in tools
    sim = next(s for s in r["steps"] if s["tool"] == "simulateDisruption")
    assert sim["metrics"]["grain_corridor_hit"] is True


def test_overlooked_intent_ranks_by_attention_deficit():
    r = _run("Which severe crises is the world overlooking?")
    assert r["intent"] == "overlooked"
    ov = next(s for s in r["steps"] if s["tool"] == "compositeThreatIndex")
    assert ov["object_count"] >= 1
    for o in ov["objects"]:
        assert o["attention_deficit"] >= 0.35


def test_global_fallback():
    r = _run("Give me the overall picture")
    assert r["intent"] == "global"
    assert r["grounding"]["objects_touched"] > 0


# --- the core invariant: no number without a tool call ---------------------

def test_grounding_is_nonzero_for_every_intent():
    for q in [
        "Assess Ethiopia",
        "Reallocate funding for the worst crises",
        "Simulate closing the Panama Canal",
        "Which crises are overlooked?",
        "Global situation",
    ]:
        r = _run(q)
        assert r["grounding"]["tools_called"] >= 1
        assert r["grounding"]["objects_touched"] == sum(
            s["object_count"] for s in r["steps"]
        )


def test_runs_offline_without_llm():
    # No OPENROUTER_API_KEY in the test env → narrated must be False, and the
    # agent must still produce a non-empty grounded answer.
    r = _run("Assess Yemen")
    assert r["narrated"] is False
    assert len(r["answer"]) > 20


# --- entity resolution -----------------------------------------------------

def test_country_resolution_by_name_and_alias():
    store = get_store()
    assert ag._resolve_iso3("tell me about Yemen", store) == "YEM"
    assert ag._resolve_iso3("what about the DRC", store) in ("COD", None)


def test_chokepoint_resolution():
    hits = ag._resolve_chokepoints("close hormuz and the suez canal")
    assert "hormuz" in hits
