# SevaSetu demo script (3-5 minutes, video and stage)

Team Strangers, AI Kaushal Hackathon 2026, UC16. All data on screen is synthetic. Every number quoted below comes from a committed file; sources are listed in `JUDGE-QA.md`.

Total budget: **5:00 for the full path** (the upper limit). The cut list at the bottom gets it to about 4:00. Rehearse with a timer; the dry run measured clicks, not speaking time. The order follows `docs/AGENT-PORTAL-PLAN.md` section 1a: V0 (the crew planner) leads; the pathway is at most 90 seconds.

**Mode key.** OFFLINE = works with `SEWA_LLM_MODE=replay` or `?mock=1`, no model needed. LIVE = needs a reachable model (OpenAI or the gateway) to show what is claimed. Stage setup is in `docs/HACKDAY.md`.

**Recommended stage setup:** real backend on port 8010, site on 5173, `SEWA_LLM_MODE=record` with the organiser's OpenAI details (or the gateway), `ops\start.ps1 -Lan` if the QR will be scanned on a phone. Reset once before going on stage, but **before** issuing the passport to be scanned, using the one reset rule (the same four lines as in `docs/v8/RUN_SHEET.md`):
- Plain run: `curl.exe -s -X POST http://127.0.0.1:8010/api/demo/reset` (no token needed).
- `-Stage` run: restart `ops\start.ps1 -Stage` (it resets at the end; red with no model, it forces record mode).
- `-Lan` run: reset is token-locked and a restart alone keeps saved cards: Ctrl+C, plain `ops\start.ps1`, the curl above, Ctrl+C, `-Lan` again.
- Never reset after issuing the passport a judge will scan (reset and restarts lose passports).

**Time check from the dry run (mock mode, GPU browser):** every click/navigation in the path below answered in under 3 s; the slowest mock step was 2.1 s. The real backend adds solver and model time that mock mode does not have; see `TIMINGS.md`.

---

## Beat 0 - Hook (0:00-0:20, 20 s) OFFLINE

- **On screen:** Story page `/`, the ring hero.
- **Clicks:** none.
- **Say:** "A district organiser has willing young volunteers and a task. The hard part is turning them into a crew that can actually run, and later showing who really did what. That is SevaSetu."

## Beat 1 - V0 core: brief to READY crew (0:20-1:30, 70 s)

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 1a | Story page, section "brief" with the Hindi brief | Scroll to the brief. Click one highlighted phrase | "AI reads the Hindi brief and proposes roles. Each role points at the words it came from." | 15 s | LIVE for a new brief; OFFLINE for the cached sample brief |
| 1b | Section "crew" | Click **Plan the crew** | "A solver, not the AI, picks the crew from people who opted in. Every pick has a reason." | 15 s | OFFLINE (solver is deterministic) |

Note on Plan the crew: there is a third crew state, "Could not decide in time" (not READY, not NOT READY). It is rare, appears only for very large pools (`SCALE.md`), and means the planner ran out of time. The demo drive is small, so it should not appear. If it does, say it is a time-out, not a verdict, and rebuild the crew.

| 1c | Section "verdict" | Scroll to it | "READY means every essential role is filled and every critical role has a standby." | 10 s | OFFLINE |
| 1d | Section "gap" (task-05) | Scroll to it | "A drive that cannot run says NOT READY and writes the recruit request: who is missing, which skill, which slot." | 15 s | OFFLINE on the real backend. **Not shown in mock mode** (the mock drive list has no task-05; the section stays empty) |
| 1e | Section "dropout" | Click the **drop a volunteer** button in the section | "Someone drops out. The plan re-runs live and says honestly what is still missing." | 15 s | OFFLINE (real backend) |

## Beat 1b - V0 core: evidence card and ledger (1:30-2:20, 50 s)

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 1f | `/console`, organiser role | Click **Hindi sample**, then **Extract roles**; heading "Review the AI draft" appears. Click **Build crew** | "The same flow for real work. AI drafts, a person reviews." | 15 s | Extract is cached for the sample (OFFLINE in replay); a new brief is LIVE. The badge reads "saved earlier", or "made a moment ago, reused" when this server made it live minutes ago (prewarm or the story page). If asked: "This answer came from the model; the screen says when." |
| 1g | Console, **Evidence** tab | Click **Use sample notes** (it fills the prepared notes from `ops/demo-inputs.json`, so there is no typo to miss the saved answer; it stays greyed out unless the crew has all four stage-crew names; do not type them). For reference the text is: "The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5." notes that name nobody get no hours and no flag), set every hours box to 5, click **Draft contribution cards** | "After the drive the AI drafts contribution cards. Rules check them against the attendance sheet and flag a claim of 8 hours against 5 recorded." | 15 s | Drafting is LIVE the first time, cached in replay for the prepared notes |
| 1h | Role switch (top right) set to **host**, then the card | Click **Confirm** on a card | "Only a host can confirm. Nothing is called verified without one." | 10 s | OFFLINE |
| 1i | Console, **Ledger** tab | Click **Verify hash chain**; "Chain verified" appears | "Every decision is in a hash-chained log. It shows edits, not truth. Truth comes from the host." | 10 s | OFFLINE |

Measured claim to say here (optional, 5 s): "On 10 synthetic drives SevaSetu is READY on 7, a careful human organiser also on 7, nearest-skill matching on 1. Ours is fairer to repeat picks." Source: `docs/EVAL_RESULTS.md`. Say "synthetic" and "n = 10".

## Beat 2 - Pathway, at most 90 seconds (2:20-3:30, 70 s)

The pitch word is "pathway", never "portal".

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 2a | `/profile` | Fill age 19, pick Education and Health, a Sat morning slot; choose the sample resume file (`sample-resume.txt`), click **Upload and read resume** | "A young person uploads a resume. Phone, email and ID numbers are masked before any model sees it (names are not detected on this youth path, so do not claim they are). Each parsed fact points at its source line." | 15 s | OFFLINE. By default the resume is read by the rule parser only: no model call and no AI label, so do not say an AI read it. An optional model refinement exists but is OFF unless the backend was started with `SEWA_PORTAL_LLM=1` (set it in `.env` before `ops\start.ps1`); if you turn it on, upload the sample resume once beforehand so the answer is saved, and expect a model wait the first time. `ops\start.ps1 -Stage` sets `SEWA_PORTAL_LLM=1` for its run and its prewarm then warms `frontend/scripts/fixtures/sample-resume.txt`, so on stage the AI refinement is ON and saved for the sample file |
| 2b | `/pathway` | Open it | "Six kinds of opportunity, one explained match. The data internship is locked: it needs 8 verified hours and the person has 0. Locked is never hidden, and never traded against the score." | 15 s | OFFLINE. On the real backend the locked row is the "Community data internship" (organiser-set minimum 8 hours; it is listed after the open rows). **In `?mock=1` the locked row is the mock fellowship (12 hours), not an internship**; say "fellowship, 12 hours" there. For the age-19 stage profile no real-backend fellowship can unlock (Gandhi and Teach For India need a degree, the rural fellowship needs age 21 and a degree) and the "Youth civic fellowship, short format" is open from the start, so do not name a fellowship. Pinned by `backend/tests/test_demo_script_beat2.py` |
| 2c | Same page, the "what if" panel | Click the first skill chip | "What if they learn one more skill? The same match engine is re-run on a copy and shows what opens up." | 10 s | OFFLINE |
| 2d | `/profile` as **host** | Pick the drive, hours 14, role "Hygiene volunteer", click **Confirm hours** | "A host confirms 14 hours. That, not a self-claim, builds the verified record." | 15 s | OFFLINE |
| 2e | `/pathway` as organiser | Open it | "The internship unlocked." | 5 s | OFFLINE (in `?mock=1`: "The fellowship unlocked.") |

## Beat 3 - Scam shield (3:30-3:55, 25 s)

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 3a | `/trust` as organiser, panel "Postings held by the scam shield" | Open it | "Postings that look like fee or deposit scams are held for a person to check. A hold is a pause, not a verdict." | 10 s | Rules hold is OFFLINE. |
| 3b | Same panel, the badge on a held posting | Point at it | "The badge says whether a model also read it: 'rules + AI check'. With no model it says 'rules-only check'." | 15 s | **LIVE.** The "rules + AI check" badge only appears when a model answered a freshly posted opportunity. **Not shown in mock mode** (the dry run found no badge). |

**Before going on stage (LIVE only):** run the self-test from `docs/HACKDAY.md` ("Scam shield: confirm the AI layer is live"): post `ops/scam-ai-selftest.json`, expect `"scam_check": "rules + AI check"`, `"held": true`. Then reset with the one reset rule above (plain: curl.exe POST; `-Stage`: restart `-Stage`; `-Lan`: plain start, curl, back to `-Lan`).

**What to say about numbers (all of it, not just the good half):** "On two blind sets of 30 synthetic postings each, the rules plus AI hybrid held every scam. Rules alone caught 40 percent on blind set 3 and 80 percent on blind set 4. So the AI layer matters, and when no model is reachable we fall back to rules and say so." If the AI layer was not confirmed live, quote only the rules-only row.

## Beat 4 - Seva Passport QR (3:55-4:15, 20 s)

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 4a | `/profile`, passport card | Click **Issue my passport** | "The verified record becomes a signed passport with a QR. It carries only a pseudonymous label and the confirmed hours, never a name." | 10 s | OFFLINE (HMAC signing, no model) |
| 4b | Judge's phone | A judge scans the QR; the page shows "Valid" | "The phone re-checks the signature on our server. Change one number and it says Not valid." | 10 s | OFFLINE, but needs the phone on the same Wi-Fi as the laptop and `ops\start.ps1 -Lan` |

Backup if the phone cannot reach the laptop (check the `-Stage` MANUAL row "Phone reaches the QR URL" beforehand): open the verify link shown under the QR in the laptop's own browser, say "same check, run from this laptop" and do not claim a phone scan; in mock mode the verify page also shows "Valid" and a tampered link shows "Not valid" (dry run: Valid shown).

**Honest limit to say if asked:** no real phone scan has been done yet (see `JUDGE-QA.md`). Run the 30-second phone test in `docs/HACKDAY.md` before going on stage.

## Beat 5 - Agent overnight digest and truth gate (4:15-4:50, 35 s)

| # | On screen | Exact clicks | Say | Time | Mode |
|---|---|---|---|---|---|
| 5a | `/agent` | Tick the consent box, click **Save mandate** | "The user sets a standing mandate once: types, pay, excluded organisations, a limit of 30 days, capped per day. 18 and over only. Under 18 the agent only suggests." | 10 s | OFFLINE |
| 5b | Same | Click **Run overnight** | "A simulated night. The agent applies within the mandate, holds what it should not send, and queues the rest for one tap." | 10 s | OFFLINE. Tailoring here is rules-based: the overnight agent calls `tailor()` without the model (`agent.py`), and there is no environment switch for it. The model path (`use_llm=True`) exists in `tailor.py` but is not wired to the agent; turning it on needs a code change, was not tested live, and is not recommended for stage |
| 5c | Digest | On the real backend: click **View tailored resume** on an **applied** item; the badge reads "Truth gate: PASS" and each line has a fact chip. Then show the fabrication contrast from the backup slide below. To click a red "held" line instead, open the same page with `?mock=1` | "Every tailored line cites the facts it came from, and the gate checks it. This one passes. A line whose number, date, organisation or skill is not in the cited facts is held and never sent." (Then, on the slide: "this is what happens to a naive AI rewrite".) | 10 s | **Real backend: the red line is NOT reachable.** The digest never has a held item there, because rules tailoring only rewords the person's own facts and cannot fabricate (live dry run, `TIMINGS-LIVE.md` row 36: no `.dg-held_by_truth_gate` item). The held item exists only in `?mock=1`, where the mock agent returns a held resume. Do not promise a red line on the real backend |
| 5d | Digest | Click **Withdraw** on one applied item | "Everything is in the digest and one tap withdraws it." | 5 s | OFFLINE |

### The fabrication contrast, with its caveats (say or have on a backup slide)

Source: `backend/eval/portal/results/tailor-2026-12-05.md` (also in `docs/EVAL_RESULTS.md`).
- A naive LLM prompt ("rewrite this resume tailored to this job posting") produced a fabricated line in **32.0 percent of lines (57/178) on DEV and 37.4 percent (64/171) on BLIND**, and in every resume (12/12 and 12/12).
- The shipped rules path with the gate: **0 of 157 lines and 0 of 80 lines** fabricated.
- Caveats, say them: 12 + 12 pairs, one model (Claude Sonnet 5.5), synthetic profiles. A zero means none in the sample, not zero in general. The checker is rule-based and shares the notion of "claim" with the gate. The naive rate is mostly generic-word embellishment ("community" appears in 30 of the 57 flagged DEV lines), only a few invented numbers or names. The gate also rejected 7 lines the checker finds traceable (false holds). **ATS keyword coverage did not improve on the synthetic set (0.139 to 0.139 DEV)** because the synthetic resumes already use the opportunity wording; a small hand-written supplement went 0.28 to 0.37. Do not claim an ATS gain.

## Beat 6 - Close (4:50-5:00, 10 s) OFFLINE

- **On screen:** Story page or `/method`.
- **Say:** "AI reads and drafts. A solver decides. A person approves. Nothing is called verified without a host. All data is synthetic and we are not affiliated with MY Bharat, the UP government or IIIT Lucknow."

---

## Cut list if running long (cut in this order)
1. Beat 5 (agent) down to 5c only.
2. Beat 2c (what-if) and 2e.
3. Beat 1h and the ledger click (keep the sentence about hash chain).
4. Never cut: READY/NOT READY, drop a volunteer, "synthetic", and the scam-shield caveat.

## What cannot be shown offline or in mock mode
| Beat | Why |
|---|---|
| 1d NOT READY gap with recruit request | Mock task list has no task-05; needs the real backend (works there in replay) |
| 3b "rules + AI check" badge | Needs a live model on a newly posted opportunity; replay gives "rules-only check" for any new posting |
| New Hindi brief extraction, new evidence drafting, live research | Need a live model; the sample brief and prepared notes are cached (run `ops\prewarm.ps1`) |
| 5c the red "held" line in the digest | Not produced by the real backend (rules tailoring never fabricates); use the backup slide or `?mock=1` |
| Resume parse and agent tailoring by a model | Off by default (rules). Parse needs `SEWA_PORTAL_LLM=1`; tailoring has no switch (code change) |
| 4b phone scan | Needs phone and laptop on the same network |

## Backup plan
- Backend down: open `http://localhost:5173/?mock=1`. Beats 1a-1c, 1f-1i, 2, 4a, 5 work (and only here does 5c show the red held line). Beat 3 shows held postings without the AI badge. Beat 1d does not work.
- No model: say "rules-only" on Beat 3 and quote the rules-only recall (0.40 on set 3, 0.80 on set 4).
- Recorded video: `cd frontend; node scripts/record-demo.mjs` writes to `docs/demo` (needs Playwright browsers).
