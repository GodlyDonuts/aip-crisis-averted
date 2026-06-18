# backend/services/ontology.py
"""Local ontology store mirroring the Foundry ontology in foundry/ontology/.

Loads databricks/data/crisis_hrp_funding.csv into typed objects so the
backend reasons over the same object model that AIP does once the project
is deployed to a Foundry enrollment:

  Crisis                 <- one object per (crisis_id, year), latest month
  ResponsePlanAllocation <- one object per (hrp_code, iso3, year): the
                            country slice of an HRP's requirements/funding
  links: Crisis.plan_keys <-> ResponsePlanAllocation.linked_crisis_ids

Runs entirely from the local CSV — no Databricks or Foundry credentials
needed — which keeps the demo resilient. The Foundry deployment swaps this
module for OSDK object sets without touching the engine logic.
"""

import logging
import math
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

CSV_PATH = (
    Path(__file__).resolve().parents[2]
    / "databricks" / "data" / "crisis_hrp_funding.csv"
)
ATTENTION_PATH = CSV_PATH.parent / "wikipedia_attention.csv"


@dataclass
class Crisis:
    crisis_id: str
    crisis_name: str
    iso3: str
    country: str
    year: int
    month: int
    severity: float | None
    total_affected: float | None
    overlooked: bool
    attention_views: float | None = None  # country-year Wikipedia pageviews
    plan_keys: list[str] = field(default_factory=list)
    funding_usd: float = 0.0
    requirements_usd: float = 0.0

    @property
    def coverage(self) -> float:
        if self.requirements_usd and self.requirements_usd > 0:
            return min(self.funding_usd / self.requirements_usd, 1.0)
        return 0.0


@dataclass
class ResponsePlanAllocation:
    plan_key: str  # f"{hrp_code}-{iso3}-{year}"
    hrp_code: str
    hrp_name: str
    hrp_type: str | None
    iso3: str
    country: str
    year: int
    requirements_usd: float
    funding_usd: float
    percent_funding: float | None
    linked_crisis_ids: list[str] = field(default_factory=list)


def _num(v) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


class OntologyStore:
    def __init__(self) -> None:
        self.crises: dict[tuple[str, int], Crisis] = {}
        self.plans: dict[str, ResponsePlanAllocation] = {}

    # -- loading ----------------------------------------------------------

    def load(self, csv_path: Path = CSV_PATH) -> None:
        df = pd.read_csv(csv_path)

        # Public-attention signal (optional): country-year pageviews
        attention: dict[tuple[str, int], float] = {}
        if ATTENTION_PATH.exists():
            adf = pd.read_csv(ATTENTION_PATH)
            attention = {
                (str(r.iso3), int(r.year)): float(r.pageviews)
                for r in adf.itertuples()
            }

        # Keep only the latest month per (crisis_id, year) — the snapshot
        # the ontology exposes for decision-making.
        latest = df.groupby(["crisis_id", "crisis_year"])["crisis_month"].transform("max")
        snap = df[df["crisis_month"] == latest].copy()

        self.crises.clear()
        self.plans.clear()

        for _, row in snap.iterrows():
            year = int(row["crisis_year"])
            crisis_id = str(row["crisis_id"])
            key = (crisis_id, year)

            crisis = self.crises.get(key)
            if crisis is None:
                crisis = Crisis(
                    crisis_id=crisis_id,
                    crisis_name=str(row["crisis_name"]),
                    iso3=str(row["iso3"]),
                    country=str(row["country"]),
                    year=year,
                    month=int(row["crisis_month"]),
                    severity=_num(row["inform_severity_index"]),
                    total_affected=_num(row.get("total_affected")),
                    overlooked=bool(row["overlooked_crisis"]),
                    attention_views=attention.get((str(row["iso3"]), year)),
                )
                self.crises[key] = crisis

            if not bool(row["has_hrp"]) or pd.isna(row.get("hrp_code")):
                continue

            hrp_code = str(row["hrp_code"])
            plan_key = f"{hrp_code}-{crisis.iso3}-{year}"
            plan = self.plans.get(plan_key)
            if plan is None:
                plan = ResponsePlanAllocation(
                    plan_key=plan_key,
                    hrp_code=hrp_code,
                    hrp_name=str(row["hrp_name"]),
                    hrp_type=str(row["hrp_type_name"]) if pd.notna(row.get("hrp_type_name")) else None,
                    iso3=crisis.iso3,
                    country=crisis.country,
                    year=year,
                    requirements_usd=_num(row["requirements"]) or 0.0,
                    funding_usd=_num(row["funding"]) or 0.0,
                    percent_funding=_num(row["percent_funding"]),
                )
                self.plans[plan_key] = plan

            if crisis_id not in plan.linked_crisis_ids:
                plan.linked_crisis_ids.append(crisis_id)
            if plan_key not in crisis.plan_keys:
                crisis.plan_keys.append(plan_key)
                crisis.funding_usd += plan.funding_usd
                crisis.requirements_usd += plan.requirements_usd

        logger.info(
            "Ontology loaded: %d crisis snapshots, %d plan allocations",
            len(self.crises), len(self.plans),
        )

    # -- object-set queries (mirrors OSDK object sets) ---------------------

    def crises_for_year(self, year: int) -> list[Crisis]:
        return [c for c in self.crises.values() if c.year == year]

    def plans_for_year(self, year: int) -> list[ResponsePlanAllocation]:
        return [p for p in self.plans.values() if p.year == year]

    def max_linked_severity(self, plan: ResponsePlanAllocation) -> float:
        sevs = [
            self.crises[(cid, plan.year)].severity or 0.0
            for cid in plan.linked_crisis_ids
            if (cid, plan.year) in self.crises
        ]
        return max(sevs) if sevs else 0.0

    def years(self) -> list[int]:
        return sorted({c.year for c in self.crises.values()})

    def latest_year(self) -> int:
        return max(c.year for c in self.crises.values())


_store: OntologyStore | None = None


def get_store() -> OntologyStore:
    """Lazily-initialized singleton, also warmed in the app lifespan."""
    global _store
    if _store is None:
        store = OntologyStore()
        store.load()
        _store = store
    return _store
