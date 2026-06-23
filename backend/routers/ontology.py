"""Ontology lineage — Foundry-style data lineage for any ontology object.

Every figure the platform shows is computed from typed objects, and every typed
object is derived from named source rows by an explicit transform. This router
exposes that lineage so the UI can let a user click any number and trace it all
the way back to the dataset rows and the formula that produced it — the same
"where did this value come from?" guarantee Foundry gives over its datasets.

There is no model and no estimation anywhere in here: a value's lineage is its
upstream objects, the transform applied, and the source dataset + providers.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from services import geo_intel
from services.ontology import Crisis, OntologyStore, ResponsePlanAllocation, get_store

router = APIRouter(tags=["ontology"])

# Aliases the public datasets don't spell out — the same map the agent uses to
# resolve free text to an ISO3 entity (kept local to avoid a router import cycle).
_COUNTRY_ALIASES = {
    "drc": "COD", "congo": "COD", "car": "CAF", "south sudan": "SSD",
    "ethiopia": "ETH", "yemen": "YEM", "sudan": "SDN", "chad": "TCD",
    "somalia": "SOM", "afghanistan": "AFG", "ukraine": "UKR", "syria": "SYR",
    "myanmar": "MMR", "burkina faso": "BFA", "niger": "NER", "haiti": "HTI",
}

# Source provenance for the humanitarian object layer. The maritime layer is
# curated public reference (declared separately on the globe), so it is not a
# dataset row source and is intentionally excluded here.
_DATASET = "databricks/data/crisis_hrp_funding.csv"
_PROVIDERS = [
    {"signal": "severity", "provider": "ACAPS INFORM Severity Index",
     "column": "inform_severity_index"},
    {"signal": "requirements & funding", "provider": "OCHA FTS (Financial Tracking Service)",
     "column": "requirements / funding"},
    {"signal": "attention", "provider": "Wikipedia pageviews",
     "column": "pageviews (wikipedia_attention.csv)"},
]


def _fmt_pk(object_type: str, key: str) -> str:
    return f"{object_type}:{key}"


def _crisis_lineage(store: OntologyStore, crisis: Crisis) -> dict:
    """Decompose a Crisis object into its derivations, upstream plans, source."""
    plans = [store.plans[k] for k in crisis.plan_keys if k in store.plans]
    req = crisis.requirements_usd
    fund = crisis.funding_usd
    gap = max(req - fund, 0.0)

    derivations = [
        {
            "field": "severity",
            "value": round(crisis.severity, 2) if crisis.severity is not None else None,
            "kind": "ingested",
            "formula": "ACAPS INFORM Severity Index (0–5), ingested as-is",
            "source_column": "inform_severity_index",
        },
        {
            "field": "requirements_usd",
            "value": req,
            "kind": "aggregation",
            "formula": f"Σ requirements over {len(plans)} linked ResponsePlanAllocation object(s)",
            "source_column": "requirements",
        },
        {
            "field": "funding_usd",
            "value": fund,
            "kind": "aggregation",
            "formula": f"Σ funding over {len(plans)} linked ResponsePlanAllocation object(s)",
            "source_column": "funding",
        },
        {
            "field": "coverage",
            "value": round(crisis.coverage, 4),
            "kind": "derived",
            "formula": "funding_usd ÷ requirements_usd  (clamped to ≤ 1.0)",
            "depends_on": ["funding_usd", "requirements_usd"],
        },
        {
            "field": "funding_gap_usd",
            "value": gap,
            "kind": "derived",
            "formula": "max(requirements_usd − funding_usd, 0)",
            "depends_on": ["requirements_usd", "funding_usd"],
        },
        {
            "field": "overlooked",
            "value": crisis.overlooked,
            "kind": "ingested",
            "formula": "ACAPS overlooked-crisis flag",
            "source_column": "overlooked_crisis",
        },
    ]

    upstream = [
        {
            "object_type": "ResponsePlanAllocation",
            "primary_key": _fmt_pk("ResponsePlanAllocation", p.plan_key),
            "label": p.hrp_name,
            "hrp_code": p.hrp_code,
            "requirements_usd": p.requirements_usd,
            "funding_usd": p.funding_usd,
            "percent_funding": round(p.percent_funding, 1) if p.percent_funding is not None else None,
        }
        for p in sorted(plans, key=lambda p: p.requirements_usd, reverse=True)
    ]

    # Re-derive the published aggregates from the upstream rows, live. The whole
    # point: the value the platform showed is reproducible from raw source, not
    # stored — recomputed == published, every time.
    recomputed_req = sum(p.requirements_usd for p in plans)
    recomputed_fund = sum(p.funding_usd for p in plans)
    verification = {
        "recomputed_requirements_usd": recomputed_req,
        "recomputed_funding_usd": recomputed_fund,
        "published_requirements_usd": req,
        "published_funding_usd": fund,
        "matches": abs(recomputed_req - req) < 1.0 and abs(recomputed_fund - fund) < 1.0,
        "method": "Σ over linked ResponsePlanAllocation rows, recomputed on request",
    }

    return {
        "object_type": "Crisis",
        "primary_key": _fmt_pk("Crisis", f"{crisis.crisis_id}-{crisis.year}"),
        "label": crisis.crisis_name,
        "object": {
            "id": crisis.crisis_id,
            "iso3": crisis.iso3,
            "country": crisis.country,
            "year": crisis.year,
            "severity": round(crisis.severity, 2) if crisis.severity is not None else None,
            "coverage": round(crisis.coverage, 4),
            "funding_usd": fund,
            "requirements_usd": req,
            "funding_gap_usd": gap,
            "overlooked": crisis.overlooked,
            "attention_views": crisis.attention_views,
        },
        "derivations": derivations,
        "verification": verification,
        "link": {
            "name": "Crisis.plan_keys  ⟷  ResponsePlanAllocation.linked_crisis_ids",
            "kind": "many-to-many",
            "traversed": len(upstream),
        },
        "upstream": upstream,
        "source": {
            "dataset": _DATASET,
            "rows_contributing": len(upstream),
            "providers": _PROVIDERS,
            "note": "Local ontology mirror of the Foundry object set; in a Foundry "
                    "enrollment these resolve to OSDK objects with the same lineage.",
        },
    }


def _plan_lineage(store: OntologyStore, plan: ResponsePlanAllocation) -> dict:
    linked = [
        store.crises[(cid, plan.year)]
        for cid in plan.linked_crisis_ids
        if (cid, plan.year) in store.crises
    ]
    derivations = [
        {
            "field": "requirements_usd",
            "value": plan.requirements_usd,
            "kind": "ingested",
            "formula": "HRP plan requirements (OCHA FTS), single row",
            "source_column": "requirements",
        },
        {
            "field": "funding_usd",
            "value": plan.funding_usd,
            "kind": "ingested",
            "formula": "HRP plan funding received (OCHA FTS), single row",
            "source_column": "funding",
        },
        {
            "field": "percent_funding",
            "value": round(plan.percent_funding, 1) if plan.percent_funding is not None else None,
            "kind": "derived",
            "formula": "funding_usd ÷ requirements_usd × 100",
            "depends_on": ["funding_usd", "requirements_usd"],
        },
    ]
    return {
        "object_type": "ResponsePlanAllocation",
        "primary_key": _fmt_pk("ResponsePlanAllocation", plan.plan_key),
        "label": plan.hrp_name,
        "object": {
            "plan_key": plan.plan_key,
            "hrp_code": plan.hrp_code,
            "hrp_name": plan.hrp_name,
            "hrp_type": plan.hrp_type,
            "iso3": plan.iso3,
            "country": plan.country,
            "year": plan.year,
            "requirements_usd": plan.requirements_usd,
            "funding_usd": plan.funding_usd,
            "percent_funding": round(plan.percent_funding, 1) if plan.percent_funding is not None else None,
        },
        "derivations": derivations,
        "link": {
            "name": "ResponsePlanAllocation.linked_crisis_ids  ⟷  Crisis.plan_keys",
            "kind": "many-to-many",
            "traversed": len(linked),
        },
        "upstream": [
            {
                "object_type": "Crisis",
                "primary_key": _fmt_pk("Crisis", f"{c.crisis_id}-{c.year}"),
                "label": c.crisis_name,
                "severity": round(c.severity, 2) if c.severity is not None else None,
            }
            for c in linked
        ],
        "source": {
            "dataset": _DATASET,
            "rows_contributing": 1,
            "providers": _PROVIDERS,
            "note": "Local ontology mirror of the Foundry object set.",
        },
    }


@router.get("/ontology/resolve")
async def ontology_resolve(iso3: str):
    """Cross-domain entity resolution: the separate raw records — humanitarian,
    public-attention, conflict, maritime — that all resolve to ONE canonical
    country entity, joined on ISO3. Shows that four feeds that never reference
    each other are, in the ontology, the same entity."""
    code = iso3.strip().upper()
    store = get_store()
    year = store.latest_year()
    crises = [c for c in store.crises_for_year(year) if c.iso3.upper() == code]
    country = crises[0].country if crises else code

    records: list[dict] = []

    for c in crises:
        records.append({
            "domain": "Humanitarian",
            "source": "ACAPS INFORM Severity · OCHA FTS",
            "record_key": f"Crisis:{c.crisis_id}-{c.year}",
            "label": c.crisis_name,
            "fields": {
                "severity": round(c.severity, 1) if c.severity is not None else None,
                "coverage": round(c.coverage, 3),
                "overlooked": c.overlooked,
            },
        })

    attention = next((c.attention_views for c in crises if c.attention_views), None)
    if attention:
        records.append({
            "domain": "Public attention",
            "source": "Wikipedia pageviews",
            "record_key": f"Attention:{code}-{year}",
            "label": f"{country} — public attention",
            "fields": {"pageviews": int(attention)},
        })

    for cf in geo_intel.CONFLICTS:
        if cf.iso3.upper() == code:
            records.append({
                "domain": "Conflict",
                "source": "Conflict layer (curated reference)",
                "record_key": f"Conflict:{cf.id}",
                "label": cf.name,
                # The genuine resolution case: a free-text conflict name with no
                # ISO code, matched to the entity by its declared iso3.
                "free_text_name": cf.name,
                "fields": {"intensity": round(cf.intensity, 2), "kind": cf.kind},
            })

    for cp in geo_intel.CHOKEPOINTS:
        if code in [x.upper() for x in cp.littoral_iso3]:
            records.append({
                "domain": "Maritime",
                "source": "Chokepoint littoral membership",
                "record_key": f"MaritimeChokepoint:{cp.id}",
                "label": cp.name,
                "fields": {"role": "littoral state", "trade_share": cp.trade_share},
            })

    if not records:
        raise HTTPException(404, f"No records resolve to {code!r}")

    aliases = sorted(a for a, i in _COUNTRY_ALIASES.items() if i == code)
    domains = sorted({r["domain"] for r in records})
    # Confidence grows with corroborating independent domains.
    confidence = round(min(0.6 + 0.1 * len(domains), 0.99), 2)
    return {
        "canonical": {"object_type": "Country", "iso3": code, "country": country},
        "join_key": f"iso3 = {code}",
        "records": records,
        "record_count": len(records),
        "domains": domains,
        "domain_count": len(domains),
        "aliases": aliases,
        "confidence": confidence,
    }


@router.get("/ontology/lineage")
async def ontology_lineage(type: str, id: str, year: int):
    """Full data lineage for one ontology object: typed fields, the transform
    that produced each derived value, the linked upstream objects it traverses,
    and the source dataset + providers. The 'where did this number come from?'
    answer, computed — no estimation."""
    store = get_store()
    t = type.strip().lower()

    if t == "crisis":
        crisis = store.crises.get((id, year))
        if crisis is None:
            # tolerate an id that already carries the year suffix ("ETH001-2024")
            base = id.rsplit("-", 1)[0]
            crisis = store.crises.get((base, year))
        if crisis is None:
            raise HTTPException(404, f"No Crisis object {id!r} for {year}")
        return _crisis_lineage(store, crisis)

    if t in ("responseplanallocation", "plan"):
        plan = store.plans.get(id)
        if plan is None:
            raise HTTPException(404, f"No ResponsePlanAllocation object {id!r}")
        return _plan_lineage(store, plan)

    raise HTTPException(400, f"Unsupported object type {type!r} (use Crisis or ResponsePlanAllocation)")
