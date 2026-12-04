# Team-up evaluation (synthetic pools)

Measured by `backend/eval/teams/run.py`. It forms teams on synthetic pools with the CP-SAT team solver
(`backend/app/portal/teams.py`) and with two baselines, and scores all three with the same function (`team_stats`).

## Command

    cd backend
    python -X utf8 -m eval.teams.run          # prints the table, rewrites docs/TEAMS-EVAL.md

Seeds: pool seeds 1, 2, 3 (the pool for seed s of size n uses `random.Random(s*1000+n)`), random-baseline shuffle seed = pool seed,
solver CP-SAT seed = pool seed, one search worker, 2 s limit per solve. Target team size 4; the number of teams is
round(n/4); every method gets team sizes floor/ceil(n/K), so size variance is at most 0.25 for all of them.
Numbers are means over the 3 seeds. Runtime is wall-clock on one laptop core, including OR-Tools model building.

## What the solver optimises

Hard constraints are unchanged (team sizes differ by at most 1; an experienced member per team when enough exist; minors only with
consent). The objective is now **lexicographic**, solved in two stages on one CP-SAT model: (1) maximise the number of FULLY-covered
teams (every required skill present) and fix the value reached; (2) maximise covered (team, required skill) pairs weighted above the
whole range of the balance terms (experienced spread, district rule, skill variety, so one more covered pair always outweighs any balance
gain), which makes (2) lexicographic on (pairs, balance). After solving, a guard compares the
solver result with the greedy assignment on (1) then (2); if greedy is better, greedy is returned and the response notes say
"greedy kept". So the result is never worse than greedy on those two metrics by construction.

## What is measured

- **fully-covered teams**: teams in which all 4 required skills are present (the solver's first priority).
- **covered pairs / skill coverage per team**: of the 4 skills the opportunity requires, how many are present per team (pairs = sum over teams;
  cover/team = pairs / (4 x teams)).
- **teams with zero experienced members**: experienced = at least 8 verified hours (first-timers have fewer).
- **district cohesion**: distinct districts per team. Onsite pools should score LOW (co-locate); the remote pool should score HIGH (mixed).
- **team size variance** and **runtime**.

Baselines. *random*: shuffle, deal into teams of the right sizes. *greedy*: deal experienced members round-robin first, then put each
remaining member (fewest skills first) into the open team with the best immediate gain, using the SAME weights as the solver
(new required skill 100, new skill 8, district 12), in one pass with no look-ahead (`teams.greedy_assign`). Greedy is therefore a fair, not a
strawman, baseline. The solver is warm-started from this same greedy assignment (`AddHint`).

## Claim

**Solver ≥ greedy always (by construction: the guard in `teams.solve` returns greedy if the solver result is lexicographically worse), strictly better in 6 of 6 scenarios** (sum over the 3 seeds, on fully-covered teams then covered pairs) and in 15 of 18 scenario-seed runs. The eval asserts the guarantee on every one of the 18 runs. The guard fired (greedy kept) in 0 of 18 runs; the solver ended on the time limit (FEASIBLE) rather than proven optimal in 15 of 18. Strictly better: n12 flat, 2 districts, 35% exp; n24 flat, 3 districts, 25% exp; n24 skewed, 3 districts, 25% exp; n48 skewed, 4 districts, 15% exp; n96 skewed, 4 districts, 30% exp; n24 skewed, 4 districts, 25% exp (remote).

## Results: before (weighted objective)

The table committed before this change: the solver maximised one weighted sum, so it maximised covered pairs rather than fully-covered
teams (note n12: solver 0.00 fully-covered teams vs greedy 0.33). Kept verbatim (it has no "covered pairs" column).

| scenario | method | cover/team | full-cover teams | teams w/o experienced | districts/team | single-district teams | size var | ms |
|---|---|---|---|---|---|---|---|---|
| n12 flat, 2 districts, 35% exp | random | 0.50 | 0.33 | 0.67 | 2.00 | 0.00 | 0.00 | 0 |
|  | greedy | 0.50 | 0.33 | 0.33 | 1.44 | 1.67 | 0.00 | 0 |
|  | solver | 0.53 | 0.00 | 0.33 | 1.44 | 1.67 | 0.00 | 45 |
| n24 flat, 3 districts, 25% exp | random | 0.58 | 0.67 | 1.67 | 2.44 | 0.33 | 0.00 | 0 |
|  | greedy | 0.69 | 1.00 | 1.00 | 1.56 | 3.00 | 0.00 | 0 |
|  | solver | 0.75 | 1.33 | 1.00 | 1.33 | 4.00 | 0.00 | 2022 |
| n24 skewed, 3 districts, 25% exp | random | 0.32 | 0.00 | 2.33 | 2.33 | 0.67 | 0.00 | 0 |
|  | greedy | 0.38 | 0.00 | 1.33 | 1.61 | 2.67 | 0.00 | 0 |
|  | solver | 0.38 | 0.00 | 1.33 | 1.33 | 4.00 | 0.00 | 2018 |
| n48 skewed, 4 districts, 15% exp | random | 0.37 | 0.00 | 5.33 | 2.75 | 0.33 | 0.00 | 0 |
|  | greedy | 0.41 | 0.00 | 4.67 | 1.75 | 3.67 | 0.00 | 1 |
|  | solver | 0.42 | 0.67 | 4.67 | 1.69 | 4.33 | 0.00 | 2061 |
| n96 skewed, 4 districts, 30% exp | random | 0.33 | 0.33 | 5.67 | 2.76 | 0.67 | 0.00 | 0 |
|  | greedy | 0.37 | 0.00 | 0.00 | 1.57 | 11.33 | 0.00 | 9 |
|  | solver | 0.37 | 0.00 | 0.00 | 1.56 | 11.67 | 0.00 | 2214 |
| n24 skewed, 4 districts, 25% exp (remote) | random | 0.39 | 0.00 | 1.67 | 2.61 | 0.00 | 0.00 | 0 |
|  | greedy | 0.42 | 0.00 | 0.67 | 3.11 | 0.00 | 0.00 | 0 |
|  | solver | 0.42 | 0.00 | 0.67 | 3.22 | 0.00 | 0.00 | 2021 |

## Results: after (lexicographic + greedy guard)

| scenario | method | cover/team | covered pairs | full-cover teams | teams w/o experienced | districts/team | single-district teams | size var | ms |
|---|---|---|---|---|---|---|---|---|---|
| n12 flat, 2 districts, 35% exp | random | 0.50 | 6.00 | 0.33 | 0.67 | 2.00 | 0.00 | 0.00 | 0 |
|  | greedy | 0.50 | 6.00 | 0.33 | 0.33 | 1.44 | 1.67 | 0.00 | 0 |
|  | solver | 0.53 | 6.33 | 0.67 | 0.33 | 1.56 | 1.33 | 0.00 | 50 |
| n24 flat, 3 districts, 25% exp | random | 0.58 | 14.00 | 0.67 | 1.67 | 2.44 | 0.33 | 0.00 | 0 |
|  | greedy | 0.69 | 16.67 | 1.00 | 1.00 | 1.56 | 3.00 | 0.00 | 0 |
|  | solver | 0.75 | 18.00 | 2.67 | 1.00 | 1.33 | 4.00 | 0.00 | 2020 |
| n24 skewed, 3 districts, 25% exp | random | 0.32 | 7.67 | 0.00 | 2.33 | 2.33 | 0.67 | 0.00 | 0 |
|  | greedy | 0.38 | 9.00 | 0.00 | 1.33 | 1.61 | 2.67 | 0.00 | 0 |
|  | solver | 0.38 | 9.00 | 1.00 | 1.33 | 1.50 | 3.00 | 0.00 | 2020 |
| n48 skewed, 4 districts, 15% exp | random | 0.37 | 17.67 | 0.00 | 5.33 | 2.75 | 0.33 | 0.00 | 0 |
|  | greedy | 0.41 | 19.67 | 0.00 | 4.67 | 1.75 | 3.67 | 0.00 | 1 |
|  | solver | 0.42 | 20.00 | 3.33 | 5.00 | 1.69 | 5.00 | 0.00 | 2059 |
| n96 skewed, 4 districts, 30% exp | random | 0.33 | 32.00 | 0.33 | 5.67 | 2.76 | 0.67 | 0.00 | 0 |
|  | greedy | 0.37 | 35.33 | 0.00 | 0.00 | 1.57 | 11.33 | 0.00 | 3 |
|  | solver | 0.37 | 35.33 | 0.33 | 0.00 | 1.62 | 10.33 | 0.00 | 2153 |
| n24 skewed, 4 districts, 25% exp (remote) | random | 0.39 | 9.33 | 0.00 | 1.67 | 2.61 | 0.00 | 0.00 | 0 |
|  | greedy | 0.42 | 10.00 | 0.00 | 0.67 | 3.11 | 0.00 | 0.00 | 0 |
|  | solver | 0.42 | 10.00 | 1.33 | 0.67 | 3.22 | 0.00 | 0.00 | 2058 |

## Per-scenario primary metric (counted from the runs above)

- n12 flat, 2 districts, 35% exp: fully-covered teams (sum over seeds) greedy 1 vs solver 2; covered pairs greedy 18 vs solver 19; strictly better in 2 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 0, greedy kept by the guard in 0.
- n24 flat, 3 districts, 25% exp: fully-covered teams (sum over seeds) greedy 3 vs solver 8; covered pairs greedy 50 vs solver 54; strictly better in 3 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 3, greedy kept by the guard in 0.
- n24 skewed, 3 districts, 25% exp: fully-covered teams (sum over seeds) greedy 0 vs solver 3; covered pairs greedy 27 vs solver 27; strictly better in 3 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 3, greedy kept by the guard in 0.
- n48 skewed, 4 districts, 15% exp: fully-covered teams (sum over seeds) greedy 0 vs solver 10; covered pairs greedy 59 vs solver 60; strictly better in 3 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 3, greedy kept by the guard in 0.
- n96 skewed, 4 districts, 30% exp: fully-covered teams (sum over seeds) greedy 0 vs solver 1; covered pairs greedy 106 vs solver 106; strictly better in 1 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 3, greedy kept by the guard in 0.
- n24 skewed, 4 districts, 25% exp (remote): fully-covered teams (sum over seeds) greedy 0 vs solver 4; covered pairs greedy 30 vs solver 30; strictly better in 3 of 3 seeds; solver stopped at the time limit (FEASIBLE) in 3, greedy kept by the guard in 0.

## Per-scenario comparison (generated from the table above)

- n12 flat, 2 districts, 35% exp: fully-covered teams: solver better than greedy (0.67 vs 0.33, random 0.33); covered pairs: solver better than greedy (6.33 vs 6.00, random 6.00); teams without an experienced member: solver ties greedy (0.33 vs 0.33, random 0.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver WORSE than greedy (1.56 vs 1.44, random 2.00).
- n24 flat, 3 districts, 25% exp: fully-covered teams: solver better than greedy (2.67 vs 1.00, random 0.67); covered pairs: solver better than greedy (18.00 vs 16.67, random 14.00); teams without an experienced member: solver ties greedy (1.00 vs 1.00, random 1.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.33 vs 1.56, random 2.44).
- n24 skewed, 3 districts, 25% exp: fully-covered teams: solver better than greedy (1.00 vs 0.00, random 0.00); covered pairs: solver ties greedy (9.00 vs 9.00, random 7.67); teams without an experienced member: solver ties greedy (1.33 vs 1.33, random 2.33); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.50 vs 1.61, random 2.33).
- n48 skewed, 4 districts, 15% exp: fully-covered teams: solver better than greedy (3.33 vs 0.00, random 0.00); covered pairs: solver better than greedy (20.00 vs 19.67, random 17.67); teams without an experienced member: solver WORSE than greedy (5.00 vs 4.67, random 5.33); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.69 vs 1.75, random 2.75).
- n96 skewed, 4 districts, 30% exp: fully-covered teams: solver better than greedy (0.33 vs 0.00, random 0.33); covered pairs: solver ties greedy (35.33 vs 35.33, random 32.00); teams without an experienced member: solver ties greedy (0.00 vs 0.00, random 5.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver WORSE than greedy (1.62 vs 1.57, random 2.76).
- n24 skewed, 4 districts, 25% exp (remote): fully-covered teams: solver better than greedy (1.33 vs 0.00, random 0.00); covered pairs: solver ties greedy (10.00 vs 10.00, random 9.33); teams without an experienced member: solver ties greedy (0.67 vs 0.67, random 1.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (mix): solver better than greedy (3.22 vs 3.11, random 2.61).

## Caveats

- **Synthetic pools, small n.** Pools of 12 to 96 youth with randomly drawn skills, districts and hours; 3 seeds each. These are
  means over a handful of pools, not a confidence interval, and real applicant pools will differ (skill and district clustering, many more
  first-timers, withdrawals). X of Y above counts scenarios and runs from these pools only.
- Greedy uses the solver's own weights and the solver is warm-started from the greedy assignment, so ties are expected wherever greedy is
  already near-optimal. The guarantee ">= greedy" covers the two primary metrics only (fully-covered teams, covered pairs). On the lower-priority
  balance metrics (district, experienced spread, size) the solver can still be worse than greedy: read the generated comparison above.
- Stage 2 is hinted with greedy only when greedy is feasible there (it has at least as many fully-covered teams as stage 1 reached); otherwise a
  trade-off against greedy on the balance terms is possible.
- The solver can return FEASIBLE rather than OPTIMAL when the 2 s limit is reached (pools of about 20 and up); the quality numbers are
  for what it returned, and the time limit is wall-clock, so a limit-bound result can differ slightly between runs and machines. Pools small
  enough to prove optimality (about 16 and under) are deterministic for a fixed seed.
- Differences below 0.02 count as ties in the generated per-scenario comparison; the "strictly better" counts use exact integer
  metrics, not these rounded columns.
- The skill and experience definitions are the product's own (verified hours, canonical skill terms); the metrics measure how well teams
  satisfy those rules, not whether the teams would work well together in reality. No human or outcome study was done.
- Runtime is machine-dependent; the random and greedy numbers are milliseconds or less, the solver is seconds at most on these sizes.
