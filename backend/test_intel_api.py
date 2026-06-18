"""API-contract tests for the intelligence endpoints.

Exercises the FastAPI routes end to end (request → router → synthesizer →
response shape). Uses a plain TestClient without the lifespan so no
Databricks/Kafka/Foundry side effects run — the intel endpoints only need the
lazily-loaded local ontology store.

Run:  cd backend && python3 -m pytest test_intel_api.py -q
"""

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_summary_shape():
    r = client.get("/api/intel/summary")
    assert r.status_code == 200
    d = r.json()
    assert d["totals"]["countries_tracked"] > 0
    assert d["totals"]["chokepoints_tracked"] == 11
    assert {"CRITICAL", "SEVERE", "ELEVATED", "GUARDED"} >= set(d["band_counts"])
    assert len(d["top_threats"]) <= 8


def test_threats_sorted_and_bounded():
    r = client.get("/api/intel/threats?limit=10")
    assert r.status_code == 200
    threats = r.json()["threats"]
    assert len(threats) == 10
    ctis = [t["cti"] for t in threats]
    assert ctis == sorted(ctis, reverse=True)


def test_chokepoints_endpoint():
    r = client.get("/api/intel/chokepoints")
    assert r.status_code == 200
    cps = r.json()["chokepoints"]
    bam = next(c for c in cps if c["id"] == "bab_el_mandeb")
    assert bam["band"] == "CRITICAL"
    assert bam["value_at_risk_usd"] > 0


def test_scenario_endpoint_strands_hormuz():
    r = client.get("/api/intel/scenario?close=hormuz")
    assert r.status_code == 200
    d = r.json()
    assert d["value_stranded_usd"] > 0
    assert d["oil_removed_mbd"] == 21.0


def test_scenario_empty_is_graceful():
    r = client.get("/api/intel/scenario?close=")
    assert r.status_code == 200
    assert r.json()["impact_score"] == 0.0


def test_brief_endpoint_and_404():
    ok = client.get("/api/intel/brief?iso3=YEM")
    assert ok.status_code == 200
    assert ok.json()["band"] in {"CRITICAL", "SEVERE", "ELEVATED", "GUARDED"}
    missing = client.get("/api/intel/brief?iso3=ZZZ")
    assert missing.status_code == 404


def test_trajectory_endpoint():
    r = client.get("/api/intel/trajectory?iso3=YEM")
    assert r.status_code == 200
    series = r.json()["series"]
    assert len(series) >= 2
    assert all("cti" in p and "band" in p for p in series)


def test_graph_endpoint_integrity():
    r = client.get("/api/intel/graph?top_n=12")
    assert r.status_code == 200
    g = r.json()
    ids = {n["id"] for n in g["nodes"]}
    assert len(ids) == g["node_count"]
    for e in g["edges"]:
        assert e["source"] in ids and e["target"] in ids


def test_maritime_and_feed():
    m = client.get("/api/intel/maritime")
    assert m.status_code == 200
    assert len(m.json()["chokepoints"]) == 11
    f = client.get("/api/intel/feed")
    assert f.status_code == 200
    events = f.json()["events"]
    assert len(events) > 0
    assert all("kind" in e and "text" in e for e in events)
