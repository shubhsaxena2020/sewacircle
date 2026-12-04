"""Profile strength: monotonic score, honest unlock counts, Hindi text."""
import pytest
from fastapi.testclient import TestClient

from app import trust
from app.main import app, tasks
from app.strength import THRESHOLD, profile_strength
from app.youth import YouthProfile, recommend

BASE = dict(age=19, lat=26.43, lon=79.95, district="Kanpur Dehat")


def _p(**kw):
    return YouthProfile(**{**BASE, **kw})


def _ok(profile):
    return sum(1 for m in recommend(profile, tasks(), top=len(tasks())).matches if m.percent >= THRESHOLD)


def test_score_is_monotonic_as_fields_are_added():
    steps = [_p(district=""), _p(), _p(skills=["first_aid"]), _p(skills=["first_aid", "hindi_fluent"]),
             _p(skills=["first_aid", "hindi_fluent", "documentation_reporting"]),
             _p(skills=["first_aid", "hindi_fluent", "documentation_reporting"], interests=["health"]),
             _p(skills=["first_aid", "hindi_fluent", "documentation_reporting"], interests=["health"], available_slots=["sat_morning"]),
             _p(skills=["first_aid", "hindi_fluent", "documentation_reporting"], interests=["health"], available_slots=["sat_morning", "sun_morning"])]
    scores = [profile_strength(p, tasks()).score for p in steps]
    assert scores == sorted(scores) and len(set(scores)) == len(scores)
    assert scores[0] == 0 and scores[-1] == 100


def test_full_skills_at_three_and_slots_at_two():
    assert profile_strength(_p(skills=["a", "b", "c"]), tasks()).parts["skills"] == profile_strength(_p(skills=["a", "b", "c", "d"]), tasks()).parts["skills"] == 35
    assert profile_strength(_p(available_slots=["sat_morning", "sun_morning"]), tasks()).parts["slots"] == 25


def test_unlocks_match_a_manual_recomputation_and_none_are_zero():
    prof = _p(skills=[], interests=[], available_slots=["sat_morning"])
    res = profile_strength(prof, tasks())
    assert res.suggestions, "this thin profile must have at least one real suggestion"
    base = _ok(prof)
    field = {"slot": "available_slots", "interest": "interests", "skill": "skills"}
    for s in res.suggestions:
        more = prof.model_copy(update={field[s.kind]: [*getattr(prof, field[s.kind]), s.value]})
        assert s.unlocks == _ok(more) - base > 0
        assert str(s.unlocks) in s.text
    assert [s.unlocks for s in res.suggestions] == sorted((s.unlocks for s in res.suggestions), reverse=True)
    assert len(res.suggestions) <= 3


def test_complete_profile_with_nothing_to_unlock_has_no_suggestions():
    res = profile_strength(_p(skills=["a", "b", "c"], interests=list(("health", "environment", "education", "disaster_relief", "sports", "food", "elderly_care")),
                              available_slots=["sat_morning", "sun_morning", "sat_afternoon", "sun_afternoon", "sat_evening", "wed_evening"]), tasks())
    assert res.suggestions == [] and res.score == 100


def test_hindi_text():
    en = profile_strength(_p(available_slots=["sat_morning"]), tasks(), "en")
    hi = profile_strength(_p(available_slots=["sat_morning"]), tasks(), "hi")
    assert [s.value for s in en.suggestions] == [s.value for s in hi.suggestions]
    assert hi.suggestions and all("जोड़ें" in s.text and "%+" in s.text for s in hi.suggestions)
    assert all("unlock" in s.text for s in en.suggestions)


def test_held_drives_do_not_count_as_unlocked():
    trust.reset()
    prof = _p(skills=[], interests=[], available_slots=["sat_morning"])
    free = profile_strength(prof, tasks())
    held = profile_strength(prof, tasks(), held={t.id for t in tasks()})
    assert free.suggestions and held.suggestions == []


def test_endpoint():
    trust.reset()
    body = {"profile": {**BASE, "skills": [], "interests": [], "available_slots": ["sat_morning"]}, "lang": "hi"}
    r = TestClient(app).post("/api/youth/strength", json=body)
    assert r.status_code == 200
    out = r.json()
    assert 0 <= out["score"] <= 100 and out["suggestions"] and out["suggestions"][0]["kind"] in ("slot", "interest", "skill")
