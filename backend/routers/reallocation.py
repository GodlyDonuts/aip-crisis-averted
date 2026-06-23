# backend/routers/reallocation.py
"""Reallocation Decision Center endpoints.

Local equivalents of the ontology Actions defined in
foundry/ontology/ontology.yml (propose-reallocation, decide-reallocation).
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services import foundry_sync, reallocation

router = APIRouter(tags=["reallocation"])


class DecisionRequest(BaseModel):
    decision: str = Field(pattern="^(approve|reject)$")
    note: str | None = None
    reviewer: str | None = None
    role: str = "analyst"


@router.get("/reallocation/proposals")
async def list_proposals(year: int | None = None):
    try:
        return reallocation.get_or_generate(year=year)
    except FileNotFoundError:
        raise HTTPException(
            status_code=503,
            detail="crisis_hrp_funding.csv not found — run databricks/build_crisis_hrp_funding.py first",
        )


@router.post("/reallocation/regenerate")
async def regenerate(year: int | None = None):
    return reallocation.get_or_generate(year=year, force=True)


@router.post("/reallocation/proposals/{proposal_id}/decision")
async def decide(proposal_id: str, body: DecisionRequest):
    try:
        return reallocation.decide(proposal_id, body.decision, body.note, body.reviewer, body.role)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown proposal {proposal_id}")
    except reallocation.PolicyDenied as e:
        raise HTTPException(status_code=403, detail=f"Separation of duties: {e}")
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))


@router.get("/reallocation/proposals/{proposal_id}/policy")
async def proposal_policy(proposal_id: str, actor: str = "analyst", role: str = "analyst"):
    """Maker-checker verdict for a given actor/role approving this proposal."""
    try:
        return reallocation.policy_check(proposal_id, actor, role)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown proposal {proposal_id}")


@router.get("/reallocation/audit")
async def audit():
    return reallocation.audit_log()


@router.get("/reallocation/ledger/verify")
async def ledger_verify():
    """Re-walk the hash-chained audit ledger and prove no entry was altered
    after it was written (tamper-evidence)."""
    return reallocation.verify_ledger()


@router.get("/reallocation/equity-lineage")
async def equity_lineage(year: int | None = None):
    """Per-crisis decomposition of the portfolio equity lift, with the score
    recomputed from its parts to prove it is reproducible."""
    return reallocation.equity_lineage(year)


@router.get("/reallocation/proposals/{proposal_id}/provenance")
async def proposal_provenance(proposal_id: str):
    """The decision receipt binding an approval to the exact proposal content,
    engine thresholds, and dataset snapshot it acted on."""
    try:
        return reallocation.proposal_provenance(proposal_id)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown proposal {proposal_id}")


@router.get("/foundry/status")
async def foundry_status():
    """Live Foundry link status for the console chrome and ledger panel."""
    return foundry_sync.status()
