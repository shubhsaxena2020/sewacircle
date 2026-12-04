"""Job 1: research a target FIELD (roles, skills, skill gaps). Never researches a person.

Only target roles, skills and district go into any research call: no name, phone, email or free resume text.
Providers (label always returned as "provider"):
  live    OpenAI Responses API with the web_search tool (env LLM_PROVIDER=openai and SEWA_RESEARCH=live), 60 s timeout,
          result recorded in the cache on success; any failure falls back to cache then offline.
  cache   JSON file per normalised input under backend/data/research_cache/.
  offline curated notes in portal/data/role_notes.json (sources marked "curated, verify"; no invented statistics).
Default mode is "offline". Tests never touch the network.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Optional

import httpx

CACHE_DIR = Path(__file__).resolve().parents[2] / "data" / "research_cache"
NOTES_PATH = Path(__file__).resolve().parent / "data" / "role_notes.json"
LIVE_TIMEOUT_S = 60


def _clean(s: str, limit: int = 60) -> str:
    """Keep a short plain label only: drops anything that looks like contact details."""
    s = re.sub(r"\S+@\S+|\+?\d[\d\s\-()]{7,}\d", " ", str(s))
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s+#.&/-]", " ", s)).strip().lower()[:limit]


def sanitise(target_roles: list[str], skills: list[str], district: str) -> dict[str, Any]:
    return {"roles": sorted({r for r in (_clean(x) for x in target_roles) if r})[:6],
            "skills": sorted({s for s in (_clean(x) for x in skills) if s})[:30],
            "district": _clean(district or "")}


def _key(q: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(q, sort_keys=True).encode()).hexdigest()[:24]


def default_mode() -> str:
    if os.environ.get("LLM_PROVIDER", "").strip().lower() == "openai" and os.environ.get("SEWA_RESEARCH", "").strip().lower() == "live":
        return "live"
    return "offline"


def _notes() -> list[dict[str, Any]]:
    return json.loads(NOTES_PATH.read_text(encoding="utf-8"))["roles"]


def _match_note(role: str) -> Optional[dict[str, Any]]:
    for n in _notes():
        names = [n["role"], *n.get("aliases", [])]
        if any(role == x or role in x or x in role for x in names):
            return n
    return None


def _offline(q: dict[str, Any]) -> dict[str, Any]:
    have = set(q["skills"])
    roles_out, gaps, sources, seen_src, seen_gap = [], [], [], set(), set()
    for role in q["roles"]:
        note = _match_note(role)
        if not note:
            roles_out.append({"role": role, "typical_skills": [], "note": "no curated note for this role"})
            continue
        roles_out.append({"role": note["role"], "typical_skills": note["typical_skills"], "note": note["summary"]})
        urls = [s["url"] for s in note["sources"]]
        for sk in note["typical_skills"]:
            if sk not in have and sk not in seen_gap:
                seen_gap.add(sk)
                gaps.append({"skill": sk, "why": note["skill_notes"].get(sk, "listed as typical for the role"), "sources": urls})
        for s in note["sources"]:
            if s["url"] not in seen_src:
                seen_src.add(s["url"])
                sources.append({"title": s["title"] + " (curated, verify)", "url": s["url"]})
    summary = ("Curated offline notes (not live research). " +
               (f"{len(gaps)} skill(s) typical for your target roles are not on your profile yet." if gaps else
                "No skill gaps found against the curated notes.") + " Open the sources to verify current details.")
    return {"summary": summary, "skill_gaps": gaps, "roles": roles_out, "sources": sources, "provider": "offline"}


def _cache_path(q: dict[str, Any]) -> Path:
    return CACHE_DIR / f"research-{_key(q)}.json"


def _from_cache(q: dict[str, Any]) -> Optional[dict[str, Any]]:
    p = _cache_path(q)
    if p.exists():
        d = json.loads(p.read_text(encoding="utf-8"))
        d["provider"] = "cache"
        return d
    return None


def _live(q: dict[str, Any]) -> dict[str, Any]:
    base = (os.environ.get("OPENAI_BASE_URL", "").strip() or "https://api.openai.com/v1").rstrip("/")
    key, model = os.environ.get("OPENAI_API_KEY", ""), os.environ.get("OPENAI_MODEL", "").strip()
    if not key or not model:
        raise RuntimeError("live research needs OPENAI_API_KEY and OPENAI_MODEL")
    prompt = (f"Research the career field for these target roles: {', '.join(q['roles'])}. District context: {q['district'] or 'India'}. "
              f"The candidate already has these skills: {', '.join(q['skills']) or 'none listed'}. Use web search. Describe the field, typical "
              "skills, and which skills the candidate is missing and why. Cite public sources. Reply with JSON only: "
              '{"summary":"...","skill_gaps":[{"skill":"...","why":"..."}],"roles":[{"role":"...","typical_skills":["..."]}]}')
    r = httpx.post(f"{base}/responses", timeout=LIVE_TIMEOUT_S, headers={"Authorization": f"Bearer {key}"},
                   json={"model": model, "tools": [{"type": "web_search"}], "input": prompt})
    r.raise_for_status()
    text, cites = "", []
    for item in r.json().get("output", []):
        if item.get("type") == "message":
            for c in item.get("content", []):
                text += c.get("text", "")
                cites += [a for a in c.get("annotations", []) if a.get("type") == "url_citation"]
    from ..llm.client import extract_json
    d = extract_json(text)
    sources = list({c["url"]: {"title": c.get("title", c["url"]), "url": c["url"]} for c in cites if c.get("url")}.values())
    urls = [s["url"] for s in sources]
    return {"summary": str(d.get("summary", "")),
            "skill_gaps": [{"skill": str(g.get("skill", "")), "why": str(g.get("why", "")), "sources": urls} for g in d.get("skill_gaps", [])],
            "roles": [{"role": str(x.get("role", "")), "typical_skills": list(x.get("typical_skills", []))} for x in d.get("roles", [])],
            "sources": sources, "provider": "live"}


def research_targets(target_roles: list[str], skills: list[str], district: str = "", mode: Optional[str] = None) -> dict[str, Any]:
    """-> {summary, skill_gaps:[{skill, why, sources:[url]}], roles:[...], sources:[{title,url}], provider}."""
    q = sanitise(target_roles, skills, district)
    mode = mode or default_mode()
    if mode == "live":
        try:
            res = _live(q)
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            _cache_path(q).write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
            return res
        except Exception:  # noqa: BLE001
            pass
    if mode in ("live", "cache"):
        hit = _from_cache(q)
        if hit:
            return hit
    return _offline(q)
