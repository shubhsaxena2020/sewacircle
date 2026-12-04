"""Team-up: constraints, consent, held postings, locks and swaps, explanations that match the data, determinism, organiser-only
access and a youth card without contact data. No model is called anywhere (teams are CP-SAT plus templates)."""
import itertools
import json
import random
import re

import pytest
from fastapi.testclient import TestClient

from app import applications, main, trust
from app.portal import profiles, record, seed, state, teams
from app.portal.models import Profile

ORG = {"X-Demo-Role": "organiser"}
SKILLS = ["documentation_reporting", "event_coordination", "photography_video", "graphic_design", "teaching_literacy", "first_aid"]
DEVANAGARI = re.compile(r"[ऀ-ॿ]")


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    applications.reset()
    trust.reset()
    yield TestClient(main.app)
    state.reset_all()
    applications.reset()
    trust.reset()
    main.S.cards, main.S.ledger = None, None


def make_opp(oid="opp-team-test", mode="onsite", req=("documentation_reporting", "event_coordination", "photography_video"), **kw):
    base = seed.get_opportunity("opp-ws-digital")
    opp = base.model_copy(update={"id": oid, "mode": mode, "skills_required": list(req), "skills_nice": [], "seats": None, "seats_taken": 0,
                                  "type": "workshop", "title": "Sample: Team project (test)", "deadline": None, **kw})
    return seed.add_opportunity(opp)


def youth(client, oid, i, district="Kanpur Dehat", skills=(), hours=0.0, age=19, consent=None, apply=True):
    yid = f"team-youth-{i:03d}"
    profiles.put_profile(Profile(youth_id=yid, label=f"Youth {i:03d}", age=age, district=district, skills=list(skills), guardian_consent=consent))
    if hours:
        record.add_entry(yid, "opp-earlier", "Earlier drive", hours, skills=skills)
    if apply:
        r = client.post("/api/portal/apply", json={"youth_id": yid, "opportunity_id": oid})
        assert r.status_code == 200, r.text
    return yid


def pool(client, oid, n=12, seed_=3, districts=("Kanpur Dehat", "Lucknow"), experienced=4):
    rng = random.Random(seed_)
    ids = []
    for i in range(n):
        skills = rng.sample(SKILLS, 2)
        ids.append(youth(client, oid, i, rng.choice(districts), skills, hours=(10.0 + i) if i < experienced else 0.0))
    return ids


def form(client, oid, **body):
    return client.post(f"/api/teams/{oid}/form", json=body, headers=ORG)


def members(view):
    return [m for t in view["teams"] for m in t["members"]]


def test_constraints_hold_sizes_experience_and_everyone_once(client):
    opp = make_opp()
    pool(client, opp.id, n=14, experienced=4)
    v = form(client, opp.id, team_size=4).json()
    sizes = [len(t["members"]) for t in v["teams"]]
    assert len(sizes) == 4 and max(sizes) - min(sizes) <= 1 and sum(sizes) == 14          # round(14/4)=4 teams: 4,4,3,3
    assert len({m["app_id"] for m in members(v)}) == 14                                    # everyone exactly once
    assert v["metrics"]["teams_without_experienced"] == 0                                   # 4 experienced >= 4 teams: one each
    assert all(sum(not m["first_timer"] for m in t["members"]) == 1 for t in v["teams"])    # and spread evenly
    assert v["metrics"]["status"] in ("OPTIMAL", "FEASIBLE") and v["synthetic"] is True
    assert "youth_id" not in json.dumps(v) and "team-youth" not in json.dumps(v)            # organiser sees application ids and labels only


def test_skills_are_complementary_not_copies(client):
    opp = make_opp()
    pool(client, opp.id, n=12)
    v = form(client, opp.id).json()
    assert v["metrics"]["coverage_avg"] >= 0.66
    for t in v["teams"]:
        assert len({s for m in t["members"] for s in m["skills"]}) >= 4                    # not four copies of the same two skills


def test_minors_need_consent_and_hazardous_work_never_takes_them(client):
    opp = make_opp()
    ok = youth(client, opp.id, 1, skills=["documentation_reporting"], age=17, consent=True)
    bad = youth(client, opp.id, 2, skills=["event_coordination"], age=17, consent=True)
    profiles.put_profile(profiles.get_profile(bad).model_copy(update={"guardian_consent": None}))   # consent withdrawn after applying
    for i in range(3, 9):
        youth(client, opp.id, i, skills=[SKILLS[i % 3]], hours=9 if i == 3 else 0)
    v = form(client, opp.id).json()
    in_teams = {m["label"] for m in members(v)}
    l1, l2 = applications.youth_label("team-youth-001"), applications.youth_label("team-youth-002")
    assert l1 in in_teams and l2 not in in_teams
    assert [e["code"] for e in v["excluded"]] == ["needs_guardian_consent"] and DEVANAGARI.search(v["excluded"][0]["reason"]["hi"])
    minor = next(m for m in members(v) if m["label"] == l1)
    assert any(r["code"] == "minor_consent" for r in minor["reasons"]) and "guardian consent" in minor["explain"]["en"]
    assert ok and bad
    # hazardous: even with consent a minor is not teamed (state is rebuilt on the opportunity copy)
    seed.get_opportunity(opp.id).hazardous = True
    v2 = form(client, opp.id).json()
    assert {e["code"] for e in v2["excluded"]} == {"hazardous_minor"}
    assert all(m["label"] not in (l1, l2) for m in members(v2))


def test_held_postings_never_get_teams(client, monkeypatch):
    opp = make_opp()
    pool(client, opp.id, n=8)
    monkeypatch.setattr(trust, "held_ids", lambda: {opp.id})
    r = form(client, opp.id)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "on_hold"
    assert opp.id not in [o["id"] for o in client.get("/api/teams/opportunities", headers=ORG).json()["opportunities"]]


def test_only_group_project_types_get_teams(client):
    assert form(client, "opp-intern-data").status_code == 422
    assert form(client, "opp-no-such").status_code == 404


def test_lock_keeps_member_and_swap_exchanges_teams(client):
    opp = make_opp()
    pool(client, opp.id, n=12)
    v = form(client, opp.id).json()
    a = v["teams"][0]["members"][-1]["app_id"]
    v2 = client.post(f"/api/teams/{opp.id}/lock", json={"app_id": a, "team": 3}, headers=ORG).json()
    team_of = {m["app_id"]: t["index"] for t in v2["teams"] for m in t["members"]}
    assert team_of[a] == 3 and next(m for m in members(v2) if m["app_id"] == a)["locked"] is True
    assert max(len(t["members"]) for t in v2["teams"]) - min(len(t["members"]) for t in v2["teams"]) <= 1
    b = next(m["app_id"] for m in v2["teams"][1]["members"])
    v3 = client.post(f"/api/teams/{opp.id}/swap", json={"a": a, "b": b}, headers=ORG).json()
    team3 = {m["app_id"]: t["index"] for t in v3["teams"] for m in t["members"]}
    assert team3[a] == team_of[b] and team3[b] == 3                                         # swapped, then re-solved around both
    v4 = client.post(f"/api/teams/{opp.id}/lock", json={"app_id": a, "team": None}, headers=ORG).json()
    assert next(m for m in members(v4) if m["app_id"] == a)["locked"] is False
    assert client.post(f"/api/teams/{opp.id}/form", json={"locks": {a: 1, b: 1, "app-9999": 1}}, headers=ORG).status_code == 409


def test_impossible_locks_are_refused_not_silently_broken(client):
    opp = make_opp()
    ids = pool(client, opp.id, n=8)
    apps = [a["id"] for a in client.get(f"/api/opportunity/{opp.id}/applicants", headers=ORG).json()["applicants"]]
    r = client.post(f"/api/teams/{opp.id}/form", json={"team_size": 4, "locks": {a: 1 for a in apps[:5]}}, headers=ORG)   # 2 teams of 4: 5 locked to one
    assert r.status_code == 409 and r.json()["detail"]["code"] == "cannot_solve" and ids


def test_every_member_has_an_explanation_that_matches_the_data(client):
    opp = make_opp()
    pool(client, opp.id, n=12)
    v = form(client, opp.id).json()
    by_app = {m["app_id"]: (t, m) for t in v["teams"] for m in t["members"]}
    rule_codes = {"same_district", "other_district"}
    for t in v["teams"]:
        hours = {m["label"]: m["hours"] for m in t["members"]}
        for m in t["members"]:
            en, hi = m["explain"]["en"], m["explain"]["hi"]
            assert en.startswith(m["label"] + ":") and DEVANAGARI.search(hi) and m["reasons"]
            for r in m["reasons"]:
                p = r["params"]
                if r["code"] == "covers":
                    assert set(p["skills"]) <= set(m["skills"]) & set(v["targets"])
                    assert all(v["target_labels"][s]["en"].lower() in en for s in p["skills"])
                if r["code"] == "first_timer_paired":
                    assert m["first_timer"] and hours[p["mentor"]] == p["mentor_hours"] >= v["experienced_hours"]
                    assert f"{p['mentor_hours']:g} verified hours" in en
                if r["code"] in rule_codes:
                    same = [o for o in t["members"] if o is not m and o["district"] == m["district"]]
                    assert (r["code"] == "same_district") == bool(same) and p["count"] == len(same)
    assert len(by_app) == 12


def test_deterministic_for_a_fixed_seed(client):
    opp = make_opp()
    pool(client, opp.id, n=15)
    def run(seed_):
        v = form(client, opp.id, seed=seed_, team_size=5).json()
        v["metrics"].pop("solve_ms")
        return json.dumps(v, sort_keys=True)
    assert run(11) == run(11)
    assert run(11) == run(11)


def test_district_rule_colocates_onsite_and_mixes_remote(client):
    on, rem = make_opp("opp-team-on", "onsite", req=()), make_opp("opp-team-rem", "remote", req=())
    for o in (on, rem):
        for i in range(8):                                                                  # identical skills: only the district rule can decide
            yid = f"dr-{o.id}-{i}"
            profiles.put_profile(Profile(youth_id=yid, label=f"D{i}", age=19, district="Kanpur Dehat" if i < 4 else "Lucknow", skills=["hindi"]))
            assert client.post("/api/portal/apply", json={"youth_id": yid, "opportunity_id": o.id}).status_code == 200
    von = form(client, on.id, team_size=4).json()
    vre = form(client, rem.id, team_size=4).json()
    assert von["rule"] == "colocate" and vre["rule"] == "mix" and DEVANAGARI.search(vre["rule_text"]["hi"])
    assert von["metrics"]["teams_single_district"] == 2 and von["metrics"]["districts_per_team_avg"] == 1.0
    assert vre["metrics"]["teams_single_district"] == 0 and vre["metrics"]["districts_per_team_avg"] == 2.0


def test_confirm_then_youth_card_hides_contact_and_other_ids(client):
    opp = make_opp()
    ids = pool(client, opp.id, n=8)
    form(client, opp.id, team_size=4)
    assert client.get(f"/api/teams/my?youth_id={ids[0]}").json()["teams"] == []             # nothing before the organiser confirms
    c = client.post(f"/api/teams/{opp.id}/confirm", headers=ORG)
    assert c.status_code == 200 and c.json()["confirmed"] is True
    card = client.get(f"/api/teams/my?youth_id={ids[0]}").json()["teams"]
    assert len(card) == 1 and card[0]["opportunity_id"] == opp.id and len(card[0]["mates"]) == 3
    assert set(card[0]["mates"][0]) == {"label", "skills", "first_timer"}                   # first label, skills, experience band: nothing else
    assert DEVANAGARI.search(card[0]["why"]["hi"]) and card[0]["why"]["en"]
    blob = json.dumps(card).lower()
    assert not re.search(r"phone|email|@|mobile|whatsapp|team-youth|app-\d", blob)
    assert client.get("/api/teams/my?youth_id=someone-else").json()["teams"] == []


def test_organiser_only(client):
    opp = make_opp()
    pool(client, opp.id, n=8)
    form(client, opp.id)
    calls = [("get", f"/api/teams/{opp.id}", None), ("get", "/api/teams/opportunities", None), ("post", f"/api/teams/{opp.id}/form", {}),
             ("post", f"/api/teams/{opp.id}/lock", {"app_id": "app-0001", "team": 1}),
             ("post", f"/api/teams/{opp.id}/swap", {"a": "app-0001", "b": "app-0002"}), ("post", f"/api/teams/{opp.id}/confirm", None)]
    for role in ("host", "volunteer", "viewer"):
        for method, url, body in calls:
            r = getattr(client, method)(url, headers={"X-Demo-Role": role}, **({"json": body} if body is not None else {}))
            assert r.status_code == 403, (role, url, r.status_code)
    assert client.get(f"/api/teams/{opp.id}", headers=ORG).status_code == 200


def test_withdrawn_applicant_leaves_the_pool_and_reset_clears(client):
    opp = make_opp()
    ids = pool(client, opp.id, n=9)
    v = form(client, opp.id).json()
    app = client.get(f"/api/youth/applications?youth_id={ids[1]}").json()[0]["id"]
    assert client.post(f"/api/youth/applications/{app}/withdraw", json={"youth_id": ids[1]}).status_code == 200
    v2 = form(client, opp.id).json()
    assert len(members(v2)) == len(members(v)) - 1 and app not in {m["app_id"] for m in members(v2)}
    assert client.post("/api/demo/reset", headers=ORG).status_code == 200
    assert client.get(f"/api/teams/{opp.id}", headers=ORG).status_code in (404, 409)


def test_tiny_pools_do_not_crash(client):
    opp = make_opp()
    assert form(client, opp.id).json()["teams"] == []                                        # nobody applied
    youth(client, opp.id, 1, skills=["first_aid"])
    v = form(client, opp.id).json()
    assert len(v["teams"]) == 1 and len(v["teams"][0]["members"]) == 1
    assert v["teams"][0]["members"][0]["reasons"][1]["code"] == "first_timer_alone"


# ---------------------------------------------------------------- lexicographic objective and the greedy guard (pure solver, no API)

LEX_TARGETS = ["A", "B", "C", "D"]
# Six members, 2 teams of 3. Maximising covered pairs alone gives {AB, D, D} + {AC, D, D}: 3 + 3 = 6 pairs but NO fully-covered team.
# The lexicographic optimum is {AB, AC, D} + {D, D, D}: one fully-covered team and 4 + 1 = 5 pairs.
LEX_SKILLS = [["D"], ["D"], ["D"], ["A", "B"], ["D"], ["A", "C"]]


def lex_members():
    return [teams.Member(app_id=f"app-{i + 1:04d}", youth_id=f"y{i}", label=f"Y{i + 1}", age=19, district="Kanpur Dehat",
                         skills=frozenset(s), hours=0.0) for i, s in enumerate(LEX_SKILLS)]


def _two_team_splits(ms):
    first = ms[0]
    for rest in itertools.combinations(ms[1:], 2):
        a = [first, *rest]
        yield [a, [m for m in ms if m not in a]]


def test_fully_covered_teams_beat_more_covered_pairs():
    ms = lex_members()
    by_pairs = max(teams.primary_metric(sp, LEX_TARGETS)[1] for sp in _two_team_splits(ms))
    by_lex = max(teams.primary_metric(sp, LEX_TARGETS) for sp in _two_team_splits(ms))
    assert by_pairs == 6 and by_lex == (1, 5)                      # the trap exists: more pairs means fewer full teams
    sol = teams.solve(ms, LEX_TARGETS, "ignore", 4)
    assert teams.primary_metric(sol.teams, LEX_TARGETS) == (1, 5)  # solver takes the lexicographic optimum, not the pair maximum
    assert sol.status == "OPTIMAL" and teams.team_stats(sol.teams, LEX_TARGETS)["teams_full_coverage"] == 1
    assert all(len(t) == 3 for t in sol.teams)


def test_solver_matches_brute_force_lexicographic_optimum_on_random_small_pools():
    for sd in range(8):
        rng = random.Random(sd)
        ms = [teams.Member(app_id=f"app-{i + 1:04d}", youth_id=f"y{i}", label=f"Y{i + 1}", age=19, district="Kanpur Dehat",
                           skills=frozenset(rng.sample(LEX_TARGETS, rng.choice((1, 1, 2)))), hours=0.0) for i in range(6)]
        sol = teams.solve(ms, LEX_TARGETS, "ignore", 4, seed=sd)
        assert teams.primary_metric(sol.teams, LEX_TARGETS) == max(teams.primary_metric(sp, LEX_TARGETS) for sp in _two_team_splits(ms))


def _pool(n, sd, skew=True):
    rng = random.Random(sd)
    universe = ["A", "B", "C", "D", "E", "F", "G", "H"]
    w = [0.35 if s in LEX_TARGETS else 1.0 for s in universe] if skew else [1.0] * len(universe)
    return [teams.Member(app_id=f"app-{i + 1:04d}", youth_id=f"y{i}", label=f"Y{i + 1}", age=19, district=rng.choice(["P", "Q", "R"]),
                         skills=frozenset(rng.choices(universe, w, k=rng.choice((1, 2, 2, 3)))), hours=12.0 if rng.random() < 0.25 else 0.0)
            for i in range(n)]


@pytest.mark.parametrize("n,limit", [(12, 1.0), (24, 0.02), (48, 0.02), (48, 2.0)])
def test_never_worse_than_greedy_even_with_a_tiny_time_limit(n, limit):
    for sd in (1, 2, 3):
        ms = _pool(n, sd)
        k = teams.team_count(n, 4)
        g = teams.greedy_assign(ms, LEX_TARGETS, "colocate", k)
        sol = teams.solve(ms, LEX_TARGETS, "colocate", 4, seed=sd, time_limit=limit)
        assert teams.primary_metric(sol.teams, LEX_TARGETS) >= teams.primary_metric(g, LEX_TARGETS), (n, limit, sd)
        sizes = [len(t) for t in sol.teams]
        assert max(sizes) - min(sizes) <= 1 and sorted(m.app_id for t in sol.teams for m in t) == sorted(m.app_id for m in ms)


def test_guard_returns_greedy_and_says_so_when_the_solver_result_is_worse(monkeypatch):
    ms = lex_members()
    greedy = teams.greedy_assign(ms, LEX_TARGETS, "ignore", 2)
    worse = [[ms[3], ms[0], ms[1]], [ms[5], ms[2], ms[4]]]          # (0, 6): more pairs, no fully-covered team
    assert teams.primary_metric(worse, LEX_TARGETS) < teams.primary_metric(greedy, LEX_TARGETS)
    monkeypatch.setattr(teams, "_build_and_solve", lambda *a, **k: teams.Solution(worse, "FEASIBLE", 0.0))
    sol = teams.solve(ms, LEX_TARGETS, "ignore", 4)
    assert teams.primary_metric(sol.teams, LEX_TARGETS) == teams.primary_metric(greedy, LEX_TARGETS)
    assert {m.app_id for t in sol.teams for m in t} == {m.app_id for m in ms}
    assert "greedy kept: solver did not improve on it" in sol.notes
    # and when the solver is not worse, the guard stays quiet
    monkeypatch.undo()
    assert "greedy kept: solver did not improve on it" not in teams.solve(ms, LEX_TARGETS, "ignore", 4).notes


def test_guard_is_skipped_when_locks_are_present():
    ms = lex_members()
    sol = teams.solve(ms, LEX_TARGETS, "ignore", 4, locks={"app-0001": 0, "app-0002": 0, "app-0003": 0})
    assert [m.app_id for m in sol.teams[0]] == ["app-0001", "app-0002", "app-0003"]   # the lock wins over greedy's better primary metric
    assert "greedy kept: solver did not improve on it" not in sol.notes


def test_lexicographic_solve_is_deterministic():
    for n in (12, 13):                                        # pools small enough to prove optimality; a pool that hits the time limit can vary
        ms = _pool(n, 5)
        def run():
            s = teams.solve(ms, LEX_TARGETS, "colocate", 4, seed=9, time_limit=teams.default_time_limit(n))
            return [[m.app_id for m in t] for t in s.teams]
        assert run() == run()
