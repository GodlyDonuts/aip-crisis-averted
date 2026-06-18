#!/usr/bin/env python3
"""Apply CSV schemas to the deployed Crisis Topography datasets.

Tries the public v2 endpoint first, then falls back to the legacy
metadata API. Equivalent to clicking "Apply schema" on each dataset.

Usage:  python3 foundry/deploy/apply_schemas.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from upload_datasets import Foundry, load_env  # noqa: E402

S, I, D, B = "STRING", "INTEGER", "DOUBLE", "BOOLEAN"

SCHEMAS: dict[str, list[tuple[str, str]]] = {
    "crisis_snapshots": [
        ("crisis_key", S), ("crisis_id", S), ("crisis_name", S), ("iso3", S),
        ("country", S), ("year", I), ("snapshot_month", I), ("severity", D),
        ("total_affected", D), ("funding_usd", D), ("requirements_usd", D),
        ("coverage", D), ("overlooked", B), ("attention_views", D),
    ],
    "plan_allocations": [
        ("plan_key", S), ("hrp_code", S), ("hrp_name", S), ("hrp_type", S),
        ("iso3", S), ("country", S), ("year", I), ("requirements_usd", D),
        ("funding_usd", D), ("percent_funding", D),
    ],
    "crisis_plan_links": [
        ("link_key", S), ("plan_key", S), ("crisis_key", S),
    ],
    "raw_crisis_hrp_funding": [
        ("row_id", I), ("crisis_year", I), ("crisis_month", I), ("iso3", S),
        ("country", S), ("crisis_id", S), ("crisis_name", S),
        ("inform_severity_index", D), ("people_in_need", D), ("population", D),
        ("percent_affected_pop", D), ("people_in_minimal", D),
        ("people_in_stressed", D), ("people_in_moderate", D),
        ("people_in_severe", D), ("people_in_extreme", D), ("total_affected", D),
        ("b2b_ratio", D), ("has_hrp", B), ("overlooked_crisis", B),
        ("hrp_code", S), ("hrp_name", S), ("hrp_type_name", S),
        ("hrp_locations", S), ("hrp_year", D), ("requirements", D),
        ("funding", D), ("percent_funding", D),
    ],
}


def schema_doc(fields: list[tuple[str, str]]) -> dict:
    return {
        "fieldSchemaList": [
            {"type": t, "name": n, "nullable": True, "customMetadata": {}}
            for n, t in fields
        ],
        "dataFrameReaderClass": "com.palantir.foundry.spark.input.TextDataFrameReader",
        "customMetadata": {
            "textParserParams": {
                "parser": "CSV_PARSER",
                "charsetName": "UTF-8",
                "fieldDelimiter": ",",
                "recordDelimiter": "\n",
                "quoteCharacter": "\"",
                "dateFormat": {},
                "skipLines": 1,
                "jaggedRowBehavior": "THROW_EXCEPTION",
                "parseErrorBehavior": "THROW_EXCEPTION",
                "addFilePath": False,
                "addImportedAt": False,
                "initialReadTimeout": "1 hour",
            }
        },
    }


def dataset_rids(f: Foundry, folder_rid: str) -> dict[str, str]:
    return {
        child["displayName"]: child["rid"]
        for child in f.folder_children(folder_rid)
        if "dataset" in child.get("rid", "")
    }


def apply(f: Foundry, rid: str, doc: dict) -> str:
    # Attempt 1: public v2
    try:
        f.call("PUT", f"/v2/datasets/{rid}/schema?preview=true", json=doc)
        return "v2"
    except RuntimeError:
        pass
    # Attempt 2: legacy metadata API (what the UI button uses)
    f.call(
        "POST",
        f"/metadata/schemas/datasets/{rid}/branches/master",
        json=doc,
    )
    return "metadata"


def main() -> None:
    env = load_env()
    f = Foundry(env["FOUNDRY_HOST"], env["FOUNDRY_TOKEN"])
    folder = env.get("FOUNDRY_FOLDER_RID") or sys.exit("FOUNDRY_FOLDER_RID not set")
    rids = dataset_rids(f, folder)

    for name, fields in SCHEMAS.items():
        rid = rids.get(name)
        if not rid:
            print(f"  {name}: NOT FOUND in folder, skipping")
            continue
        try:
            via = apply(f, rid, schema_doc(fields))
            print(f"  {name}: schema applied ({len(fields)} fields, via {via})")
        except RuntimeError as e:
            print(f"  {name}: FAILED — {str(e)[:200]}")
            print("    (fallback: open the dataset and click 'Apply schema')")


if __name__ == "__main__":
    main()
