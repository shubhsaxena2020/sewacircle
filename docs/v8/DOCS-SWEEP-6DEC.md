# Judge-facing docs consistency sweep, 6 Dec 2026

Scope: `README.md`, `docs/HACKDAY.md`, and in `docs/v8/` RUN_SHEET, DEMO-SCRIPT, JUDGE-QA, JUDGE-CHEATSHEET, REHEARSAL, FIRST-LIVE-CALL, SCALE, TIMINGS-GPT, TIMINGS-LIVE, COST, COST-GPT, OPENAI-PATH, plus ONE-PAGER, PATH-TO-PRODUCTION, ARCHITECTURE, OFFLINE-DRILL. Read from `origin/main` (21fef14). Unmerged work read with `git show`, not checked out: `gate/combo-3` (solver-unknown, ai-source-label, solver-unknown-ui; adds `docs/v8/AI-SOURCE-LABEL.md` and a DEMO-SCRIPT 1f edit), `fix/redteam-3-followups` (one DEMO-SCRIPT 2a edit plus code), `docs/gpt-cost` (nothing ahead of main: COST-GPT.md and the JUDGE-QA GPT-cost line are already on main) and `fix/a11y-pass` (nothing ahead of main; its tip 7b7aef8 is an ancestor of main). No app code, no servers, no model calls.

Line numbers are as on `origin/main` before this commit. "Safe" = yes means a pure wording or number fix that no unmerged branch touches, applied in the same commit as this file. "wait" means it depends on an unmerged branch or needs the author to decide.

## A. Fixed in this commit (safe: yes)

| # | doc:line | What it says | Conflicts with | Fix applied | Safe now? |
|---|---|---|---|---|---|
| 1 | HACKDAY:16 | smoke test "1403 passed, 1 skipped" | README:59, CHEATSHEET:17, REHEARSAL:102 (1533 on main at fd9dd5f) | now 1533 / 1 skipped, "count grows as tests are added" | yes |
| 2 | ARCHITECTURE:3 | "about 960 tests per HACKDAY" | same | now 1533 with the REHEARSAL source | yes |
| 3 | COST:31 | "n=1 ... No variance measured" | COST:3 and the n=3 table at COST:40-51 (median 13.89) | caveat now says the table is run 1 and the n=3 median is the headline | yes |
| 4 | CHEATSHEET:26-27 | flags say ARCHITECTURE still "about 960" and COST line 3 still "Rs 13.6 (n=1)" | ARCHITECTURE and COST line 3 (13.9, median of 3) | flags rewritten to the current state | yes |
| 5 | HACKDAY:70 | "person names are masked before every call (both providers)" | JUDGE-QA:144 (section F: names are not masked on youth-side calls), README:82 | names only on the organiser-side brief and host-notes path | yes |
| 6 | ONE-PAGER:15 | "phone, email and ID numbers and names are masked before any model call" | same | same wording as 5 | yes |
| 7 | HACKDAY:70 | "Live OpenAI calls were not tested (no key before the event)" | README:76, OPENAI-PATH (GPT stand-in run 6 Dec) | "no real OpenAI key used; GPT stand-in ran through a gateway; organisers' key untested" | yes |
| 8 | JUDGE-QA:115 | D-table "Live OpenAI calls untested ... All model numbers above are from cc/claude-sonnet-5-5" | OPENAI-PATH (GPT numbers exist; scam set 4 was GPT-written) | row now "Organisers' OpenAI key untested" with the stand-in result | yes |
| 9 | JUDGE-QA:121, :327 (W8), CHEATSHEET:43 | "fabrication rate with the OpenAI model: not measured" | OPENAI-PATH:17-20, CHEATSHEET:22 (0/162, naive 38.9% / 43.9% on `gpt-5.6-luna`) | now "organisers' actual model not measured; stand-in `gpt-5.6-luna` was run" | yes |
| 10 | OPENAI-PATH:44 | "Cost per journey on GPT: not measured ... COST.md is still the Claude figure" | COST-GPT (estimate Rs 1.39 to 1.55) | now "estimated, not measured" with the range and pointer | yes |
| 11 | CHEATSHEET:22 | "GPT cost not measured" | COST-GPT | "estimate only, about Rs 1.4 to 1.6, not a measured journey" | yes |
| 12 | OPENAI-PATH:9, :46 | browser walk on GPT "not run" | TIMINGS-GPT (one partial GPT run, 58.5 s, 0 problems) | both lines now point to TIMINGS-GPT | yes |
| 13 | README:92, PATH-TO-PRODUCTION:20 and :40 (row 8), JUDGE-QA:183 | "no load test", "scale not measured beyond synthetic set" | SCALE.md (one laptop, 50 users, up to 5,000 volunteers) and JUDGE-QA:188 two lines below | say "measured on one laptop only, nothing at district scale" and link SCALE | yes |
| 14 | README:53 | truth gate "0/157" only | CHEATSHEET:12, OPENAI-PATH:17 (0/162 on the 6 Dec re-run) | added "(0/162 DEV on the 6 Dec re-run)" | yes |
| 15 | README:57 | "Hindi brief to editable roles 4.3 s live" with no model named | TIMINGS-GPT (extract 9.0 s cold on GPT), OPENAI-PATH (3.95 s median) | model named; GPT figures added; CHEATSHEET row 12 likewise | yes |
| 16 | README:60 | "fresh clone to green check about 4 min (235 s)" | REHEARSAL:73 and RUN_SHEET:10 (a clone at venue speed did not finish; venue = `git pull`) | caveat added | yes |
| 17 | HACKDAY:117 | cache "(213 files)" and "from a fresh clone, no warm-up needed" | `git ls-files backend/data/llm_cache` = 217; client.py:100 puts the model in the cache key, so Claude-made entries do not serve a GPT key | 217 (counted 6 Dec), "made with cc/claude-sonnet-5-5, keyed on the model, prewarm for any other model" | yes |
| 18 | HACKDAY:127, :130 | prewarm list omits the stage profile and resume; ":130 nothing to warm for them" | `ops/prewarm.py:181-188`, REHEARSAL row "stage profile + sample resume", HACKDAY:117 (resume refinement is a cache entry) | list and sentence corrected | yes |
| 19 | JUDGE-QA:158 | cites "README.md, items 1 and 1a" | README has no numbered items | now "How it works" | yes |
| 20 | JUDGE-QA:199 | cites "HACKDAY.md lines 60 and 74-78" | those lines moved | now section names | yes |
| 21 | JUDGE-QA:290 (W table row 14) | "another agent is adding measured scale numbers there" | SCALE.md exists and §I answers it | now "I, SCALE.md" | yes |
| 22 | TIMINGS-LIVE:92, :112 | "needs code: one-command pre-warm script"; "a fresh clone will wait live ... until pre-warmed" | `ops/prewarm.ps1` exists; HACKDAY:117 says the committed cache covers the prepared inputs | one-line "built since / superseded" notes (history left intact) | yes |
| 23 | README docs table | no link to SCALE, COST-GPT, OPENAI-PATH, FIRST-LIVE-CALL, OFFLINE-DRILL, TIMINGS-GPT | those docs exist and are judge-relevant | rows added | yes |
| 24 | SCALE:79 | section numbers 1, 2, 3, 5 | none, cosmetic | renumbered to 4 | yes |

## B. Waiting on an unmerged branch, or needs the author

| # | doc:line | What it says | Conflicts with | Proposed fix | Safe now? |
|---|---|---|---|---|---|
| 25 | DEMO-SCRIPT:35 (beat 1f) | badge is "saved earlier" for a cached sample | combo-3 `AI-SOURCE-LABEL.md`: a same-run reuse reads "made a moment ago, reused" | combo-3 already rewrites this line; take its version | wait |
| 26 | HACKDAY:108, :121; JUDGE-QA:202 (J, "Show me the AI on my own sentence"); TIMINGS-GPT:41 (note A "unexplained") and :60 | "saved earlier" is the only label for a repeated input; note A calls the label unexplained | combo-3: new badge text; AI-SOURCE-LABEL gives the explanation (Story page prefetch) | after merge, add "or 'made a moment ago, reused' when this server made it live moments ago"; point note A at AI-SOURCE-LABEL; add AI-SOURCE-LABEL to the README docs table | wait |
| 27 | DEMO-SCRIPT:48 (beat 2a) | "names are masked" (redteam-3-followups fixes this); also "`ops\prewarm.ps1` does not cover it" | prewarm.py:181-188 uploads the stage resume; REHEARSAL row; HACKDAY:117. followups does NOT fix the prewarm clause | after followups merges, change the clause to "prewarm.ps1 warms it when run with SEWA_PORTAL_LLM=1 (`-Stage` sets it)" | wait |
| 28 | SCALE:38-40, :48, :93, :96, :100 and JUDGE-QA:189 | UNKNOWN is reported as NOT READY ("a false negative", "next work: make an UNKNOWN say could not decide in time") | combo-3: UNKNOWN now says "Could not decide in time" (en and hi), `ready = None`, no recruit request | keep the table as measured; add "fixed in <commit>: UNKNOWN now reads 'Could not decide in time'; the 5,000-volunteer cliff is still slow"; rewrite :100 and JUDGE-QA:189 "report NOT READY wrongly" | wait |
| 29 | README:59, CHEATSHEET:17 and :26, REHEARSAL:102, plus my HACKDAY:16 and ARCHITECTURE:3 | 1533 passed / 1 skipped | combo-3 adds about 12 to 13 solver tests (`test_solver_unknown.py`), `test_fresh_label.py`, and a vitest file | after the last merge run the full backend suite once and update all five spots to the printed number; do not predict it | wait |
| 30 | RUN_SHEET (no prewarm line yet); JUDGE-QA §H (:172 and :178) | no step says "re-run prewarm on the stage model"; §H cost text still the n=3 Claude story | AI-SOURCE-LABEL: "cache keys include the model name, so prewarm must run against a backend configured with the stage model" | shubh-fe is adding these; the HACKDAY:117 note I added already says the same | wait |
| 31 | JUDGE-QA:172 (§H) vs COST:34 | §H: "3 after resume, 1 reorder, 2 again after hours" = 6; COST:34 and `test_interview_precompute_dedupe.py:47`: "3 + 1 + 3" = 7, yet the journey logged 6 calls | each other | needs the author to say which is right (probably 2, since the test asserts "at most the top 3"); then fix COST:34 and the test docstring. Also §H says "31,411 / 8,308 tokens ... first run" next to a median headline; fine but easy to trip on | wait |
| 32 | redteam-3-followups: offline pages now show a friendly backend-unreachable line | RUN_SHEET:62 "Red banner cannot reach the backend", HACKDAY:121 wording list | possible wording drift | re-read both after merge | wait |

Phone nav: no judge-facing doc describes the phone header or nav, and `fix/a11y-pass` has nothing ahead of main, so there is nothing to change.

## C. Checked, no change needed or not fixed (low)

- Dates: no wrong weekday found anywhere (5 Sat, 6 Sun, 7 Mon, 8 Tue, 9 Wed). No "7 Dec" is used for work done on 6 Dec. RUN_SHEET:8 says the USB kit is rebuilt after the 7 Dec freeze although a kit was already built and timed on 5 Dec; that is a plan to rebuild, not a conflict.
- Judge question counts: JUDGE-QA W table has 25 rows (14 covered + 5 new + 6 thin = 25); CHEATSHEET has 12 numbers and README says "12 numbers". Consistent.
- Rs 13.9 / 13.89 / 13.58 / 13.96: consistent in README, RUN_SHEET, CHEATSHEET, PATH-TO-PRODUCTION, SCALE, JUDGE-QA §H, W5. COST-GPT Rs 1.39 to 1.55 matches its own table and JUDGE-QA's "Rs 1.4 to 1.6" rounding.
- Recall 0.40 / 0.80: consistent. The later 0.47 re-score is disclosed (CHEATSHEET:28, JUDGE-QA:242); OPENAI-PATH:15 shows 0.467 on GPT.
- TIMINGS-LIVE:33, :40 say "locked / unlocked fellowship" on a real-backend run (e73810b); DEMO-SCRIPT:49 says the real-backend locked row is an internship. Older run, not changed.
- README:57 "one live run" while TIMINGS-LIVE has two (4.3 s, and 4.8 s in the first run). Not changed.
- OFFLINE-DRILL:7 "204 files in this checkout" and :103 "213 files now" are history; the current count is 217 (HACKDAY:117 now says so).
- ARCHITECTURE:73 says `record` is the code default; HACKDAY:66 says `replay` is the `.env.example` default. Both can be true; left as is.
- `docs/v8/ISSUES-DAY.md` is referenced by HACKDAY and FIRST-LIVE-CALL but does not exist yet; it is created on the day.
