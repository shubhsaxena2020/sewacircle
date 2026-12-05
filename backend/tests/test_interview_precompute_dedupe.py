"""One demo journey must not polish the same interview card twice for inputs a user cannot both see (6 model calls became 3 + 3)."""
import base64
import re
from pathlib import Path

from test_stage_latency import client, fake_model, upload, match, llm_client, record_mod, interview  # noqa: F401

FIXTURE = Path(__file__).resolve().parents[2] / "frontend" / "scripts" / "fixtures" / "sample-resume.txt"
VOICE = ("Main 19 saal ki hoon, Kanpur Dehat se. Maine do saal tak gaon ke bachchon ko padhaya aur main Excel aur Canva chala leti hoon. "
         "Mujhe health camp mein volunteer karna accha lagta hai.")
PATHWAY = {"youth_id": "y1", "lang": "en", "filters": {"types": [], "remote_only": False, "min_pay": 0}}   # what Pathway.tsx sends on load


def spy_polish(monkeypatch):
    """Record (title, number of hours in the record text) for every interview_questions call that reaches the model."""
    seen, inner = [], llm_client.complete_json

    def spy(purpose, system, user, **kw):
        if purpose == "interview_questions":
            seen.append((re.search(r"Title: (.*)", user).group(1)[:40], "verified hours" in user))
        return inner(purpose, system, user, **kw)
    monkeypatch.setattr(llm_client, "complete_json", spy)
    return seen


def journey(client, seen):
    """live.mjs beat 2: resume upload, voice chips confirmed, pathway opened, host confirms 14 h, pathway opened again."""
    log = {}
    body = dict(youth_id="y1", filename="cv.txt", content_base64=base64.b64encode(FIXTURE.read_bytes()).decode(), age=19,
                district="Kanpur Dehat", education="class12", interests=["education", "health"], slots=["sat_morning"])
    assert client.post("/api/portal/profile/resume", json=body).status_code == 200
    log["warm"] = list(seen)
    ex = client.post("/api/portal/profile/voice/extract", json={"youth_id": "y1", "text": VOICE, "lang": "en"}).json()
    client.post("/api/portal/profile/voice/confirm", json={"youth_id": "y1", "text": VOICE, "lang": "en", "chips": ex["chips"], "input": "voice"})
    n = len(seen)
    log["top_after_voice"] = [m["opportunity_id"] for m in client.post("/api/portal/match", json=PATHWAY).json() if not m["locked"]][:3]
    log["pathway1"] = seen[n:]
    n = len(seen)
    client.post("/api/portal/record/confirm", headers={"X-Demo-Role": "host"},
                json={"youth_id": "y1", "opportunity_id": "opp-ws-health", "hours": 14, "role": "Hygiene volunteer", "skills": ["hygiene"]})
    client.post("/api/portal/match", json=PATHWAY)
    log["pathway2"] = seen[n:]
    return log


def test_each_card_is_polished_once_per_distinct_record_across_both_triggers(client, monkeypatch):
    """The 6 calls of one live journey are 3 (upload, zero-hour record) + 1 (voice skills reorder the top 3) + 3 (14 h confirmed: the record is
    part of the question text, so the key changes). Nothing is polished twice for the same posting AND record state."""
    fake_model(monkeypatch)
    seen = spy_polish(monkeypatch)
    log = journey(client, seen)
    assert len(log["warm"]) == interview.PRECOMPUTE_TOP                 # the upload trigger
    assert [t for t, _ in log["pathway1"]] == ["Sample: Junior graphic designer, part-ti"]   # only the one card the skills newly brought into the top 3
    assert not {t for t, _ in log["pathway1"]} & {t for t, _ in log["warm"]}               # /match never repeats a warm card for the same record
    assert len(log["pathway2"]) <= interview.PRECOMPUTE_TOP            # the record changed: new keys, at most the top 3
    n = len(seen)
    for _ in range(2):                                                  # reopening the pathway with the same record and skills calls nothing
        client.post("/api/portal/match", json=PATHWAY)
    assert len(seen) == n
