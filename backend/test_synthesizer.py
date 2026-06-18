"""Port-verification + invariant tests for the multi-domain synthesizer.

These pin the fusion math an AIP Logic port must reproduce (see
foundry/aip/synthesizer_functions.md): CTI weights, banding, chokepoint
risk escalation, disruption cascade, and determinism.

Run:  cd backend && python3 -m pytest test_synthesizer.py -q
  or: python3 test_synthesizer.py
"""

import math

from services import geo_intel, synthesizer
from services.ontology import get_store


def test_cti_weights_sum_to_one():
    w = (synthesizer.W_SEVERITY + synthesizer.W_FUNDING
         + synthesizer.W_ATTENTION + synthesizer.W_CONFLICT + synthesizer.W_MARITIME)
    assert abs(w - 1.0) < 1e-9, f"weights sum to {w}, not 1.0"


def test_cti_equals_weighted_signal_blend():
    """Every CTI must equal the weighted blend of its five signals exactly."""
    store = get_store()
    res = synthesizer.synthesize_threats(store)
    for t in res["threats"]:
        s = t["signals"]
        expected = (
            synthesizer.W_SEVERITY * s["severity"]
            + synthesizer.W_FUNDING * s["funding_deficit"]
            + synthesizer.W_ATTENTION * s["attention_deficit"]
            + synthesizer.W_CONFLICT * s["conflict"]
            + synthesizer.W_MARITIME * s["maritime"]
        )
        assert abs(t["cti"] - round(expected, 4)) < 1e-4, (
            f"{t['iso3']}: cti {t['cti']} != blend {expected:.4f}"
        )


def test_threats_are_sorted_and_banded():
    res = synthesizer.synthesize_threats(get_store())
    ctis = [t["cti"] for t in res["threats"]]
    assert ctis == sorted(ctis, reverse=True), "threats not sorted by CTI desc"
    for t in res["threats"]:
        assert t["band"] == synthesizer._band(t["cti"])
        for v in t["signals"].values():
            assert 0.0 <= v <= 1.0


def test_yemen_couples_crisis_and_chokepoint():
    """The signature fusion: Yemen carries both a severe crisis and control
    of Bab-el-Mandeb, so its maritime signal must be non-zero."""
    res = synthesizer.synthesize_threats(get_store())
    yem = next((t for t in res["threats"] if t["iso3"] == "YEM"), None)
    assert yem is not None
    assert yem["signals"]["maritime"] > 0.0
    assert any(cp["id"] == "bab_el_mandeb" for cp in yem["chokepoints"])


def test_chokepoint_risk_escalates_with_littoral_instability():
    """Live risk must be >= baseline, and Bab-el-Mandeb (Yemen littoral) must
    escalate above its baseline."""
    res = synthesizer.chokepoint_risk(get_store())
    by_id = {c["id"]: c for c in res["chokepoints"]}
    for c in res["chokepoints"]:
        assert c["live_risk"] >= c["baseline_risk"] - 1e-9
        assert c["live_risk"] <= 0.99 + 1e-9
    bam = by_id["bab_el_mandeb"]
    assert bam["live_risk"] > bam["baseline_risk"], "Yemen war should raise Bab-el-Mandeb"
    assert bam["band"] == "CRITICAL"


def test_disruption_strands_non_reroutable_straits():
    """Closing Hormuz (no seaborne bypass) must strand value, not reroute it."""
    res = synthesizer.disruption_scenario(["hormuz"], get_store())
    assert res["value_stranded_usd"] > 0
    assert res["oil_removed_mbd"] == geo_intel.chokepoints_by_id()["hormuz"].oil_transit_mbd


def test_disruption_grain_corridor_triggers_humanitarian_cascade():
    """Severing the Black Sea grain corridor (via the Bosphorus) must surface
    food-insecure crises and dedupe them by country."""
    res = synthesizer.disruption_scenario(["bosphorus"], get_store())
    assert res["grain_corridor_hit"] is True
    isos = [f["iso3"] for f in res["food_security_exposed"]]
    assert len(isos) == len(set(isos)), "food-security list has duplicate countries"
    assert all(f["severity"] >= 3.5 for f in res["food_security_exposed"])


def test_disruption_is_monotonic_in_closures():
    """Closing more straits cannot reduce the impact score."""
    store = get_store()
    one = synthesizer.disruption_scenario(["hormuz"], store)["impact_score"]
    two = synthesizer.disruption_scenario(["hormuz", "bosphorus"], store)["impact_score"]
    assert two >= one


def test_entity_graph_is_connected_and_typed():
    g = synthesizer.entity_graph(get_store(), top_n=12)
    node_ids = {n["id"] for n in g["nodes"]}
    assert g["node_count"] == len(node_ids), "duplicate node ids"
    for e in g["edges"]:
        assert e["source"] in node_ids and e["target"] in node_ids
    assert "country" in g["type_counts"] and "chokepoint" in g["type_counts"]


def test_synthesis_is_deterministic():
    store = get_store()
    a = synthesizer.synthesize_threats(store)
    b = synthesizer.synthesize_threats(store)
    assert [t["iso3"] for t in a["threats"]] == [t["iso3"] for t in b["threats"]]
    assert [t["cti"] for t in a["threats"]] == [t["cti"] for t in b["threats"]]


if __name__ == "__main__":
    import sys
    fns = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    failed = 0
    for fn in fns:
        try:
            fn()
            print(f"  PASS {fn.__name__}")
        except AssertionError as e:
            failed += 1
            print(f"  FAIL {fn.__name__}: {e}")
    print(f"\n{len(fns) - failed}/{len(fns)} passed")
    sys.exit(1 if failed else 0)
