"""The committed LLM cache (backend/data/llm_cache) must answer every AI step of the stage demo in replay mode, with no network.

Same inputs and same order as ops/prewarm.py (ops/demo-inputs.json) and the SAME env as `ops\\start.ps1 -Stage` (SEWA_PORTAL_LLM=1; the
mode is replay here). A prompt, system text, model id or max_tokens change silently changes the cache key; this test then fails, which
means the stage demo would fall back to rules offline. Re-run ops\\prewarm.ps1 against a live model and commit the new cache files.
"""
import base64
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main, trust
from app.llm import client
from app.portal import state

ROOT = Path(__file__).resolve().parents[2]
INP = json.loads((ROOT / "ops" / "demo-inputs.json").read_text(encoding="utf-8"))
VOL, HOST, ORG = {"X-Demo-Role": "volunteer"}, {"X-Demo-Role": "host"}, {"X-Demo-Role": "organiser"}
FIX_HINT = "run ops\\prewarm.ps1 against a live model (SEWA_LLM_MODE=record) and commit the new backend/data/llm_cache files"


@pytest.fixture()
def stage(tmp_path, monkeypatch):
    for k, v in {"SEWA_LLM_MODE": "replay", "SEWA_PORTAL_LLM": "1", "SEWA_SCAM_AI": "on", "SEWA_INTERVIEW_AI": "on", "SEWA_VOICE_AI": "on",
                 "SEWA_LLM_BASE_URL": "http://127.0.0.1:9", "SEWA_LLM_API_KEY": "dummy", "NINEROUTER_API_KEY": "", "LLM_PROVIDER": ""}.items():
        monkeypatch.setenv(k, v)
    monkeypatch.delenv("SEWA_LLM_MODEL", raising=False)
    monkeypatch.delenv("SEWA_LLM_FALLBACK_MODELS", raising=False)
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all(); trust.reset(); applications.reset()
    calls: list[tuple[str, str]] = []     # (purpose, "hit" | "MISS")
    real = client.complete_json

    def spy(purpose, *a, **kw):
        try:
            out = real(purpose, *a, **kw)
        except Exception:
            calls.append((purpose, "MISS")); raise
        calls.append((purpose, "hit" if out[1].get("cached") else "MISS"))
        return out
    monkeypatch.setattr(client, "complete_json", spy)
    yield TestClient(main.app), calls
    state.reset_all(); trust.reset(); applications.reset()
    main.S.cards, main.S.ledger = None, None


def _profile(c):
    p = INP["profile"]
    content = base64.b64encode((ROOT / p["resume_file"]).read_bytes()).decode()
    r = c.post("/api/portal/profile/resume", headers=VOL, json={"youth_id": INP["youth_id"], "filename": Path(p["resume_file"]).name, "content_base64": content,
                                                                  "age": p["age"], "district": p["district"], "education": p["education"],
                                                                  "interests": p["interests"], "slots": p["slots"]})
    assert r.status_code == 200, r.text


def test_every_stage_ai_step_is_a_cache_hit_offline(stage):
    c, calls = stage
    uid, itv = INP["youth_id"], INP["interview"]
    task = c.get("/api/tasks?lang=en", headers=ORG).json()[int(INP["extract_roles"]["task_index"])]
    r = c.post("/api/extract-roles", headers=ORG, json={"brief_text": task["brief_text"]})
    assert r.status_code == 200, r.text
    assert r.json()["ai_source"] == "saved", "extract roles (Hindi sample) is not in the committed cache: " + FIX_HINT
    for b in INP["extra_briefs"]["briefs"]:       # the extra Hinglish briefs for improvising (ops/demo-inputs.json "extra_briefs")
        x = c.post("/api/extract-roles", headers=ORG, json={"brief_text": b["brief_text"]})
        assert x.status_code == 200 and x.json()["ai_source"] == "saved" and x.json()["roles"], f"extra brief '{b['id']}' is not in the committed cache: " + FIX_HINT
    roles = [{"id": f"role-{i + 1:02d}", "role": x["role"], "count": x["count"], "required_skills": x["required_skills"], "min_level": 1, "priority": "must",
              "needs_experienced": False, "evidence_span": x.get("evidence_span", ""), "confidence": x.get("confidence", "high"),
              "unresolved": bool(x.get("unresolved")), "safety_critical": any(s in {"first_aid", "disaster_response", "driving_transport"} for s in x["required_skills"])}
             for i, x in enumerate(r.json()["roles"])]
    sent = {**task, "roles": roles}
    opts = {"fairness": True, "resilience": True, "mentor_pairing": True, "forced_in": [], "forced_out": [], "opted_in_only": True, "time_limit_s": 10, "seed": 7}
    assign = c.post("/api/roster", headers=ORG, json={"task": sent, "options": opts, "lang": "en"}).json()["cp_sat"]["assignments"]
    ev = INP["evidence"]
    cards = c.post("/api/evidence/draft", headers=ORG, json={"task": sent, "host_notes": ev["host_notes"], "assignments": assign,
                   "attendance_rows": [{"volunteer_id": a["volunteer_id"], "task_id": task["id"], "hours": ev["attendance_hours"]} for a in assign]}).json()
    assert {x["drafted_by"] for x in cards} == {"ai"}, "evidence draft for the prepared notes is not in the committed cache: " + FIX_HINT
    flagged = [x for x in cards if x["claimed_hours"] == 8 and x["recorded_hours"] == 5]   # DEMO-SCRIPT beat 1g: 8 h claimed against 5 recorded
    assert len(flagged) == 1 and flagged[0]["status"] == "flagged" and flagged[0]["flags"], "the prepared notes must name one rostered volunteer with the 8 h claim: " + FIX_HINT

    _profile(c)
    v = c.post("/api/portal/profile/voice/extract", headers=VOL, json={"youth_id": uid, "text": INP["voice"]["text"], "lang": INP["voice"]["lang"]}).json()
    assert v["ai_source"] == "saved", "voice words are not in the committed cache: " + FIX_HINT

    def interview(tag):
        q = c.post("/api/portal/interview/questions", headers=VOL, json={"youth_id": uid, "opportunity_id": itv["opportunity_id"]}).json()
        assert q["ai_source"] == "saved", f"interview questions ({tag}) are not in the committed cache: " + FIX_HINT
        s = c.post("/api/portal/interview/score", headers=VOL, json={"youth_id": uid, "opportunity_id": itv["opportunity_id"], "question_id": q["questions"][0]["id"],
                                                                      "answer": itv["answer"], "lang": itv["lang"]}).json()
        assert s["ai_source"] == "saved", f"interview score ({tag}) is not in the committed cache: " + FIX_HINT

    interview("before the host confirms hours")
    # Beat 2d: the question text quotes the verified record, so the key differs. The host form's drive select is the second portal opportunity
    # (what the offline drill picks) or the drive the person joined (the first volunteer drive); both are warmed.
    opps = c.get("/api/portal/opportunities").json()
    options = [opps[1]["id"], next(o["id"] for o in opps if o["type"] == "volunteer_drive")]
    for n, oid in enumerate(dict.fromkeys(options)):
        if n:
            c.post("/api/portal/reset", headers=ORG); _profile(c)
        k = INP["confirm"]
        r = c.post("/api/portal/record/confirm", headers=HOST, json={"youth_id": uid, "opportunity_id": oid, "hours": k["hours"], "role": k["role"], "skills": k["skills"]})
        assert r.status_code == 200, r.text
        interview(f"after the host confirms {k['hours']} h on {oid}")

    posting = json.loads((ROOT / INP["scam"]["posting_file"]).read_text(encoding="utf-8"))
    p = c.post("/api/portal/opportunities", headers=ORG, json=posting).json()
    assert p["scam_check"] == "rules + AI check" and p["scam_ai_source"] == "saved" and p["held"] is True, "scam self-test is not in the committed cache: " + FIX_HINT

    missed = [x for x in calls if x[1] == "MISS"]
    assert not missed, f"AI calls on the stage path that missed the cache: {missed}; " + FIX_HINT
    assert {"extract", "draft", "voice_profile", "interview_questions", "interview_feedback", "scam_review", "portal_resume"} <= {x[0] for x in calls}
