# SevaSetu submission video: script pointer, v9 deltas, recording checklist

**There is one narration, not two.** The timed narration already exists on branch `origin/video/submission-v8` and is the source of truth. This page does not repeat it, so the team does not end up with two competing scripts. Read it without checking the branch out:

- `git show origin/video/submission-v8:submission/out_v8/narration.md` (timed table: time | on screen | say; v8 runs 4:14)
- `git show origin/video/submission-v8:submission/out_v8/V9-DELTA-PLAN.md` (what changed since v8, new beats N1-N4; v9 is about 4:41)
- `git show origin/video/submission-v8:submission/out_v8/README.md` (how the capture, captions and encode are made)

Sugandhi writes the script and Shubh records the voice; both decide on the final cut. If `origin/video/submission-v8` is gone, ask Shubh for the narration. The agent only wrote this page; no video was recorded or uploaded. The beats come from `docs/v8/DEMO-SCRIPT.md` and `docs/pitch/script-3min.md`.

## Where the required beats sit in the v8 narration (v8 timestamps)

| Required beat | v8 time | Caption idea (8 words or fewer) |
|---|---|---|
| Hook | 0:00-0:13 | An organiser, willing volunteers, one task |
| READY / NOT READY | 1:00-1:13 | READY needs a standby for every critical role |
| Drop a volunteer | 1:13-1:19 | A dropout: the plan re-runs live |
| "A solver, not the AI, picks the crew" | 0:52-1:00 | A solver picks the crew, not the AI |
| Host confirmation | 2:15-2:20 | A host confirms hours, not a self-claim |
| "Locked is never hidden" | 2:05-2:15 | Locked is never hidden |
| Scam hold, with its rules-only caveat | 2:22-3:01 | A hold is a pause, not a verdict |
| Passport QR | 3:01-3:17 | Signed passport: pseudonym and confirmed hours |
| Under-18 agent | not in v8 narration | see below |
| Close with disclaimer | 3:59-4:13 | AI drafts. Solver decides. Person approves. |

Two gaps in v8 to fix in the re-record:
1. **Under-18 agent.** v8 shows the overnight agent (3:17-3:32) but never says the under-18 rule. Add one spoken line there, taken from `DEMO-SCRIPT.md` beat 5a: "18 and over only. Under 18 the agent only suggests." Caption: "Under 18, the agent only suggests." Adds a few seconds; recheck the total.
2. **Close.** Keep the exact closing words: "All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow." Put the same sentence in the on-screen caption of the closing card, not only in the voice.

## v9 delta table (from V9-DELTA-PLAN.md, with spoken narration added)

Durations are the plan's own estimates; N1+N2+N3 is about 27 s, so v9 is about 4:41. Anything beyond that is not measured.

| Beat | About | Screen | Narration (spoken English) | On-screen caption |
|---|---|---|---|---|
| N1 Crew gate | 15 s | `/applicants`, pick the drive, point at the minor card's block and the disabled "In crew"; on the adult card tick the host-check box, click "In crew" | "A 16-year-old without guardian consent cannot be seated. A first-aid skill that is only self-declared needs a host's check." | Under 18 needs guardian consent; first aid needs a host |
| N2 Travel block | 8 s | Same page, an applicant far beyond the travel limit; tick travel confirmed; "In crew" enables | "Someone far beyond the drive's travel limit is seated only after the organiser confirms the travel." | Beyond the travel limit: organiser confirms |
| N3 AI-mode badge | 4 s | Notice bar on `/` | "The bar says whether new inputs can reach the model right now." | The bar shows if the model is reachable |
| N4 Hinglish voice (optional) | 10 s | Voice step from `e2e-voice-profile.mjs` | Only if time allows | not drafted |

Do not show the replay-mode badge text in a record-mode capture (N3). If the format on the day is 3 min, drop N4, N3, then the backup fabrication card, before touching the stage beats (the plan's own rule).

## Rare state to know about: "Could not decide in time"

Not part of the narrated path; the demo drive is small. If it ever appears, say: "That is a time-out, not a NOT READY verdict. The planner ran out of time." Exact UI wording is in `frontend/src/i18n.ts` (`verdictUndecided`, `verdictUndecidedText`). Background: `docs/v8/SCALE.md`.

## Recording checklist

- [ ] Record in `-Stage` against the real backend. If you replay a capture instead, never say "live" in the voice or captions.
- [ ] One take per beat is fine; stitch the beats.
- [ ] Time it with a timer: total must be under 5:00 (hard maximum) and at least 3:00 (HACKDAY: "between 3 and 5 min").
- [ ] Play the final file back on a second device.
- [ ] Keep a USB copy.
- [ ] Do not use `design/scrolly/media/video/sewacircle-film-*.mp4`: it predates the rename to SevaSetu.
- [ ] Say "synthetic" out loud, and read the full disclaimer in the close.
- [ ] No keys, tokens or shell history visible on screen (HACKDAY checklist).
- [ ] Do not say "deployed", "pilot", "users" or "compliant" (rule from `docs/pitch/script-3min.md`).
- [ ] After upload, put the real link in the README "Demo video" line.

## Length of the narration

The v8 "say" column is 610 words. At 140 words per minute that is about 4:21 (not measured as spoken audio; v8's own cue timing assumes about 150 words a minute and totals 4:14). Adding N1-N3 and the under-18 line raises it; count again after editing.
