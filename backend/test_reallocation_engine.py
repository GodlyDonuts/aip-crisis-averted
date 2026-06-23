"""Port-verification fixture for the reallocation engine.

These are the exact numbers an AIP Logic port must reproduce (see
foundry/aip/logic_functions.md and foundry/README.md step 3). If this test
passes locally and the Foundry Logic function returns the same proposal set,
the port is faithful.

Run:  cd backend && python3 -m pytest test_reallocation_engine.py -q
  or: python3 test_reallocation_engine.py
"""

import json

from services import reallocation
from services.ontology import get_store
from services.reallocation import generate_proposals


def test_2024_fixture():
    store = get_store()
    res = generate_proposals(store, 2024)

    assert len(res["proposals"]) == 8, f"expected 8 proposals, got {len(res['proposals'])}"
    assert res["equity_score_before"] == 0.7616
    assert res["equity_score_after"] == 0.8056

    top = res["proposals"][0]
    assert top["donor"]["iso3"] == "KEN"
    assert top["recipient"]["iso3"] == "ETH"
    assert top["amount_usd"] == 23_900_000.0


def test_equity_lineage_recomputes_published_score():
    from services import reallocation as rl
    d = rl.equity_lineage(2024)
    assert d["equity_before"] == 0.7616 and d["equity_after"] == 0.8056
    # The score re-derived from the per-crisis terms equals the published one.
    assert d["verified"] is True
    assert d["affected_count"] == len(d["terms"]) >= 1
    # Recipients gain, donors give up a little — both signs are present.
    contribs = [t["contribution"] for t in d["terms"]]
    assert any(c > 0 for c in contribs) and any(c < 0 for c in contribs)


def test_every_year_is_utility_positive():
    store = get_store()
    for year in store.years():
        res = generate_proposals(store, year)
        assert res["equity_score_after"] >= res["equity_score_before"], (
            f"{year}: equity decreased "
            f"{res['equity_score_before']} -> {res['equity_score_after']}"
        )


def test_proposals_are_deterministic():
    store = get_store()
    a = generate_proposals(store, 2024)["proposals"]
    b = generate_proposals(store, 2024)["proposals"]
    assert [p["proposal_id"] for p in a] == [p["proposal_id"] for p in b]
    assert [p["amount_usd"] for p in a] == [p["amount_usd"] for p in b]


def test_transfers_respect_bounds():
    store = get_store()
    for year in store.years():
        for p in generate_proposals(store, year)["proposals"]:
            donor = p["donor"]
            assert p["amount_usd"] >= 1_000_000
            assert p["amount_usd"] <= 0.15 * donor["funding_usd"] + 100_000  # rounding slack
            assert donor["iso3"] != p["recipient"]["iso3"]
            assert donor["max_linked_severity"] <= (p["recipient"]["severity"] or 0) - 0.5


# --- hash-chained tamper-evident ledger (uses a temp state file) -----------

def _build_chain(path, n=4):
    state = {"audit": []}
    for i in range(n):
        reallocation._audit(state, f"RP-{i}", "proposed", "engine", f"event {i}")
    path.write_text(json.dumps(state))
    return state


def test_ledger_links_genesis_then_prev_to_entry(tmp_path, monkeypatch):
    monkeypatch.setattr(reallocation, "STATE_PATH", tmp_path / "s.json")
    a = _build_chain(tmp_path / "s.json", 3)["audit"]
    assert a[0]["prev_hash"] == reallocation.GENESIS_HASH
    assert a[1]["prev_hash"] == a[0]["entry_hash"]
    assert a[2]["prev_hash"] == a[1]["entry_hash"]


def test_ledger_verifies_clean(tmp_path, monkeypatch):
    p = tmp_path / "s.json"
    monkeypatch.setattr(reallocation, "STATE_PATH", p)
    _build_chain(p, 5)
    v = reallocation.verify_ledger()
    assert v["valid"] is True
    assert v["broken_at"] is None
    assert v["checked"] == 5


def test_ledger_detects_one_byte_tamper(tmp_path, monkeypatch):
    p = tmp_path / "s.json"
    monkeypatch.setattr(reallocation, "STATE_PATH", p)
    _build_chain(p, 5)
    d = json.loads(p.read_text())
    d["audit"][2]["detail"] += "."  # alter one past entry after the fact
    p.write_text(json.dumps(d))
    v = reallocation.verify_ledger()
    assert v["valid"] is False
    assert v["broken_at"] == 2


def test_maker_checker_blocks_proposer_self_approval(tmp_path, monkeypatch):
    monkeypatch.setattr(reallocation, "STATE_PATH", tmp_path / "s.json")
    resp = reallocation.get_or_generate(year=2024, force=True)
    pid = resp["proposals"][0]["proposal_id"]
    # The engine (proposer) may not approve its own proposal.
    try:
        reallocation.decide(pid, "approve", None, "reallocation-engine")
        assert False, "proposer self-approval should be denied"
    except reallocation.PolicyDenied:
        pass
    # An analyst may, and the proposal commits.
    out = reallocation.decide(pid, "approve", None, "analyst")
    assert out["status"] == "approved"


def test_policy_check_reports_separation_of_duties(tmp_path, monkeypatch):
    monkeypatch.setattr(reallocation, "STATE_PATH", tmp_path / "s.json")
    resp = reallocation.get_or_generate(year=2024, force=True)
    pid = resp["proposals"][0]["proposal_id"]
    assert reallocation.policy_check(pid, "analyst", "analyst")["permitted"] is True
    engine = reallocation.policy_check(pid, "reallocation-engine", "analyst")
    assert engine["permitted"] is False
    assert engine["denied_reason"] == "Separation of duties"


def test_decision_receipt_binds_and_verifies(tmp_path, monkeypatch):
    monkeypatch.setattr(reallocation, "STATE_PATH", tmp_path / "s.json")
    resp = reallocation.get_or_generate(year=2024, force=True)
    pid = resp["proposals"][0]["proposal_id"]
    reallocation.decide(pid, "approve", "sign-off", "analyst")
    prov = reallocation.proposal_provenance(pid)
    assert prov["bound"] is True
    assert prov["verified"] is True
    r = prov["receipt"]
    assert all(r[k] for k in ("receipt_hash", "proposal_content_hash",
                              "engine_thresholds_digest", "dataset_fingerprint"))
    # The receipt hash is folded into the audit chain, which still verifies.
    assert reallocation.verify_ledger()["valid"] is True


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"  {name}: OK")
    print("All engine fixture tests passed.")
