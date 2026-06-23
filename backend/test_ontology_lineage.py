"""Lineage endpoint: every published figure must be reproducible from source.

These tests assert the core guarantee the UI sells — that a Crisis object's
aggregate fields are exactly the sum of its linked ResponsePlanAllocation rows,
recomputed on request, not stored.
"""

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def _lineage(object_type: str, oid: str, year: int):
    r = client.get(f"/api/ontology/lineage?type={object_type}&id={oid}&year={year}")
    assert r.status_code == 200, r.text
    return r.json()


def test_crisis_lineage_recomputes_to_published():
    d = _lineage("Crisis", "ETH001", 2024)
    assert d["object_type"] == "Crisis"
    assert d["primary_key"] == "Crisis:ETH001-2024"
    v = d["verification"]
    # The published aggregates equal the live re-derivation from source rows.
    assert v["matches"] is True
    assert v["recomputed_requirements_usd"] == v["published_requirements_usd"]
    assert v["recomputed_funding_usd"] == v["published_funding_usd"]


def test_crisis_aggregates_equal_sum_of_upstream_rows():
    d = _lineage("Crisis", "ETH001", 2024)
    upstream = d["upstream"]
    assert len(upstream) == d["link"]["traversed"] >= 1
    req = sum(u["requirements_usd"] for u in upstream)
    fund = sum(u["funding_usd"] for u in upstream)
    obj = d["object"]
    assert abs(req - obj["requirements_usd"]) < 1.0
    assert abs(fund - obj["funding_usd"]) < 1.0
    # Derived fields follow from the aggregates.
    assert abs(obj["funding_gap_usd"] - max(req - fund, 0)) < 1.0


def test_crisis_lineage_cites_named_providers():
    d = _lineage("Crisis", "ETH001", 2024)
    providers = {p["provider"] for p in d["source"]["providers"]}
    assert any("ACAPS" in p for p in providers)
    assert any("FTS" in p for p in providers)


def test_unknown_object_404s():
    r = client.get("/api/ontology/lineage?type=Crisis&id=ZZZ999&year=2024")
    assert r.status_code == 404


def test_bad_type_400s():
    r = client.get("/api/ontology/lineage?type=Dragon&id=X&year=2024")
    assert r.status_code == 400


def test_entity_resolution_fuses_independent_domains():
    r = client.get("/api/ontology/resolve?iso3=YEM")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["canonical"]["iso3"] == "YEM"
    # Yemen must resolve across separate feeds that never reference each other.
    assert {"Humanitarian", "Conflict", "Maritime"}.issubset(set(d["domains"]))
    # The genuine resolution case: a free-text conflict name with no ISO code.
    assert any(rec.get("free_text_name") for rec in d["records"] if rec["domain"] == "Conflict")
    assert 0 < d["confidence"] <= 0.99


def test_entity_resolution_unknown_404s():
    assert client.get("/api/ontology/resolve?iso3=ZZZ").status_code == 404
