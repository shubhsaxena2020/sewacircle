# HACKDAY runbook - AI Kaushal, IIIT Lucknow

Build window: **11:00 Tue 8 Dec -> 11:00 Wed 9 Dec 2026**. Team of two: **Shubh** (lead: AI, code, merge, drives the demo) and **Sugandhi** (pitch, QA, judge questions). Plan below: "24 hours for two".
Key times (source: the schedule on https://www.inmobi.com/ai-kaushal, read 5 Dec 2026): **submissions close 11:00 AM Wed 9 Dec**; **final demos and prize ceremony 4:00-7:00 PM Wed 9 Dec** ("The final demo stage is reserved for the most innovative MVPs ... you'll pitch live"). Reporting 8:00 AM Tue 8 Dec, registration closes 9:00 AM (shortlist email, 1 Dec). **Submission requirements** (the site's "Submission" tab, read 5 Dec): a **3-5 minute video recording** and **slides/docs with the solution overview and technical details**; "format of the submission will be shared on the day". So the video is required: cut the final version by the night of Tue 8 Dec. **Judged on six criteria** (the site's "Evaluation Criteria" tab): working solution and completeness; technical execution and architecture (incl. how effectively AI is applied); innovation and differentiation; impact and outcome against the use case (show or reasonably estimate the gain); scalability and path to production (integration, cost, regulatory fit); responsible AI as built, not only as described. Credits: OpenAI credits (confirmed in the organisers' 1 Dec email; models and limits shared 1 day before). The site's Logistics tab says the same ("Credits for OpenAI will be provided"); a block elsewhere on the page mentions Claude credits, so follow what is handed out. The app can also run on Claude.
Ports: backend **8010**, site **5173** (Docker often holds 8000). All data is synthetic. Organiser OpenAI model names and limits arrive one day before; **prepared-code rules are unconfirmed (ADR-001), so follow whatever the organisers say on the day.**

## First 30 minutes
| Min | Who | Do |
|---|---|---|
| 0-5 | both | `git clone <repo> && cd sewacircle && git checkout main` (needs Python 3.13 x64, Node 20.19+ or 22.12+, git; clean laptop? run the pre-check in `docs/v8/INSTALL-CHECKLIST.md` first) |
| 5-15 | both | Windows: `powershell -ExecutionPolicy Bypass -File ops\setup.ps1` - bash: `bash ops/setup.sh`. Add `-DryRun` / `--dry-run` first to see the plan. Creates `.venv`, installs backend + frontend deps, copies `.env.example` to `.env` |
| 15-20 | Shubh | Put the organiser OpenAI details in `.env` (see below). Share the key over a private channel, never in git or chat history |
| 20-25 | both | `ops\start.ps1` (or `bash ops/start.sh`) -> open http://localhost:5173. Stage laptop: `ops\start.ps1 -Stage` instead (next section) |
| 25-30 | both | Smoke test (below). Shubh: stage laptop. Sugandhi: second laptop, `replay` mode, the backup and the QA machine |

**Smoke test:** `curl.exe http://127.0.0.1:8010/api/health` shows `"ok": true` plus the model and mode; the site loads and the drive list is not empty (a red banner means the site cannot reach the backend); in `backend/`, `..\.venv\Scripts\python -m pytest -q` is green (1559 passed, 1 skipped on `main` at d1b7db2, 6 Dec, about 60 s; the exact count grows as tests are added; no network). No backend? Open `http://localhost:5173/?mock=1`.

## Who owns what (two people)
The modules planned for the day (apply loop, Hinglish profile reader, per-youth record, guardian consent gate, OpenAI switch) are already on `main` with tests. The build day is therefore about the organiser model, fixes on the stage path, rehearsal and submission, not new modules. **Freeze:** Mon 7 Dec 18:00 feature freeze (fixes only). Tue 8 Dec 19:00: only fixes for a red stage step. Wed 9 Dec 03:00: `main` frozen. Every fix comes with a test.

| Area | Owner | Backup |
|---|---|---|
| Organiser model in `.env`, live check, `ops\start.ps1 -Stage`, prewarm, cache | Shubh | Sugandhi switches to `replay` (section "Offline stage") |
| All code changes and merges to `main` (only Shubh edits `schemas.py`, `taxonomy.py`, `llm/client.py`; CONTEXT.md rule 4). Full backend tests before every merge | Shubh | nobody merges while Shubh sleeps |
| QA: runs `docs/v8/DEMO-SCRIPT.md` beat by beat on the second laptop, writes every problem in `docs/v8/ISSUES-DAY.md` (time, beat, what happened, screenshot) | Sugandhi | Shubh |
| Projector check (1366 and 1024 wide), Hindi toggle on every stage page | Sugandhi | Shubh |
| Spoken pitch (`docs/pitch/script-3min.md`, `script-90s.md`) and slides | Sugandhi | Shubh gives the 90-second version |
| Drives the demo on stage (clicks and says the beat lines) | Shubh | Sugandhi, from the run sheet, in `replay` |
| Timekeeping on stage: calls the cuts in DEMO-SCRIPT "Cut list" | Sugandhi | |
| Video (required, 3-5 min) and the submission upload | Shubh uploads | Sugandhi checks each upload opens |

## 24 hours for two (Tue 8 Dec 11:00 -> Wed 9 Dec 11:00)
Rules for the night: one person always awake; only the awake Shubh merges; when Sugandhi is the one awake she does not change code, she logs and, if the stage path breaks, prepares the `replay` fallback. Wake the other person only if the stage path is red.

| Time (IST) | Shubh | Sugandhi | Gate |
|---|---|---|---|
| Tue 08:00-11:00 | Report 8:00, registration by 9:00. Both laptops charged, repo cloned on both | Same; prints the run sheet | |
| 11:00-11:30 | `git pull` + `ops\setup.ps1` on the stage laptop (no fresh clone at the venue; if `git pull` fails, the USB kit) | Same on the second laptop | Smoke test green on both |
| 11:30-12:30 | Organiser model into `.env`; one live extraction in `record`; `ops\start.ps1 -Stage` | `replay` run of the whole DEMO-SCRIPT on her laptop; starts `ISSUES-DAY.md` | |
| 12:30-15:00 | Fixes what the organiser model breaks (`_request_body` in `llm/client.py`, model names); `ops\prewarm.ps1` with the organiser model, commit the new cache files | Projector widths 1366 and 1024, Hindi pass, model-unreachable variant (wrong key) on her laptop | |
| 15:00 | | | **Gate 1:** stage path green live on the stage laptop, offline `replay` green on the second |
| 15:00-19:00 | Fixes from `ISSUES-DAY.md`, stage path first, each with a test and the full backend tests | Pitch twice with a timer; reads `docs/v8/JUDGE-QA.md` sections she answers (below) | After 19:00 only fixes for a red stage step |
| 19:00-20:00 | Dinner. Full timed rehearsal: Sugandhi pitches, Shubh drives | Same | **Gate 2:** under 5 min, no broken step |
| 20:00-23:00 | Final video cut (required, 3-5 min); README and submission text | Re-runs the stage path on the merged `main` (`git pull`; no fresh clone at the venue), offline and model-unreachable | |
| 23:00-03:00 | Awake: last fixes only, each merged with the full tests; then freezes `main` | **Sleeps** | `main` frozen by 03:00 |
| 03:00-07:00 | **Sleeps** | Awake: one more read-only run of the stage path on frozen `main`; logs, does not fix; drafts the portal submission fields | |
| 07:00-09:00 | `git pull` of frozen `main` on the stage laptop (no fresh clone at the venue; else the USB kit; kit freshness: see "Run-day detail" below), `-Stage`, one full rehearsal | Watches the clock, notes cuts | **Gate 3:** green `-Stage` and one clean rehearsal |
| 09:00-10:30 | Uploads repo link, slides/docs and the 3-5 min video | Opens each upload from her own device and confirms | Submitted by 10:30, 30 min before the 11:00 close |
| 11:00-15:00 | Build frozen. Panel: drives the demo | Opens with the pitch, takes her judge questions | |
| 16:00-19:00 | Final stage (if selected): same split | Same | |

Scope if behind: cut in the DEMO-SCRIPT "Cut list" order; never cut tests, the honesty lines or the offline fallback.

## Who answers which judge question (`docs/v8/JUDGE-QA.md`)
| Sections | First answer | Why |
|---|---|---|
| A scam shield, B match/resumes/fabrication, G when the AI is wrong, H cost, I scale, J offline, F privacy and minors (technical part) | Shubh | needs the code and the eval files |
| C design and responsibility, D known limits (say them before we are asked), K why not Naukri/Internshala/MY Bharat, L data ownership, M bias and fairness, O government integration and sustainability, P accessibility and Hindi | Sugandhi | product and policy answers, all written in JUDGE-QA |
| Anything with a number not in JUDGE-QA | either: "not measured", never a guess | |
The one not answering watches the time and hands over the laptop or the next slide.

## Switching LLM providers (env only, no code change)
Edit `.env`, then restart `ops\start.ps1`. Full variable list: `.env.example`.
| Goal | Set |
|---|---|
| Offline demo, no key (cached answers for the sample briefs) | `SEWA_LLM_MODE=replay` (the default in `.env.example` and `ops\start.ps1`, so a fresh clone runs offline). **On stage set `SEWA_LLM_MODE=record`** in `.env`, see "Live vs saved AI answers" below |
| **OpenAI** | `LLM_PROVIDER=openai`, `OPENAI_API_KEY=...`, `OPENAI_MODEL=<name from organisers>`, `SEWA_LLM_MODE=record` (cache then live) or `live`; optional `OPENAI_BASE_URL` (Azure/proxy; default `https://api.openai.com/v1`), `OPENAI_FALLBACK_MODELS=a,b` |
| **Claude key** (if that is what is handed out) | the same OpenAI switch: `LLM_PROVIDER=openai`, `OPENAI_API_KEY=<sk-ant-...>`, `OPENAI_BASE_URL=https://api.anthropic.com/v1`, `OPENAI_MODEL=claude-sonnet-5-5` (Anthropic's OpenAI-compatible endpoint; not the gateway variables, which send `temperature: 0`) |
| Back to the gateway | clear `LLM_PROVIDER`; uses `SEWA_LLM_BASE_URL`, `SEWA_LLM_API_KEY`, `SEWA_LLM_MODEL` |
**First call on the day: follow `docs/v8/FIRST-LIVE-CALL.md` (5 min, both key types, expected output per step).** Check: `/api/health` reports the active `model` and `llm_mode`. A missing key or model fails fast with a clear error before any network call. The OpenAI request sends `max_completion_tokens` (no `temperature`) so current models accept it; if an organiser model rejects something, adjust `_request_body` in `llm/client.py`. Phone/email/ID numbers are masked before every call (both providers); person names are masked on the organiser-side brief and host-notes path only, not on the youth-side calls (`docs/v8/JUDGE-QA.md` section F). No real OpenAI key was used before the event. The OpenAI path did run on a GPT model (`cx/gpt-5.6-luna`) through an OpenAI-compatible gateway on 6 Dec (`docs/v8/OPENAI-PATH.md`), but the organisers' key and model are untested: run one real extraction first thing, with `SEWA_LLM_MODE=record`, and watch the first error text.

## Stage mode: one command (`ops\start.ps1 -Stage`, PowerShell only)
Run it on the stage laptop once the model is in `.env` (or the shell). It does, in this order:
1. Forces `SEWA_LLM_MODE=record` and `SEWA_PORTAL_LLM=1` **for this run only** (`.env` is not edited; if `.env` or the shell says otherwise it prints that, and a `SEWA_SCAM_AI=off` is reported but not overridden). Implies `-Lan` (Wi-Fi IPv4, `PUBLIC_BASE_URL`, vite on all interfaces). Refuses to start if the backend port or 5173 is already taken (use `-ApiPort`; vite runs with `--strictPort`, so the QR address cannot silently drift).
2. Waits for `/api/health`, then runs the **scam-AI self-test** (pass = `rules + AI check`, held, an `ai_review` with model and reason), then `ops\prewarm.ps1 -LiveProbe`, then `POST /api/demo/reset` **last**. Reason for this order: reset clears only state (cards, postings, profiles, passports), not `backend/data/llm_cache`, so the prewarm stays useful, and you start the phone/QR test from a clean state. `-LiveProbe` sends one input that can never be cached, so a green row proves the model answers now. A fresh clone already holds saved answers for the demo inputs, including the scam self-test posting, so the self-test line may say `source=saved`: it still passes but proves nothing about the model; only the live probe does.
3. Prints a green/red checklist: health + model + mode (replay or no model is red), site and LAN URL, each prewarm item with its seconds, self-test, reset. Chrome's graphics acceleration cannot be read by a script, so it is printed as **MANUAL**: Chrome Settings > System > "Use graphics acceleration when available" ON, relaunch, `chrome://gpu` must say "Hardware accelerated" for WebGL.
4. Any red check: it stops both servers and exits 1 (fix, run again). All green: it keeps serving; Ctrl+C stops both.
`-Stage -DryRun` prints the plan, the LAN address and whether a model is configured, and starts nothing. `bash ops/start.sh --stage` only prints that stage mode is PowerShell-only.

## Phone verification on stage
A judge scans the passport QR (Profile page -> "Issue my passport") with their own phone and sees "Valid". The QR must point at an address the phone can reach, not `localhost`.
1. Put the phone and the laptop on the **same Wi-Fi or hotspot**.
2. On the laptop run `powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Lan`. It finds the laptop's Wi-Fi IPv4 (it skips WSL, Hyper-V, VirtualBox and other virtual adapters), prints `Phone URL: http://<ip>:5173`, sets `PUBLIC_BASE_URL` to it and makes vite listen on all interfaces. Open the site on the laptop at that same URL, so the QR and the verify link match.
3. **Allow the Windows Firewall prompt** the first time (node.exe, and python.exe if asked), on Private networks. If you missed it: Windows Security -> Firewall -> Allow an app -> node.exe -> Private.
4. If the venue Wi-Fi isolates clients (the phone cannot reach the laptop even on the same network, common on guest Wi-Fi): turn on the **phone's hotspot**, join the laptop to it, then run `ops\start.ps1 -Lan` again so it picks up the new IP.
   `ops\start.ps1 -Stage` prints a MANUAL row "Phone reaches the QR URL" with the address; it is never counted green or red, because only a real phone can test it. Run `-Stage` once interactively so the firewall prompt is answered (Private and Public); a script never changes a firewall rule.
5. **30-second test before going on stage:** on the laptop issue a passport, then on the phone open the printed `Phone URL` (the site should load), scan the QR, and check the page says "Valid". If the QR scan fails, type the verify link shown under the QR into the phone browser. If the phone cannot load the site at all, go to step 4. **Fallback if the phone still cannot reach the laptop on the day:** verify from the laptop's own browser by opening the verify link shown under the QR (`/passport/SP-XXXXXXXXXX`); it shows the same "Valid" page, and a tampered link shows "Not valid".
The QR carries only the passport id (`/passport/SP-XXXXXXXXXX`); the page fetches the passport from the laptop and re-checks its signature there, so the laptop must stay up and the demo must not be reset between issuing and scanning (reset clears issued passports). Without `-Lan` nothing changes: `PUBLIC_BASE_URL` stays unset and the QR uses the page's own address.

## Scam shield: confirm the AI layer is live before going on stage
The scam shield has two layers. The **rules** always run. The **AI review** (an LLM second opinion on every new posting) runs only when a model answers.
On blind set 3, the hybrid scored P 0.938 / R 1.0, but **rules alone had recall 0.40**. So quote the hybrid number only if the AI layer is live on stage (caveats in `backend/eval/scam/BLIND3_RESULT.md`).

1. A model must be reachable. Use `SEWA_LLM_MODE=record` (or `live`) in `.env` with OpenAI (`LLM_PROVIDER=openai` + key + model) or the gateway. **`replay` gives a rules-only check for every new posting**, because a new posting is never in the cache. Do not set `SEWA_SCAM_AI=off`.
2. `curl.exe http://127.0.0.1:8010/api/health`. Note `model` and `llm_mode`, which tell you which provider is live.
3. Post the self-test posting. It is a synthetic scam the rules do NOT catch:
   `curl.exe -s --max-time 40 -X POST -H "X-Demo-Role: organiser" -H "Content-Type: application/json" --data-binary "@ops\scam-ai-selftest.json" http://127.0.0.1:8010/api/portal/opportunities`
   Pass: `"scam_check": "rules + AI check"`, `"held": true`, and an `ai_review` with a `model` and a `reason`.
   Fail: `"rules-only check"` means no model answered. Fix the key, mode or network, or say "rules-only" on stage and quote the rules-only row.
4. Open **Reports** (nav label `navReports`, shown for roles with `read_reports`). The held posting shows "rules + AI check · <model> · AI NN%". If the fallback happened, the badge says "rules-only check".
5. Clear the self-test with the **reset rule** (section "Run-day detail" below). Reset also clears issued passports, so do it **before** the phone QR test. `-Stage` already resets at the end of its checks.

## Live vs saved AI answers
Every AI label follows where the answer came from (`meta["cached"]` in `llm/client.py`), not the env mode. If a judge asks "is this live?", the screen answers for you. Each API response also carries `ai_source` (`live`, `saved` or `rules`) plus the model name.

| Situation | What the judge sees |
|---|---|
| **Default on stage: `SEWA_LLM_MODE=record`, network up.** A new input is a live model call. A repeated input is answered from the cache. | New input: "Read by the AI model, checked by simple rules". Repeated input: "AI model answer (saved earlier), checked by simple rules", plus a small "saved" tag; if this same server made that answer live earlier in the run (for example `-Stage` prewarm or the story page opening), the extract badge reads "AI model answer (made a moment ago, reused)" instead. Both are cache hits; neither is ever called "live". Scam badge: "rules + AI check · model · AI NN%", plus "saved AI answer" when it was replayed. |
| **Internet down: `SEWA_LLM_MODE=replay`.** Only inputs already in `backend/data/llm_cache` get a model answer. | Every AI label reads "saved earlier". An input that is not in the cache falls back to rules: "Read by simple rules, no AI model" (scam badge "rules-only check"). Say "this is a saved answer", never "live". |
| **Rules only** (no model, minor without consent, AI switched off) | Unchanged: "Read by simple rules, no AI model", `ai_source: "rules"`. |

Use `replay` only if the internet is down. To rehearse a truly live path, type a sentence that is not in the cache and check the note has no "saved" tag.

## Offline stage (venue internet down)
Measured in the drill of 5 Dec 2026 (`docs/v8/OFFLINE-DRILL.md`: real backend, dead model address, browser blocked from everything but localhost). The site itself needs no internet: fonts, the 3D model and images are served by the laptop, and with all outside requests blocked the page made none. 37 steps of the stage path ran with no broken step, the slowest 8 s.
- **Works with no internet and no model:** story page, plan the crew, READY / NOT READY and the recruit request, drop a volunteer, hash-chain verify, resume upload (rules parser), Pathway, what-if, host confirm and unlock, Seva Passport and its verify page (the laptop's own browser; a phone needs the same Wi-Fi as the laptop, not the internet), the agent digest with the Truth gate.
- **Saved answers (shown as "saved earlier"), from a fresh clone, no warm-up needed:** the committed cache `backend/data/llm_cache` (217 files on `main`, counted 6 Dec; 213 when the drill was written) now holds a model answer, made with `cc/claude-sonnet-5-5`, for every prepared stage input (cache keys include the model name, so these serve only that model: on a GPT or other organiser key every one is a miss until `ops\prewarm.ps1` is run against that model, see `docs/v8/FIRST-LIVE-CALL.md` step 3): the Hindi sample role extraction, the evidence draft for the prepared host notes, the Hinglish voice words, the resume refinement, the interview questions (before the host confirms 14 h, and after, for the host form's drive select and for the joined drive), the interview feedback for the demo answer, and the scam self-test posting. Verified 5 Dec 2026 in a fresh `git clone` with the dead model address and the browser blocked from everything but localhost (`docs/v8/OFFLINE-DRILL.md`, "Warm cache"). `backend/tests/test_warm_cache.py` fails if a prompt or model change breaks this. Still belt and braces: if you changed the model id, a prompt or `ops/demo-inputs.json`, or the stage laptop has another cache, run `ops\prewarm.ps1` once while the internet works and commit or keep the new files. The prepared host notes name all four stage-crew volunteers ("Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5."): the saved AI draft attributes the hours, and the rules flag Kabir Z.'s 8 h against 5 recorded. Notes that name nobody get 0 hours for everyone and no flag; on stage click **Use sample notes** in the Evidence step (it fills the prepared text exactly; a typo would miss the saved answer).
- **Falls back to rules, says so:** a new brief gives a short box headed "AI offline": "AI is offline right now. Use a sample brief (saved answers) or enter roles manually." (Hindi: "AI अभी ऑफ़लाइन है। नमूना विवरण (सहेजे गए उत्तर) लें या भूमिकाएँ खुद लिखें।"; the raw error, URL included, sits in a closed "Technical details" line and in the server log); new host notes are drafted by the fixed-rules parser and the page says "The AI did not answer this time, so these are rule-based results."; if the model is reachable but returns no usable roles for a new brief, the box is headed "No AI roles" and says "AI couldn't produce roles for this brief. Use a sample brief or enter roles manually." (never "offline"); voice and interview read "Read by simple rules, no AI model" / "Questions made by fixed rules"; a new posting reads "rules-only check". An obvious fee scam is still held; a subtle one is not.
- **How to switch:** `ops\start.ps1 -Stage` goes RED on "live model probe" when no model answers (it forces `record` and needs one) and now prints this advice. Set `SEWA_LLM_MODE=replay` in `.env` and run `ops\start.ps1 -Lan` instead (Wi-Fi/hotspot still joined; with no network joined at all `-Lan` exits 1, so run plain `ops\start.ps1`, a laptop-only demo with no phone scan: verify the passport on the laptop). In `replay` a missing answer falls back in under half a second; in `record` with a dead model every fallback waits 2.5 to 3 s first, so switch rather than wait it out.
- **What to say:** "The venue internet is down, so this runs on saved answers. This one was saved earlier; it is not live." Never say "live". Quote the rules-only scam recall (0.40 on set 3, 0.80 on set 4), not the hybrid number.
- **Wording the judges will see:** "AI model answer (saved earlier)" with a small "saved" tag (in record mode the extract badge may instead read "made a moment ago, reused", see `docs/v8/AI-SOURCE-LABEL.md`; in replay it is always "saved earlier"); "Read by simple rules, no AI model"; "Questions made by fixed rules"; scam badge "rules-only check" or "rules + AI check . model . saved AI answer"; the failure box "AI is offline right now. Use a sample brief (saved answers) or enter roles manually." (no URL and no WinError in view; the API sends `code` `model_unreachable` or `replay_cache_miss`, checked by `frontend/scripts/e2e-friendly-offline.mjs`).
- **Limits:** a model that answers slowly (not down) still gets 120 s to read its answer, only the connect is bounded (5 s, `SEWA_LLM_CONNECT_TIMEOUT`). The committed warm cache replayed offline was tested (see above); a real phone scan was not.

## Pre-stage step: warm the AI answers (`ops\prewarm.ps1`)
In `record` mode a new input is a live model call (measured 2.6 to 8.3 s in `docs/v8/TIMINGS-LIVE.md`) and a repeated input is a cache hit (0.2 to 0.9 s). The cache key is the exact prompt text, so warm the exact demo inputs once, then type or paste the same text on stage.
1. Start the stack as for the demo (`ops\start.ps1`, `SEWA_LLM_MODE=record` in `.env`, model reachable), or use `ops\start.ps1 -Stage`, which runs this step itself. The script starts nothing; it only calls the running API. Optional: `-LiveProbe` (one uncached call, proves the model answers now) and `-JsonOut file`.
2. `powershell -ExecutionPolicy Bypass -File ops\prewarm.ps1` (add `-Api http://127.0.0.1:<port>` if the backend is not on `SEWA_API_PORT`/8010). It sends, through the real API: the Hindi-sample role extraction, the crew build, the evidence draft with the prepared host notes and attendance (5 h each), the stage profile with the sample resume, the Hinglish voice words, the interview questions and the score for the demo answer, and the scam self-test posting (`ops/scam-ai-selftest.json`).
3. Read the output. Each line shows seconds and `ai_source` (`live` the first time, `saved` on a repeat). A line marked `NO AI ANSWER` fell back to rules, so it is not warmed: fix the key, mode or network and run it again. The evidence draft API has no live/saved flag, so that line also reports whether a new cache file appeared. Run it twice: the second pass should show every AI row `saved` and fast.
4. The script leaves cards, a held scam posting and a `prewarm-youth` profile in the backend. Clear them with the **reset rule** (section "Run-day detail" below) before going on stage, and before issuing the passport that the phone will scan. On a plain run `prewarm.ps1 -Reset` calls the same `POST /api/demo/reset`.
All inputs live in `ops/demo-inputs.json`; the demo script and this script use the same text. The interview questions depend on the opportunity and on the person's verified record, so the script warms them for a person with no verified hours (before "Confirm hours"); `interview.opportunity_id` is the first unlocked card of the stage profile in `demo-inputs.json` (age 19, Education + Health, Saturday morning, the sample resume; for a profile with no interests it would be `opp-ws-canva`). The script builds that profile, checks the id against the backend's match list and fails loudly if it is not unlocked (`backend/tests/test_demo_inputs.py` checks the same). The interview is not in the DEMO-SCRIPT stage path: warm it only if you show it. Saving the resume (beat 2a) also starts the same bounded polish for the top 3 open cards in the background (skipped when `SEWA_INTERVIEW_AI=off`); it is for the zero-hour record, so after "Confirm hours" (beat 2d) the first open of a card asks the model again. The resume parse and the overnight agent do not use the model by default (see `DEMO-SCRIPT.md` 2a and 5b); the optional resume refinement runs only with `SEWA_PORTAL_LLM=1` (which `-Stage` sets), and then `prewarm` warms it through the stage profile upload (it is one of the committed cache entries). The overnight agent has nothing to warm. Tested here only against a backend in `replay` mode (misses fall back to rules, nothing is called live); a live pass has not been run.

**Interview opens send two POSTs in the dev server.** `ops\start.ps1` runs `npm run dev`, and the vite dev build wraps the app in React StrictMode, which mounts effects twice, so opening the interview used to send two identical requests (two concurrent live calls on a cold cache). `portalApi.interviewQuestions` now shares one in-flight request per person and posting. A production build (`npm run build`, the backend or a static server serving `frontend/dist`) does not double effects; that was reasoned from how StrictMode works and not measured here, and `start.ps1` does not use it.

## Recording the 3-5 minute demo video
1. `?mock=1` is for emergencies only; record against the real backend in `replay`/`record` mode so answers are stable.
2. Script (Sugandhi writes it, Shubh records the voice): problem in one sentence -> brief in Hindi -> roles -> READY / NOT READY + recruit request -> drop a volunteer -> your new modules (M1-M4) -> evidence card -> ledger verify -> "AI reads, solver decides, human approves, all data synthetic".
3. Record the screen with OBS or Win+G at 1080p, mic on, notifications off, zoom the browser to 110-125%. Do one dry take, then the real one; keep the best take under 5 min. Optional scripted capture: `cd frontend; node scripts/record-demo.mjs` (needs Playwright browsers; output `docs/demo`).
4. Save as `.mp4`, check it plays on another machine and is under the portal size limit.

## Pre-submission checklist
- [ ] `main` is merged, `git status` clean, backend tests green, `cd frontend && npm run build` green
- [ ] Fresh clone + `ops\setup.ps1` + `ops\start.ps1` works on a second laptop
- [ ] No secrets committed: `git log -p | grep -i "sk-"` is empty; `.env` is untracked
- [ ] Demo video recorded (required), plays, between 3 and 5 min; backup copy on a USB stick / second device
- [ ] README states: built at the event, all data synthetic, not affiliated with InMobi / UP Govt / MY Bharat / IIIT Lucknow
- [ ] Numbers in slides come from a command that printed them (docs/EVAL_RESULTS.md); unverified claims removed
- [ ] Scam shield AI self-test passed on the stage laptop and network ("rules + AI check"), or the pitch quotes the rules-only number
- [ ] OpenAI key not in slides, screenshots, video or shell history shown on screen
- [ ] Repo link, video and slides uploaded to the portal before the deadline; both of us confirmed the upload from our own devices
- [ ] Stage laptop: Chrome → Settings → System → "Use graphics acceleration when available" is ON (then relaunch). Without it the 3D story scene renders on software GL: in the mock dry run (docs/v8/TIMINGS.md, run 1) two steps took 6.0 s and 8.1 s (1.8 s and 1.4 s with the GPU) and one hit its 15 s timeout at 17 s. Check `chrome://gpu` shows "Hardware accelerated" for WebGL
- [ ] Pitch rehearsed twice with a timer; laptop charged; offline `replay` demo works with no network joined (plain `ops\start.ps1`, laptop only)

## Run-day detail (moved from RUN_SHEET so that sheet fits one page)

**Not yet rehearsed, try once at Gate 1 or Gate 2:** the stuck-AI recovery in RUN_SHEET / FLAKY-MODEL (spinner past 15 s: F5, then Task, Hindi sample, Extract roles). It is derived from the code (Extract is disabled while busy), not tried by hand. Note whether F5 loses anything you need for the next beat; on a Draft-cards spinner it loses the console state, so the crew must be planned again.
**Reset rule (the same four lines are in RUN_SHEET and DEMO-SCRIPT)**
- Plain run: `curl.exe -s -X POST http://127.0.0.1:8010/api/demo/reset` (no token needed).
- `-Stage` run: restart `ops\start.ps1 -Stage` (it resets at the end; red with no model, it forces record mode).
- `-Lan` run: reset is token-locked and a restart alone keeps saved cards: Ctrl+C, plain `ops\start.ps1`, the curl above, Ctrl+C, `-Lan` again.
- Never reset after issuing the passport a judge will scan (reset and restarts lose passports).

Why: `-Lan`/`-Stage` give the backend a random operator token for that run (others on the Wi-Fi cannot wipe the demo; the `X-Demo-Role` header does not unlock it). A plain run has no token, and the default demo role may reset. The cards and ledger are files in `backend/data`, so only the reset call archives them.

**Home install (Sun 6 / Mon 7 Dec, online), both laptops.** `git clone <repo>; cd sewacircle; git checkout main`, then `powershell -ExecutionPolicy Bypass -File ops\setup.ps1`, then one `-Stage` run in a visible window (click Allow on the Firewall prompt). Pre-check: `docs/v8/INSTALL-CHECKLIST.md`.

**Venue, `git pull` failed (no network): the USB kit** (E: = the stick), in an empty folder: `git clone E:\sewa-kit\sewacircle-main.bundle sewacircle; cd sewacircle; git checkout main`, then `powershell -ExecutionPolicy Bypass -File ops\setup.ps1 -Offline -Kit E:\sewa-kit` (needs Python 3.13, Windows x64). The repo is about 400 MB; at the 26 KB/s measured on 5 Dec a fresh clone takes hours, so never clone at the venue.

**Kit freshness.** Compare `git rev-parse --short main` with `commit=` in the kit's `kit.txt` (`ops\make-kit.ps1` writes `commit=` from `main`). If they differ, rebuild with `ops\make-kit.ps1` (about 40 s) on a laptop WITH network before leaving. At the venue you cannot rebuild, so use `git pull`. The kit bundles the local `main` at build time and `main` freezes again Wed 03:00, so Gate 3 re-checks it.

**Model and network.** First call with the organisers' key: `docs/v8/FIRST-LIVE-CALL.md` (5 min) before `-Stage`. Saved AI answers are per model: if the organisers' model differs from the one the cache was warmed on (for example an OpenAI key), `-Stage` must prewarm on that model, so allow extra minutes (`docs/v8/TIMINGS-GPT.md`). A red "live model probe" means no model: set `SEWA_LLM_MODE=replay` and run `-Lan` (Wi-Fi/hotspot joined) or plain `ops\start.ps1` (no network joined, laptop only). `-Lan` exits 1 when no adapter is Up with a default gateway: then use plain `ops\start.ps1` and verify the passport on the laptop. Do not click inside the `-Stage` window (Windows QuickEdit pauses it).

**Before going on stage, extra items.** After `-Stage` is green (it ends with a demo reset), post the scam self-test once so beat 3b has a "rules + AI check" badge (it says "saved AI answer"; a live badge needs a new posting typed on `/post`). Weak laptop: after `-Stage` is green, open /console, /profile, /pathway, /trust and /agent once to warm the browser and vite cache, then reset (rule above). Phone (`docs/v8/low-end/LOW-END.md`): only for the passport QR / verify link (venue Wi-Fi or laptop hotspot), not the full path. Passports live in memory: after any backend restart, issue the passport again before the QR beat. Mock mode is read on page load: a reload or a typed URL without `?mock=1` leaves it, so use the nav links inside that tab; its bar says "MOCK · not live", never say "live" there.

**AI beat slow or down.** One action: box, or spinner past 15 s: box = click **Task** (left list); spinner = F5 (Extract is disabled while busy). Then **Hindi sample**, Extract roles; say "saved earlier". Never wait for the 45 s box (`docs/v8/FLAKY-MODEL.md`). The notice bar stays "live" even when the model is down; the per-answer tag is the true one.

**Cost (judge question H).** Rs 13.9 per journey is Claude Sonnet 5.5 at list price, median of 3 live runs. On gpt-5.6-luna only an ESTIMATE of Rs 1.4-1.6, not a measured run.
