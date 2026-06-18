"""Data-integrity tests for the curated geospatial intelligence layer.

The synthesizer's correctness rests on this reference data being internally
consistent — lanes must reference real chokepoints, coordinates must be valid,
scores must be in range. These guard against a future data edit silently
breaking the fusion.

Run:  cd backend && python3 -m pytest test_geo_intel.py -q
"""

from services import geo_intel
from services.synthesizer import REROUTE


def test_chokepoint_ids_unique():
    ids = [c.id for c in geo_intel.CHOKEPOINTS]
    assert len(ids) == len(set(ids)), "duplicate chokepoint id"


def test_coordinates_valid():
    for c in geo_intel.CHOKEPOINTS + geo_intel.CONFLICTS:
        assert -90 <= c.lat <= 90, f"{c.id} bad lat"
        assert -180 <= c.lng <= 180, f"{c.id} bad lng"
    for p in geo_intel.PORTS:
        assert -90 <= p.lat <= 90 and -180 <= p.lng <= 180, f"{p.id} bad coords"


def test_scores_in_range():
    for c in geo_intel.CHOKEPOINTS:
        assert 0 <= c.baseline_risk <= 1, f"{c.id} baseline_risk out of range"
        assert 0 <= c.trade_share <= 1, f"{c.id} trade_share out of range"
        assert c.oil_transit_mbd >= 0
    for k in geo_intel.CONFLICTS:
        assert 0 <= k.intensity <= 1, f"{k.id} intensity out of range"
        assert 2000 <= k.since <= 2026


def test_lanes_reference_real_chokepoints():
    valid = set(geo_intel.chokepoints_by_id())
    for lane in geo_intel.LANES:
        for cp in lane.chokepoints:
            assert cp in valid, f"lane {lane.id} references unknown chokepoint {cp}"
        assert lane.annual_value_usd > 0
        assert len(lane.waypoints) >= 2


def test_reroute_table_covers_every_chokepoint():
    for c in geo_intel.CHOKEPOINTS:
        assert c.id in REROUTE, f"REROUTE table missing {c.id}"


def test_littoral_states_are_iso3():
    for c in geo_intel.CHOKEPOINTS:
        for iso in c.littoral_iso3:
            assert len(iso) == 3 and iso.isupper(), f"{c.id} bad littoral code {iso}"


def test_serialization_roundtrips():
    # Every dataclass serializes to a JSON-friendly dict
    for c in geo_intel.CHOKEPOINTS:
        assert isinstance(geo_intel.serialize_chokepoint(c), dict)
    for lane in geo_intel.LANES:
        d = geo_intel.serialize_lane(lane)
        assert isinstance(d["waypoints"][0], dict) and "lat" in d["waypoints"][0]
