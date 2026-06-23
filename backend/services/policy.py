"""Separation-of-duties policy for the decide-reallocation Action.

A governed money-moving Action is not just "a human clicks approve" — it is
subject to maker-checker controls: the party that proposed a transfer cannot be
the one who approves it, an approver may only approve within their authority,
and transfers above a threshold require a second approver. This module is the
deterministic policy the Decision Center evaluates before any approval commits.

The defaults are set so a Funding Analyst can approve the standard reallocation
cycle in one click; the controls bite only when they should (a proposer trying
to self-approve, an over-cap transfer, or a large transfer lacking a second
sign-off).
"""

from __future__ import annotations

# The engine is the maker; a human reviewer is the checker. They must differ.
ENGINE_PROPOSER = "reallocation-engine"

ROLES: dict[str, dict] = {
    "analyst": {"label": "Funding Analyst", "max_approval_usd": 50_000_000},
    "director": {"label": "Operations Director", "max_approval_usd": 1_000_000_000},
    "viewer": {"label": "Observer", "max_approval_usd": 0},
}

# Above this, a single signature is not enough — a second approver is required.
DUAL_CONTROL_THRESHOLD_USD = 50_000_000


def role_cap(role: str) -> float:
    return ROLES.get(role, {}).get("max_approval_usd", 0)


def evaluate(proposal: dict, actor: str, role: str = "analyst",
             prior_approvers: tuple[str, ...] = ()) -> dict:
    """Return the maker-checker verdict for one actor approving one proposal."""
    amount = proposal.get("amount_usd", 0.0)
    proposer = proposal.get("proposed_by", ENGINE_PROPOSER)
    cap = role_cap(role)
    needs_dual = amount > DUAL_CONTROL_THRESHOLD_USD

    checks = [
        {
            "name": "Separation of duties",
            "ok": actor != proposer,
            "detail": f"approver must differ from proposer ({proposer})",
        },
        {
            "name": "Approval authority",
            "ok": amount <= cap,
            "detail": f"{ROLES.get(role, {}).get('label', role)} may approve up to "
                      f"${cap/1e6:.0f}M",
        },
        {
            "name": "Dual control",
            "ok": (not needs_dual) or len(prior_approvers) >= 1,
            "detail": ("second approver required above "
                       f"${DUAL_CONTROL_THRESHOLD_USD/1e6:.0f}M"
                       if needs_dual else
                       f"single signature permitted at or below "
                       f"${DUAL_CONTROL_THRESHOLD_USD/1e6:.0f}M"),
        },
    ]
    permitted = all(c["ok"] for c in checks)
    return {
        "permitted": permitted,
        "actor": actor,
        "role": role,
        "amount_usd": amount,
        "checks": checks,
        "denied_reason": next((c["name"] for c in checks if not c["ok"]), None),
    }
