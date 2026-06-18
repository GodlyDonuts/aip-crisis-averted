# backend/services/cache.py
"""In-memory cache for Databricks tables.

Both crisis_summary and project_embeddings are static (only change when
notebooks re-run), so we load them once at startup and serve from memory.
This eliminates per-request Databricks round-trips (~300-500ms warm,
~19s cold start).
"""

import logging
from collections import defaultdict

logger = logging.getLogger(__name__)

# Raw cached rows keyed by table name
_tables: dict[str, list[dict]] = {}

# Pre-built indexes for fast lookups
_crisis_by_year: dict[int, list[dict]] = {}
_crisis_by_year_month: dict[tuple[int, int], list[dict]] = {}
_projects_by_iso3_year: dict[tuple[str, int], list[dict]] = {}


async def warm_cache() -> None:
    """Load crisis_summary and project_embeddings into memory."""
    from services.databricks_client import execute_sql

    for table in ("crisis_summary", "project_embeddings"):
        try:
            rows = await execute_sql(f"SELECT * FROM workspace.default.{table}")
            _tables[table] = rows
            logger.info("Cached %s: %d rows", table, len(rows))
        except Exception as e:
            logger.warning("Failed to cache %s: %s", table, e)
            _tables[table] = []

    _build_indexes()


def _build_indexes() -> None:
    """Build lookup indexes from cached rows for O(1) access."""
    _crisis_by_year.clear()
    _crisis_by_year_month.clear()
    _projects_by_iso3_year.clear()

    for row in _tables.get("crisis_summary", []):
        year = _safe_int(row.get("year"))
        month = _safe_int(row.get("month"))
        if year is not None:
            _crisis_by_year.setdefault(year, []).append(row)
            if month is not None:
                _crisis_by_year_month.setdefault((year, month), []).append(row)

    for row in _tables.get("project_embeddings", []):
        iso3 = (row.get("iso3") or "").strip().upper()
        year = _safe_int(row.get("year"))
        if iso3 and year is not None:
            _projects_by_iso3_year.setdefault((iso3, year), []).append(row)

    logger.info(
        "Indexes built: %d year keys, %d year-month keys, %d iso3-year keys",
        len(_crisis_by_year),
        len(_crisis_by_year_month),
        len(_projects_by_iso3_year),
    )


def get_crises(year: int, month: int | None) -> list[dict]:
    """Return crisis_summary rows for a given year and month.

    Falls back to rows synthesized from the local ontology store when the
    Databricks cache is empty (e.g. no credentials), so the globe and
    dashboard always render real data.
    """
    if month is None:
        rows = _crisis_by_year.get(year, [])
    else:
        rows = _crisis_by_year_month.get((year, month), [])
    if rows:
        return rows
    return _ontology_rows(year)


_ontology_rows_cache: dict[int, list[dict]] = {}


def _ontology_rows(year: int) -> list[dict]:
    """Synthesize crisis_summary-shaped rows from the ontology snapshots.

    Snapshots are latest-month-per-year, so the same rows are served for any
    requested month of that year.
    """
    if year in _ontology_rows_cache:
        return _ontology_rows_cache[year]

    import json
    from pathlib import Path

    from services.ontology import get_store

    centroids_path = Path(__file__).resolve().parents[1] / "static" / "country_centroids.json"
    try:
        centroids = json.loads(centroids_path.read_text())
    except OSError:
        centroids = {}

    def severity_class(sev: float | None) -> str:
        if sev is None:
            return "Unknown"
        if sev >= 4:
            return "Very high"
        if sev >= 3:
            return "High"
        if sev >= 2:
            return "Medium"
        return "Low"

    try:
        crises = get_store().crises_for_year(year)
    except Exception as e:
        logger.warning("Ontology fallback unavailable: %s", e)
        return []

    by_country: dict[str, list] = {}
    for c in crises:
        by_country.setdefault(c.iso3, []).append(c)

    rows: list[dict] = []
    for iso3, group in by_country.items():
        group.sort(key=lambda c: c.severity or 0, reverse=True)
        lat, lng = centroids.get(iso3, (None, None))
        for rank, c in enumerate(group, start=1):
            gap = max(c.requirements_usd - c.funding_usd, 0.0)
            sev_norm = (c.severity or 0.0) / 5.0
            rows.append({
                "year": c.year,
                "month": c.month,
                "iso3": iso3,
                "country_name": c.country,
                "lat": lat,
                "lng": lng,
                "crisis_id": c.crisis_id,
                "crisis_name": c.crisis_name,
                "acaps_severity": c.severity,
                "severity_class": severity_class(c.severity),
                "has_hrp": not c.overlooked,
                "appeal_type": "HRP" if not c.overlooked else None,
                "funding_state": "overlooked" if c.overlooked else (
                    "underfunded" if c.coverage < 0.5 else "funded"
                ),
                "people_in_need": c.total_affected,
                "target_beneficiaries": None,
                "funding_usd": c.funding_usd,
                "requirements_usd": c.requirements_usd,
                "funding_gap_usd": gap,
                "funding_coverage_pct": c.coverage,  # 0-1; router converts to %
                "coverage_ratio": c.coverage,
                "oversight_score": round(sev_norm * (1.0 - c.coverage), 4),
                "b2b_ratio": (c.funding_usd / c.total_affected)
                if c.total_affected and c.total_affected > 0 and c.funding_usd > 0 else None,
                "attention_views": c.attention_views,
                "crisis_rank": rank,
            })

    _ontology_rows_cache[year] = rows
    logger.info("Ontology fallback: %d globe rows for %d", len(rows), year)
    return rows


def get_projects(iso3: str, year: int, month: int) -> list[dict]:
    """Return project_embeddings rows for a country-year and month."""
    return _projects_by_iso3_year.get((iso3.upper(), year, month), [])


def _safe_int(v) -> int | None:
    if v is None:
        return None
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None
