"""Team-up measurement: the CP-SAT solver against a random and a greedy baseline on SYNTHETIC pools.

Run (from backend/):  python -m eval.teams.run            # prints the table and writes ../docs/TEAMS-EVAL.md
                      python -m eval.teams.run --no-write # table only

All three methods get the same members, the same team sizes (floor/ceil of n/K) and are scored by the same function
(app.portal.teams.team_stats), so the comparison is about assignment quality only. No network, no LLM.
"""
from __future__ import annotations

import argparse
import random
import statistics
import time
from pathlib import Path
from typing import Callable

from app.portal.teams import EXPERIENCED_HOURS, Member, greedy_assign, solve, team_count, team_stats

SEEDS = (1, 2, 3)
TARGET_SIZE = 4
TIME_LIMIT_S = 2.0
TIE = 0.02          # differences smaller than this (in the table's own units) are reported as ties
UNIVERSE = ["documentation_reporting", "event_coordination", "photography_video", "graphic_design", "teaching_literacy",
            "first_aid", "community_mobilisation", "tech_digital_support", "team_leadership", "hindi_fluent"]
TARGETS = UNIVERSE[:4]
DISTRICTS = ["Kanpur Dehat", "Lucknow", "Varanasi", "Gorakhpur"]
# name, pool size, districts used, share experienced, skill skew ("flat": every skill equally likely; "skewed": the 4 target skills are rare), mode
SCENARIOS = [
    ("n12 flat, 2 districts, 35% exp", 12, 2, 0.35, "flat", "onsite"),
    ("n24 flat, 3 districts, 25% exp", 24, 3, 0.25, "flat", "onsite"),
    ("n24 skewed, 3 districts, 25% exp", 24, 3, 0.25, "skewed", "onsite"),
    ("n48 skewed, 4 districts, 15% exp", 48, 4, 0.15, "skewed", "onsite"),
    ("n96 skewed, 4 districts, 30% exp", 96, 4, 0.30, "skewed", "onsite"),
    ("n24 skewed, 4 districts, 25% exp (remote)", 24, 4, 0.25, "skewed", "remote"),
]
RULE = {"onsite": "colocate", "remote": "mix"}
METRICS = [("coverage_avg", "skill coverage per team (share of the 4 required skills, mean)", True),
           ("teams_without_experienced", "teams with zero experienced members (mean count)", False),
           ("districts_per_team_avg", "distinct districts per team (mean; lower = co-located, higher = mixed)", None),
           ("size_variance", "team size variance", False)]


def make_pool(n: int, nd: int, exp_share: float, skew: str, seed: int) -> list[Member]:
    rng = random.Random(seed * 1000 + n)
    weights = [1.0] * len(UNIVERSE) if skew == "flat" else [0.35 if s in TARGETS else 1.0 for s in UNIVERSE]
    members = []
    for i in range(n):
        skills = set()
        while len(skills) < rng.choice((1, 2, 2, 3)):
            skills.add(rng.choices(UNIVERSE, weights)[0])
        hours = round(rng.uniform(EXPERIENCED_HOURS, 40), 1) if rng.random() < exp_share else round(rng.choice((0, 0, 0, 2, 4)), 1)
        members.append(Member(app_id=f"app-{i + 1:04d}", youth_id=f"y{i}", label=f"Y{i + 1}", age=19, district=DISTRICTS[rng.randrange(nd)],
                              skills=frozenset(skills), hours=hours))
    return members


def _sizes(n: int, k: int) -> list[int]:
    return [n // k + (1 if t < n % k else 0) for t in range(k)]


def random_baseline(ms: list[Member], rule: str, seed: int) -> list[list[Member]]:
    rng = random.Random(seed)
    order = ms[:]
    rng.shuffle(order)
    teams, pos = [], 0
    for sz in _sizes(len(ms), team_count(len(ms), TARGET_SIZE)):
        teams.append(order[pos:pos + sz])
        pos += sz
    return teams


def greedy_baseline(ms: list[Member], rule: str, seed: int) -> list[list[Member]]:
    return greedy_assign(ms, TARGETS, rule, team_count(len(ms), TARGET_SIZE))


def solver_method(ms: list[Member], rule: str, seed: int) -> list[list[Member]]:
    return solve(ms, TARGETS, rule, TARGET_SIZE, seed=seed, time_limit=TIME_LIMIT_S).teams


METHODS: list[tuple[str, Callable]] = [("random", random_baseline), ("greedy", greedy_baseline), ("solver", solver_method)]


def run() -> dict:
    results: dict = {}
    for name, n, nd, exp_share, skew, mode in SCENARIOS:
        rule = RULE[mode]
        per: dict[str, list[dict]] = {m: [] for m, _ in METHODS}
        for sd in SEEDS:
            ms = make_pool(n, nd, exp_share, skew, sd)
            for mname, fn in METHODS:
                t0 = time.perf_counter()
                teams = fn(ms, rule, sd)
                ms_taken = (time.perf_counter() - t0) * 1000
                assert sorted(m.app_id for t in teams for m in t) == sorted(m.app_id for m in ms)   # everyone exactly once
                st = team_stats(teams, TARGETS)
                st["runtime_ms"] = ms_taken
                per[mname].append(st)
        results[name] = {mname: {k: statistics.fmean(r[k] for r in rows) for k in rows[0]} for mname, rows in per.items()} | {"_mode": mode}
    return results


def table(results: dict) -> str:
    cols = ["coverage_avg", "teams_full_coverage", "teams_without_experienced", "districts_per_team_avg", "teams_single_district", "size_variance", "runtime_ms"]
    head = ["scenario", "method", "cover/team", "full-cover teams", "teams w/o experienced", "districts/team", "single-district teams", "size var", "ms"]
    lines = ["| " + " | ".join(head) + " |", "|" + "|".join("---" for _ in head) + "|"]
    for name, by in results.items():
        for mname, _ in METHODS:
            r = by[mname]
            lines.append(f"| {name if mname == 'random' else ''} | {mname} | " + " | ".join(
                f"{r[c]:.0f}" if c == "runtime_ms" else f"{r[c]:.2f}" for c in cols) + " |")
    return "\n".join(lines)


def verdicts(results: dict) -> list[str]:
    out = []
    for name, by in results.items():
        s, g, r = by["solver"], by["greedy"], by["random"]
        mode = by["_mode"]
        notes = []
        for key, label, higher_better in (("coverage_avg", "skill coverage", True), ("teams_without_experienced", "teams without an experienced member", False),
                                          ("size_variance", "size variance", False)):
            d = s[key] - g[key]
            better = d > TIE if higher_better else d < -TIE
            worse = d < -TIE if higher_better else d > TIE
            notes.append(f"{label}: " + ("solver better than greedy" if better else "solver WORSE than greedy" if worse else "solver ties greedy")
                         + f" ({s[key]:.2f} vs {g[key]:.2f}, random {r[key]:.2f})")
        key = "districts_per_team_avg"
        want_low = mode == "onsite"
        d = s[key] - g[key]
        better = d < -TIE if want_low else d > TIE
        worse = d > TIE if want_low else d < -TIE
        notes.append("district rule (" + ("co-locate" if want_low else "mix") + "): " + ("solver better than greedy" if better else "solver WORSE than greedy" if worse else "solver ties greedy")
                     + f" ({s[key]:.2f} vs {g[key]:.2f}, random {r[key]:.2f})")
        out.append(f"- {name}: " + "; ".join(notes) + ".")
    return out


DOC = """# Team-up evaluation (synthetic pools)

Measured by `backend/eval/teams/run.py`. It forms teams on synthetic pools with the CP-SAT team solver
(`backend/app/portal/teams.py`) and with two baselines, and scores all three with the same function (`team_stats`).

## Command

    cd backend
    python -X utf8 -m eval.teams.run          # prints the table, rewrites docs/TEAMS-EVAL.md

Seeds: pool seeds {seeds} (the pool for seed s of size n uses `random.Random(s*1000+n)`), random-baseline shuffle seed = pool seed,
solver CP-SAT seed = pool seed, one search worker, {limit:g} s limit per solve. Target team size {size}; the number of teams is
round(n/{size}); every method gets team sizes floor/ceil(n/K), so size variance is at most 0.25 for all of them.
Numbers are means over the {nseeds} seeds. Runtime is wall-clock on one laptop core, including OR-Tools model building.

## What is measured

- **skill coverage per team**: of the 4 skills the opportunity requires, the share present in at least one member, averaged over teams.
- **teams with zero experienced members**: experienced = at least {hours:g} verified hours (first-timers have fewer).
- **district cohesion**: distinct districts per team. Onsite pools should score LOW (co-locate); the remote pool should score HIGH (mixed).
- **team size variance** and **runtime**.

Baselines. *random*: shuffle, deal into teams of the right sizes. *greedy*: deal experienced members round-robin first, then put each
remaining member (fewest skills first) into the open team with the best immediate gain, using the SAME weights as the solver
(new required skill 100, new skill 8, district 12), in one pass with no look-ahead (`teams.greedy_assign`). Greedy is therefore a fair, not a
strawman, baseline. The solver is warm-started from this same greedy assignment, so on a time-limited solve it starts from greedy's quality
and can only improve its own objective; it is not guaranteed to improve every individual metric.

## Results

{table}

## Per-scenario comparison (generated from the table above)

{verdicts}

## Caveats

- **Synthetic pools, small n.** Pools of 12 to 96 youth with randomly drawn skills, districts and hours; {nseeds} seeds each. These are
  means over a handful of pools, not a confidence interval, and real applicant pools will differ (skill and district clustering, many more
  first-timers, withdrawals).
- Greedy uses the solver's own weights and the solver is warm-started from the greedy assignment, so ties are expected wherever greedy is
  already near-optimal for the solver's objective. Read the generated comparison above for where the solver is strictly better, tied or worse;
  "worse" on a single metric can happen because the solver optimises one weighted sum (it may give up a little of one metric for another).
- "Full-cover teams" is not optimised directly: the solver maximises the number of (team, required skill) pairs covered, so it can have a higher mean
  coverage with fewer fully covered teams (compare the two columns). Differences below {tie:g} count as ties in the generated comparison.
- The solver can return a FEASIBLE rather than OPTIMAL answer when the {limit:g} s limit is reached (largest pool); the quality numbers are for
  what it returned.
- The skill and experience definitions are the product's own (verified hours, canonical skill terms); the metrics measure how well teams
  satisfy those rules, not whether the teams would work well together in reality. No human or outcome study was done.
- Runtime is machine-dependent; the random and greedy numbers are milliseconds or less, the solver is seconds at most on these sizes.
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-write", action="store_true")
    args = ap.parse_args()
    results = run()
    tbl = table(results)
    print(tbl)
    ver = "\n".join(verdicts(results))
    print("\n" + ver)
    if not args.no_write:
        out = Path(__file__).resolve().parents[3] / "docs" / "TEAMS-EVAL.md"
        out.write_text(DOC.format(seeds=", ".join(map(str, SEEDS)), nseeds=len(SEEDS), limit=TIME_LIMIT_S, size=TARGET_SIZE,
                                  hours=EXPERIENCED_HOURS, tie=TIE, table=tbl, verdicts=ver), encoding="utf-8")
        print(f"\nwrote {out}")


if __name__ == "__main__":
    main()
