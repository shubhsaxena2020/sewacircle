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

## What is measured

- **skill coverage per team**: of the 4 skills the opportunity requires, the share present in at least one member, averaged over teams.
- **teams with zero experienced members**: experienced = at least 8 verified hours (first-timers have fewer).
- **district cohesion**: distinct districts per team. Onsite pools should score LOW (co-locate); the remote pool should score HIGH (mixed).
- **team size variance** and **runtime**.

Baselines. *random*: shuffle, deal into teams of the right sizes. *greedy*: deal experienced members round-robin first, then put each
remaining member (fewest skills first) into the open team with the best immediate gain, using the SAME weights as the solver
(new required skill 100, new skill 8, district 12), in one pass with no look-ahead (`teams.greedy_assign`). Greedy is therefore a fair, not a
strawman, baseline. The solver is warm-started from this same greedy assignment, so on a time-limited solve it starts from greedy's quality
and can only improve its own objective; it is not guaranteed to improve every individual metric.

## Results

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

## Per-scenario comparison (generated from the table above)

- n12 flat, 2 districts, 35% exp: skill coverage: solver better than greedy (0.53 vs 0.50, random 0.50); teams without an experienced member: solver ties greedy (0.33 vs 0.33, random 0.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver ties greedy (1.44 vs 1.44, random 2.00).
- n24 flat, 3 districts, 25% exp: skill coverage: solver better than greedy (0.75 vs 0.69, random 0.58); teams without an experienced member: solver ties greedy (1.00 vs 1.00, random 1.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.33 vs 1.56, random 2.44).
- n24 skewed, 3 districts, 25% exp: skill coverage: solver ties greedy (0.38 vs 0.38, random 0.32); teams without an experienced member: solver ties greedy (1.33 vs 1.33, random 2.33); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.33 vs 1.61, random 2.33).
- n48 skewed, 4 districts, 15% exp: skill coverage: solver ties greedy (0.42 vs 0.41, random 0.37); teams without an experienced member: solver ties greedy (4.67 vs 4.67, random 5.33); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver better than greedy (1.69 vs 1.75, random 2.75).
- n96 skewed, 4 districts, 30% exp: skill coverage: solver ties greedy (0.37 vs 0.37, random 0.33); teams without an experienced member: solver ties greedy (0.00 vs 0.00, random 5.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (co-locate): solver ties greedy (1.56 vs 1.57, random 2.76).
- n24 skewed, 4 districts, 25% exp (remote): skill coverage: solver ties greedy (0.42 vs 0.42, random 0.39); teams without an experienced member: solver ties greedy (0.67 vs 0.67, random 1.67); size variance: solver ties greedy (0.00 vs 0.00, random 0.00); district rule (mix): solver better than greedy (3.22 vs 3.11, random 2.61).

## Caveats

- **Synthetic pools, small n.** Pools of 12 to 96 youth with randomly drawn skills, districts and hours; 3 seeds each. These are
  means over a handful of pools, not a confidence interval, and real applicant pools will differ (skill and district clustering, many more
  first-timers, withdrawals).
- Greedy uses the solver's own weights and the solver is warm-started from the greedy assignment, so ties are expected wherever greedy is
  already near-optimal for the solver's objective. Read the generated comparison above for where the solver is strictly better, tied or worse;
  "worse" on a single metric can happen because the solver optimises one weighted sum (it may give up a little of one metric for another).
- "Full-cover teams" is not optimised directly: the solver maximises the number of (team, required skill) pairs covered, so it can have a higher mean
  coverage with fewer fully covered teams (compare the two columns). Differences below 0.02 count as ties in the generated comparison.
- The solver can return a FEASIBLE rather than OPTIMAL answer when the 2 s limit is reached (largest pool); the quality numbers are for
  what it returned.
- The skill and experience definitions are the product's own (verified hours, canonical skill terms); the metrics measure how well teams
  satisfy those rules, not whether the teams would work well together in reality. No human or outcome study was done.
- Runtime is machine-dependent; the random and greedy numbers are milliseconds or less, the solver is seconds at most on these sizes.
