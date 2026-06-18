#!/usr/bin/env python3
"""Fetch public-attention data per country-year: Wikipedia article pageviews.

Attention proxy = annual pageviews of each crisis country's English
Wikipedia article (Wikimedia REST API, no key). Crisis attention shows up
strongly in country-article traffic (e.g. Ukraine 2022), making this a
defensible, reproducible "where does the public actually look" signal to
contrast with severity and funding coverage.

Method:
  1. Take the country list (iso3 -> name) from crisis_hrp_funding.csv.
  2. Resolve names to canonical article titles via the MediaWiki API
     (follows redirects, e.g. Türkiye -> Turkey).
  3. Sum monthly pageviews per article per year, 2022-2026.

Output: databricks/data/wikipedia_attention.csv (iso3, year, pageviews)
Usage:  python3 scripts/fetch_wikipedia_attention.py
"""

import csv
import time
import urllib.parse
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "databricks" / "data" / "wikipedia_attention.csv"
YEARS = range(2022, 2027)

HEADERS = {"User-Agent": "CrisisTopography/1.0 (csramineni@gmail.com) research"}
MW_API = "https://en.wikipedia.org/w/api.php"
PV_API = (
    "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
    "en.wikipedia/all-access/user/{title}/monthly/2022010100/2026123100"
)


def country_list() -> dict[str, str]:
    df = pd.read_csv(ROOT / "databricks" / "data" / "crisis_hrp_funding.csv")
    return dict(df.groupby("iso3")["country"].first())


def canonical_titles(names: list[str]) -> dict[str, str]:
    """Resolve display names to canonical article titles (follows redirects)."""
    out: dict[str, str] = {}
    for i in range(0, len(names), 50):
        batch = names[i : i + 50]
        r = requests.get(
            MW_API,
            params={
                "action": "query",
                "titles": "|".join(batch),
                "redirects": 1,
                "format": "json",
            },
            headers=HEADERS,
            timeout=30,
        )
        r.raise_for_status()
        q = r.json().get("query", {})
        mapping = {n: n for n in batch}
        for entry in q.get("normalized", []) + q.get("redirects", []):
            for src, dst in list(mapping.items()):
                if dst == entry["from"]:
                    mapping[src] = entry["to"]
        out.update(mapping)
        time.sleep(0.5)
    return out


def yearly_views(title: str) -> dict[int, int]:
    url = PV_API.format(title=urllib.parse.quote(title.replace(" ", "_"), safe=""))
    r = requests.get(url, headers=HEADERS, timeout=30)
    if r.status_code == 404:
        return {}
    r.raise_for_status()
    sums: dict[int, int] = {}
    for item in r.json().get("items", []):
        year = int(item["timestamp"][:4])
        if year in YEARS:
            sums[year] = sums.get(year, 0) + int(item["views"])
    return sums


def main() -> None:
    countries = country_list()
    titles = canonical_titles(sorted(set(countries.values())))

    rows = []
    missing = []
    for n, (iso3, name) in enumerate(sorted(countries.items()), 1):
        title = titles.get(name, name)
        views = yearly_views(title)
        if not views:
            missing.append(f"{iso3} ({title})")
        for year, v in sorted(views.items()):
            rows.append((iso3, year, v))
        if n % 20 == 0:
            print(f"  {n}/{len(countries)} countries fetched…")
        time.sleep(0.3)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["iso3", "year", "pageviews"])
        w.writerows(rows)
    print(f"Wrote {len(rows)} rows -> {OUT}")
    if missing:
        print(f"No pageview data for: {', '.join(missing)}")


if __name__ == "__main__":
    main()
