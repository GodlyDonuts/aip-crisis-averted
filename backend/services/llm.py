"""Thin OpenRouter narration helper.

The platform's principle is engine-first: deterministic code computes every
number, and an LLM only writes prose around them. This helper makes that
narration optional — if no OPENROUTER_API_KEY is configured it returns None
and callers fall back to a templated brief, so the app is fully functional
offline.
"""

from __future__ import annotations

import logging
import os

import httpx

logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = os.getenv("OPENROUTER_MODEL", "qwen/qwen3.5-397b-a17b")


def available() -> bool:
    return bool(os.getenv("OPENROUTER_API_KEY"))


async def narrate(prompt: str, *, system: str | None = None,
                  max_tokens: int = 700, temperature: float = 0.4) -> str | None:
    """Return the model's completion, or None if unavailable / on error.

    Never raises: narration is a non-essential enhancement layer.
    """
    key = os.getenv("OPENROUTER_API_KEY")
    if not key:
        return None
    messages = []
    if system:
        messages.append({"role": "system", "content": system})
    messages.append({"role": "user", "content": prompt})
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            resp = await client.post(
                OPENROUTER_URL,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": DEFAULT_MODEL,
                    "messages": messages,
                    "max_tokens": max_tokens,
                    "temperature": temperature,
                },
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:  # pragma: no cover - best-effort narration
        logger.warning("LLM narration failed, falling back to template: %s", e)
        return None
