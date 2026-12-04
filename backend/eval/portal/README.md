# Pathway match evaluation (synthetic, rubric-labelled)

Measures how well `app/portal/match.py` ranks the portal's opportunities (volunteer drives, workshops, programmes, internships,
fellowships, jobs) for synthetic youth profiles. No network, no LLM calls, single process.

## Run (from `backend/`)
    python -m eval.portal.label                 # regenerate labels.jsonl from rubric.md (only if profiles or rubric change)
    python -m eval.portal.run_eval --dev-only   # tuning view: DEV only, nothing written
    python -m eval.portal.run_eval --round N    # DEV + BLIND aggregate -> results/round-N.json and round-N.md
Fast check: `pytest tests/test_portal_eval.py`.

## Files
- `profiles.jsonl` 24 synthetic profiles (ages 15-28, six under 18, three with no skills, a commerce graduate, BCA students,
  an ITI electrician, a class-12 NSS volunteer, four districts plus others); `splits.json` fixed DEV (16) / BLIND (8) lists.
- `rubric.md` the written grading rubric; `label.py` implements it independently of `match.py`; `labels.jsonl` 816 grades.
- `run_eval.py` the harness; `JOURNAL.md` per-round tables and reasons; `results/` raw output per round.

## Metrics
- precision@10: share of the engine's top 10 (out of 34) with grade >= 1. Capped below 1 because most profiles have fewer than
  10 relevant rows; the oracle ceiling is reported next to it. Profiles with no relevant row at all are left out of the averages.
- strong precision@10: share of the top 10 with grade 2.  nDCG@10: graded, gain 2^g - 1, log2 discount.
- eligibility: agreement of `locked` with the label's ineligible flag over all pairs; `ineligible_ranked_as_open` must be 0.
- P@5 by type: precision within each type's own ranking (min(5, items of that type)); only profiles with a relevant row of that type.
- coverage: share of profiles with at least one grade-2 row that have one in the top 10.
- drive parity: with an empty record, drive percents and locks equal `youth.recommend` built independently (must be 0 mismatches).
- latency: `time.perf_counter` around `match_all` over all 34 opportunities, 5 repetitions per profile, median and p95.
- BLIND is reported only as aggregates and never used to choose a parameter.

## Limits
- The labels come from a rubric whose inputs match the engine's (skills, interests, distance, education stage, eligibility), so
  agreement partly reflects shared assumptions. It is not evidence of real user benefit.
- 24 profiles and 34 opportunities: DEV differences of about 0.01 are noise; tuning on 16 profiles can overfit.
- P@5 by type is insensitive (4-5 items per type; drive order is fixed by `youth.py`). Target roles are stored but unused.
- Rubric distances (40/120 km) differ from the engine's decay on purpose, but both are guesses about commuting limits.
