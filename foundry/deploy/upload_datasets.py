#!/usr/bin/env python3
"""Deploy Crisis Topography datasets to a Foundry enrollment.

Reads credentials from .env.foundry at the repo root (gitignored):
    FOUNDRY_TOKEN=...                       # dev-tier bearer token
    FOUNDRY_HOST=https://<you>.usw-16.palantirfoundry.com
    FOUNDRY_FOLDER_RID=ri.compass.main.folder.<uuid>   # optional

What it does (idempotent — safe to re-run):
  1. Verifies the token against the enrollment.
  2. Resolves a target folder (env override, else creates/reuses a
     "Crisis Topography" project in the first available space).
  3. Creates four datasets and uploads:
       raw_crisis_hrp_funding  <- databricks/data/crisis_hrp_funding.csv
       crisis_snapshots        <- foundry/datasets/out/crisis_snapshots.csv
       plan_allocations        <- foundry/datasets/out/plan_allocations.csv
       crisis_plan_links       <- foundry/datasets/out/crisis_plan_links.csv
  4. Prints dataset RIDs + the exact next steps (apply schema, build the
     ontology per foundry/ontology/ontology.yml).

Usage:  python3 foundry/deploy/upload_datasets.py
"""

import sys
from pathlib import Path

import requests

REPO = Path(__file__).resolve().parents[2]

DATASETS = [
    ("raw_crisis_hrp_funding", REPO / "databricks/data/crisis_hrp_funding.csv"),
    ("crisis_snapshots", REPO / "foundry/datasets/out/crisis_snapshots.csv"),
    ("plan_allocations", REPO / "foundry/datasets/out/plan_allocations.csv"),
    ("crisis_plan_links", REPO / "foundry/datasets/out/crisis_plan_links.csv"),
]


def load_env() -> dict:
    env_path = REPO / ".env.foundry"
    if not env_path.exists():
        sys.exit("Missing .env.foundry at repo root (see foundry/deploy/README note).")
    env = {}
    for line in env_path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, _, v = line.partition("=")
            env[k.strip()] = v.strip()
    if not env.get("FOUNDRY_TOKEN"):
        sys.exit("FOUNDRY_TOKEN is not set in .env.foundry")
    if not env.get("FOUNDRY_HOST"):
        sys.exit(
            "FOUNDRY_HOST is not set in .env.foundry.\n"
            "Find it in your browser when logged in to the dev tier — it looks like\n"
            "https://<your-subdomain>.usw-16.palantirfoundry.com"
        )
    env["FOUNDRY_HOST"] = env["FOUNDRY_HOST"].rstrip("/")
    return env


class Foundry:
    def __init__(self, host: str, token: str):
        self.host = host
        self.s = requests.Session()
        self.s.headers["Authorization"] = f"Bearer {token}"

    def call(self, method: str, path: str, ok=(200, 201, 204), **kw):
        r = self.s.request(method, f"{self.host}/api{path}", timeout=60, **kw)
        if r.status_code not in ok:
            raise RuntimeError(f"{method} {path} -> {r.status_code}: {r.text[:500]}")
        return r.json() if r.text and "json" in r.headers.get("Content-Type", "") else {}

    # -- discovery ---------------------------------------------------------

    def whoami(self) -> str:
        try:
            me = self.call("GET", "/v2/admin/users/me?preview=true")
            return me.get("username") or me.get("id", "<unknown>")
        except RuntimeError:
            return "<token valid, user API not permitted on this tier>"

    def spaces(self) -> list[dict]:
        out = self.call("GET", "/v2/filesystem/spaces?preview=true")
        return out.get("data", [])

    def folder_children(self, folder_rid: str) -> list[dict]:
        out = self.call(
            "GET", f"/v2/filesystem/folders/{folder_rid}/children?preview=true"
        )
        return out.get("data", [])

    def find_or_create_project(self, space_rid: str, name: str) -> str:
        body = {
            "displayName": name,
            "spaceRid": space_rid,
            "defaultRoles": [],
            "roleGrants": {},
            "organizationRids": [],
        }
        try:
            proj = self.call(
                "POST", "/v2/filesystem/projects/create?preview=true", json=body
            )
            return proj["rid"]
        except RuntimeError as e:
            raise RuntimeError(
                f"Could not create a project automatically ({e}).\n"
                "Workaround: in Foundry, open (or create) any project, copy the\n"
                "folder RID from the URL (ri.compass.main.folder.…) and set\n"
                "FOUNDRY_FOLDER_RID in .env.foundry, then re-run."
            )

    # -- datasets ----------------------------------------------------------

    def find_or_create_dataset(self, name: str, folder_rid: str) -> str:
        for child in self.folder_children(folder_rid):
            if child.get("displayName") == name and "dataset" in child.get("rid", ""):
                return child["rid"]
        ds = self.call(
            "POST", "/v2/datasets", json={"name": name, "parentFolderRid": folder_rid}
        )
        return ds["rid"]

    def upload_file(self, dataset_rid: str, csv_path: Path) -> None:
        data = csv_path.read_bytes()
        self.call(
            "POST",
            f"/v2/datasets/{dataset_rid}/files/{csv_path.name}/upload"
            "?transactionType=SNAPSHOT",
            data=data,
            headers={"Content-Type": "application/octet-stream"},
        )


def main() -> None:
    env = load_env()
    f = Foundry(env["FOUNDRY_HOST"], env["FOUNDRY_TOKEN"])

    print(f"Enrollment : {env['FOUNDRY_HOST']}")
    print(f"Token user : {f.whoami()}")

    folder_rid = env.get("FOUNDRY_FOLDER_RID")
    if not folder_rid:
        spaces = f.spaces()
        if not spaces:
            sys.exit(
                "No spaces visible to this token. Set FOUNDRY_FOLDER_RID in "
                ".env.foundry (copy a project folder RID from the Foundry URL)."
            )
        space_rid = spaces[0]["rid"]
        print(f"Space      : {spaces[0].get('displayName', space_rid)}")
        folder_rid = f.find_or_create_project(space_rid, "Crisis Topography")
    print(f"Folder     : {folder_rid}\n")

    rids = {}
    for name, path in DATASETS:
        if not path.exists():
            sys.exit(
                f"Missing {path}. Run `python3 foundry/datasets/build_ontology_datasets.py` first."
            )
        rid = f.find_or_create_dataset(name, folder_rid)
        f.upload_file(rid, path)
        rids[name] = rid
        print(f"  uploaded {name:<24} {path.stat().st_size / 1e6:.1f} MB -> {rid}")

    print("\nDatasets live. Next steps on the enrollment:")
    print("  1. Open each dataset and click 'Apply schema' (one click each).")
    print("  2. Ontology Manager: create object types per foundry/ontology/ontology.yml")
    print("     - Crisis            <- crisis_snapshots   (pk crisis_key)")
    print("     - ResponsePlanAllocation <- plan_allocations (pk plan_key)")
    print("     - link crisis-covered-by-plan <- crisis_plan_links")
    print("  3. Code Repositories: add foundry/functions/proposeReallocations.ts")
    print("  4. Agent Studio: configure per foundry/aip/agent.md")
    for name, rid in rids.items():
        print(f"     {name}: {env['FOUNDRY_HOST']}/workspace/data-integration/dataset/preview/{rid}/master")


if __name__ == "__main__":
    main()
