"""CP-SAT UNKNOWN (time limit, no solution) is "Could not decide in time", not NOT READY; _standby speedup is result-identical."""
import random

import pytest
from ortools.sat.python import cp_model

from app.data import synth
from app.i18n import roster_display
from app.schemas import RoleSpec, RosterOptions, StandbyPick, TaskSpec
from app.solver import api, cp_sat
from app.solver.metrics import compute_metrics, distance_km, is_eligible

V = synth.make_volunteers()
T = synth.make_tasks()[0]


def test_unknown_is_undecided_not_not_ready(monkeypatch):
    monkeypatch.setattr(cp_model.CpSolver, "Solve", lambda self, m, *a, **k: cp_model.UNKNOWN)
    r = api.build_roster(T, V)
    assert r.metrics.solver_status == "UNKNOWN"
    assert r.undecided is True and r.ready is None
    assert not r.recruit_requests and not r.unfilled_slots
    assert not any("NOT READY" in e for e in r.explanations)
    assert "Could not decide in time" in r.explanations[0] and "narrow" in r.explanations[0].lower()
    en, hi = roster_display(T, r, "en"), roster_display(T, r, "hi")
    assert en.verdict == "Could not decide in time" and hi.verdict == "समय में तय नहीं हो सका"
    assert hi.explanations and "तैयार नहीं:" not in hi.explanations[0]


def test_tiny_time_limit_on_large_pool_never_says_not_ready():
    """Real solver, large seeded pool, tiny limit: either it decided from facts, or it is undecided (never a false NOT READY)."""
    vols = synth.make_volunteers(3000, 3)
    r = api.build_roster(T, vols, RosterOptions(time_limit_s=0.01))
    if r.metrics.solver_status == "UNKNOWN":
        assert r.undecided and r.ready is None
    else:
        assert not r.undecided


def test_infeasible_stays_not_ready(monkeypatch):
    monkeypatch.setattr(cp_model.CpSolver, "Solve", lambda self, m, *a, **k: cp_model.INFEASIBLE)
    r = api.build_roster(T, V)
    assert r.metrics.solver_status == "INFEASIBLE"
    assert r.undecided is False and r.ready is False
    assert roster_display(T, r, "en").verdict == "NOT READY"


def test_real_no_candidates_is_still_not_ready():
    task = T.model_copy(update={"max_travel_km": 0.001})
    r = api.build_roster(task, V)
    assert r.ready is False and not r.undecided


def test_feasible_returns_solution(monkeypatch):
    real = cp_model.CpSolver.Solve

    def fake(self, m, *a, **k):
        real(self, m, *a, **k)
        return cp_model.FEASIBLE
    monkeypatch.setattr(cp_model.CpSolver, "Solve", fake)
    r = api.build_roster(T, V)
    assert r.metrics.solver_status == "FEASIBLE" and r.assignments and not r.undecided


# --- _standby equivalence -------------------------------------------------------------------------------------------

def _standby_reference(task, vols, roster, opts):
    """The pre-optimisation _standby (one compute_metrics per candidate), kept verbatim as the oracle."""
    must_roles = [r for r in task.roles if r.priority == "must"]
    budget = len(must_roles)
    assigned = {a.volunteer_id for a in roster.assignments}
    out = set(opts.forced_out)
    cands = [v for v in vols if v.id not in assigned and v.id not in out and any(is_eligible(v, r, task) for r in must_roles)]
    cands.sort(key=lambda v: (v.times_picked_last_90d if opts.fairness else 0, distance_km(task, v), v.id))
    picks = []
    current = compute_metrics(task, vols, roster).robustness
    while current < 1.0 and len(picks) < budget and cands:
        best, best_val = None, current
        for v in cands:
            trial = roster.model_copy(update={"standby": roster.standby + [StandbyPick(volunteer_id=v.id, volunteer_name=v.display_name, covers_role_ids=[])]})
            val = compute_metrics(task, vols, trial).robustness
            if val > best_val + 1e-12:
                best, best_val = v, val
        if best is None:
            break
        covers = [r.id for r in must_roles if is_eligible(best, r, task)]
        names = ", ".join(r.role for r in must_roles if r.id in covers)
        pick = StandbyPick(volunteer_id=best.id, volunteer_name=best.display_name, covers_role_ids=covers,
                           reason=f"Can step in for: {names}. Raises dropout robustness to {best_val:.0%}.")
        roster.standby.append(pick)
        picks.append(pick)
        cands.remove(best)
        current = best_val
    return picks


def _drive(seed, slots):
    rng = random.Random(seed)
    lat, lon = synth._centroids()["Lucknow"]
    roles, left, i = [], slots, 1
    skills = list(synth._COMMON)
    while left > 0:
        cnt = min(left, rng.choice([1, 2, 3]))
        roles.append(RoleSpec(id=f"role-{i:02d}", role=f"Role {i}", count=cnt, required_skills=rng.sample(skills, rng.choice([0, 1, 2])),
                              min_level=rng.choice([1, 2]), priority="must" if rng.random() < 0.7 else "should",
                              needs_experienced=rng.random() < 0.15, confidence="high"))
        left -= cnt
        i += 1
    return TaskSpec(id=f"eq-{seed}", title="Eq", district="Lucknow", block="Chinhat", slot="sat_morning", lat=lat, lon=lon,
                    max_travel_km=25.0, allow_minors=True, roles=roles)


@pytest.mark.parametrize("seed,n,slots,fair", [(1, 200, 5, True), (2, 400, 8, True), (3, 300, 6, False), (4, 150, 10, True), (5, 600, 4, False)])
def test_standby_matches_reference(seed, n, slots, fair):
    vols = synth.make_volunteers(n, seed)
    task = _drive(seed, slots)
    opts = RosterOptions(fairness=fair, forced_out=[vols[0].id])
    base = cp_sat.build_roster(task, vols, opts.model_copy(update={"resilience": False}))
    a, b = base.model_copy(deep=True), base.model_copy(deep=True)
    new = cp_sat._standby(task, vols, a, opts)
    old = _standby_reference(task, vols, b, opts)
    assert [p.model_dump() for p in new] == [p.model_dump() for p in old]
    assert [p.model_dump() for p in a.standby] == [p.model_dump() for p in b.standby]


# --- demo drives: verdict/roster output identical to origin/main a01e315 (golden generated from it) -------------------

def test_demo_drive_output_identical_to_main_golden():
    import json
    from pathlib import Path

    from tests.solver.snapshot_demo import snapshot
    golden = json.loads((Path(__file__).parent / "golden_demo_verdicts.json").read_text(encoding="utf-8"))
    now = json.loads(json.dumps(snapshot(), sort_keys=True, ensure_ascii=False))
    for d in now.values():
        assert d.pop("undecided") is False      # the only new field; False on every decided roster
    assert json.dumps(now, sort_keys=True, indent=1, ensure_ascii=False) == json.dumps(golden, sort_keys=True, indent=1, ensure_ascii=False)


def test_unknown_is_never_ready(monkeypatch):
    monkeypatch.setattr(cp_model.CpSolver, "Solve", lambda self, m, *a, **k: cp_model.UNKNOWN)
    for t in synth.make_tasks():
        r = api.build_roster(t, V)
        assert r.ready is not True and r.undecided is True


def test_share_snapshot_carries_undecided(monkeypatch):
    from app import main
    monkeypatch.setattr(cp_model.CpSolver, "Solve", lambda self, m, *a, **k: cp_model.UNKNOWN)
    r = api.build_roster(T, V)
    snap = main._share_snapshot(T, r, "v1")
    assert snap.ready is None and snap.undecided is True
    ok = main._share_snapshot(T, api.build_roster(T, V).model_copy(update={"undecided": False, "ready": True}), "v2")
    assert ok.ready is True and ok.undecided is False


# --- tier-3 UNKNOWN keeps the tier-2 crew; why_not UNKNOWN is honest -------------------------------------------------

def _tier_status(monkeypatch, per_call):
    real = cp_model.CpSolver.Solve
    calls = {"n": 0}

    def fake(self, m, *a, **k):
        real(self, m, *a, **k)
        i = calls["n"]
        calls["n"] += 1
        return per_call[min(i, len(per_call) - 1)]
    monkeypatch.setattr(cp_model.CpSolver, "Solve", fake)


def _spy_tier2(monkeypatch, per_call):
    """Like _tier_status, but records the crew the real solver holds right after the tier-2 Solve (call index 1)."""
    real = cp_model.CpSolver.Solve
    state = {"n": 0, "tier2": None}

    def fake(self, m, *a, **k):
        real(self, m, *a, **k)
        i = state["n"]
        state["n"] += 1
        if i == 1:
            pr = m.Proto()
            state["tier2"] = {pr.variables[j].name for j in range(len(pr.variables))
                              if pr.variables[j].name.startswith("x_") and self.Value(m.GetBoolVarFromProtoIndex(j))}
        return per_call[min(i, len(per_call) - 1)]
    monkeypatch.setattr(cp_model.CpSolver, "Solve", fake)
    return state


def _crew_names(r):
    return {f"x_{a.volunteer_id}_{a.role_id}_{a.slot_index}" for a in r.assignments}


def _assert_valid_crew(task, vols, r, forced_in=()):
    by_id = {v.id: v for v in vols}
    ids = [a.volunteer_id for a in r.assignments]
    assert len(ids) == len(set(ids))
    roles = {x.id: x for x in task.roles}
    assert all(is_eligible(by_id[a.volunteer_id], roles[a.role_id], task) for a in r.assignments)
    assert set(forced_in) <= set(ids)


def test_tier3_unknown_keeps_tier2_crew(monkeypatch):
    state = _spy_tier2(monkeypatch, [cp_model.OPTIMAL, cp_model.OPTIMAL, cp_model.UNKNOWN])
    forced = next(v.id for v in V if is_eligible(v, T.roles[0], T))
    r = api.build_roster(T, V, RosterOptions(forced_in=[forced]))
    assert r.assignments and r.metrics.solver_status == "FEASIBLE" and not r.undecided
    assert any("ran out of time" in e for e in r.explanations)
    assert r.ready is not None
    assert state["tier2"] and _crew_names(r) == state["tier2"]
    _assert_valid_crew(T, V, r, forced_in=[forced])


def test_tier3_unknown_with_unfilled_must_slot_is_never_ready(monkeypatch):
    state = _spy_tier2(monkeypatch, [cp_model.OPTIMAL, cp_model.OPTIMAL, cp_model.UNKNOWN])
    r = api.build_roster(T, V[:3])
    must_ids = {x.id for x in T.roles if x.priority == "must"}
    assert r.assignments and any(u.role_id in must_ids for u in r.unfilled_slots)
    assert r.metrics.solver_status == "FEASIBLE" and not r.undecided
    assert r.ready is False and any("ran out of time" in e for e in r.explanations)
    assert state["tier2"] and _crew_names(r) == state["tier2"]
    _assert_valid_crew(T, V[:3], r)


@pytest.mark.parametrize("vols", [V, V[:3]], ids=["full pool", "unfilled must slot"])
def test_tier3_timeout_note_is_in_hindi_only_on_the_fallback_path(monkeypatch, vols):
    normal = api.build_roster(T, vols)
    assert normal.metrics.solver_status == "OPTIMAL"
    assert not any("सॉल्वर को मेल" in e for e in roster_display(T, normal, "hi").explanations)
    _tier_status(monkeypatch, [cp_model.OPTIMAL, cp_model.OPTIMAL, cp_model.UNKNOWN])
    r = api.build_roster(T, vols)
    assert r.metrics.solver_status == "FEASIBLE"
    hi = roster_display(T, r, "hi").explanations
    assert hi[-1].startswith("सॉल्वर को मेल और निष्पक्षता") and "टीम" in hi[-1]


def test_why_not_tier3_unknown_only_still_places_the_volunteer(monkeypatch):
    base = api.build_roster(T, V)
    outsider = next(v.id for v in V if is_eligible(v, T.roles[0], T) and not any(a.volunteer_id == v.id for a in base.assignments))
    _tier_status(monkeypatch, [cp_model.OPTIMAL, cp_model.OPTIMAL, cp_model.UNKNOWN])
    cf = api.why_not(T, V, base, outsider)
    assert cf.feasible is True and "could not fit" not in cf.narrative.lower() and "ran out of time" not in cf.narrative
    assert cf.narrative.startswith(next(v.display_name for v in V if v.id == outsider) + " could take")


def test_tier1_unknown_still_undecided(monkeypatch):
    _tier_status(monkeypatch, [cp_model.UNKNOWN])
    r = api.build_roster(T, V)
    assert r.undecided is True and r.ready is None and not r.assignments


def test_why_not_unknown_is_honest(monkeypatch):
    base = api.build_roster(T, V)
    outsider = next(v.id for v in V if is_eligible(v, T.roles[0], T) and not any(a.volunteer_id == v.id for a in base.assignments))
    monkeypatch.setattr(cp_model.CpSolver, "Solve", lambda self, m, *a, **k: cp_model.UNKNOWN)
    cf = api.why_not(T, V, base, outsider)
    assert "ran out of time" in cf.narrative and "could not fit" not in cf.narrative.lower()
