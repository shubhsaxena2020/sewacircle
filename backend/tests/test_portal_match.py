"""Portal seed + match: eligibility per type, unlock story, drive scores identical to youth.recommend, ordering, filters."""
from datetime import timedelta

import pytest

from app import main, trust, youth
from app.portal import config, record, seed, state
from app.portal.match import OppFilters, match_all, profile_to_youth
from app.portal.models import Opportunity, Pay, Profile

TODAY = config.DEMO_TODAY


@pytest.fixture(autouse=True)
def _clean():
    state.reset_all()
    yield
    state.reset_all()


def prof(**kw) -> Profile:
    base = dict(youth_id="y1", age=22, district="Lucknow", education="graduate", skills=["first_aid", "python", "communication"],
                interests=["health"], slots=["sat_morning", "sun_morning"])
    base.update(kw)
    return Profile(**base)


def by_id(ms):
    return {m.opportunity_id: m for m in ms}


def run(p, lang="en", **kw):
    kw.setdefault("held", trust.held_map())      # the seeded synthetic scam samples are held at load
    return match_all(p, seed.list_opportunities(), record.get_record(p.youth_id), lang, TODAY, **kw)


def test_seed_covers_every_type_with_labels():
    opps = [o for o in seed.list_opportunities() if not o.id.startswith("opp-scam-sample")]   # synthetic scam samples: test_scamshield.py
    for t in ("workshop", "program", "internship", "fellowship", "job"):
        rows = [o for o in opps if o.type == t]
        assert 3 <= len(rows) <= 5, t
        for o in rows:
            assert o.sample and o.modelled_on and o.title.startswith("Sample:") and "modelled on" in o.title
            assert seed.get_org(o.org_id).name.endswith("(sample)")
    assert len([o for o in opps if o.type == "volunteer_drive"]) == len(main.tasks())
    assert sum(1 for o in opps if o.hazardous) == 1
    assert len({o.id for o in opps}) == len(opps)


def test_min_verified_hours_only_on_two_labelled_rows():
    gated = [o for o in seed.list_opportunities() if o.min_verified_hours]
    assert 1 <= len(gated) <= 2
    for o in gated:
        assert "Organiser-set minimum" in o.summary


def test_no_real_programme_pay_number_without_verification_or_illustrative_label():
    for o in seed.list_opportunities():
        if o.type == "volunteer_drive" or not o.modelled_on:
            continue
        has_numbers = (o.pay is not None and o.pay.kind != "free") or o.max_age is not None or o.min_age > 18
        if o.id in seed.VERIFIED_FACTS:
            vf = seed.VERIFIED_FACTS[o.id]
            assert vf["source"].startswith("https://") and vf["source"] == o.modelled_on.url
            assert o.pay.amount_min == vf["pay_month"] and o.duration_weeks and abs(o.duration_weeks - vf["duration_months"] * 52 / 12) < 6
            if "max_age" in vf:
                assert o.max_age == vf["max_age"]
        elif has_numbers:
            assert seed.ILLUSTRATIVE_NOTE in o.summary and o.summary.startswith("Sample, modelled on"), o.id
    pm = next(o for o in seed.list_opportunities() if o.modelled_on and o.modelled_on.name == "PM Internship Scheme")
    assert pm.pay is None and pm.max_age is None


def test_drive_adapter_shapes():
    orgs, drives = seed.drives_as_opportunities()
    assert {o.name for o in orgs} == {f"District Youth Office {d} (demo)" for d in {t.district for t in main.tasks()}}
    for d, t in zip(drives, main.tasks()):
        assert d.id == t.id and d.type == "volunteer_drive" and d.slot == t.slot
        assert d.min_age == (16 if t.allow_minors else 18)
        assert set(d.skills_required) == {s for r in t.roles for s in r.required_skills}
        assert d.start_date > TODAY


def test_drive_scores_identical_to_youth_recommend():
    for p in (prof(age=20), prof(age=17, district="Kanpur Dehat", skills=["first_aid", "hindi_fluent"]),
              prof(age=30, district="Varanasi", skills=["teaching_literacy", "dialect_bhojpuri"], interests=["education"])):
        res = youth.recommend(profile_to_youth(p, record.get_record(p.youth_id)), main.tasks(), "en", top=100)
        want = {m.task_id: m for m in res.matches}
        ex = {e.task_id: e.reason for e in res.excluded}
        got = by_id(run(p))
        for t in main.tasks():
            m = got[t.id]
            if t.id in want:
                assert m.percent == want[t.id].percent and m.locked is None
                assert {x.key: x.score for x in m.parts} == want[t.id].parts
                assert m.reasons == want[t.id].reasons and m.improve == want[t.id].improve
            else:
                assert m.locked == ex[t.id] and m.percent == 0


def test_drive_input_equivalent_to_hand_built_youth_profile():
    p = prof(age=20, lat=26.45, lon=80.33, skills=["first_aid", "python"], interests=["health", "nonsense"])
    yp = youth.YouthProfile(age=20, lat=26.45, lon=80.33, district="Lucknow", skills=["first_aid"], interests=["health"],
                            available_slots=["sat_morning", "sun_morning"])
    want = {m.task_id: m.percent for m in youth.recommend(yp, main.tasks(), top=100).matches}
    got = {m.opportunity_id: m.percent for m in run(p) if m.type == "volunteer_drive" and not m.locked}
    assert got == want


def test_hindi_strings():
    ms = run(prof(age=20), "hi")
    assert any("आप" in r for m in ms if m.type == "volunteer_drive" and not m.locked for r in m.reasons)
    other = next(m for m in ms if m.type == "workshop" and not m.locked)
    assert any(ord(c) > 2304 for r in other.reasons for c in r)
    locked = by_id(ms)["opp-fellow-yfi"]
    assert locked.locked and any(ord(c) > 2304 for c in locked.locked)


# ---- eligibility per rule
def test_age_rules():
    m = by_id(run(prof(age=19, education="graduate")))
    assert m["opp-fellow-yfi"].locked == "Minimum age is 21"
    m = by_id(run(prof(age=30, education="graduate")))
    assert m["opp-fellow-gandhi"].locked == "Maximum age is 26"
    m = by_id(run(prof(age=15)))
    assert m["task-02"].locked and "16" in m["task-02"].locked           # youth.py minimum age
    assert by_id(run(prof(age=17)))["task-05"].locked == "This project is for 18+ only"


def test_under_18_hazardous_and_job_rules():
    m = by_id(run(prof(age=17, education="class12")))
    assert m["opp-job-warehouse"].locked          # also fails min age 18
    haz = Opportunity(**{**seed.get_opportunity("opp-job-designer").model_dump(), "id": "h1", "hazardous": True})
    ms = match_all(prof(age=17, education="class12"), [haz], None, "en", TODAY)
    assert "hazardous" in ms[0].locked
    assert not by_id(run(prof(age=17, education="class12")))["opp-job-designer"].locked   # non-hazardous, min age 16
    j = Opportunity(**{**haz.model_dump(), "id": "j13", "hazardous": False, "min_age": 10})
    assert "under-14" in match_all(prof(age=13), [j], None, "en", TODAY)[0].locked


def test_education_domicile_deadline_seats():
    m = by_id(run(prof(education="class10")))
    assert m["opp-intern-aicte-web"].locked == "Needs an undergraduate course"
    assert m["opp-job-field-coord"].locked == "Needs a degree"
    assert not by_id(run(prof(education="graduate")))["opp-intern-aicte-web"].locked
    up = Opportunity(**{**seed.get_opportunity("opp-ws-resume").model_dump(), "id": "up1", "domicile_up_required": True})
    assert "Uttar Pradesh" in match_all(prof(domicile_up=False), [up], None, "en", TODAY)[0].locked
    assert not match_all(prof(domicile_up=True), [up], None, "en", TODAY)[0].locked
    assert by_id(run(prof()))["opp-prog-retail"].locked.startswith("Applications closed on")
    assert by_id(run(prof()))["opp-ws-python"].locked == "All seats are taken"
    on_day = Opportunity(**{**seed.get_opportunity("opp-ws-resume").model_dump(), "id": "d1", "deadline": TODAY})
    assert not match_all(prof(), [on_day], None, "en", TODAY)[0].locked          # deadline day itself is still open
    late = match_all(prof(), [on_day], None, "en", TODAY + timedelta(days=1))
    assert late[0].locked


def test_locked_by_hours_unlock_story():
    p = prof(age=24)
    assert by_id(run(p))["opp-fellow-yfi"].locked == "Needs 12 verified hours, you have 0"
    record.seed_demo_record("y1", 4)
    before = by_id(run(p))["opp-fellow-yfi"]
    assert before.locked == "Needs 12 verified hours, you have 4" and before.percent == 0
    assert by_id(run(p, "hi"))["opp-fellow-yfi"].locked == "12 सत्यापित घंटे चाहिए, आपके पास 4 हैं"
    record.on_host_confirmed("y1", "task-01", 8, "Hygiene educator", ["hygiene_promotion"])
    after = by_id(run(p))["opp-fellow-yfi"]
    assert after.locked is None and after.percent > 0 and {x.key for x in after.parts} == set(
        ["skills", "schedule", "location", "interests", "verified"])


def test_verified_hours_boost_not_gate():
    p = prof(skills=["python"])
    base = by_id(run(p))["opp-ws-health"]
    assert not base.locked
    record.add_entry("y1", "task-03", "x", 8, "Medic", ["first_aid"])
    boosted = by_id(run(p))["opp-ws-health"]
    assert dict((x.key, x.score) for x in boosted.parts)["verified"] > dict((x.key, x.score) for x in base.parts)["verified"] == 0
    assert boosted.percent > base.percent


def test_other_type_parts_sum_and_weights():
    for m in run(prof()):
        if m.locked or m.type == "volunteer_drive":
            continue
        assert m.percent == min(100, sum(x.score for x in m.parts) + m.response_nudge) <= 100     # the organiser-response nudge is its own visible line
        assert [x.weight for x in m.parts] == [40, 5, 25, 20, 10]
        assert m.reasons


def test_improve_tips():
    m = by_id(run(prof(skills=[], education="class12")))["opp-prog-data-entry"]
    assert m.improve and m.improve.startswith("Adding '")
    m2 = by_id(run(prof(skills=["typing", "computer basics"], education="class12")))["opp-prog-data-entry"]
    assert m2.improve == "Complete 8 more verified hours to raise this match"


def test_ordering_open_before_locked_and_sorted():
    ms = run(prof(age=24))
    first_locked = next(i for i, m in enumerate(ms) if m.locked)
    assert all(not m.locked for m in ms[:first_locked]) and all(m.locked for m in ms[first_locked:])
    pcts = [m.percent for m in ms[:first_locked]]
    assert pcts == sorted(pcts, reverse=True) and all(m.percent == 0 for m in ms[first_locked:])


def test_filters():
    p = prof(age=24)
    assert {m.type for m in run(p, filters=OppFilters(types=["internship", "job"]))} == {"internship", "job"}
    rem = run(p, filters=OppFilters(remote_only=True))
    assert rem and all(seed.get_opportunity(m.opportunity_id).mode == "remote" for m in rem)
    kd = run(p, filters=OppFilters(district="Kanpur Dehat"))
    assert all(seed.get_opportunity(m.opportunity_id).district == "Kanpur Dehat" or seed.get_opportunity(m.opportunity_id).mode == "remote" for m in kd)
    paid = run(p, filters=OppFilters(min_pay=12000))
    assert paid and all(m.type in ("job", "fellowship", "internship") for m in paid)
    assert {m.opportunity_id for m in run(p, filters=OppFilters(min_pay=30000)) if not m.locked} == {"opp-fellow-tfi"}   # the held scam sample is locked, not open
    q = run(p, filters=OppFilters(query="python"))
    assert {"opp-ws-python", "opp-intern-testing"} <= {m.opportunity_id for m in q}
    assert [m.opportunity_id for m in run(p, filters=OppFilters(query="Classroom Fellowship Trust"))] == ["opp-fellow-tfi"]   # org name
    assert run(p, filters=OppFilters(query="zzzz nothing")) == []


def test_posting_makes_opportunity_match():
    new = Opportunity(id="opp-new", type="workshop", org_id="org-kdsc", title="Sample: Zebra workshop", summary="zebra", mode="remote",
                      posted_at=config.demo_now(), pay=Pay(kind="free"))
    seed.add_opportunity(new)
    ids = [m.opportunity_id for m in run(prof(), filters=OppFilters(query="zebra"))]
    assert ids == ["opp-new"]
    with pytest.raises(ValueError):
        seed.add_opportunity(new)
    state.reset_all()
    assert seed.get_opportunity("opp-new") is None


def test_posted_drive_scores_through_youth_rules():
    d = Opportunity(id="opp-d", type="volunteer_drive", org_id="org-dyo-lucknow", title="Posted cleanup", summary="clean", district="Lucknow",
                    mode="onsite", slot="sun_morning", min_age=16, posted_at=config.demo_now())
    seed.list_opportunities()
    seed.add_opportunity(d)
    m = match_all(prof(age=20), [d], None, "en", TODAY)[0]
    assert not m.locked and m.percent > 0 and {x.key for x in m.parts} == {"skills", "availability", "distance", "interests"}


def test_demo_today_env_override(monkeypatch):
    monkeypatch.setenv("SEWA_DEMO_TODAY", "2027-01-15")
    assert config.demo_today().isoformat() == "2027-01-15"
    monkeypatch.setenv("SEWA_DEMO_TODAY", "garbage")
    assert config.demo_today() == config.DEFAULT_DEMO_TODAY
    assert config.DEFAULT_DEMO_TODAY.isoformat() == "2026-12-08"
