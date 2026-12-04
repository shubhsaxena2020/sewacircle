# Timed dry run, stage demo path, mock mode

**What this is.** A Playwright script (`docs/v8/dryrun/dryrun.mjs`) drove the stage demo path of `DEMO-SCRIPT.md` against the frontend only, with `?mock=1` (no backend, no model), on main code at d50c6d9 in the `docs/v8-pitch` worktree. Vite on port 5283 (BelowNormal priority, killed by PID afterwards), headless Chromium 1440x900 on the GPU (same flags as `frontend/scripts/verify-v4.mjs`: `--use-angle=d3d11 --enable-gpu-rasterization --ignore-gpu-blocklist`). Each step is the time from the click or navigation until the expected element is on screen.

**What this is not.**
- Mock mode has fake, near-instant "backend" answers (a few mock delays of 0.7-0.9 s). It does **not** measure the real solver, the real backend, or any model call. Real timings will be longer on the beats marked LIVE in `DEMO-SCRIPT.md`.
- It measures machine time, not speaking time or the time a presenter takes to find a button.
- Beats that need a live model cannot be shown in mock mode: the scam-shield AI review ("rules + AI check" badge), new-brief extraction, evidence drafting, LLM tailoring, live research. They were not timed.
- One run per configuration; no repeats, so treat differences under about 0.3 s as noise.

Raw JSON: `dryrun/timings.json` (final), `dryrun/timings-run2-gpu-first.json`, `dryrun/timings-run1-software-gl.json`. Screenshots of the final run: `dryrun/shots/`. Page errors and failed HTTP responses (excluding font files served through the node_modules junction): **0** in every run.

## Steps over 3 s
**Final run (GPU): none.** The slowest step was 2.9 s, and that one contains a deliberate 2.5 s wait I put in the script to let the page settle (the real step cost is about 0.4 s).

Earlier runs, for the record:
- **Run 1, software GL (no GPU flags), over 3 s:** "verdict section visible" 5976 ms, "click drop a volunteer" 8111 ms, and the gap step 17015 ms (a 15 s timeout, see failures). Cause: the Story page's 3D ring renders in software when Chromium has no GPU; the same steps took 1.8 s and 1.4 s with the GPU. **On the stage laptop make sure the browser uses the GPU (hardware acceleration on) and do not demo on a power-saving mode.**
- **Run 2, GPU, first script version:** only the gap step was over 3 s (15057 ms, a timeout waiting for an element that never appears in mock mode).

## Failed steps and workarounds (final run)
| Step | Result | Why | Workaround |
|---|---|---|---|
| Beat 1: gap section, NOT READY + recruit request | FAIL (expected) | Mock drive list has no `task-05`, so the Story page never loads the gap roster and the "Honest gaps" section stays empty. The mock `/roster` also always answers READY. | Show this beat on the real backend (it works there in replay). In mock mode skip it and say the sentence over the verdict screen. |
| Beat 3: "rules + AI check" badge on the Trust page | FAIL (expected) | The badge text comes from the backend's `scam_check` field after a model reviewed a newly posted opportunity. Mock mode has held postings (the scam panel lists them) but no AI review. | Needs a live model: run the self-test in `docs/HACKDAY.md`. Without one, say "rules-only check". |

Other things that needed a workaround while writing the script (not product failures):
- `@playwright/test` is not resolvable from a script under `docs/`; the script resolves it from `frontend/` with `createRequire`, so run it from `frontend/` (`BASE_URL=http://localhost:5283 node ../docs/v8/dryrun/dryrun.mjs`).
- The role switch is a `<select>`; the script switches to **host** to confirm a card and back to **organiser** after.
- The Story page sections reveal on scroll; the script uses `scrollIntoViewIfNeeded` and then waits for the content.

## Per-step timings (ms)
| # | Beat | Step | Final (GPU) | Run 2 (GPU, first script) | Run 1 (software GL) | Result |
|---|---|---|---|---|---|---|
| 1 | 1 V0 story | open / (Story) | 1316 | 1028 | 986 | ok |
| 2 | 1 V0 story | click "Plan the crew" -> crew shown | 1134 | 1065 | 1254 | ok |
| 3 | 1 V0 story | verdict section visible (READY) | 1843 | 1845 | 5976 | ok |
| 4 | 1 V0 story | gap section (mock cannot show it; includes a 2.5 s script wait) | 2923 | 15057 | 17015 | FAIL (expected) |
| 5 | 1 V0 story | click drop a volunteer -> result | 1451 | 1444 | 8111 | ok |
| 6 | 1b V0 console | open /console | 1208 | 584 | 1470 | ok |
| 7 | 1b V0 console | Hindi sample -> Extract roles -> draft shown | 1599 | 1840 | 1589 | ok |
| 8 | 1b V0 console | Build crew -> crew board | 1513 | 1488 | 1518 | ok |
| 9 | 1b V0 console | Evidence tab -> Draft contribution cards | 1937 | 2123 | 2098 | ok |
| 10 | 1b V0 console | host role: Confirm first card | 376 | 328 | 342 | ok |
| 11 | 1b V0 console | Ledger tab -> Verify hash chain -> "Chain verified" | 842 | 734 | 750 | ok |
| 12 | 2 pathway | open /profile, fill age and interests | 896 | 680 | 699 | ok |
| 13 | 2 pathway | upload resume -> facts | 1111 | 1084 | 1081 | ok |
| 14 | 2 pathway | open /pathway: 6 types, locked fellowship | 1118 | 1073 | 1075 | ok |
| 15 | 2 pathway | join a drive | 226 | 221 | 220 | ok |
| 16 | 2 pathway | what-if: click first skill chip -> result | 435 | 429 | 431 | ok |
| 17 | 2 pathway | host confirms 14 h (role switch + form) | 1185 | 1089 | 1099 | ok |
| 18 | 2 pathway | /pathway: fellowship unlocked | 1031 | 987 | 1071 | ok |
| 19 | 3 scam shield | open /trust: held scam-pattern postings | 555 | 599 | 544 | ok |
| 20 | 3 scam shield | "rules + AI check" badge visible | 4 | 5 | 3 | FAIL (expected) |
| 21 | 4 passport | /profile: Issue my passport -> QR | 1216 | 1213 | 1083 | ok |
| 22 | 4 passport | open verify link -> Valid | 1036 | 1045 | 1062 | ok |
| 23 | 5 agent + truth gate | open /agent, tick consent, save mandate | 768 | 709 | 792 | ok |
| 24 | 5 agent + truth gate | Research my field (offline provider) | 914 | 895 | 894 | ok |
| 25 | 5 agent + truth gate | Run overnight -> digest | 1037 | 1038 | 1037 | ok |
| 26 | 5 agent + truth gate | held (fabricated) resume: red line + HELD badge | 337 | 341 | 342 | ok |
| 27 | 5 agent + truth gate | applied resume: PASS + fact chip hover | 340 | 339 | 365 | ok |
| 28 | 5 agent + truth gate | withdraw one application | 454 | 457 | 448 | ok |

Totals: final 28.8 s of machine time for 28 steps (run 2: 39.7 s, run 1: 53.4 s). Slowest passing steps in the final run: Evidence draft 1.9 s, verdict scroll 1.8 s, Hindi extract 1.6 s, Build crew 1.5 s.

## Takeaways for the stage
1. In mock mode nothing in the path needs more than 2 s of machine time once the browser uses the GPU.
2. The real backend path adds the CP-SAT solve and, for LIVE beats, model latency; time those on the stage network before the event (not measured here).
3. Two beats cannot be shown in mock mode (gap/recruit request, AI badge). The backup plan in `DEMO-SCRIPT.md` says what to say instead.
