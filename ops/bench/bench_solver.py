"""Crew solver scale: time to a READY / NOT READY plan (solver.build_roster = CP-SAT + standby + metrics + ready.annotate).

Synthetic, seeded. Pools of N volunteers (backend/app/data/synth.make_volunteers, same generator as the demo) and drives of
5..30 role slots built from the same skill mix. Constraints are the app's own (skills, minors' consent gate, travel, availability).
The app's solver uses num_search_workers=1 (deterministic), which is already <= the 4-worker cap; this bench does not change it.
Usage: python ops/bench/bench_solver.py [--out file.json] [--pools 50,200,1000,5000] [--slots 5,10,20,30] [--concentrated]
"""
from __future__ import annotations

import argparse, json, random, time
import _common as C

from app.data import synth
from app.schemas import RoleSpec, RosterOptions, TaskSpec
from app.solver import api as solver, cp_sat
from app.solver.metrics import is_eligible

SKILLS = list(synth._COMMON) + ["first_aid", "disaster_response"]


def make_drive(seed: int, slots: int, district: str = "Lucknow") -> TaskSpec:
    rng = random.Random(seed)
    lat, lon = synth._centroids()[district]
    roles, left, i = [], slots, 1
    while left > 0:
        cnt = min(left, rng.choice([1, 1, 2, 3, 4]))
        n_sk = rng.choice([0, 1, 1, 2])
        sk = rng.sample(SKILLS, n_sk)
        roles.append(RoleSpec(id=f"role-{i:02d}", role=f"Role {i}", count=cnt, required_skills=sk, min_level=rng.choice([1, 1, 2]),
                              priority="must" if rng.random() < 0.7 else "should", needs_experienced=rng.random() < 0.15,
                              confidence="high"))
        left -= cnt; i += 1
    return TaskSpec(id=f"bench-{seed}", title="Bench drive", district=district, block="Chinhat", slot="sat_morning",
                    lat=lat, lon=lon, max_travel_km=25.0, allow_minors=True, roles=roles)


def pool(n: int, seed: int, concentrated: bool) -> list:
    v = synth.make_volunteers(n, seed)
    if concentrated:   # whole pool in one district: every drive there sees the worst-case candidate count
        lat, lon = synth._centroids()["Lucknow"]
        rng = random.Random(seed)
        for x in v:
            x.district = "Lucknow"; x.lat, x.lon = synth._offset(rng, lat, lon, 0.12)
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="solver_results.json")
    ap.add_argument("--pools", default="50,200,1000,5000")
    ap.add_argument("--slots", default="5,10,20,30")
    ap.add_argument("--concentrated", action="store_true")
    ap.add_argument("--instances", type=int, default=3)
    a = ap.parse_args()
    C.below_normal()
    rows = []
    with C.run_lock():
        for n in map(int, a.pools.split(",")):
            vols = pool(n, 7, a.concentrated)
            for s in map(int, a.slots.split(",")):
                C.wait_for_cpu()
                runs = []
                for inst in range(a.instances):   # the solver is deterministic, so the 3 runs are 3 different drives of that size
                    task = make_drive(100 + inst, s)
                    elig = sum(any(is_eligible(v, r, task) for r in task.roles) for v in vols)
                    t0 = time.perf_counter()
                    r = solver.build_roster(task, vols, RosterOptions())
                    wall = (time.perf_counter() - t0) * 1000
                    # CP-SAT alone (the 3 passes), to separate it from standby + metrics + ready check
                    t1 = time.perf_counter(); _, st, _ = cp_sat._solve_assignment(task, vols, RosterOptions()); cp_ms = (time.perf_counter() - t1) * 1000
                    runs.append(dict(wall_ms=wall, cpsat_ms=cp_ms, status=r.metrics.solver_status, cpsat_status=st, ready=r.ready,
                                     filled=f"{r.metrics.slots_filled}/{r.metrics.slots_required}", eligible=elig,
                                     hit_limit=(r.metrics.solver_status != "OPTIMAL")))
                row = dict(pool=n, slots=s, concentrated=a.concentrated, runs=runs, median_ms=C.med([x["wall_ms"] for x in runs]),
                           worst_ms=max(x["wall_ms"] for x in runs), median_cpsat_ms=C.med([x["cpsat_ms"] for x in runs]))
                rows.append(row)
                print(f"pool={n:5d} slots={s:2d} median={row['median_ms']:8.0f} ms worst={row['worst_ms']:8.0f} ms cpsat_med={row['median_cpsat_ms']:8.0f} "
                      f"status={[x['status'] for x in runs]} ready={[x['ready'] for x in runs]} elig={[x['eligible'] for x in runs]}", flush=True)
                json.dump(rows, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
