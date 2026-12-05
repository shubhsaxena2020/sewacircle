# Timed dry run, stage demo path, REAL backend and REAL model

**What this is.** `docs/v8/dryrun/live.mjs` (modelled on `dryrun.mjs`) drove the stage path of `DEMO-SCRIPT.md` against the real FastAPI backend (uvicorn, port 8099) and the real vite dev server (port 5299), no `?mock=1`. Main code at e73810b (worktree `docs/v8-live`). Headless Chromium 1440x900 on the GPU (`--use-angle=d3d11 --enable-gpu-rasterization --ignore-gpu-blocklist`). Backend and vite ran at BelowNormal priority and were stopped by PID afterwards. Backend state was a scratch directory (`SEWA_DATA_DIR`), reset with `POST /api/demo/reset` at the start of each run.

- **Live run:** `SEWA_LLM_MODE=live`, every model call went out for real through 9Router (`/api/health` reported model `cc/claude-sonnet-5-5`, `llm_mode: live`). Raw: `dryrun/timings-live.json`, screenshots `dryrun/shots-live/`.
- **Warm run:** `SEWA_LLM_MODE=record` straight after the live run, so every call was a cache hit (cache written by the live run plus the committed entries). Raw: `dryrun/timings-warm.json`.
- Each step is the time from the click or navigation until the expected element is on screen. The 8 team-up applicants are created through the API as untimed setup.
- Beats 0-6 are the DEMO-SCRIPT stage path. Steps tagged **W2** are the wave-2 features (voice profile, mock interview, schemes, team-up); **the demo script does not mention them**, so they are timed but kept in a separate subtotal.

**Page problems in both runs:** none beyond four expected HTTP 404s (no profile yet on first `/profile` load, no mandate yet on first `/agent` load). No page errors.

## Per-step table

Seconds, rounded to 0.1 s (exact ms in the JSON). AI steps are marked **(AI)**. "AI label shown" is the text read from the page, not typed by hand.

| # | Beat | Step | live s | warm s | AI label shown in the UI |
|---|---|---|---|---|---|
| 1 | 1 story | open `/` | 0.9 | 0.9 | |
| 2 | 1 story | Plan the crew | 0.5 | 0.5 | |
| 3 | 1 story | verdict visible (READY) | 0.5 | 1.4 | |
| 4 | 1 story | gap: NOT READY + recruit request (real backend) | 1.6 | 0.6 | |
| 5 | 1 story | drop a volunteer | 0.6 | 0.6 | |
| 6 | 1b console | open `/console` | 0.6 | 0.6 | |
| 7 | 1b console | **(AI)** Hindi sample, Extract roles, draft shown | **4.3** | 0.7 | live: "AI DRAFT" + "cc/claude-sonnet-5-5"; warm: same + "cached response" |
| 8 | 1b console | Build crew | 0.6 | 0.6 | |
| 9 | 1b console | **(AI)** Evidence tab, Draft contribution cards | **5.1** | 0.9 | "CONTRIBUTION CARD DRAFT" tag (no model name shown) |
| 10 | 1b console | host confirms first card | 0.2 | 0.2 | |
| 11 | 1b console | Ledger, Verify hash chain | 0.8 | 0.8 | |
| 12 | 2 pathway | `/profile`, fill age and interests | 0.7 | 0.7 | |
| 13 | 2 pathway | upload resume, facts (rule parser) | 0.3 | 0.3 | none (resume parse is rules-only unless `SEWA_PORTAL_LLM=1`; not set) |
| 14 | W2 voice | **(AI)** Hinglish "Read my words", 5 chips | 2.6 | 0.3 | "Read by the AI model, checked by simple rules. Every chip quotes your own words..." (`data-source=llm`) |
| 15 | W2 voice | Confirm chips | 0.1 | 0.1 | |
| 16 | 2 pathway | open `/pathway`: locked fellowship | 1.2 | 0.9 | |
| 17 | 2 pathway | join a drive | 0.2 | 0.1 | |
| 18 | 2 pathway | what-if chip | 0.4 | 0.4 | |
| 19 | W2 interview | **(AI)** Practise interview, questions shown | **7.2** | 0.4 | "Questions made from this posting · Questions polished by AI · You have no verified hours yet, so every question comes from the posting." |
| 20 | W2 interview | **(AI)** type answer, Score it, feedback (score 44) | **8.3** | 0.2 | "Tips from the AI coach, score from the rules" (model comment shown) |
| 21 | W2 interview | close panel | 0.1 | 0.1 | |
| 22 | 2 pathway | host confirms 14 h | 0.9 | 0.8 | |
| 23 | 2 pathway | fellowship unlocked | 1.3 | 1.1 | |
| 24 | W2 schemes | open `/schemes` | 0.4 | 0.4 | none (rules, no model) |
| 25 | W2 schemes | answer one question, re-check | 0.1 | 0.1 | |
| 26 | 3 scam shield | **(AI)** `/post` the scam self-test posting, held | 3.1 | 0.6 | POST answer: `scam_check: "rules + AI check"`, `held: true`, model `cc/claude-sonnet-5-5` (the POST itself took 2.4 s live, 0.15 s warm) |
| 27 | 3 scam shield | open `/trust`, read badge | 0.3 | 0.3 | "rules + AI check · cc/claude-sonnet-5-5 · AI 93%" on the new posting; the two seeded held postings say "rules-only check" |
| 28 | 4 passport | Issue my passport, QR | 1.1 | 0.8 | |
| 29 | 4 passport | open verify link, Valid | 0.3 | 0.3 | |
| 30 | W2 team-up | open `/applicants` | 0.5 | 0.3 | |
| 31 | W2 team-up | Form teams (8 applicants, size 4): 2 cards, 8 members | 0.3 | 0.3 | none (CP-SAT, no model) |
| 32 | W2 team-up | Confirm teams | 0.1 | 0.1 | |
| 33 | 5 agent | open `/agent`, consent, save mandate | 0.4 | 0.7 | |
| 34 | 5 agent | Research my field | 0.1 | 0.1 | "SOURCE: OFFLINE" |
| 35 | 5 agent | Run overnight, digest | 0.4 | 0.3 | none: the agent calls `tailor()` without `use_llm`, so tailoring is the rules path |
| 36 | 5 agent | held (fabricated) resume, red line | FAIL | FAIL | see Failures |
| 37 | 5 agent | applied resume: PASS + fact chip | 0.2 | 0.2 | "Truth gate: PASS" |
| 38 | 5 agent | withdraw one application | 0.2 | 0.2 | |

## Totals (machine time only, speaking time not included)

| | live | warm (cache) |
|---|---|---|
| All 38 steps (37 passed) | **46.3 s** | **17.7 s** |
| Stage path only (beats 1-5, no W2 rows) | **26.7 s** | **15.4 s** |
| W2 rows only (voice, interview, schemes, team-up) | 19.7 s | 2.2 s |
| Time spent on the model-call steps (rows tagged AI) | 30.5 s | 3.1 s |

The DEMO-SCRIPT budget is 5:00 of speaking for the stage path. The live machine time of 26.7 s sits on top of that if nobody talks over the waits; the warm figure of 15.4 s is what remains with no model wait (page loads, solver, rules).

## Steps over 5 s (flagged) and what to do

Three steps are over 5 s in this live run: rows 19, 20 and 9. Rows 7 (4.3 s) and 26 (3.1 s) are close and are included because the same plan covers them.

| Row | Step | live s | warm s | Cause (from the API log) | Plan |
|---|---|---|---|---|---|
| 20 | Mock interview, Score it | **8.3** | 0.2 | `POST /api/portal/interview/score` 7.5 s (model feedback) | Pre-run the exact answer in record mode (existing code), then paste the identical text on stage. Or cut the answer scoring from the stage path (W2 is not in the script). |
| 19 | Mock interview, open | **7.2** | 0.4 | `POST /api/portal/interview/questions` 6.5 s (model polish of the questions); the log shows **two** identical POSTs for one open (7.6 s for the second). Probably React StrictMode in the vite dev build, not verified | Pre-run in record mode (existing code). The cache key includes the posting and the person's record, so run it after the profile, voice chips and hours are in their final state. Or `SEWA_INTERVIEW_AI=off` (existing code), which gives rule questions with no wait, but the "polished by AI" label and the AI tip go away. |
| 9 | Evidence: Draft contribution cards | **5.1** | 0.9 | `POST /api/evidence/draft` 3.9 s plus UI | Pre-run the exact prepared host notes and attendance numbers in record mode (existing code; this is what DEMO-SCRIPT 1g already assumes). Notes I typed in this run were not in the committed cache, so a new note is always a live wait. |
| 7 | Extract roles, Hindi sample (4.3 s, under 5 s) | 4.3 | 0.7 | `POST /api/extract-roles` 3.7 s | The Hindi-sample extract is already in the committed cache (the live run changed that tracked file, the warm run hit it). Use `record` mode on stage and it is instant. |
| 26 | Post scam self-test (3.1 s, under 5 s) | 3.1 | 0.6 | `POST /api/portal/opportunities` 2.4 s (scam AI review) | The `ops/scam-ai-selftest.json` review is in the committed cache (a tracked `scam_review-*` entry was rewritten by the live run). Use `record` mode; or pre-post the scam example before going on stage and just open `/trust`. |

Not over 5 s but worth knowing: voice "Read my words" 2.6 s live (run 1: 2.6 s); the Story verdict/gap steps show `GET /api/eval` taking about 1.1 to 2.1 s in both live and warm runs (this is not a model call, and it is why the gap row is 1.6 s).

### What existing code already covers versus what needs new code (list only, nothing implemented)

**Doable today with existing code (procedure, env vars):**
- Run the whole stage path once in `SEWA_LLM_MODE=record` with the exact demo inputs before going on stage: prepared host notes and attendance values, the Hinglish text, the interview answer text, the scam self-test posting. Cache keys are the exact prompt text, so on stage type or paste the same inputs and keep the profile and record in the same state. (`record` falls back to a live call on a miss, so a changed input is only a wait, not a failure.)
- On stage use `record` mode (not `replay`; `replay` gives "rules-only check" on any new posting, see HACKDAY.md).
- Environment switches that already exist: `SEWA_INTERVIEW_AI=off`, `SEWA_VOICE_AI=off`, `SEWA_SCAM_AI=off` (each removes the wait and the AI label; not recommended for the scam shield beat).
- Cut rows 19-20 (interview) from the stage path: they are not in `DEMO-SCRIPT.md`.
- Pre-post the scam example and only open `/trust` on stage (the held list and the "rules + AI check" badge persist until `POST /api/demo/reset`).

**Would need code (not done here):**
1. A one-command pre-warm script that replays the exact demo inputs through the API so nobody does it by hand and forgets one. (Built since: `ops\prewarm.ps1`, see `docs/HACKDAY.md`.)
2. A visible "AI is reading..." progress cue on the interview open and score steps (they sit silent for 6 to 8 s).
3. De-duplicating the two interview-question POSTs per open (if the StrictMode guess is right it only happens in the dev build, so building and serving the production bundle may remove it without code).
4. A "paste the demo answer" button on the interview panel so the pre-warmed answer is typed exactly.
5. A way to show the fabrication-contrast hold on the real backend (see Failures), e.g. a seeded profile that triggers a held line.

## Failures

| Row | Result | Why |
|---|---|---|
| 36 Beat 5c "held (fabricated) resume" | FAIL in both runs (6 ms, immediate) | On the real backend with this profile the overnight digest has no truth-gate-held item. The agent's tailoring is the rules path, which never fabricates, so there is no red line to open. `DEMO-SCRIPT.md` says "OFFLINE in mock; real agent OFFLINE with rules path", but the click cannot be shown on the real backend as the script is written. Use `?mock=1` for 5c or the backup slide with the fabrication numbers. This is a product/script finding, not a timing one. |

An earlier first live run (same script, cache not warmed) stopped being usable at the scam post because of a wrong form selector in my script (fixed in the committed `live.mjs`); its other AI steps were 4.8 s (extract), 5.1 s (draft), 2.6 s (voice), 6.7 s (interview open), 6.7 s (interview score). That gives n=2 for those five steps, and they agree within about 1.5 s of the table above.

## Honest caveats

- One machine, one network, one 9Router route to one model. Model latency varies with load and the time of day; the n=2 spread above was up to 1.5 s on a single step.
- n=2 live runs (one of them without the scam post) and one warm run. Differences under about 0.3 s are noise; the warm run is a single sample.
- vite dev server and an unminified React dev build, headless Chromium. A production build and a visible window may differ a little.
- Machine time only. Speaking time, finding the button, and any recovery from a hiccup are not included. Several steps include scripted typing and fills that a person would do slower or faster.
- "Warm" means a cache hit after a live run on this machine, in this order. The committed cache holds the Hindi-sample extract and the scam self-test review; the evidence draft, voice read and interview calls for the inputs used here are not committed (the cache directory is gitignored apart from older tracked entries), so a fresh clone will wait live for those on the first pass until pre-warmed. (Superseded 5 Dec: the committed cache now holds every prepared stage input, `docs/HACKDAY.md` "Offline stage".)
- The live run re-called the model for two inputs whose committed cache entries exist (Hindi-sample extract, scam self-test). The answers were not byte-identical to the committed recording (git showed both files modified), so what appears on stage from the cache can differ in wording from a fresh live answer. I restored both tracked files and deleted the new ignored cache files; `git status` is clean for `backend/data`.
- Wave-2 steps (voice, interview, schemes, team-up) are timed because the stage path may include them, but the demo script does not currently mention them. The resume parse and agent tailoring have no model call on the default code paths, so the demo script's "LLM parse is LIVE" and "LLM tailoring is LIVE" lines do not match what runs by default.
- All data is synthetic. The 8 team-up applicants and the Hinglish and interview text were written for this run.

---

## 2026-12-05 update: before/after of the three slow AI steps (branch `perf/stage-latency`)

**Mode: LIVE.** Real model through 9Router (`/api/health`: model `cc/claude-sonnet-5-5`, `llm_mode: live`), real backend and vite dev server, no `?mock=1`, headless Chromium 1440x900 on the GPU. Script: `docs/v8/dryrun/latency3.mjs` (starts a fresh backend and vite for every run, so server-side precomputed answers cannot carry over). Raw: `dryrun/timings-latency-before.json` (code at main 090c305) and `dryrun/timings-latency-after.json` (this branch). n=2 runs each. Seconds, from the click until the element is on screen; the old table above is from an earlier session and is left untouched.

Two times per step: **first useful content** (something the user can read and act on) and **AI part filled** (the model's answer is on screen). The "before" code has no two-phase UI, so both are the same moment.

| Step | before: first useful / AI filled (run 1, run 2) | after: first useful (run 1, run 2) | after: AI filled (run 1, run 2) |
|---|---|---|---|
| Evidence, Draft contribution cards | 8.3 / 8.3 s, 5.1 / 5.1 s | 0.17 s, 0.23 s (rules preview, not saved) | 4.6 s, 5.6 s |
| Interview open, 1st card, clicked 0.2 s after the cards appeared | 9.7 s, 8.2 s | 8.6 s, 7.6 s (no gain) | same |
| Interview open, 2nd card, clicked 15.0 s after the cards appeared | 7.2 s, 6.6 s | 0.32 s, 0.46 s | same |
| Interview open, 3rd card, clicked 38 to 45 s after the cards appeared | 8.1 s, 7.1 s | 0.40 s, 0.31 s | same |
| Interview score | 7.6 / 7.4 s, 7.6 / 7.1 s | 0.47 s, 1.02 s (rules score and rubric) | 7.3 s, 8.8 s |

Server-side API times from the same runs: `interview/questions` before 6.3 to 9.1 s; after 0.01 to 0.07 s when precomputed (the 1st-card open took 7.1 to 8.0 s). `interview/score` before 7.0 to 7.3 s; after phase 1 5 to 6 ms, then `score/ai` 6.9 to 7.8 s. `evidence/draft/preview` 11 and 48 ms; `evidence/draft` 4.3 to 5.3 s (after) vs 4.6 to 7.9 s (before).

What this shows, and does not show:
- Interview open is instant only when the user opens a card some seconds after the pathway page loaded. The precompute needs one model call (about 6.5 to 8 s) and runs after `/api/portal/match` returns. Opened immediately, the open waits for that same call, so it is no faster (measured: no gain). In the stage flow there is a profile, voice and what-if step between the pathway load and the interview, which is the case the 15 s and 38 to 45 s rows represent; this is a property of the scripted gap, not a guarantee.
- The interview score and the evidence draft are not faster to complete: the AI part still takes the same model time. What changed is that readable content (rules score, rubric and tips; rules-read preview cards) appears first and the UI says plainly that the AI part is coming.
- Labels after the change (read from the page): interview questions `ai_source = live`, coach comment `ai_source = live`, evidence cards "CONTRIBUTION CARD DRAFT". The preview cards are tagged "Rules preview", are not stored, and have no confirm button.
- n=2 per variant; the model's own time varies by 1 to 3 s between runs (before open: 6.6 to 9.7 s). One machine, one network, dev build. The CPU was not below 55% for every run, so absolute numbers may be a little inflated.

### Follow-up: interview warm-up starts at the resume upload (branch `fix/wave5-followups`)

**Mode: LIVE**, same setup as above (model `cc/claude-sonnet-5-5` through 9Router, real backend and vite, headless Chromium), `docs/v8/dryrun/latency3.mjs` with `SETUP=resume` (the profile is saved by `POST /api/portal/profile/resume` right before `/pathway` opens, which now starts the precompute). Raw: `dryrun/timings-latency-warmup.json`. n=2.

| Interview open | before this change (table above, run 1, run 2) | with warm-up at resume upload (run 1, run 2) |
|---|---|---|
| 1st card, clicked 0.15 s after the cards appeared (1.09 s and 1.08 s after the upload) | 8.6 s, 7.6 s | 6.6 s, 7.1 s |
| 2nd card, clicked 15 s after the cards appeared | 0.32 s, 0.46 s | 0.27 s, 0.29 s |
| 3rd card, clicked 37 s after the cards appeared | 0.40 s, 0.31 s | 0.29 s, 0.31 s |

Reading it honestly: opening a card **immediately** (about 1 s after the upload) is still a 6.6 to 7.1 s wait, only about 1 to 1.5 s shorter, because the warm-up has had only about 1 s head start on a single model call of about 6.5 to 8 s. The earlier "before" column was a different setup (profile saved by PUT, precompute started by `/match`), so the 1 to 1.5 s difference is within the 1 to 3 s run-to-run spread of the model and is not a proven gain. What the change does buy is a head start that grows with the time between the resume upload and the first open: in the stage order (pathway, profile, voice, what-if, host hours) that gap is expected to exceed 8 s (not measured). Not measured here: the whole stage flow end to end on the live model. After beat 2d (hours confirmed) the question text changes, so the first open of a card asks the model again.

### 5 Dec 2026 (later): interview open staged like the score (branch `feat/interview-fast`)

**Mode: LIVE / record, real gateway model `cc/claude-sonnet-5-5`**, real backend (port 8153) and vite, one machine, BelowNormal, CPU well under 55%. The rows above (19: open 7.2 s, 20: score 8.3 s) stay as the 5 Dec morning history.

What was slow: the open waited for one model call (`interview_questions`, ~6.5 s) that rewords the rules questions; the score waited for `interview_feedback` (~7.5 s). Since 5 Dec the score is already two-phase (`defer_ai`); the open now is too: `POST /interview/questions` with `defer_ai` returns the rules questions (or the precomputed polished set) at once and `POST /interview/questions/ai` returns the polished set.

**API level** (`measure.py` equivalent, n=4 each, medians, server-measured per request; "miss" = a unique verified-record role so neither the in-memory precompute nor the record/replay cache has it; "hit" = same request again, served from the saved cache):

| Step | before (single request) | after: first useful content | after: AI part filled |
|---|---|---|---|
| Open, cache miss | 6.43 s (6.13 to 6.59) | **0.015 s** (0.01 to 0.04) | 7.08 s (6.56 to 8.75) |
| Open, cache hit (saved) | 0.009 s | 0.008 s | 0.019 s (second request, same set) |
| Score, cache miss | 7.37 s (7.10 to 7.55; old non-deferred call) | **0.008 s** (rules score and rubric) | 7.45 s (6.23 to 8.09) |
| Score, cache hit | 0.010 s | not separately measured | 0.020 s |
| Open, precomputed in memory (stage order) | 0.01 to 0.07 s (earlier rows above) | same, one request, polished set at once | not needed |

**In the browser** (the 3 valid live journeys below, `docs/v8/dryrun/live.mjs`, step "Practise interview -> questions shown" and "type an answer -> Score it -> feedback"): questions on screen in **0.46, 0.53, 0.60 s** (median 0.53 s; previous live rows 7.2 s) with the line "AI is polishing these questions... For now they are made by fixed rules."; the rules score and rubric after "Score it" in **0.31, 0.32, 0.35 s** (median 0.32 s; previous 8.3 s). Those two steps start right after the pathway page, so the open is a cache miss there.

Honest reading:
- Under 3 s is true for **the first useful content** (readable questions, rules score). The **AI-polished questions and the AI coach tips still take the model's 6 to 9 s**; nothing here makes the model faster. The screen says so while it waits, and shows "Questions polished by AI" only after the AI answer is what is displayed.
- If the stage order gives the precompute time to finish (pathway, profile, voice, what-if, hours), the open is one fast request with the polished set, as before.
- A failed or refused polish keeps the rules questions and the existing "Questions made by fixed rules" label.

e2e: `frontend/scripts/e2e-interview-staged.mjs` (4 steps, PASSED; rules questions on screen about 1.2 to 1.7 s after navigation while the real phase-2 request is held 1.5 s by the test, label flips to the AI label and the text is swapped, Hindi pending label, a failed phase 2 keeps the rules label).
