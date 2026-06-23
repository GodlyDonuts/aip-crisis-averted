# backend/services/foundry_sync.py
"""Live Foundry integration: the decision ledger's system of record.

When an analyst decides a reallocation proposal, the full decision ledger
is committed to the `decision_log` dataset on the Foundry enrollment as a
SNAPSHOT transaction — so the human-in-the-loop audit trail physically
lives on Palantir's platform, not just in a local JSON file.

Credentials come from the gitignored .env.foundry at the repo root. With
no credentials (or no network), everything degrades gracefully: the app
reports "local mirror" mode and keeps working — the demo never breaks.
"""

import csv
import io
import logging
import threading
import time
from pathlib import Path

import requests

logger = logging.getLogger(__name__)

ENV_PATH = Path(__file__).resolve().parents[2] / ".env.foundry"
DATASET_NAME = "decision_log"
LEDGER_FILE = "decision_log.csv"

_lock = threading.Lock()
_state: dict = {
    "configured": False,
    "host": None,
    "folder_rid": None,
    "dataset_rid": None,
    "last_sync_at": None,
    "last_transaction": None,
    "last_error": None,
    "synced_decisions": 0,
}


def _load_env() -> dict:
    env: dict = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                env[k.strip()] = v.strip()
    return env


def _session(env: dict) -> requests.Session:
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {env['FOUNDRY_TOKEN']}"
    return s


def _api(s: requests.Session, host: str, method: str, path: str, **kw):
    r = s.request(method, f"{host}/api{path}", timeout=30, **kw)
    if r.status_code not in (200, 201, 204):
        raise RuntimeError(f"{method} {path} -> {r.status_code}: {r.text[:300]}")
    ctype = r.headers.get("Content-Type", "")
    return r.json() if r.text and "json" in ctype else {}


def init() -> None:
    """Check configuration at startup (non-fatal)."""
    env = _load_env()
    if env.get("FOUNDRY_TOKEN") and env.get("FOUNDRY_HOST"):
        _state.update(
            configured=True,
            host=env["FOUNDRY_HOST"].rstrip("/"),
            folder_rid=env.get("FOUNDRY_FOLDER_RID") or None,
        )
        logger.info("Foundry sync configured for %s", _state["host"])
    else:
        logger.info("Foundry sync not configured (no .env.foundry) — local mirror only")


def _ensure_dataset(s: requests.Session, host: str) -> str | None:
    if _state["dataset_rid"]:
        return _state["dataset_rid"]
    folder = _state["folder_rid"]
    if not folder:
        return None
    children = _api(s, host, "GET", f"/v2/filesystem/folders/{folder}/children?preview=true")
    for child in children.get("data", []):
        if child.get("displayName") == DATASET_NAME and "dataset" in child.get("rid", ""):
            _state["dataset_rid"] = child["rid"]
            return child["rid"]
    ds = _api(s, host, "POST", "/v2/datasets", json={"name": DATASET_NAME, "parentFolderRid": folder})
    _state["dataset_rid"] = ds["rid"]
    logger.info("Created Foundry decision_log dataset: %s", ds["rid"])
    return ds["rid"]


def _ledger_csv(proposals: dict[str, dict], audit: list[dict]) -> bytes:
    """Flatten audit events joined with proposal facts into a CSV."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "timestamp", "proposal_id", "action", "actor", "detail",
        "prev_hash", "entry_hash",
        "amount_usd", "donor_plan_key", "donor_country",
        "recipient_crisis_id", "recipient_country", "recipient_severity",
    ])
    for e in audit:
        p = proposals.get(e.get("proposal_id", ""), {})
        donor = p.get("donor", {})
        rec = p.get("recipient", {})
        w.writerow([
            e.get("timestamp"), e.get("proposal_id"), e.get("action"),
            e.get("actor"), e.get("detail"),
            e.get("prev_hash"), e.get("entry_hash"),
            p.get("amount_usd"), donor.get("plan_key"), donor.get("country"),
            rec.get("crisis_id"), rec.get("country"), rec.get("severity"),
        ])
    return buf.getvalue().encode()


def push_ledger(proposals: dict[str, dict], audit: list[dict]) -> None:
    """Commit the ledger to Foundry in a background thread."""
    if not _state["configured"]:
        return

    payload = _ledger_csv(proposals, audit)
    decided = sum(1 for e in audit if e.get("action") in ("approved", "rejected"))

    def work() -> None:
        with _lock:
            env = _load_env()
            host = _state["host"]
            try:
                s = _session(env)
                rid = _ensure_dataset(s, host)
                if not rid:
                    _state["last_error"] = "FOUNDRY_FOLDER_RID not set"
                    return
                _api(
                    s, host, "POST",
                    f"/v2/datasets/{rid}/files/{LEDGER_FILE}/upload?transactionType=SNAPSHOT",
                    data=payload,
                    headers={"Content-Type": "application/octet-stream"},
                )
                files = _api(s, host, "GET", f"/v2/datasets/{rid}/files")
                txn = next(
                    (f0.get("transactionRid") for f0 in files.get("data", [])
                     if f0.get("path") == LEDGER_FILE),
                    None,
                )
                _state.update(
                    last_sync_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    last_transaction=txn,
                    last_error=None,
                    synced_decisions=decided,
                )
                logger.info("Decision ledger committed to Foundry: %s", txn)
            except Exception as e:  # network/API failures must never break the app
                _state["last_error"] = str(e)[:300]
                logger.warning("Foundry ledger sync failed: %s", e)

    threading.Thread(target=work, daemon=True).start()


def status() -> dict:
    out = {k: v for k, v in _state.items()}
    if _state["configured"] and _state["dataset_rid"]:
        out["dataset_url"] = (
            f"{_state['host']}/workspace/data-integration/dataset/preview/"
            f"{_state['dataset_rid']}/master"
        )
    return out
