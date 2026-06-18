"""Generate the ontology backing datasets for Foundry upload.

Produces one CSV per ontology object type (see foundry/ontology/ontology.yml)
from the merged crisis_hrp_funding table, using the same object model the
backend serves locally (backend/services/ontology.py):

  out/crisis_snapshots.csv   -> Crisis object type
  out/plan_allocations.csv   -> ResponsePlanAllocation object type
  out/crisis_plan_links.csv  -> Crisis <-> ResponsePlanAllocation link table

Upload these to a Foundry enrollment as datasets (Files > Upload, or via
foundry/transforms/ontology_datasets.py if you prefer building them from the
raw CSV inside Foundry), then back each object type with its dataset in
Ontology Manager.

Usage:  python3 foundry/datasets/build_ontology_datasets.py
"""

import sys
from pathlib import Path

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from services.ontology import OntologyStore  # noqa: E402

OUT_DIR = Path(__file__).resolve().parent / "out"


def main() -> None:
    store = OntologyStore()
    store.load()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    crises = pd.DataFrame([
        {
            "crisis_key": f"{c.crisis_id}-{c.year}",   # primary key
            "crisis_id": c.crisis_id,
            "crisis_name": c.crisis_name,
            "iso3": c.iso3,
            "country": c.country,
            "year": c.year,
            "snapshot_month": c.month,
            "severity": c.severity,
            "total_affected": c.total_affected,
            "funding_usd": c.funding_usd,
            "requirements_usd": c.requirements_usd,
            "coverage": round(c.coverage, 4),
            "overlooked": c.overlooked,
            "attention_views": c.attention_views,
        }
        for c in store.crises.values()
    ]).sort_values(["year", "crisis_id"])

    plans = pd.DataFrame([
        {
            "plan_key": p.plan_key,                     # primary key
            "hrp_code": p.hrp_code,
            "hrp_name": p.hrp_name,
            "hrp_type": p.hrp_type,
            "iso3": p.iso3,
            "country": p.country,
            "year": p.year,
            "requirements_usd": p.requirements_usd,
            "funding_usd": p.funding_usd,
            "percent_funding": p.percent_funding,
        }
        for p in store.plans.values()
    ]).sort_values(["year", "plan_key"])

    links = pd.DataFrame([
        {
            "link_key": f"{p.plan_key}|{cid}",
            "plan_key": p.plan_key,
            "crisis_key": f"{cid}-{p.year}",
        }
        for p in store.plans.values()
        for cid in p.linked_crisis_ids
    ]).sort_values("link_key")

    for name, df in [("crisis_snapshots", crises),
                     ("plan_allocations", plans),
                     ("crisis_plan_links", links)]:
        path = OUT_DIR / f"{name}.csv"
        df.to_csv(path, index=False)
        print(f"  {path.relative_to(REPO_ROOT)}: {len(df)} rows")

    assert crises["crisis_key"].is_unique
    assert plans["plan_key"].is_unique
    assert links["link_key"].is_unique
    assert links["plan_key"].isin(plans["plan_key"]).all()
    assert links["crisis_key"].isin(crises["crisis_key"]).all()
    print("All primary keys unique, all links resolve.")


if __name__ == "__main__":
    main()
