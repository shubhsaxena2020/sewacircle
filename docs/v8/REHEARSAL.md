# Fresh-clone rehearsal, 5 Dec 2026 (what the team does at 11:00 on Mon 8 Dec)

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
