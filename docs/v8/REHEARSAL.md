# Fresh-clone rehearsal, 5 Dec 2026 (what the team does at 11:00 on Tue 8 Dec)

Measured numbers only. One run on one laptop (Windows 11, Python 3.13, Node 24, Wi-Fi), real model through the local 9Router gateway (`cc/claude-sonnet-5-5`, `127.0.0.1:20128`), following `docs/HACKDAY.md` "First 30 minutes" literally in a fresh clone of `https://github.com/shubhsaxena2020/sewacircle.git` (`main` at 090c305) with the `ops/stage-mode` branch fetched on top (3f00cf4). The gateway key came from the shell environment (`NINEROUTER_API_KEY`); the clone's `.env` is the untouched copy of `.env.example` (so it says `SEWA_LLM_MODE=replay`, and `-Stage` printed that it overrides this for the run). Nothing was written into `.env`, and no key is in this file or in any log.

## Timings (wall seconds)

| Step | Seconds | Notes |
|---|---|---|
| `git clone` | 32.0 | |
| `git checkout main` | 0.5 | |
| fetch + check out `ops/stage-mode` | 0.7 | from the local worktree path (branch is not pushed) |
| `ops\setup.ps1 -DryRun` | 0.8 | prints the 4-step plan |
| `ops\setup.ps1` | 94.3 | venv, `pip install`, `npm ci` (npm itself reported 32 s), copies `.env.example` to `.env`. npm printed "1 critical severity vulnerability" (not touched) |
| configure the model | 0 | key already in the shell; the default gateway URL and model need no `.env` edit |
| `ops\start.ps1 -Stage`, cache = only the committed entries, launch to checklist | 46.4 | 8.6 s before the first line (LAN adapter detection), vite ready at 17.5 s, prewarm rows sum to 26.9 s of model time, all 18 automatic checks green |
| `ops\start.ps1 -Stage`, cache already warmed by the first run, launch to checklist | 23.9 | same machine, second run; prewarm rows sum to 4.3 s (only the live probe, 3.9 s, is a model call) |
| `ops\start.ps1 -Stage`, model key removed, launch to exit | 40.7 | exit code 1, both servers stopped, no listener left on 8010 or 5173 |
| smoke: `GET /api/health` | 0.07 | `"ok": true`, model `cc/claude-sonnet-5-5`, `llm_mode: record` |
| smoke: `GET /api/tasks` through the site (vite proxy) | 0.09 | 10 drives, so the drive list is not empty |
| smoke: site HTML on the LAN address | 0.10 | HTTP 200 |
| `pytest -q` in `backend/` (clone's own `.venv`) | 61.4 | 1403 passed, 1 skipped |

Sum of the "First 30 minutes" steps as measured here, cold: 32.0 + 0.5 + 0.7 + 94.3 + 46.4 + 0.3 + 61.4 = about 235 s (about 4 min), against 30 min budgeted. Network speed and `npm ci` dominate; a second laptop on venue Wi-Fi will be slower on clone and setup.

CPU (Task Manager style `LoadPercentage`, sampled before heavy steps): 56 % before setup, 73 % and 71 % right after `setup.ps1` finished, 4 % before pytest, 39 to 43 % otherwise. Setup was therefore at the 75 % line, not over it.

## Live results of the cold `-Stage` run (model rows are seconds of the call)

| Item | Seconds | Source |
|---|---|---|
| live model probe (uncached input) | 3.6 | live |
| extract roles (Hindi sample) | 0.0 | saved (committed cache) |
| evidence draft | 4.6 | live (`drafted_by=ai`) |
| stage profile + sample resume (`SEWA_PORTAL_LLM=1`) | 4.0 | live, 1 new cache file |
| voice: Read my words | 2.0 | live |
| interview: questions | 6.4 | live |
| interview: score the demo answer | 6.2 | live |
| scam shield self-test posting | 0.0 | saved (committed cache) |

The scam-AI self-test (the first call of the run, before prewarm) passed with `rules + AI check`, held, model `cc/claude-sonnet-5-5`, but its source was **saved**: the committed cache already holds that exact posting, so it passes in a fresh clone even with no reachable model. That is why `-Stage` also sends one uncached call (the live probe). The reset at the end left the cache untouched (the warm run reused it).

## Breaks found and fixes

| # | What broke or was wrong | Fix |
|---|---|---|
| 1 | Self-test passes from the committed cache, so a green self-test did not prove the model answers now | `prewarm.py --live-probe` (one uncached extract call, must return `ai_source=live`); `-Stage` always runs it. Proven red: with the gateway key removed the probe row and "Model configured" went red and the script exited 1 |
| 2 | `prewarm.py` built the demo profile from age alone (`PUT /profile`), which is not the stage profile: its first unlocked card is `opp-ws-canva`, not `opp-ws-resume` | It now builds the beat-2a stage profile (age 19, Education + Health, Saturday morning, sample resume) and checks the interview id against `/api/portal/match`, failing loudly if it is not unlocked. `backend/tests/test_demo_inputs.py` checks the same on every test run |
| 3 | HACKDAY smoke test said "about 960 tests, about 35 s" | Updated to the measured 1403 passed, 1 skipped, about 60 s |
| 4 | vite silently moves to 5174 when 5173 is busy, which would put a wrong address in the passport QR | `-Stage` refuses to start if either port is taken, and starts vite with `--strictPort`. Tested with an occupied 8010: message printed, exit 1, nothing started |
| 5 | Two typos in my own first draft (an f-string with a raw newline, an unescaped `\s` in a docstring) | Caught by running `prewarm.py` before the rehearsal; fixed before the commit |

## Step to add on the real stage laptop (not run here)

Run `ops\start.ps1 -Stage` once **interactively** (a visible PowerShell window, not from a script or an agent), so Shubh clicks **Allow** on the Windows Firewall prompt for `node.exe` and `python.exe` on **both Private and Public networks** (a venue Wi-Fi is often classed as Public). No script adds or changes a firewall rule: that is a machine-security change and stays a manual click. Then do the `-Stage` MANUAL row "Phone reaches the QR URL" with a real phone.

## Not verified here

- The Windows Firewall prompt for `node.exe` / `python.exe` (non-interactive run, no dialog was visible; the "LAN URL answers" check talks to this laptop's own address, so it does not prove a phone can reach it).
- A real phone scan, and Chrome's hardware acceleration (`-Stage` prints it as MANUAL).
- A second laptop, and `npm run build` or the frontend tests in the clone (not part of "First 30 minutes").
- Ports 8010 and 5173 were free. Port 8097 was held by something unrelated and was not used or touched.

---

# Rehearsal 2, 5 Dec 2026 evening: fresh clone of main, following RUN_SHEET exactly

Same laptop (Windows 11, Python 3.13.14, Node 24.18), real model through the local 9Router gateway (`cc/claude-sonnet-5-5`). Code: main 582e66d, then 696a490 for the kit. Measured numbers only.

## Timings (wall seconds)

| Step (RUN_SHEET order) | Seconds | Notes |
|---|---|---|
| `git clone https://github.com/...` | **did not finish** | The network measured about 26 KB/s (a ranged GET of the repo zip). The repo is about 400 MB on GitHub, and the HEAD tree is 333 MB (mostly `design/scrolly/media` videos). After about 4 min the pack stood at 4.6 MB and was no longer growing, so it was stopped. At that speed a clone takes hours. |
| clone from the local repo instead (to time the rest) | 11 | |
| `ops\setup.ps1` (new venv, pip, npm ci, `.env`) | 84 | exit 0. pip and npm were served mostly from this laptop's caches; a laptop without those caches needs the network here. |
| `ops\start.ps1 -Stage`, launch to "All automatic checks green" | 22 | live probe 3.7 s `ai_source=live`; every other AI row saved (committed cache); demo reset OK; 2 MANUAL rows (phone, Chrome GPU) |
| stage path walked by `frontend/scripts/walk-stage.mjs` (machine-paced, all 20 steps incl. 1h, 2c) | 35.3 | 0 problems: no role banner, no 404 page, no raw "Failed to fetch". Notice bar read "AI: live when the model answers". |
| **Offline kit** (`ops\make-kit.ps1`) build | 40 | bundle 310 MB, wheels 52 MB (32), node_modules.tgz 98 MB |
| **Offline install** from the kit in an empty folder, network blocked for that shell (proxy env; a pip index probe failed as intended) | 82 | clone from bundle 11 + `setup.ps1 -Offline` 71; imports OK, tsc 0, app served (health ok, page 200, 10 tasks) |

The human-paced 5-minute run (Gate 2) was not part of this; it needs Shubh clicking and Sugandhi timing.

## Breaks found and fixes

| # | What broke or was wrong | Fix |
|---|---|---|
| 1 | A fresh GitHub clone at venue speed is not possible (see above), and `setup.ps1` also needs pip and npm downloads | RUN_SHEET: install on both laptops at home on 6-7 Dec; at the venue only `git pull`; if that fails, the USB kit (`ops\make-kit.ps1`, `setup.ps1 -Offline -Kit`, 82 s measured offline) |
| 2 | The kit's first test: Git's GNU `tar` (first on PATH from Git Bash) reads `C:\...` as a remote host, so node_modules was not unpacked | Both kit scripts call `%SystemRoot%\System32\tar.exe` |
| 3 | After `-Stage` (which ends with a demo reset), `/trust` shows only "rules-only check" badges, so beat 3b ("the badge says whether a model also read it") has no AI badge to point at | RUN_SHEET pre-stage step: post the self-test once after `-Stage` is green (`curl.exe` POST of `ops\scam-ai-selftest.json`, tested in PowerShell 5.1); the badge then reads "rules + AI check ... saved AI answer". A live badge needs a new posting typed on `/post`. |
| 4 | RUN_SHEET Gate 3 said "fresh clone of frozen main" at the venue | Now "pull frozen main (or clone the kit's bundle)" |

## Not verified here

- The Windows Firewall prompt for the clone's own `python.exe` and `node.exe` (a new venv path gets a new prompt; non-interactive run, no dialog seen).
- Sugandhi's laptop: Python must be 3.13 for the kit's wheels (`setup.ps1 -Offline` warns otherwise); Windows x64 only.
- A phone scan and Chrome hardware acceleration (MANUAL rows).

## Full test run, 6 Dec

On `main` at fd9dd5f (after the OpenAI-path branch), main laptop, BelowNormal priority, no network needed:

- backend `pytest -q`: **1533 passed, 1 skipped**, 59.4 s
- frontend vitest: all passed; `tsc -b --noEmit`: 0 errors

After the solver fix, AI-label fix and solver UI (combo-3, `main` 5e20f69): backend **1548 passed, 1 skipped** in 62.5 s; vitest and tsc green; 12 e2e scripts green (verdict-markup, crew-gate, pathway-real, offline-drill A+B 0 broken, friendly-offline, scam-shield, projector 80 screens, phone-path 10, mock-interview, role-404, erase-export, voice-profile).

After combo-4 (`main` 2c0e9d2: tier-3 fallback, 45 s client timeout, AI-offline wording): backend **1555 passed, 1 skipped**; vitest and tsc green; 12 e2e green (friendly-offline, friendly-errors, crew-gate 5, verdict-markup 3, pathway-real 16, offline-drill A+B 0 broken, voice 10, mock-interview 11, scam 6, projector 80, phone-path 10, role-404).

After combo-5 (`main` d1b7db2: 2,000-char brief cap, zero-hours passport label): backend **1559 passed, 1 skipped**; vitest and tsc green; e2e green (phone-path 10, pathway-real 16, crew-gate 5, friendly-offline, friendly-errors, offline-drill A+B 0 broken, projector 80, verdict-markup 3, role-404). This is the count to quote.
