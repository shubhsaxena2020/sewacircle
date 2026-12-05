"""Skill-gap what-if: honest projection on a copy (no stored state changes), held items never unlocked or suggested, ranking, speed."""
import base64
import re
import os
import statistics
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main, trust, youth as youth_mod
from app.portal import match as match_mod, profiles, record as record_mod, seed, state, whatif
from app.portal.config import demo_today

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
HOST = {"X-Demo-Role": "host"}
TEST_WORDS = re.compile(r"\b(e2e|test|dummy|foo|zed)\b", re.I)
SCAM = {"type": "internship", "title": "Sample: Typing internship, Rs 60,000/month", "org_name": "Fake Trust (sample)", "mode": "remote",
        "summary": "Earn Rs 60,000 per month. Rs 499 registration fee to confirm. WhatsApp 90000 00000 only.",
        "pay": {"kind": "stipend", "amount_min": 60000, "amount_max": 60000, "period": "month"}, "min_age": 16, "seats": 5}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    trust.reset()
    yield TestClient(main.app)
    state.reset_all()
    trust.reset()
    main.S.cards, main.S.ledger = None, None


def upload(client, yid="y1", **kw):
    body = dict(youth_id=yid, filename="cv.txt", content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
                age=19, district="Kanpur Dehat", education="class12", interests=["education"], slots=["sat_morning"])
    body.update(kw)
    assert client.post("/api/portal/profile/resume", json=body).status_code == 200


def wi(client, hours=0, skills=(), lang="en", yid="y1"):
    r = client.post("/api/portal/whatif", json={"youth_id": yid, "add_skills": list(skills), "add_verified_hours": hours, "lang": lang})
    assert r.status_code == 200, r.text
    return r.json()


def test_eight_hours_unlock_the_data_internship(client):
    upload(client)
    d = wi(client, hours=8)
    row = next(u for u in d["unlocked"] if u["id"] == "opp-intern-data")
    assert row["was_locked"] == "Needs 8 verified hours, you have 0" and row["type"] == "internship" and row["percent"] > 0
    assert d["after"]["open"] == d["before"]["open"] + d["delta"]["unlocked"] and d["delta"]["open"] >= 1
    assert d["delta"]["opens"] == d["delta"]["unlocked"] + d["delta"]["newly_strong"]
    assert d["after"]["by_type"]["internship"] == d["before"]["by_type"].get("internship", 0) + 1
    assert "not a promise of selection" in d["note"]
    assert wi(client, hours=6)["unlocked"] == []                       # 6 is not 8: honest threshold, not a nudge
    hi = wi(client, hours=8, lang="hi")
    assert next(u for u in hi["unlocked"] if u["id"] == "opp-intern-data")["was_locked"] == "8 सत्यापित घंटे चाहिए, आपके पास 0 हैं"
    assert "चयन" in hi["note"]


def test_skill_raises_matches_but_eligibility_has_no_skill_rule(client):
    upload(client)
    d = wi(client, skills=["Excel"])                                    # alias folds to the canonical "ms excel"
    assert d["request"]["add_skills"] == ["ms excel"] and d["unlocked"] == []   # a skill cannot unlock: eligibility never reads skills
    assert d["delta"]["open"] == 0
    row = next(c for c in d["changed"] if c["id"] == "opp-prog-data-entry")      # lists ms excel as a nice-to-have
    assert row["after"] > row["before"] and row["delta"] == row["after"] - row["before"]
    assert [m["key"] for m in row["moved"]] == ["skills"] and row["moved"][0]["after"] > row["moved"][0]["before"]
    assert d["delta"]["avg_top10"] >= 0
    assert wi(client, skills=["excel", "ms excel", "EXCEL"])["request"]["add_skills"] == ["ms excel"]
    assert wi(client, skills=["  ", ""])["changed"] == [] and wi(client)["delta"]["opens"] == 0     # nothing asked: nothing moves


def test_hours_and_skill_together_match_the_real_match_after_the_change(client):
    """The projection IS match_all on the changed copy: confirm 8 real hours and add the skill for real, and /match agrees."""
    upload(client)
    d = wi(client, hours=8, skills=["ms excel"])
    proj = {c["id"]: c["after"] for c in d["changed"]} | {u["id"]: u["percent"] for u in d["unlocked"]}
    client.put("/api/portal/profile", json={"youth_id": "y1", "skills": [*client.get("/api/portal/profile", params={"youth_id": "y1"}).json()["skills"], "ms excel"]})
    # a real record entry that carries no skills, like the projection's
    record_mod.add_entry("y1", "task-01", "Projection", 8, None, [])
    real = {m["opportunity_id"]: m["percent"] for m in client.post("/api/portal/match", json={"youth_id": "y1"}).json() if not m["locked"]}
    for oid, pct in proj.items():
        assert real[oid] == pct, oid


def test_stored_state_is_not_mutated(client):
    upload(client)
    client.post("/api/portal/record/confirm", headers=HOST, json={"youth_id": "y1", "opportunity_id": "task-08", "hours": 3, "skills": ["teamwork"]})
    prof0 = client.get("/api/portal/profile", params={"youth_id": "y1"}).json()
    rec0 = client.get("/api/portal/record", params={"youth_id": "y1"}).json()
    m0 = client.post("/api/portal/match", json={"youth_id": "y1"}).json()
    m0hi = client.post("/api/portal/match", json={"youth_id": "y1", "lang": "hi"}).json()
    for _ in range(3):
        wi(client, hours=24, skills=["python", "excel", "first aid", "canva"])
        client.get("/api/portal/whatif/suggestions", params={"youth_id": "y1"})
    assert client.get("/api/portal/profile", params={"youth_id": "y1"}).json() == prof0
    assert client.get("/api/portal/record", params={"youth_id": "y1"}).json() == rec0
    assert client.post("/api/portal/match", json={"youth_id": "y1"}).json() == m0
    assert client.post("/api/portal/match", json={"youth_id": "y1", "lang": "hi"}).json() == m0hi
    assert record_mod.get_record("y1").hours == 3
    # the function itself leaves its inputs alone too
    prof = profiles.get_profile("y1")
    rec = record_mod.get_record("y1")
    snap = (prof.model_dump(), rec.model_dump())
    whatif.whatif(prof, rec, ["python"], 10, "en", demo_today(), trust.held_map())
    assert (prof.model_dump(), rec.model_dump()) == snap


def test_held_items_are_never_unlocked_or_suggested(client):
    upload(client)
    client.post("/api/drive/task-01/report", json={"category": "asks_money", "note": "asked for 200 rupees"})      # held drive
    scam = client.post("/api/portal/opportunities", json=SCAM).json()                                               # held posting
    assert scam["held"] is True
    held = trust.held_ids()
    assert "task-01" in held and scam["id"] in held
    d = wi(client, hours=24, skills=["first aid", "health education", "typing", "excel"])
    seen = {u["id"] for u in d["unlocked"]} | {c["id"] for c in d["changed"]}
    sug = [w["id"] for s in d["suggest"]["skills"] for w in s["ways"]] + [w["id"] for w in d["suggest"]["hours"]]
    assert sug and not (held & seen) and not (held & set(sug))
    assert not any(i.startswith("opp-scam-sample") for i in seen | set(sug))
    chips = client.get("/api/portal/whatif/suggestions", params={"youth_id": "y1"}).json()
    assert d["suggest"]["hours"]                                                                                    # other drives remain
    assert "task-01" not in {w["id"] for w in wi(client, hours=8)["suggest"]["hours"]}
    assert chips["hours"]["kind"] == "hours"
    # the held scam row stays masked and locked: the what-if never reveals its text
    assert SCAM["title"] not in str(d) and "Fake Trust" not in str(d)


def test_suggestions_are_free_open_on_platform_and_build_the_skill(client):
    upload(client)
    d = wi(client, skills=["ms excel", "canva", "first aid"], hours=8)
    ways = {s["skill"]: s["ways"] for s in d["suggest"]["skills"]}
    assert d["request"]["add_skills"] == ["ms excel", "graphic_design", "first_aid"] and list(ways) == d["request"]["add_skills"]   # the request, normalised, in order
    assert ways["ms excel"][0]["id"] == "opp-prog-data-entry" and ways["ms excel"][0]["free"] is True
    assert "opp-ws-canva" in {w["id"] for w in ways["graphic_design"]}
    assert ways["first_aid"] == [] or all(w["type"] in ("workshop", "program", "volunteer_drive") for w in ways["first_aid"])
    opps = {o.id: o for o in seed.list_opportunities()}
    for s in d["suggest"]["skills"]:
        assert len(s["ways"]) <= 2
        for w in s["ways"]:
            assert opps[w["id"]].pay is None or opps[w["id"]].pay.kind == "free"          # never a paid programme
    assert 1 <= len(d["suggest"]["hours"]) <= 2 and all(w["type"] == "volunteer_drive" for w in d["suggest"]["hours"])
    assert wi(client, skills=["ms excel"])["suggest"]["hours"] == []                       # no hours asked: none suggested
    have = wi(client, skills=["typing"])["suggest"]["skills"][0]                          # the sample resume already lists typing
    assert have["already_have"] is True and have["ways"] == []
    hi = {w["type"]: w["why"] for w in wi(client, skills=["canva"], lang="hi")["suggest"]["skills"][0]["ways"]}
    assert hi["workshop"] == "निःशुल्क कार्यशाला जो यह कौशल सिखाता है" and hi["program"] == "निःशुल्क कौशल कार्यक्रम जो यह कौशल सिखाता है"


def test_suggestions_are_ranked_by_how_many_they_open(client):
    upload(client)
    r = client.get("/api/portal/whatif/suggestions", params={"youth_id": "y1"})
    assert r.status_code == 200
    d = r.json()
    chips = d["skills"]
    assert 1 <= len(chips) <= 5
    keys = [(-c["opens"], -c["total_gain"]) for c in chips]
    assert keys == sorted(keys) and len({c["skill"] for c in chips}) == len(chips)
    have = {"typing", "ms word", "first_aid", "hindi"}
    assert not (have & {c["skill"] for c in chips})                                       # never suggests what the person already has
    assert d["hours"] == {"kind": "hours", "add_verified_hours": 8, "opens": d["hours"]["opens"], "unlocked": 1,
                          "avg_top10": d["hours"]["avg_top10"], "reference_hours": 8.0}
    assert d["hours"]["opens"] >= 1
    # each chip's count is what the what-if itself reports for that one skill
    for c in chips:
        one = wi(client, skills=[c["skill"]])
        assert one["delta"]["newly_strong"] == c["opens"]
    assert client.get("/api/portal/whatif/suggestions", params={"youth_id": "nobody"}).status_code == 404
    assert client.post("/api/portal/whatif", json={"youth_id": "nobody"}).status_code == 404
    assert client.post("/api/portal/whatif", json={"youth_id": "y1", "add_verified_hours": 99}).status_code == 422
    assert client.post("/api/portal/whatif", json={"youth_id": "y1", "add_skills": list("abcdef")}).status_code == 422


def test_skill_lookup_folds_to_the_canonical_skill(client):
    rows = client.get("/api/portal/whatif/skills", params={"q": "exc"}).json()
    assert rows and rows[0]["skill"] in ("ms excel", "excel formulas") and all(r["label"] for r in rows)
    assert {r["skill"] for r in client.get("/api/portal/whatif/skills", params={"q": "first aid"}).json()} >= {"first_aid"}
    assert client.get("/api/portal/whatif/skills", params={"q": ""}).json() == []
    assert client.get("/api/portal/whatif/skills", params={"q": "zzzzqqq"}).json() == []
    assert client.get("/api/portal/whatif/skills", params={"q": "excel", "lang": "hi"}).json()[0]["label"] == "एमएस एक्सेल"


def test_timing_budget(client):
    """A single what-if must feel instant (median of 15 through the real route). Measured well under 50 ms on an idle
    laptop, but the full suite often runs beside e2e browsers on a loaded CPU (60 ms median seen 5 Dec), so the default
    bound is 150 ms, still far below a noticeable delay and enough to catch a real regression. SEWA_STRICT_TIMING=1
    restores the 50 ms budget for an idle-machine check."""
    upload(client)
    wi(client, hours=8, skills=["excel"])                                                  # warm caches (lexicon load)
    ts = []
    for _ in range(15):
        t = time.perf_counter()
        wi(client, hours=8, skills=["excel", "python"])
        ts.append((time.perf_counter() - t) * 1000)
    budget = 50 if os.environ.get("SEWA_STRICT_TIMING") == "1" else 150
    assert statistics.median(ts) < budget, ts
    t = time.perf_counter()
    client.get("/api/portal/whatif/suggestions", params={"youth_id": "y1"})
    assert (time.perf_counter() - t) * 1000 < 500


def test_drive_scoring_parity_is_unchanged(client):
    """Drives still go through youth.recommend unchanged, and a what-if that adds nothing moves nothing."""
    upload(client)
    prof, rec = profiles.get_profile("y1"), record_mod.get_record("y1")
    opps = seed.list_opportunities()
    ms = {m.opportunity_id: m for m in match_mod.match_all(prof, opps, rec, "en", demo_today(), held=trust.held_map())}
    drives = [o for o in opps if o.type == "volunteer_drive"]
    assert drives
    for o in drives:
        direct = youth_mod.recommend(match_mod.profile_to_youth(prof, rec), [match_mod._task_for(o)], "en", top=1)
        if direct.excluded:
            assert ms[o.id].locked
        else:
            assert ms[o.id].percent == direct.matches[0].percent and not ms[o.id].locked
    same = whatif.whatif(prof, rec, [], 0, "en", demo_today(), trust.held_map())
    assert same["delta"] == {"open": 0, "unlocked": 0, "newly_strong": 0, "opens": 0, "avg_top10": 0.0} and same["changed"] == []


def test_whatif_text_has_no_test_strings():
    rows = [whatif.NOTE_EN, whatif.NOTE_HI, whatif.RULE_EN, whatif.RULE_HI, *whatif.SKILL_HI.values(), *whatif.SKILL_HI.keys()]
    assert not [r for r in rows if TEST_WORDS.search(r)]
    assert all(re.search(r"[ऀ-ॿ]", v) for v in whatif.SKILL_HI.values())
