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


_WRITTEN_THIS_RUN: set[str] = set()   # cache files this process wrote from a live call; a later hit on one is "made a moment ago", not "saved earlier"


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


def _connect_timeout() -> float:
    """Seconds to wait for the TCP connect (SEWA_LLM_CONNECT_TIMEOUT, default 5). Wi-Fi up but no internet drops packets, so the
    old single 120 s timeout would hang every AI step for two minutes; reading the answer still gets 120 s."""
    try:
        return max(0.5, float(os.environ.get("SEWA_LLM_CONNECT_TIMEOUT", "5")))
    except ValueError:
        return 5.0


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


def _usage_tokens(resp: Any) -> tuple[int | None, int | None]:
    """(input, output) token counts from a provider response's usage field. Handles OpenAI-style prompt_tokens/completion_tokens
    and Anthropic-style input_tokens/output_tokens; None for a number the provider did not report."""
    u = resp.get("usage") if isinstance(resp, dict) else None
    if not isinstance(u, dict):
        return None, None

    def num(*names: str) -> int | None:
        for n in names:
            if isinstance(u.get(n), (int, float)) and not isinstance(u.get(n), bool):
                return int(u[n])
        return None
    return num("prompt_tokens", "input_tokens"), num("completion_tokens", "output_tokens")


def _log_usage(purpose: str, model: str, tin: int | None, tout: int | None, ms: int) -> None:
    """Append one JSON line per live call to $SEWA_DATA_DIR/llm_usage.jsonl (flow = the caller's purpose). Cache hits are not
    logged (they cost nothing). Skipped when SEWA_DATA_DIR is unset, so nothing is written into the repo; never raises."""
    d = os.environ.get("SEWA_DATA_DIR", "").strip()
    if not d:
        return
    try:
        Path(d).mkdir(parents=True, exist_ok=True)
        line = json.dumps({"timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "flow": purpose, "model": model, "input_tokens": tin,
                           "output_tokens": tout, "latency_ms": ms, "cached": False})
        with open(Path(d) / "llm_usage.jsonl", "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:  # noqa: BLE001
        pass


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
                return d["json"], {"cached": True, "model": d.get("model", m), "ms": 0, "purpose": purpose, "input_tokens": 0, "output_tokens": 0,
                                   "fresh": str(paths[m]) in _WRITTEN_THIS_RUN}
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
                r = httpx.post(f"{c['base']}/chat/completions", json=body, timeout=httpx.Timeout(120, connect=_connect_timeout()),
                               headers={"Authorization": f"Bearer {c['key']}"})
                r.raise_for_status()
                resp = r.json()
                content = resp["choices"][0]["message"].get("content")
                parsed = extract_json(content)
                ms = int((time.time() - t0) * 1000)
                paths[model].write_text(json.dumps({"json": parsed, "model": model, "purpose": purpose}, ensure_ascii=False), encoding="utf-8")
                _WRITTEN_THIS_RUN.add(str(paths[model]))
                tin, tout = _usage_tokens(resp)
                _log_usage(purpose, model, tin, tout, ms)
                return parsed, {"cached": False, "model": model, "ms": ms, "purpose": purpose, "input_tokens": tin, "output_tokens": tout}
            except (httpx.ConnectError, httpx.ConnectTimeout) as e:
                # The endpoint itself is unreachable (offline, dead address). Every model shares it, so retrying or trying the
                # next model only adds ~30 s before the honest rules fallback. Fail fast.
                raise LLMError(f"model endpoint unreachable ({c['base']}): {e}") from e
            except Exception as e:  # noqa: BLE001
                last = e
                time.sleep(1.5 * (attempt + 1))
        errors.append(f"{model}: {last}")
    raise LLMError(f"LLM call failed on every model ({retries + 1} attempts each): " + " | ".join(errors))


def answer_source(meta: dict[str, Any]) -> str:
    """"saved" when the answer came from the record/replay cache (meta["cached"]), else "live". Follows the answer, not the env mode:
    in record mode a cache hit is a saved answer too. Callers add "rules" themselves when no model answered."""
    return "saved" if meta.get("cached") else "live"
