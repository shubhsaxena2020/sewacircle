# Pathway match evaluation journal

Synthetic, rubric-labelled evaluation of `app/portal/match.py` (see README.md for the metrics and their limits).
24 profiles x 34 opportunities (10 drives + 24 seeded rows over 5 types) = 816 labelled pairs.
DEV = 16 profiles, BLIND = 8, split fixed in `splits.json` and committed (ed95fd5) before any run. BLIND was never used to
choose a parameter: it is read once per round, as an aggregate, after the change for that round was decided from DEV.

## Label provenance and hand review
`label.py` implements `rubric.md` and does not import `app.portal.match` (it reads only the seed data). The two files share
assumptions with the engine by construction (both reward required-skill overlap, interest overlap, nearness, eligibility
rules and an "open entry" default), so the numbers below measure agreement with a written rubric, not real user outcomes.

Hand review of 20 random labels (seeded shuffle of the first label draft, before any engine run). 16 were right as written
(for example far drives, closed applications, under-age rows, education gates). Four were corrected, by two rubric rules:
- p02 x opp-ws-digital (113 km, required skill "computer basics" not held): draft grade 1 on interest + stage points alone.
  Corrected to 0 by the new rule "required skills listed and none held -> grade 0".
- p06 x opp-job-field-coord (303 km onsite), p19 x opp-prog-chw (156 km), p03 x opp-ws-health (156 km): draft grade 1 despite
  an unreachable onsite location. Corrected to 0 by the new rule "onsite and over 120 km -> grade 0".
Left as written but flagged: p19 x opp-ws-canva got grade 2 (open beginner workshop, remote, interest match) although the
person has no design skills; the rubric treats an entry-level opening as a strong fit when interest and place agree.
After the amendment the label mix is 641 grade 0 (420 of them ineligible), 79 grade 1, 96 grade 2.

## Rounds
Each round changes only constants or one small sub-formula in `app/portal/match.py`. Candidates were compared on DEV only
(small sweeps of 4 to 6 settings per round; with 16 profiles this is a real overfitting risk, see caveats).

- **Round 0**: baseline, no change.
- **Round 1** (commit 495cec6): weights schedule 15 -> 5, location 15 -> 25; onsite distance decay now
  reaches 0 at 120 km instead of 200 km (`LOC_ZERO_KM`). Why: the schedule part is about 15 points for nearly every row, so it
  carries no ranking information, while DEV failures showed 150-300 km onsite rows in the top 5 (p03, p08, p09, p21, p23,
  e.g. a 270 km fellowship at 75%). Result: DEV nDCG@10 +0.008. BLIND nDCG +0.021 but strong precision@10 -0.014 (one item
  across 8 profiles, within noise; recovered in round 2). Test pin `[40,15,15,10,20]` updated to the new weights.
- **Round 2** (00f6ad6): weights interests 10 -> 20, verified 20 -> 10. Why: verified hours added a flat 4-15 points to every non-drive
  row whether or not it related to the record, while an interest match (a 0/1 signal worth 10) was under-weighted: p01, p12, p20
  had interest-matched rows below unrelated ones. A first idea, lowering the verified floor (0.4 -> 0.0), changed nothing on DEV
  and was dropped. Result: DEV nDCG +0.016, BLIND +0.027. Test pin updated again.
- **Round 3** (3f0539c): new constant `OPEN_ENTRY_SKILL_FLOOR = 0.7`: an opportunity that lists only nice-to-have skills, none held,
  now scores 70% of the skills part (before: 0%), the same value the engine already used for an opportunity listing no skills
  at all. Why: those are open entry-level workshops and programmes, yet they scored 0 skills points, the same as a row whose
  REQUIRED skill the person lacks (p01, p10, p16, p03: grade 1-2 workshops ranked below grade-0 rows). Result: DEV nDCG +0.098,
  P@10 +0.075. No test pinned this.
- Stopped after 3 rounds (the allowed maximum), not because DEV plateaued.
- **Round 4** (organiser response nudge, not a relevance round; results in `results/round-4.*`): non-drive open rows get -3 points from
  a red organiser (answers under 40% of applications within 48 h) and -1 from an amber one, 0 otherwise (rule: `app/portal/responsiveness.py`).
  The nudge targets user experience (do not send people to organisers who ghost them), NOT the relevance labels, which know nothing
  about organisers: the label rubric ignores organiser behaviour, so any metric change here is a side effect, not a goal. One run, no
  tuning, nothing chosen from BLIND. Result vs R3: DEV P@10 0.6375 -> 0.6375, strong P@10 0.4313 -> 0.4313, nDCG@10 0.9632 -> 0.9628 (-0.0004);
  BLIND P@10 0.6571 -> 0.6571, strong 0.3286 -> 0.3286, nDCG@10 0.9594 -> 0.9594 (aggregate only). Both well inside the 0.01 limit, so the
  nudge was not shrunk. Drive parity 0/160 (DEV) and 0/80 (BLIND), eligibility metrics unchanged (a nudge never locks or unlocks).
  The harness sees only the invented sample history of the seed organisers (no live applications in a fresh process).

## DEV (16 profiles)
| metric | R0 baseline | R1 | R2 | R3 |
|---|---|---|---|---|
| precision@10 | 0.5625 | 0.5625 | 0.5625 | 0.6375 |
| strong precision@10 (grade 2) | 0.3875 | 0.3812 | 0.4 | 0.4313 |
| nDCG@10 | 0.8407 | 0.849 | 0.8654 | 0.9632 |
| coverage (grade 2 in top 10) | 1.0 | 1.0 | 1.0 | 1.0 |
| precision@10 ceiling (oracle) | 0.7 | 0.7 | 0.7 | 0.7 |
| P@5 volunteer_drive | 0.3455 | 0.3455 | 0.3455 | 0.3455 |
| P@5 workshop | 0.475 | 0.475 | 0.475 | 0.475 |
| P@5 program | 0.36 | 0.36 | 0.36 | 0.36 |
| P@5 internship | 0.2857 | 0.2857 | 0.2857 | 0.2857 |
| P@5 fellowship | 0.4062 | 0.4062 | 0.4062 | 0.4062 |
| P@5 job | 0.4 | 0.4 | 0.4 | 0.4 |
| locked vs label agreement | 1.0 | 1.0 | 1.0 | 1.0 |
| ineligible ranked as open | 0 | 0 | 0 | 0 |
| eligible but locked | 0 | 0 | 0 | 0 |
| drive parity mismatches | 0/160 | 0/160 | 0/160 | 0/160 |
| latency median / p95 ms | 15.46 / 18.67 | 18.01 / 28.67 | 14.59 / 18.87 | 14.91 / 21.85 |

## BLIND (8 profiles), aggregate only
| metric | R0 baseline | R1 | R2 | R3 |
|---|---|---|---|---|
| precision@10 | 0.6143 | 0.6143 | 0.6143 | 0.6571 |
| strong precision@10 (grade 2) | 0.3286 | 0.3143 | 0.3286 | 0.3286 |
| nDCG@10 | 0.8319 | 0.8532 | 0.8799 | 0.9594 |
| coverage (grade 2 in top 10) | 1.0 | 1.0 | 1.0 | 1.0 |
| precision@10 ceiling (oracle) | 0.7143 | 0.7143 | 0.7143 | 0.7143 |
| P@5 volunteer_drive | 0.35 | 0.35 | 0.35 | 0.35 |
| P@5 workshop | 0.4571 | 0.4571 | 0.4571 | 0.4571 |
| P@5 program | 0.3667 | 0.3667 | 0.3667 | 0.3667 |
| P@5 internship | 0.4 | 0.4 | 0.4 | 0.4 |
| P@5 fellowship | 0.35 | 0.35 | 0.35 | 0.35 |
| P@5 job | 0.3 | 0.3 | 0.3 | 0.3 |
| locked vs label agreement | 1.0 | 1.0 | 1.0 | 1.0 |
| ineligible ranked as open | 0 | 0 | 0 | 0 |
| eligible but locked | 0 | 0 | 0 | 0 |
| drive parity mismatches | 0/80 | 0/80 | 0/80 | 0/80 |
| latency median / p95 ms | 15.31 / 18.2 | 19.07 / 31.72 | 14.6 / 18.83 | 14.74 / 21.45 |

## Reading the table
- Eligibility metrics were perfect in every round, including round 0: the engine and the rubric implement the same rules,
  so this confirms there is no implementation drift (0 ineligible ranked open, 0 eligible locked), not that the rules are right.
- Drive parity is 0 mismatches in every round: drive scoring is untouched (youth.recommend is called unchanged).
- Per-type P@5 is constant in all rounds and uninformative: every type has only 4-5 opportunities, so the top 5 is the whole
  type, and drive order never changes. Treat nDCG@10 and strong precision@10 as the moving metrics.
- Coverage is 1.0 from the start: every profile that has a strong fit already has one in its top 10 of 34.
- precision@10 cannot reach 1.0: most profiles have fewer than 10 relevant rows. The oracle ceiling row shows the cap.
- Latency is about 15 ms median, 19-29 ms p95 for all 34 opportunities (single process; the round-1 spike is machine noise,
  the code change is arithmetic only).

## Tailor eval (fabrication + ATS coverage), 2026-12-05
Harness `run_tailor_eval.py`, independent checker `fabcheck.py` (imports nothing from `app/`; the project's own `_check_line` is
never called by it). Full tables: `results/tailor-2026-12-05.md` and `.json`. No engine parameter was changed.
- Units: each profile's top-3 open non-drive opportunities from `match_all` (DEV 48 pairs, BLIND 21 pairs; under-18 and locked
  profiles have fewer than 3). Resume text for the synthetic profiles is a fixed template over the profile fields, parsed by the
  app's own `resume.parse_resume`. LLM conditions B, C, D: 12 DEV + 12 BLIND pairs (DEV = rank-1 pair of the first 12 profiles;
  BLIND = rank-1 of all 8 plus rank-2 of the first 4). 48 live calls through the project client in `record` mode, then re-read
  from the cache in `replay` mode: the numbers are identical.
- Checker revision, disclosed: the first version flagged template placeholders ("[Your Name]", "Phone"), ALL-CAPS section headings,
  and skills named as something to learn ("I want to learn Canva") in condition D. It gave D line fabrication 52.8% (DEV) and
  49.1% (BLIND). I fixed those three rules after reading DEV lines only, then re-scored from the cache: 32.0% / 37.4%. The BLIND
  aggregate of the first version had already been printed before the fix; the fix was derived from DEV text, not from BLIND.
  A, B and C were 0 before and after.
- Gate vs checker: in C the gate held 2 (DEV) and 5 (BLIND) lines that the checker found fully traceable (for example
  "Graduate of Lucknow Degree College, 2024", held as an organisation-like phrase). So on this sample the gate errs on the cautious
  side (false holds), not on leaks. B (the project's constrained prompt, Claude Sonnet 5.5) produced no untraceable claim at all.
- ATS: on the synthetic profiles before = after in every pair, because the resumes are written from the same skill words the
  keywords use and the parser tags skills from the text, so tailoring has nothing to add. The gain only shows on hand-written prose
  resumes (supplement table: 0.28 -> 0.37 on 36 test pairs). "after" equals the ceiling (supported keywords) in every row.
