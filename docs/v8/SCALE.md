# Scale: what we measured on one laptop (6 Dec 2026)

Judging criterion: scalability. Before this page the answer was "not measured". This page is the measurement. It is **one laptop,
one process, synthetic data, no database**. It says how far the current prototype goes, not how far a deployment would go.
Measured numbers and projections are kept apart: everything under "Measured" was run; everything under "Projected" is arithmetic.

## Machine and settings
- ASUS Vivobook 16 X1607CA, Intel Core Ultra 5 225H (14 cores / 14 threads), 47.4 GB RAM, Windows 11 Home 10.0.26300, Python 3.13.14, ortools 9.15.6755.
- The laptop was shared with other work during the runs (CPU 25-70% before a run); a run started only below 55% CPU, at BelowNormal priority, under a shared lock. Absolute times are therefore noisy: read them to within a factor of about 2, not to the millisecond.
- The solver in the app uses `num_search_workers = 1` (deterministic; `backend/app/solver/cp_sat.py` `_solver`). That is already under the 4-worker cap, so the bench did not change it. Time budget: default 10 s per roster, split into three CP-SAT passes of 3.3 s.
- All data is synthetic and seeded (`ops/bench/`). No model was called (`SEWA_LLM_MODE=replay`, and the match and solver benches never touch the model client).

## Commands (from the repo root, after `ops\setup.ps1 -SkipFrontend`)
```
.venv\Scripts\python.exe ops\bench\bench_solver.py --out out\solver_spread.json   # solver sweep, 16 cells x 3 drives
.venv\Scripts\python.exe ops\bench\bench_match.py  --out out\match.json            # matching, 34 / 1,000 / 10,000 opportunities
.venv\Scripts\python.exe ops\bench\bench_api.py    --out out\api.json --seconds 15 # starts uvicorn on a free port, 10 and 50 users
.venv\Scripts\python.exe ops\bench\_profile_once.py                                # cProfile of the 5,000-volunteer case
```

## Measured

### 1. Crew solver: time to a READY / NOT READY plan (`solver.build_roster`: CP-SAT + standby + robustness check)
Volunteers are spread over four districts (the demo generator); the drive is in Lucknow, 25 km travel limit, slot Saturday morning,
about 70% MUST roles, some roles safety-critical, volunteers include under-18s with and without guardian consent. "Eligible" is the
number of volunteers who pass the hard constraints for at least one role. Each cell is 3 different seeded drives of that size, each run
once (the solver is deterministic, so the same drive would give the same plan; the 3 drives are the repeat). Median and worst of the 3.

| Volunteers | Role slots | Eligible (3 drives) | Median | Worst | Solver status (3 drives) | Verdict (3 drives) |
|---|---|---|---|---|---|---|
| 50 | 5 / 10 / 20 / 30 | 1-15 | 6 / 35 / 64 / 107 ms | 34 / 93 / 82 / 127 ms | all OPTIMAL | mixed (see note) |
| 200 | 5 / 10 / 20 / 30 | 5-38 | 40 / 163 / 313 / 545 ms | 96 / 2,139 / 443 / 788 ms | all OPTIMAL | mixed |
| 1,000 | 5 | 41-201 | 255 ms | 1.1 s | OPTIMAL x3 | READY x3 |
| 1,000 | 10 | 79-201 | 584 ms | 2.0 s | OPTIMAL x3 | READY x3 |
| 1,000 | 20 | 153-201 | **3.9 s** | 4.7 s | FEASIBLE, OPTIMAL, OPTIMAL | READY, NOT READY, READY |
| 1,000 | 30 | 201 | **4.5 s** | **13.3 s** | FEASIBLE, FEASIBLE, OPTIMAL | READY, NOT READY, READY |
| 5,000 | 5 | 224-950 | **5.9 s** | **19.8 s** | OPTIMAL x3 | READY x3 |
| 5,000 | 10 | 391-950 | **29.2 s** | 33.9 s | **UNKNOWN**, OPTIMAL, OPTIMAL | NOT READY (0/5 filled), READY, READY |
| 5,000 | 20 | 734-950 | **43.4 s** | 55.7 s | **UNKNOWN, UNKNOWN**, FEASIBLE | NOT READY (0 filled) x2, READY |
| 5,000 | 30 | 950 | **60.6 s** | **99.2 s** | **UNKNOWN, UNKNOWN**, FEASIBLE | NOT READY (0 filled) x2, READY |

Note on the small pools: at 50 and 200 volunteers a NOT READY is usually the honest answer (too few eligible people for that drive), not
a solver failure. Past 1,000 volunteers a NOT READY with 0 slots filled is a **solver failure**, see below.

What the table says:
- Up to 1,000 volunteers and 10 role slots, the plan comes back in about 0.6 s median and 2 s worst. That is the range the demo lives in.
- Past ~2 s: 1,000 volunteers with 20 or more slots (median 3.9 s), and anything at 5,000 volunteers.
- **Correctness cliff (not just slowness).** At 5,000 volunteers, 10 or more slots, CP-SAT returned UNKNOWN (no feasible solution found inside its 3.3 s pass) in 5 of 9 runs. The code then returns an empty roster with the note "The solver found no feasible roster", and the Ready Crew check calls it NOT READY with every slot unfilled. Other drives of the same size on the same pool did come back READY (the OPTIMAL or FEASIBLE runs), and each UNKNOWN drive had 950 eligible people for at most 30 slots, so a feasible roster almost certainly exists; we did not re-run those exact drives with a longer budget, so that is an inference, not a measurement. If it holds, a READY drive is reported NOT READY: a false negative, and the verdict screen does not say the solver gave up. **Fixed 6 Dec (main 5e20f69):** an UNKNOWN result now gives "Could not decide in time", never READY or NOT READY, and the standby search pre-filters candidates (the fix branch measured standby at 5,000 x 5 going from 14.8 s to 83 ms; not re-measured on main). The table above is the measurement before the fix.
- Time limit hit: yes, at 1,000 volunteers with 20-30 slots (FEASIBLE = stopped on the limit, not proved optimal; 3 of 6 runs) and at 5,000 volunteers with 10-30 slots (UNKNOWN in 5 and FEASIBLE in 2 of 9 runs).
- The wall time is more than the CP-SAT time. At 5,000 volunteers and 5 slots CP-SAT alone took about 0.3 s but the full plan took 5.9 s median: the rest is model building, the standby search and the robustness check (profile below).

### 2. Matching / pathway, excluding model calls (`portal.match.match_all`, one youth against N opportunities)
| Opportunities | Per youth, median (5 youths) | Per youth, worst | Batch of 100 youths | Per youth in the batch |
|---|---|---|---|---|
| 34 (the demo set) | 9 ms | 15 ms | 1.0 s | 10 ms |
| 1,000 | 258 ms | 389 ms | 27.3 s | 273 ms |
| 10,000 | **2.75 s** | 3.5 s | **276 s (4.6 min)** | 2.76 s |

Cost grows linearly (about 0.27 ms per opportunity per youth, one Python thread). The drive-only matcher behind `/api/youth/recommend` takes 0.08 ms per youth over the 10 demo drives. These are single-thread numbers; the API runs these routes in a thread pool, but Python's GIL means threads do not add throughput on this CPU-bound work.

### 3. API under concurrency (one uvicorn process, `SEWA_LLM_MODE=replay`, 80 synthetic volunteers, closed-loop users, 15 s per level)
The load generator ran on the same laptop and competed for the same cores, so these numbers include client overhead. **100 concurrent users was not run**: the shared-laptop rule capped the load at 50 users after a CPU spike. The first attempt (stopped early) is not reported.

| Endpoint | Users | Requests | Errors | Req/s | p50 | p95 | Max |
|---|---|---|---|---|---|---|---|
| GET /api/health | 10 | 3,238 | 0 | 215 | 28 ms | 145 ms | 593 ms |
| GET /api/health | 50 | 2,181 | 0 | 143 | 249 ms | 958 ms | 2.5 s |
| GET /api/tasks | 10 | 3,426 | 0 | 228 | 25 ms | 146 ms | 592 ms |
| GET /api/tasks | 50 | 1,992 | 0 | 131 | 288 ms | 1.0 s | 2.8 s |
| POST /api/youth/recommend | 10 | 2,896 | 0 | 193 | 26 ms | 96 ms | 5.3 s |
| POST /api/youth/recommend | 50 | 1,850 | 0 | 122 | 264 ms | 1.3 s | 3.1 s |
| POST /api/portal/match (34 opportunities) | 10 | 1,436 | 0 | 95 | 103 ms | 128 ms | 221 ms |
| POST /api/portal/match (34 opportunities) | 50 | 1,269 | **2** | 83 | 553 ms | 1.3 s | 4.3 s |
| POST /api/roster (crew plan, task-01, 4 methods) | 10 | 316 | 0 | 21 | 466 ms | 695 ms | 775 ms |
| POST /api/roster (crew plan, task-01, 4 methods) | 50 | 334 | 0 | 21 | **2.4 s** | **3.2 s** | 3.9 s |

The two errors at 50 users on the match route were counted as failures by the script (a non-200 answer or a timeout); we did not capture which, so we cannot say why. Throughput stops growing between 10 and 50 users on every route (one process, one GIL), so extra users become extra waiting: p50 grows about 10x from 10 to 50 users. The crew plan saturates at about 21 plans per second.

### 4. Memory of the backend process (working set, Windows)
Idle after start-up: **111 MB**. Peak working set over the load runs (10 and 50 users, all five endpoints): **140 MB**. Not measured at 100 users (see above) or with a 5,000-volunteer pool in memory.

## Projected (arithmetic, not measured)
Model cost per full journey: **Rs 13.89** (median of 3 live runs, range 13.58-13.96, 12 model calls; `docs/v8/COST.md`, list price, our test journeys).

| Journeys per month | Cost at Rs 13.89 | Model calls (12 each) |
|---|---|---|
| 1,000 | Rs 13,890 | 12,000 |
| 100,000 | Rs 13,89,000 (Rs 13.9 lakh) | 1,200,000 |

This assumes every journey looks like our scripted one. Real journeys differ; the cache removes repeats; subscription or batch pricing would change it; none of that is measured. It is the model bill only: no hosting, database, support or people. Latency of live calls at volume (rate limits, queueing) is **not measured**.

## What the numbers mean
One laptop and one process comfortably serve a demo and a small pilot: a plan for a drive with up to 10 roles from a pool of 1,000 volunteers in about half a second, matching against a thousand opportunities in about a quarter of a second per person, and a few dozen concurrent users on the read pages with sub-second medians. They do not serve a district yet. With a 5,000-volunteer pool the crew plan takes 6 to 100 seconds and, for bigger drives, sometimes returns a wrong NOT READY because the solver gave up inside its time budget; matching against 10,000 opportunities takes nearly 3 seconds per young person on one core; and at 50 concurrent users every page waits behind the others (medians of a quarter to 2.4 seconds). None of this was tested beyond one machine, with a real database, or with real people. These are limits of this prototype's code and its single process, not of the approach, but we have not shown the approach scaling either.

## First bottleneck
The crew solver at a district-sized pool. At 1,000 volunteers it begins to exceed 2 s for 20-role drives; at 5,000 it exceeds the time budget; before the 6 Dec fix that returned a false NOT READY, now it returns "Could not decide in time". The cause is that the planner builds a model over every (volunteer, slot) pair in the whole pool (up to 5,000 x 30) and runs three CP-SAT passes plus a standby search that re-checks single-dropout robustness for every candidate, all in a single thread (`backend/app/solver/cp_sat.py`). Profiled once (cProfile, 5,000 volunteers, 5 slots; the profiler slows it to 17.6 s): 98% of the time is in the standby search, `_standby` calling `metrics.compute_metrics` 221 times, once per candidate, and each call re-runs the eligibility test (with a haversine distance) over the whole pool for the fairness figure (2.25 million `is_eligible` calls). CP-SAT itself was a small part. So at 5,000 the first cost is plain Python pool scans, and the time-budget failure is a separate cliff inside CP-SAT for 10 or more slots.
After the solver, the next ceilings are the linear matcher (10,000 opportunities, 2.8 s per person) and the single process (about 20 crew plans per second, flat from 10 to 50 users).

## What the production plan changes
[`PATH-TO-PRODUCTION.md`](PATH-TO-PRODUCTION.md) already lists the "load test" as step 8, "Not measured". This page is that measurement for one laptop. The plan's steps address the process and state limits: durable storage (step 1, the plan's first need) and shared state so more than one worker can run (step 8 depends on it). Neither is built. Two further changes follow from these numbers and are **not yet in the plan**: pre-filter the candidate pool (district, slot, travel, consent) before the solver sees it, and make an UNKNOWN solver result say "could not decide in time" instead of NOT READY. We are naming them as the next work, not as done.
