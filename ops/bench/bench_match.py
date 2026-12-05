"""Matching / pathway scale, excluding model calls (portal.match.match_all and youth.recommend are pure Python; nothing here calls an LLM).

Opportunities are synthetic: the seeded sample set is cycled to N rows with new ids, jittered coordinates, deadlines and seats.
Usage: python ops/bench/bench_match.py [--out file.json]
"""
from __future__ import annotations

import argparse, json, random, time
from datetime import date, timedelta
import _common as C

from app.portal import seed
from app.portal.match import match_all
from app.portal.models import Profile
from app.data import synth
from app import youth as youth_mod

SKILL_IDS = list(synth._COMMON)


def make_opps(n: int, seed_: int = 11):
    rng = random.Random(seed_)
    base = [o for o in seed.list_opportunities() if o.type != "volunteer_drive"] + [o for o in seed.list_opportunities() if o.type == "volunteer_drive"]
    out = []
    for i in range(n):
        o = base[i % len(base)].model_copy(deep=True)
        o.id = f"bench-opp-{i:05d}"
        if o.lat is not None:
            o.lat += rng.uniform(-0.3, 0.3); o.lon += rng.uniform(-0.3, 0.3)
        o.skills_required = rng.sample(SKILL_IDS, rng.choice([0, 1, 2, 3]))
        o.deadline = date.today() + timedelta(days=rng.randint(-10, 120)) if rng.random() < 0.7 else None
        out.append(o)
    return out


def youths(n: int, seed_: int = 5):
    rng = random.Random(seed_)
    d = ["Lucknow", "Kanpur Dehat", "Varanasi", "Gorakhpur"]
    return [Profile(youth_id=f"y{i}", age=rng.randint(16, 28), district=rng.choice(d), education=rng.choice(["class12", "ug_student", "graduate"]),
                    skills=rng.sample(SKILL_IDS, 4), interests=rng.sample(list(youth_mod.INTERESTS), 2), slots=["sat_morning", "sun_morning"],
                    guardian_consent=True) for i in range(n)]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", default="match_results.json"); ap.add_argument("--batch", type=int, default=100)
    a = ap.parse_args()
    C.below_normal()
    rows = []
    ys = youths(a.batch)
    with C.run_lock():
        for n in (34, 1000, 10000):
            C.wait_for_cpu()
            opps = make_opps(n)
            per = []
            for y in ys[:5]:
                t = time.perf_counter(); match_all(y, opps); per.append((time.perf_counter() - t) * 1000)
            C.wait_for_cpu()
            t = time.perf_counter()
            for y in ys:
                match_all(y, opps)
            batch_s = time.perf_counter() - t
            rows.append(dict(opportunities=n, per_youth_ms_median=C.med(per), per_youth_ms_worst=max(per), batch=a.batch, batch_s=batch_s,
                             batch_per_youth_ms=batch_s / a.batch * 1000))
            print(rows[-1], flush=True)
        # the drive-only matcher behind /api/youth/recommend, on the 10 demo tasks
        tasks = synth.make_tasks(); yp = [youth_mod.YouthProfile(age=y.age, lat=26.84, lon=80.9, skills=y.skills, interests=y.interests,
                                                                available_slots=y.slots) for y in ys]
        t = time.perf_counter()
        for p in yp:
            youth_mod.recommend(p, tasks)
        rows.append(dict(youth_recommend_10_tasks_ms_per_youth=(time.perf_counter() - t) / len(yp) * 1000)); print(rows[-1])
    json.dump(rows, open(a.out, "w"), indent=1)


if __name__ == "__main__":
    main()
