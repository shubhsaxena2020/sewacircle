# Video v9: delta plan (do not record until Shubh has reviewed v8)

Base: v8 capture (`frontend/scripts/record-submission.mjs` on `video/submission-v8`, 4:14), against main as of 6caacd1 (5 Dec evening).
Goal: a re-record in under an hour once v8 is reviewed. The capture is scripted, so the hour is mostly: rebase the branch (5 min),
edit the steps below (20 min), one capture (about 6 min), encode + captions (5 min), watch it through (10 min).

## 1. v8 shots that are stale on current main
| Shot (v8 time) | What changed on main | Commit | Action in v9 |
|---|---|---|---|
| Every app shot (0:46 onwards) | The notice bar now carries the AI-mode badge ("AI: live when the model answers" / "AI: saved answers only (replay mode)") | 0981606 | None in the script; it appears by itself. Check the record-mode text in the first app frame. |
| 3a/3b Trust (2:22-2:46) | The fee/charge scam rules were widened (fees sent to a coordinator or agent; bundle/starter/onboarding fees), so the run's own posting may now be held by rules as well; the sample holds after a reset show "rules-only check" | 01617f1, 016d665 | The caption already follows the badge read from the page. Watch that the picked badge still says "rules + AI check"; if not, the caption falls to the rules-only line by design. |
| 3b Trust, as staged | After the `-Stage` reset there is no AI-read hold unless one is posted (RUN_SHEET now posts `ops/scam-ai-selftest.json`) | 6caacd1 | The capture posts its own scam posting first (`scam_setup`), so nothing to change; keep it. |
| 2d host / 2e organiser (2:15-2:22) | A page call the current role may not make now shows a role banner ("This page needs a different demo role") | 23df191 | Add a guard to the capture: fail if `[data-testid=role-denied]` or `[data-testid=not-found]` is ever visible (copy `guard()` from `frontend/scripts/walk-stage.mjs`). The walker saw none on this path. |
| Closing card (3:59) and architecture card (0:17-0:38) | The pitch now says "the loop" (hours -> passport -> agent closes the gap -> applies once unlocked) and names 7 AI touchpoints | 465fdd1 | Optional: one line on the architecture card listing the 7 touchpoints (from `docs/pitch/build_deck.py` slide 5 notes); keep the cue under 10 s. |
| Story offline toast, /youth age, 404 page | B6, B8, B10 | 9ee4b38, 23df191 | Not in the video path. No change. |
| Console "AI draft" tag on manual rows | Only extraction rows carry it now | 150eade | Not in the video path (the video extracts the Hindi sample). No change. |
| Voice panel "Not used:" line | New line under the chips | 01617f1 | Not in the video path. No change unless the voice beat below is added. |

## 2. New beats worth adding (each optional; order = value per second)
| # | Beat | About | Capture steps (selectors from the tests) |
|---|---|---|---|
| N1 | **Crew gate on Applicants**: a 16-year-old without guardian consent cannot be put in crew (buttons disabled, reason shown; the API answers 409), and an adult whose first aid is only self-declared needs the host-check box | 15 s | Seed two applications by API before the beat, like `scam_setup` (copy step 1 of `frontend/scripts/e2e-crew-gate.mjs`: `POST /api/youth/apply` with an age-16 profile without consent and an adult with self-declared first aid). Then `go('/applicants')`, `getByRole('combobox', { name: 'Drive or opportunity' }).selectOption(taskId)`, point at the minor card's `[data-testid=crew-block]` and the disabled "In crew", then on the adult card tick `getByTestId('host-checked')` and click "In crew". Caption: "Under 18 without guardian consent cannot be seated; a self-declared first-aid skill needs a host's check." |
| N2 | **Travel block (B7)**: an applicant 1.5x beyond the drive's travel limit is seated only after the organiser confirms the travel | 8 s | Same seeding (step 3b of `e2e-crew-gate.mjs`: the `FAR` profile). Point at `[data-testid=crew-block][data-code=beyond_travel_limit]` ("limit is N km"), tick `getByTestId('travel-confirmed')`, "In crew" enables. Can share N1's page and cue. |
| N3 | **The AI-mode badge**: a 3 s zoom on the notice bar with "The bar says whether new inputs can reach the model right now" | 4 s | `page.getByTestId('ai-mode')` after `go('/')`; read its text into the caption (record mode: "live when the model answers"). Do not show replay text in a record-mode capture. |
| N4 | Hinglish voice profile with the "Not used:" line | 10 s | Copy the voice step from `frontend/scripts/e2e-voice-profile.mjs`; only if time allows, it lengthens the video. |

Adding N1+N2+N3 is about 27 s. v8 is 4:14, so v9 is about 4:41: inside the 3-5 min limit. If the format given on the day says 3 min, drop N4, N3, then the backup fabrication card (3:32-3:59) before touching the stage beats.

## 3. Checklist for the re-record
1. Shubh has reviewed v8 and listed changes (add them here first).
2. Rebase `video/submission-v8` on main; run `node scripts/walk-stage.mjs` against the capture's stack: 0 problems.
3. Edit `record-submission.mjs` for section 1 (guard) and the chosen section-2 beats; regenerate captions (`make-captions.mjs`), re-run the caption audit against what the capture saw (`capture-report.json`).
4. Encode (`encode.ps1`, QSV, BelowNormal). Take the shared e2e lock for the capture; CPU under 75 percent.
5. Video files stay git-ignored; commit only scripts, captions, narration, report. Not uploaded anywhere until the team says so.
