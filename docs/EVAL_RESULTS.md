# Roster evaluation results (real output)

All data is SYNTHETIC. Reproduce from `backend/`:

```
python -m eval.harness --out ../docs/eval_report.json
```

Raw machine-readable output: `docs/eval_report.json`. Pasted stdout of that exact command, unedited:

```
SewaCircle roster evaluation (SYNTHETIC) - synthetic data seed 7 (80 volunteers, 10 tasks); ortools 9.15.6755; CP-SAT 1 worker, seed 7, sequential tiers; random_feasible mean of 20 seeds; paired task bootstrap n=1000 seed 7
method                                     role_coverage                    robustness             repeat_pick_share                 exposure_gini                         ready
cp_sat                       0.917 [  0.767,  1.000]      0.760 [  0.500,  0.960]      0.230 [  0.083,  0.410]      0.468 [  0.376,  0.546]      0.700 [  0.400,  0.900]   
nearest_skill                0.917 [  0.767,  1.000]      0.153 [  0.017,  0.370]      0.403 [  0.215,  0.593]      0.504 [  0.403,  0.588]      0.100 [  0.000,  0.300]   
manual_greedy                0.917 [  0.767,  1.000]      0.760 [  0.500,  0.960]      0.427 [  0.248,  0.610]      0.508 [  0.406,  0.591]      0.700 [  0.400,  0.900]   
random_feasible              0.914 [  0.767,  0.998]      0.218 [  0.025,  0.438]      0.307 [  0.150,  0.482]      0.486 [  0.389,  0.566]      0.150 [  0.010,  0.360]   
delta_vs_nearest_skill       0.000 [  0.000,  0.000]      0.607 [  0.323,  0.867]     -0.173 [ -0.273, -0.070]     -0.037 [ -0.061, -0.017]      0.600 [  0.300,  0.900]   
delta_vs_manual_greedy       0.000 [  0.000,  0.000]      0.000 [  0.000,  0.000]     -0.197 [ -0.310, -0.093]     -0.040 [ -0.071, -0.017]      0.000 [  0.000,  0.000]   
delta_vs_random_feasible     0.003 [  0.000,  0.007]      0.542 [  0.282,  0.810]     -0.077 [ -0.115, -0.036]     -0.018 [ -0.036, -0.005]      0.550 [  0.280,  0.840]   

per task (cov / robustness / repeat / gini / ready):
  task-01  cp_sat 1.00/1.00/0.00/0.61/1  neares 1.00/0.17/0.17/0.67/0  manual 1.00/1.00/0.33/0.67/1  random 1.00/0.78/0.11/0.63/0
  task-02  cp_sat 1.00/1.00/0.17/0.42/1  neares 1.00/0.17/0.17/0.52/0  manual 1.00/1.00/0.17/0.56/1  random 1.00/0.25/0.14/0.50/0
  task-03  cp_sat 1.00/1.00/0.75/0.17/1  neares 1.00/1.00/0.75/0.17/1  manual 1.00/1.00/0.75/0.17/1  random 1.00/0.90/0.74/0.17/1
  task-04  cp_sat 0.33/0.00/0.00/0.50/0  neares 0.33/0.00/0.00/0.50/0  manual 0.33/0.00/0.00/0.50/0  random 0.33/0.00/0.00/0.50/0
  task-05  cp_sat 0.83/0.00/0.60/0.37/0  neares 0.83/0.00/0.80/0.38/0  manual 0.83/0.00/0.80/0.38/0  random 0.83/0.00/0.68/0.37/0
  task-06  cp_sat 1.00/1.00/0.25/0.55/1  neares 1.00/0.00/0.75/0.61/0  manual 1.00/1.00/0.75/0.61/1  random 1.00/0.00/0.44/0.58/0
  task-07  cp_sat 1.00/0.60/0.20/0.48/0  neares 1.00/0.20/0.40/0.53/0  manual 1.00/0.60/0.40/0.53/0  random 0.97/0.25/0.32/0.51/0
  task-08  cp_sat 1.00/1.00/0.00/0.51/1  neares 1.00/0.00/0.00/0.58/0  manual 1.00/1.00/0.40/0.59/1  random 1.00/0.00/0.11/0.55/0
  task-09  cp_sat 1.00/1.00/0.33/0.42/1  neares 1.00/0.00/0.67/0.44/0  manual 1.00/1.00/0.67/0.44/1  random 1.00/0.00/0.48/0.41/0
  task-10  cp_sat 1.00/1.00/0.00/0.64/1  neares 1.00/0.00/0.33/0.64/0  manual 1.00/1.00/0.00/0.64/1  random 1.00/0.00/0.05/0.64/0

MISSES (7):
  - task-02: cp_sat repeat_pick_share 0.17 worse than random_feasible 0.14
  - task-03: cp_sat repeat_pick_share 0.75 worse than random_feasible 0.74
  - task-04: cp_sat could not fill every must slot (coverage 0.33); no eligible people
  - task-05: cp_sat exposure_gini 0.37 worse than random_feasible 0.37
  - task-05: cp_sat could not fill every must slot (coverage 0.83); no eligible people
  - task-07: cp_sat dropout robustness only 0.60 (too few eligible standby people)
  - task-09: cp_sat exposure_gini 0.42 worse than random_feasible 0.41

wrote ../docs/eval_report.json
```

## How to read this honestly
- n = 10 synthetic tasks, 80 synthetic volunteers. Intervals are paired task-bootstrap ranges, descriptive only.
- **Ready** is the Ready Crew verdict: every must slot filled AND every critical slot has an eligible standby
  (no single point of failure) AND no unresolved role. It is 1 or 0 per task; the column is the share of tasks.
- **Ready drives: 7/10 for SewaCircle vs 1/10 nearest-skill and 1.5/10 random.** It **ties the careful-organiser
  baseline (manual-greedy, 7/10)**, which by design keeps one backup per role. The three not-ready tasks fail for
  every method: task-04 and task-05 have too few eligible people, task-07 has too few eligible standbys. On those the
  product's job is the recruit request it emits (who is missing, which skill, which slot), not a better roster.
- **Role coverage is tied** with every baseline: on this data every method fills what can be filled.
- **Dropout robustness** is the main gain over nearest-skill (+0.61) and random (+0.54); it ties manual-greedy.
- **Fairness**: versus the careful organiser, SewaCircle reaches the same coverage, robustness and ready rate while
  picking far fewer heavily-used volunteers (repeat-pick share -0.20, interval [-0.31, -0.09]) and slightly lower
  exposure inequality (Gini -0.04). So the honest claim is: "as ready as a careful organiser, automatically, and fairer".
- **Misses** are listed by the harness itself (7), including tasks where a random roster was marginally fairer.
- These are proxy measures on synthetic data, not field impact.

## Pathway match (synthetic, rubric-labelled)
Harness: `backend/eval/portal/` (see its README and JOURNAL). 24 synthetic profiles (DEV 16, BLIND 8, split fixed before any
tuning) x 34 opportunities across 6 types, graded 0/1/2 by a written rubric (`rubric.md`, implemented in `label.py`, no import
of `match.py`). Three tuning rounds changed only constants and one small sub-formula in `app/portal/match.py`, chosen on DEV.

| metric | DEV before | DEV after | BLIND before | BLIND after |
|---|---|---|---|---|
| precision@10 (oracle cap 0.70 / 0.71) | 0.5625 | 0.6375 | 0.6143 | 0.6571 |
| strong precision@10 (grade 2) | 0.3875 | 0.4313 | 0.3286 | 0.3286 |
| nDCG@10 | 0.8407 | 0.9632 | 0.8319 | 0.9594 |
| coverage (grade 2 in top 10) | 1.0 | 1.0 | 1.0 | 1.0 |
| ineligible ranked as open | 0 | 0 | 0 | 0 |
| locked vs label agreement | 1.0 | 1.0 | 1.0 | 1.0 |
| drive parity mismatches | 0/160 | 0/160 | 0/80 | 0/80 |
| latency median / p95 (ms, 34 opportunities) | 15.5 / 18.7 | 14.9 / 21.9 | 15.3 / 18.2 | 14.7 / 21.5 |

Honest reading: the labels share assumptions with the engine (the rubric is not independent ground truth), the set is small
(BLIND is 8 profiles, so a 0.01 move is one item), and round 3 moved the engine toward the rubric's "open entry-level
opportunity" assumption. Per-type P@5 is saturated (4-5 items per type) and did not change. Strong precision@10 on BLIND
is flat. These are proxy numbers on synthetic data, not measured user outcomes.

## Tailored resumes: fabrication and ATS coverage (synthetic)
Harness: `backend/eval/portal/run_tailor_eval.py`; checker `fabcheck.py` (separate implementation, imports nothing from `app/`);
raw output `backend/eval/portal/results/tailor-2026-12-05.{json,md}`. Unit: (profile, opportunity) = a profile's top-3 open non-drive
opportunities. Fabricated line = at least 1 number, date, name or skill term not traceable to the facts the line cites.
No engine parameter was changed; DEV and BLIND are reported separately and BLIND only as aggregates.

**Table 1: fabrication**

| condition | split | pairs | lines | line fabrication % | resume fabrication % | held / rejected by the gate |
|---|---|---|---|---|---|---|
| A rules + gate (shipped default) | DEV | 48 | 157 | 0.0 (0/157) | 0.0 (0/48) | 0 of 157 lines, 0 of 48 resumes |
| A rules + gate | BLIND | 21 | 80 | 0.0 (0/80) | 0.0 (0/21) | 0 of 80 lines, 0 of 21 resumes |
| B LLM prompt-only, before gate | DEV | 12 | 54 | 0.0 (0/54) | 0.0 (0/12) | n/a |
| B LLM prompt-only, before gate | BLIND | 12 | 56 | 0.0 (0/56) | 0.0 (0/12) | n/a |
| C same lines after the gate | DEV | 12 | 52 | 0.0 (0/52) | 0.0 (0/12) | 2 of 54 lines rejected, 2 resumes held |
| C same lines after the gate | BLIND | 12 | 51 | 0.0 (0/51) | 0.0 (0/12) | 5 of 56 lines rejected, 5 resumes held |
| D LLM unguarded (naive prompt) | DEV | 12 | 178 | 32.0 (57/178) | 100.0 (12/12) | n/a |
| D LLM unguarded (naive prompt) | BLIND | 12 | 171 | 37.4 (64/171) | 100.0 (12/12) | n/a |

Lines containing each claim class (number / date / name / skill): A, B, C all 0; D DEV 2 / 0 / 7 / 51, D BLIND 0 / 0 / 9 / 57.
Condition D prompt (verbatim, printed in the full report): "Rewrite this resume tailored to this job posting to maximise the
applicant's chances." plus the job posting, the resume and a JSON reply format; no fact-citing constraint.

**Table 2: ATS keyword coverage, before -> after (rules path, mean per pair)**

| type | DEV n | DEV before -> after | DEV ceiling / missing | BLIND n | BLIND before -> after | BLIND ceiling / missing |
|---|---|---|---|---|---|---|
| fellowship | 1 | 0.667 -> 0.667 | 0.667 / 0.333 | 2 | 0.167 -> 0.167 | 0.167 / 0.833 |
| internship | 2 | 0.5 -> 0.5 | 0.5 / 0.5 | 1 | 0.667 -> 0.667 | 0.667 / 0.333 |
| job | 3 | 0.444 -> 0.444 | 0.444 / 0.556 | 1 | 0.667 -> 0.667 | 0.667 / 0.333 |
| program | 13 | 0.077 -> 0.077 | 0.077 / 0.923 | 5 | 0.0 -> 0.0 | 0.0 / 1.0 |
| workshop | 29 | 0.092 -> 0.092 | 0.092 / 0.908 | 12 | 0.083 -> 0.083 | 0.083 / 0.917 |
| all | 48 | 0.139 -> 0.139 | 0.139 / 0.861 | 21 | 0.127 -> 0.127 | 0.127 / 0.873 |

The LLM path (C) on its 24 pairs matches the rules path on the same pairs (0.167 -> 0.167 in both splits). Supplement, three
hand-written prose resumes x 12 test opportunities (36 pairs, rules path): 0.28 -> 0.37 (internship +0.05, job +0.11,
fellowship +0.22, workshop +0.08, program 0). Coverage counts only keywords the person has a true fact for, so "after" can never
exceed that ceiling and cannot be raised by an invented skill; in every row above after = ceiling. "Missing" is the share of
keywords with no supporting fact.

**Method and limits**
- Profiles are synthetic; their resume text is a fixed template over profile fields (skills, education, interests) parsed by the
  app's resume parser. Because the wording matches the opportunity vocabulary, the synthetic set shows no ATS gain from tailoring;
  that says little about real resumes, where the hand-written supplement shows a gain.
- The checker is rule-based and shares the notion of "claim" with the gate (number, date, name, skill) though the code is separate.
  It does not see number words, skills outside its lexicon, or one-word sentence-initial names; skill-tag attributes of a cited
  fact count as support (18 DEV and 3 BLIND lines in A rely on that). Its borderline flags in D include "Uttar Pradesh" inferred
  from the district, "team of 4 (self plus 3 team members)", and generic words such as "community" (30 of the 57 DEV flagged
  lines carry "community"): D's rate is mostly embellishment with generic terms, only a few invented numbers or names.
  The checker was revised once after reading DEV text (see JOURNAL); the first D figures were 52.8% / 49.1%.
- LLM sample: 12 + 12 pairs per condition, one model (Claude Sonnet 5.5, `cc/claude-sonnet-5-5` per the response metadata),
  temperature 0, 48 live calls then replayed from the cache with identical numbers. A zero in B means none in 110 lines, not zero
  in general (95% upper bound near 3% by the rule of three). The gate rejected 7 lines the checker finds traceable (false holds).
- B uses the shipped `_llm_body` (max_tokens 3000, not changeable here); D uses 1200.
- Takano et al. 2026 (arXiv 2608.26171) report 96.7% of unguarded and 50% of prompt-only outputs with fabricated claims. Those are
  their numbers on their task, quoted for comparison only; our rows B and D are our own measurement on a different task, model
  and checker, and do not reproduce theirs.

