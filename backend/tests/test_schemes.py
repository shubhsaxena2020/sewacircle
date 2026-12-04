"""Scheme eligibility checker: tri-state rules, roll-up, explanations from the data, nothing stored, data file schema."""
import base64
import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main, trust
from app.portal import profiles, schemes, state
from app.portal.models import Profile

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
D = schemes.load()


def prof(**kw) -> Profile:
    base = dict(youth_id="y1", age=19, district="Kanpur Dehat", education="class12", domicile_up=True)
    base.update(kw)
    return Profile(**base)


def rule(**kw):
    return kw


def ev(r, profile=None, declared=None, lang="en"):
    return schemes.evaluate_rule(r, profile or prof(), declared or {}, lang)


def scheme(sid):
    return next(s for s in D["schemes"] if s["id"] == sid)


# ---------------------------------------------------------------- rule types
@pytest.mark.parametrize("age,want", [(15, "pass"), (29, "pass"), (14, "fail"), (30, "fail")])
def test_age_range(age, want):
    out = ev(rule(type="age_range", min=15, max=29, confidence="high"), prof(age=age))
    assert out["status"] == want
    assert f"Age {age}" in out["text"] and "15 to 29" in out["text"]


def test_age_range_open_ended_and_hindi():
    r = rule(type="age_range", min=18, confidence="medium")
    assert ev(r, prof(age=17))["status"] == "fail"
    out = ev(r, prof(age=18), lang="hi")
    assert out["status"] == "pass" and "न्यूनतम सीमा 18 वर्ष पूरी करती है" in out["text"] and out["approximate"] is True
    assert "within" not in ev(r, prof(age=19))["text"] and ev(r, prof(age=19))["text"] == "Age 19 meets the minimum of 18: ok"   # reads naturally, not "within 18 or above"
    assert ev(r, prof(age=17))["text"] == "Age 17 is below the minimum of 18: not met"
    top = rule(type="age_range", max=30, confidence="medium")
    assert ev(top, prof(age=30))["text"] == "Age 30 is within the maximum of 30: ok" and ev(top, prof(age=31))["text"] == "Age 31 is above the maximum of 30: not met"
    assert "अधिकतम" in ev(top, prof(age=31), lang="hi")["text"]


@pytest.mark.parametrize("edu,want", [("none", "fail"), ("class10", "pass"), ("class12", "pass"), ("graduate", "pass")])
def test_education_minimum(edu, want):
    out = ev(rule(type="education_min", level="class10", confidence="medium"), prof(education=edu))
    assert out["status"] == want
    assert "Needs Class 10" in out["text"]


def test_education_text_names_what_you_have():
    out = ev(rule(type="education_min", level="graduate", confidence="medium"), prof(education="class12"))
    assert out["status"] == "fail" and "you have Class 12" in out["text"]


def test_domicile_and_district():
    r = rule(type="domicile", state="Uttar Pradesh", confidence="high")
    assert ev(r, prof(domicile_up=True))["status"] == "pass"
    assert ev(r, prof(domicile_up=False))["status"] == "fail"
    d = rule(type="district_in", districts=["Kanpur Dehat", "Lucknow"], confidence="low")
    assert ev(d, prof(district="kanpur dehat"))["status"] == "pass"
    assert ev(d, prof(district="Agra"))["status"] == "fail"
    out = ev(d, prof(district=""))
    assert out["status"] == "unknown" and out["needs"] is None       # a profile fact, not a self-declared one


@pytest.mark.parametrize("have,want", [("up_to_2_5l", "pass"), ("2_5l_to_8l", "pass"), ("8l_to_12l", "fail"), ("above_12l", "fail")])
def test_income_band(have, want):
    out = ev(rule(type="income_max", band="2_5l_to_8l", confidence="medium"), declared={"income_band": have})
    assert out["status"] == want and "Income limit Rs 2.5 to 8 lakh" in out["text"]


def test_income_unknown_asks_for_the_field():
    out = ev(rule(type="income_max", band="2_5l_to_8l", confidence="medium"))
    assert out["status"] == "unknown" and out["needs"] == "income_band" and "not given yet" in out["text"]


def test_category_with_women_alternative():
    r = rule(type="category_in", categories=["sc", "st"], or_gender="female", confidence="medium")
    assert ev(r, declared={"category": "sc"})["status"] == "pass"
    assert ev(r, declared={"category": "general", "gender": "female"})["status"] == "pass"
    assert ev(r, declared={"gender": "female"})["status"] == "pass"
    assert ev(r, declared={"category": "general", "gender": "male"})["status"] == "fail"
    u1 = ev(r, declared={"category": "general"})
    assert u1["status"] == "unknown" and u1["needs"] == "gender"
    u2 = ev(r, declared={"gender": "male"})
    assert u2["status"] == "unknown" and u2["needs"] == "category"
    assert ev(r)["status"] == "unknown"


def test_category_without_alternative():
    r = rule(type="category_in", categories=["obc"], confidence="low")
    assert ev(r, declared={"category": "obc"})["status"] == "pass"
    assert ev(r, declared={"category": "general"})["status"] == "fail"
    assert ev(r)["status"] == "unknown"


def test_student_status():
    need_s = rule(type="student_status", required="student", confidence="medium")
    need_n = rule(type="student_status", required="not_student", confidence="medium")
    assert ev(need_s, declared={"student": "yes"})["status"] == "pass"
    assert ev(need_s, declared={"student": "no"})["status"] == "fail"
    assert ev(need_n, declared={"student": "no"})["status"] == "pass"
    assert ev(need_n, declared={"student": "yes"})["status"] == "fail"
    assert ev(need_s)["status"] == "unknown" and ev(need_s)["needs"] == "student"
    assert ev(need_s, prof(education="ug_student"))["status"] == "pass"        # an undergraduate course means studying
    assert ev(need_s, prof(education="ug_student"), {"student": "no"})["status"] == "fail"   # the youth's own answer wins


def test_bank_account():
    r = rule(type="bank_account", required=True, confidence="medium")
    assert ev(r, declared={"bank_account": "yes"})["status"] == "pass"
    assert ev(r, declared={"bank_account": "no"})["status"] == "fail"
    u = ev(r)
    assert u["status"] == "unknown" and u["needs"] == "bank_account"


def test_hindi_explanations_are_devanagari_for_every_template():
    for s in D["schemes"]:
        for r in s["rules"]:
            for decl in ({}, {"income_band": "up_to_2_5l", "category": "sc", "gender": "female", "student": "yes", "bank_account": "yes"}):
                out = ev(r, prof(), decl, "hi")
                assert any("ऀ" <= c <= "ॿ" for c in out["text"]), (s["id"], r["type"])


# ---------------------------------------------------------------- roll-up
def test_unknown_leads_to_need_info_not_not_eligible():
    out = schemes.evaluate_scheme(scheme("pm-internship"), prof(age=22, education="class12"), {})
    assert out["verdict"] == "need_info"
    assert [r["status"] for r in out["rules"]] == ["pass", "pass", "unknown", "unknown"]
    assert out["missing_fields"] == ["income_band", "student"]


def test_one_fail_beats_unknowns():
    out = schemes.evaluate_scheme(scheme("pm-internship"), prof(age=30), {})
    assert out["verdict"] == "not_eligible"
    assert out["missing_fields"] == []                 # nothing to ask for a scheme that is already out


def test_all_pass_is_eligible_and_answers_update_the_verdict():
    s = scheme("pm-internship")
    before = schemes.evaluate_scheme(s, prof(age=22), {})
    after = schemes.evaluate_scheme(s, prof(age=22), {"income_band": "2_5l_to_8l", "student": "no"})
    assert (before["verdict"], after["verdict"]) == ("need_info", "eligible")
    assert schemes.evaluate_scheme(s, prof(age=22), {"income_band": "8l_to_12l", "student": "no"})["verdict"] == "eligible"    # the official cap is Rs 12 lakh
    assert schemes.evaluate_scheme(s, prof(age=22), {"income_band": "above_12l", "student": "no"})["verdict"] == "not_eligible"


def test_explanations_come_from_the_data():
    out = schemes.evaluate_scheme(scheme("mybharat-nyks"), prof(age=19), {})
    assert out["rules"][0]["text"] == "Age 19 is within 15 to 29: ok"
    assert out["verdict"] == "eligible" and out["checked"] is True and out["checked_on"] == "2026-12-05" and out["status_note"] is None
    assert out["source_url"] == "https://mybharat.gov.in"
    assert out["documents"] == scheme("mybharat-nyks")["documents"]["en"]
    hi = schemes.evaluate_scheme(scheme("mybharat-nyks"), prof(age=19), {}, "hi")
    assert hi["name"] == scheme("mybharat-nyks")["name"]["hi"] and hi["documents"] == scheme("mybharat-nyks")["documents"]["hi"]


def test_check_groups_questions_and_counts():
    out = schemes.check(prof(age=19))
    assert sum(out["counts"].values()) == len(D["schemes"])
    assert out["counts"] == {v: sum(1 for s in out["schemes"] if s["verdict"] == v) for v in out["counts"]}
    assert out["disclaimer"] == D["disclaimer"]["en"] and out["stored"] is False
    q = {x["field"]: x for x in out["questions"]}
    assert set(q) <= set(schemes.DECLARED_FIELDS) and q
    for x in q.values():                               # a question is only asked for schemes that are still undecided
        for sid in x["needed_by"]:
            assert next(s for s in out["schemes"] if s["id"] == sid)["verdict"] == "need_info"
    answered = schemes.check(prof(age=19), {"bank_account": "yes", "student": "no", "income_band": "up_to_2_5l", "category": "sc", "gender": "female"})
    assert answered["counts"]["need_info"] == 0
    assert {x["field"] for x in answered["questions"]} == set(schemes.DECLARED_FIELDS) and all(x["needed_by"] == [] for x in answered["questions"])   # kept so an answer can be changed


# What the official pages said on 2026-12-05 (see docs/SCHEMES-DATA.md). A change here must come with a re-read of the page.
OFFICIAL_AGE = {"naps-apprenticeship": (14, None), "pmkvy-short-term": (15, 45), "pm-internship": (18, 25), "mybharat-nyks": (15, 29),
                "up-skill-development-mission": (14, 35), "up-cm-yuva": (21, 40), "pm-mudra": (18, None), "standup-india": (18, None), "ddu-gky": (15, 35)}


@pytest.mark.parametrize("sid,bounds", OFFICIAL_AGE.items())
def test_age_bounds_pin_the_official_pages(sid, bounds):
    r = next(r for r in scheme(sid)["rules"] if r["type"] == "age_range")
    assert (r.get("min"), r.get("max")) == bounds


def test_pm_internship_matches_the_current_candidate_faq():
    s = scheme("pm-internship")
    by = {r["type"]: r for r in s["rules"]}
    assert by["income_max"]["band"] == "8l_to_12l" and by["education_min"]["level"] == "class10" and by["student_status"]["required"] == "not_student"
    assert s["checked"] is True and "pminternship.mca.gov.in" in s["source_page"]
    # a 19-year-old is now inside the age band, so the verdict waits on the two self-declared facts instead of failing
    out = schemes.evaluate_scheme(s, prof(age=19), {})
    assert out["verdict"] == "need_info" and out["missing_fields"] == ["income_band", "student"]
    assert schemes.evaluate_scheme(s, prof(age=26), {})["verdict"] == "not_eligible" and schemes.evaluate_scheme(s, prof(age=17), {})["verdict"] == "not_eligible"


def test_unconfirmed_rules_stay_unchecked_and_say_so():
    unconfirmed = {(s["id"], r["type"]) for s in D["schemes"] for r in s["rules"] if not r["checked"]}
    assert unconfirmed == {("nss-volunteering", "education_min"), ("up-skill-development-mission", "domicile"), ("up-cm-yuva", "domicile"),
                           ("pm-mudra", "age_range"), ("ddu-gky", "income_max")}
    for s in D["schemes"]:
        assert s["checked"] == all(r["checked"] for r in s["rules"])
        for r in s["rules"]:
            assert r["checked"] or r["confidence"] != "high"        # nothing unconfirmed is shown as high confidence


def test_standup_india_surfaces_the_closure_notice_and_dead_links_are_replaced():
    out = schemes.evaluate_scheme(scheme("standup-india"), prof(), {})
    assert "31.03.2025" in out["status_note"] and "आधिकारिक" in schemes.evaluate_scheme(scheme("standup-india"), prof(), {}, "hi")["status_note"]
    urls = {s["source_url"] for s in D["schemes"]}
    assert not urls & {"https://www.pmkvyofficial.org", "https://cmyuva.up.gov.in", "https://ddugky.gov.in"}      # these did not resolve on 2026-12-05

def test_under_18_fails_the_age_rules_without_special_handling():
    out = schemes.check(prof(age=16), {})
    verdicts = {s["id"]: s["verdict"] for s in out["schemes"]}
    assert verdicts["pm-mudra"] == "not_eligible" and verdicts["mybharat-nyks"] == "eligible"


# ---------------------------------------------------------------- data file schema
def test_data_file_schema():
    schemes.validate(D)
    assert 8 <= len(D["schemes"]) <= 12
    for s in D["schemes"]:
        assert isinstance(s["checked"], bool) and s["checked_on"] == "2026-12-05" and s["source_url"].startswith("https://") and s["source_page"].startswith("https://")
        assert s["name"]["en"] and s["name"]["hi"] and s["documents"]["en"]
        for r in s["rules"]:
            assert r["type"] in schemes.RULE_TYPES and r["confidence"] in schemes.CONFIDENCE
    assert "not an official eligibility decision" in D["disclaimer"]["en"] and "आधिकारिक" in D["disclaimer"]["hi"]


@pytest.mark.parametrize("mutate", [
    lambda d: d["schemes"][0].update(checked=False),                       # NAPS has every rule checked: the flags must agree
    lambda d: d["schemes"][3].update(checked=True),                        # NSS has an unconfirmed rule
    lambda d: d["schemes"][0].pop("checked_on"),
    lambda d: d["schemes"][0]["rules"][0].pop("checked"),
    lambda d: d["schemes"][0]["rules"][0].update(note=""),
    lambda d: d["schemes"][0].update(status_note={"en": "only english"}),
    lambda d: d["schemes"][0].pop("source_url"),
    lambda d: d["schemes"][0]["rules"][0].update(type="weather"),
    lambda d: d["schemes"][0]["rules"][0].pop("confidence"),
    lambda d: d["schemes"][1].update(id=d["schemes"][0]["id"]),
    lambda d: d["schemes"][0]["documents"]["hi"].pop(),
    lambda d: d["schemes"][0].update(rules=[]),
])
def test_validator_rejects_broken_data(mutate):
    bad = copy.deepcopy(D)
    with pytest.raises((ValueError, KeyError)):
        mutate(bad)
        schemes.validate(bad)


def test_docs_list_every_scheme():
    doc = (Path(__file__).resolve().parents[2] / "docs" / "SCHEMES-DATA.md").read_text(encoding="utf-8")
    for s in D["schemes"]:
        assert s["id"] in doc and s["source_url"] in doc
    assert "Simplified demo rules, not an official eligibility decision." in doc
    for s in D["schemes"]:
        assert s["source_page"].split("?")[0] in doc or s["source_page"] in doc   # the verification table names the page that was read


# ---------------------------------------------------------------- API: nothing stored, nothing shared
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


def test_endpoint_shape_and_groups(client):
    upload(client)
    r = client.post("/api/portal/schemes/check", json={"youth_id": "y1", "lang": "en"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {"youth_id", "lang", "disclaimer", "privacy", "counts", "schemes", "questions", "stored"}
    assert body["disclaimer"].startswith("Simplified demo rules")
    s0 = body["schemes"][0]
    assert set(s0) == {"id", "name", "kind", "summary", "verdict", "rules", "missing_fields", "documents", "source_url", "source_page", "checked", "checked_on", "status_note"}
    assert set(s0["rules"][0]) == {"type", "status", "text", "confidence", "approximate", "note", "needs"}
    hi = client.post("/api/portal/schemes/check", json={"youth_id": "y1", "lang": "hi"}).json()
    assert "आधिकारिक" in hi["disclaimer"]


def test_unknown_profile_is_404_and_bad_answers_are_422(client):
    assert client.post("/api/portal/schemes/check", json={"youth_id": "nobody"}).status_code == 404
    upload(client)
    assert client.post("/api/portal/schemes/check", json={"youth_id": "y1", "declared": {"income_band": "rich"}}).status_code == 422
    assert client.post("/api/portal/schemes/check", json={"youth_id": "y1", "declared": {"religion": "x"}}).status_code == 422


def test_declared_answers_change_the_verdict_but_are_never_stored(client):
    upload(client)
    before_profile = client.get("/api/portal/profile", params={"youth_id": "y1"}).json()
    stored_before = profiles.get_profile("y1").model_dump()
    declared = {"income_band": "2_5l_to_8l", "category": "sc", "gender": "female", "student": "no", "bank_account": "yes"}
    base = client.post("/api/portal/schemes/check", json={"youth_id": "y1"}).json()
    full = client.post("/api/portal/schemes/check", json={"youth_id": "y1", "declared": declared}).json()
    assert full["counts"] != base["counts"] and all(q["needed_by"] == [] for q in full["questions"])
    # the next call without answers is back to need-info: the server kept nothing
    again = client.post("/api/portal/schemes/check", json={"youth_id": "y1"}).json()
    assert again == base
    assert client.get("/api/portal/profile", params={"youth_id": "y1"}).json() == before_profile
    assert profiles.get_profile("y1").model_dump() == stored_before
    dumped = json.dumps(stored_before)
    for needle in ("2_5l_to_8l", "income_band", "bank_account"):
        assert needle not in dumped
    # nor does it reach the organiser-facing reads or the matching
    org = [client.get(p, headers={"X-Demo-Role": "organiser"}) for p in ("/api/youth/applications?youth_id=y1", "/api/portal/record?youth_id=y1")]
    for resp in org:
        assert resp.status_code == 200
        assert all(n not in resp.text for n in ("2_5l_to_8l", "female", "income_band"))
    m1 = client.post("/api/portal/match", json={"youth_id": "y1", "lang": "en"}).json()
    client.post("/api/portal/schemes/check", json={"youth_id": "y1", "declared": declared})
    assert client.post("/api/portal/match", json={"youth_id": "y1", "lang": "en"}).json() == m1


def test_capability_is_enforced_per_demo_role(client):
    upload(client)
    body = {"youth_id": "y1"}
    assert client.post("/api/portal/schemes/check", json=body).status_code == 200                          # default organiser
    for role in ("host", "volunteer", "viewer"):
        assert client.post("/api/portal/schemes/check", json=body, headers={"X-Demo-Role": role}).status_code == 403, role
