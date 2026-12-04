"""LLM provider interface with record/replay cache. OWNED BY HEAD. Lane B builds extraction/drafting on top of complete_json().

Modes (env SEWA_LLM_MODE): record (default: cache hit else live call then store), live (always call), replay (cache only, error on miss).
Default model: Claude Sonnet 5.5 via 9Router (OpenAI-compatible). If it errors (e.g. account rate limit), each model in
SEWA_LLM_FALLBACK_MODELS (comma list, default DeepSeek v4.1 Flash via Nilabh) is tried in order before giving up.
DeepSeek is a reasoning model: it returns empty content at low max_tokens, but works at the 3000 used here
(extraction eval recall 0.983; live drafting verified 2026-11-19). meta["model"] always names the model that answered.
OpenAI switch (hackathon credits): LLM_PROVIDER=openai + OPENAI_API_KEY + OPENAI_MODEL (+ optional OPENAI_BASE_URL,
OPENAI_FALLBACK_MODELS). Same function, cache, retries and 120 s timeout; callers redact before calling, so nothing changes there.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path
from typing import Any

import httpx

CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "llm_cache"


class LLMError(RuntimeError):
    pass


OPENAI_DEFAULT_BASE = "https://api.openai.com/v1"


def _cfg() -> dict[str, str]:
    """Provider settings from the environment. LLM_PROVIDER=openai switches to the OpenAI provider (OPENAI_API_KEY,
    OPENAI_MODEL, optional OPENAI_BASE_URL / OPENAI_FALLBACK_MODELS); anything else keeps the gateway defaults."""
    mode = os.environ.get("SEWA_LLM_MODE", "record")
    if os.environ.get("LLM_PROVIDER", "").strip().lower() == "openai":
        return {
            "provider": "openai",
            "base": (os.environ.get("OPENAI_BASE_URL", "").strip() or OPENAI_DEFAULT_BASE).rstrip("/"),
            "key": os.environ.get("OPENAI_API_KEY", ""),
            "model": os.environ.get("OPENAI_MODEL", "").strip(),
            "fallbacks": os.environ.get("OPENAI_FALLBACK_MODELS", ""),
            "mode": mode,
        }
    return {
        "provider": "gateway",
        "base": os.environ.get("SEWA_LLM_BASE_URL", "http://127.0.0.1:20128/v1"),
        "key": os.environ.get("SEWA_LLM_API_KEY") or os.environ.get("NINEROUTER_API_KEY", ""),
        "model": os.environ.get("SEWA_LLM_MODEL", "cc/claude-sonnet-5-5"),
        "fallbacks": os.environ.get("SEWA_LLM_FALLBACK_MODELS", "nilabh/Deepseek-v4.1-Flash"),
        "mode": mode,
    }


def active_model() -> str:
    """Model name the app would call first (used by /api/health)."""
    return _cfg()["model"]


def _request_body(provider: str, model: str, system: str, user: str, max_tokens: int) -> dict[str, Any]:
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    if provider == "openai":
        # Current OpenAI models take max_completion_tokens and reject a non-default temperature, so neither is sent as before.
        return {"model": model, "stream": False, "max_completion_tokens": max_tokens, "messages": messages}
    return {"model": model, "stream": False, "max_tokens": max_tokens, "temperature": 0, "messages": messages}


def extract_json(text: str) -> Any:
    """Tolerant JSON extraction: strips code fences and surrounding prose."""
    if text is None:
        raise LLMError("empty content (reasoning model out of tokens?)")
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t, flags=re.S)
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        pass
    start = min([i for i in (t.find("{"), t.find("[")) if i != -1], default=-1)
    if start == -1:
        raise LLMError(f"no JSON found in: {t[:120]!r}")
    for end in range(len(t), start, -1):
        if t[end - 1] in "}]":
            try:
                return json.loads(t[start:end])
            except json.JSONDecodeError:
                continue
    raise LLMError(f"unparseable JSON: {t[:120]!r}")


def _key(model: str, system: str, user: str, max_tokens: int) -> str:
    return hashlib.sha256(json.dumps([model, system, user, max_tokens], ensure_ascii=False).encode()).hexdigest()


def complete_json(purpose: str, system: str, user: str, max_tokens: int = 3000, retries: int = 2) -> tuple[Any, dict[str, Any]]:
    """Return (parsed_json, meta). meta: {cached, model, ms, purpose}."""
    c = _cfg()
    if c["provider"] == "openai" and not c["model"]:
        raise LLMError("LLM_PROVIDER=openai needs OPENAI_MODEL to be set")
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    models = list(dict.fromkeys([c["model"], *[m.strip() for m in c["fallbacks"].split(",") if m.strip()]]))
    paths = {m: CACHE_DIR / f"{purpose}-{_key(m, system, user, max_tokens)[:24]}.json" for m in models}
    if c["mode"] in ("record", "replay"):
        for m in models:
            if paths[m].exists():
                d = json.loads(paths[m].read_text(encoding="utf-8"))
                return d["json"], {"cached": True, "model": d.get("model", m), "ms": 0, "purpose": purpose}
    if c["mode"] == "replay":
        raise LLMError(f"replay mode: cache miss for {purpose}")
    if c["provider"] == "openai" and not c["key"]:
        raise LLMError("LLM_PROVIDER=openai needs OPENAI_API_KEY to be set")
    errors: list[str] = []
    for model in models:
        body = _request_body(c["provider"], model, system, user, max_tokens)
        last: Exception | None = None
        for attempt in range(retries + 1):
            t0 = time.time()
            try:
                r = httpx.post(f"{c['base']}/chat/completions", json=body, timeout=120,
                               headers={"Authorization": f"Bearer {c['key']}"})
                r.raise_for_status()
                content = r.json()["choices"][0]["message"].get("content")
                parsed = extract_json(content)
                ms = int((time.time() - t0) * 1000)
                paths[model].write_text(json.dumps({"json": parsed, "model": model, "purpose": purpose}, ensure_ascii=False), encoding="utf-8")
                return parsed, {"cached": False, "model": model, "ms": ms, "purpose": purpose}
            except Exception as e:  # noqa: BLE001
                last = e
                time.sleep(1.5 * (attempt + 1))
        errors.append(f"{model}: {last}")
    raise LLMError(f"LLM call failed on every model ({retries + 1} attempts each): " + " | ".join(errors))


def answer_source(meta: dict[str, Any]) -> str:
    """"saved" when the answer came from the record/replay cache (meta["cached"]), else "live". Follows the answer, not the env mode:
    in record mode a cache hit is a saved answer too. Callers add "rules" themselves when no model answered."""
    return "saved" if meta.get("cached") else "live"
