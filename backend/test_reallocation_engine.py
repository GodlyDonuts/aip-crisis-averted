"""Port-verification fixture for the reallocation engine.

These are the exact numbers an AIP Logic port must reproduce (see
foundry/aip/logic_functions.md and foundry/README.md step 3). If this test
passes locally and the Foundry Logic function returns the same proposal set,
the port is faithful.

Run:  cd backend && python3 -m pytest test_reallocation_engine.py -q
  or: python3 test_reallocation_engine.py
"""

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


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"  {name}: OK")
    print("All engine fixture tests passed.")
