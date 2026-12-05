# SOURCES: every number and claim in the pitch deck

Paths are relative to the repo root. Line numbers are in the files as of branch `docs/pitch` (from main 261f7d0). All data behind every number is SYNTHETIC. "Slide" = slide number in `SevaSetu-pitch.pptx` (12 and 11 are optional). A number with no measurement in the repo is not in the deck (see the last section).

## Numbers

| Slide | Claim as written | Source (file, line) | Caveat to say with it |
|---|---|---|---|
| 6, 8, scripts | READY on 7 of 10 drives | `docs/EVAL_RESULTS.md` line 14 (cp_sat ready 0.700), line 50 | 10 synthetic drives, 80 synthetic volunteers; paired bootstrap range [0.4, 0.9]; descriptive only |
| 6, scripts | A careful human organiser also 7/10 | same, line 16 (manual_greedy), line 50 "ties the careful-organiser baseline" | The honest claim in the file is "as ready as a careful organiser, automatically, and fairer" (line 56 area) |
| 6, scripts | Nearest-skill matching 1/10 | same, line 15 (ready 0.100), line 50 | same |
| 6 | Dropout robustness 0.760 vs 0.153 | same, lines 14-15 (robustness column); line 55 | Ties the careful organiser (0.760); n = 10 |
| 6 (notes), scripts ("fewer repeat picks") | Fewer repeat picks than a careful organiser (-0.197 [-0.310, -0.093]) | same, line 19 | Descriptive; harness lists 7 misses itself, including tasks where a random roster was marginally fairer |
| 6, scripts | 3 drives fail for every method | same, lines 50-52 (task-04, task-05, task-07) | Product's job there is the recruit request |
| 8, scripts | Scam shield: hybrid held 15/15 scams on both sets | `backend/eval/scam/BLIND3_RESULT.md` line 31 (hybrid recall 1.0, 15/1/0/14); `backend/eval/scam/BLIND4_RESULT.md` line 15 (recall 1.0, 15/0/0/15); `docs/v8/JUDGE-QA.md` section A | 2 sets x 30 synthetic postings; recall 1.0 means "at least about 0.80" at 95% (BLIND3 line 40 area); 1 false positive on set 3 (hybrid precision 0.938; FP 1 of 15 legit on set 3, 0 of 15 on set 4, so 1 of 30 legit overall), on the slide and the video card as "1 false hold in 30 legit postings (1/15 on set 3, 0/15 on set 4)"; spoken in both scripts as "one of thirty legitimate postings" |
| 8, scripts | Rules alone caught 40% (set 3) and 80% (set 4) | BLIND3_RESULT.md line 29 (recall 0.400, 0.20-0.64); BLIND4_RESULT.md line 13 (recall 0.800, 0.55-0.93) | Spoken beside the hybrid number every time. This is also the honest number when no model is reachable |
| 8, scripts | Sets written/judged by LLMs, so probably optimistic | BLIND3_RESULT.md line 40 (Claude-written, Claude classifier); BLIND4_RESULT.md lines 3, 18-21 (GPT-family author, Claude judge; no Hindi legitimate cases; different-family judge not done) | Both sets are spent; do not tune on them |
| 8, scripts | Truth gate: 0/157 (DEV) and 0/80 (BLIND) lines fabricated | `docs/EVAL_RESULTS.md` lines 93-94; `backend/eval/portal/results/tailor-2026-12-05.md` | 12+12 pairs for the LLM rows, one model (Claude Sonnet 5.5); the shipped rules path is on 48 and 21 pairs; a zero is none in the sample, not zero in general; rule-based checker shares the notion of claim with the gate |
| 8, scripts | Naive LLM prompt fabricated 32.0% (57/178) DEV and 37.4% (64/171) BLIND | `docs/EVAL_RESULTS.md` lines 99-100 | Mostly generic-word embellishment ("community" in 30 of 57 flagged DEV lines), only a few invented numbers or names; the gate also rejected 7 lines the checker finds traceable (line 135 area) |
| 8 (notes) | No ATS gain: 0.139 to 0.139 DEV, 0.127 to 0.127 BLIND | `docs/EVAL_RESULTS.md` line 115 | Not claimed; hand-written supplement 0.28 to 0.37 (line 118) is not quoted on a slide |
| 8 | Match precision@10 0.64 DEV / 0.66 BLIND (0.6375 / 0.6571) | `docs/EVAL_RESULTS.md` line 69; `docs/v8/JUDGE-QA.md` line 43 | 24 synthetic profiles (DEV 16, BLIND 8); rubric shares assumptions with the engine; ceiling about 0.70; proxy, not user outcomes |
| 8 | 0 ineligible shown as open | `docs/EVAL_RESULTS.md` line 73 | same |
| 8, scripts | AI tip still takes about 5 to 9 s live | `docs/v8/TIMINGS-LIVE.md` line 127 (evidence AI part filled 4.6 and 5.6 s), line 131 (interview score AI part 7.3 and 8.8 s) | Live mode, n = 2 per variant, one machine, one network, vite dev build; machine time only |
| 8 | First useful content under about 1 s (rules) | `docs/v8/TIMINGS-LIVE.md` line 127 (0.17 s, 0.23 s rules preview), line 131 (0.47 s, 1.02 s rules score) | Interview open is NOT faster when opened immediately (6.6 to 7.1 s, same file); stated in notes |
| 12 (optional) | Team-up solver at least as good as greedy always, strictly better in 6 of 6 scenarios | `docs/TEAMS-EVAL.md` line 42 (section "Claim") | Exactly this wording. FEASIBLE not proven optimal in 15 of 18 runs; guarantee covers only fully-covered teams and covered pairs, can be worse on balance metrics; synthetic pools of 12 to 96, 3 seeds; no outcome study (Caveats section) |
| 12 (optional) | Interview AI tip about 7 to 9 s live | `docs/v8/TIMINGS-LIVE.md` line 131 | as the latency row |
| 12 notes only | Voice profile: 42 chips, 0 failing gate, 42/42 hand-judged precision | `docs/VOICE-EVAL.md` ("After the fixes") | Own dev set, not blind; one model; microphone untested. Not shown on a slide; prefer not to quote on stage |
| 4 | Demo beat times (0:20, 1:10, 0:50, 1:10, 0:25, 0:20, 0:35; 5:00 max) | `docs/v8/DEMO-SCRIPT.md` beat headings (70 s, 50 s, 70 s, 25 s, 20 s, 35 s) | Speaking budget, not measured; the dry run measured clicks, not speech |
| 8 (notes), 9 (notes), scripts | Stage path walked by `frontend/scripts/walk-stage.mjs` in 35.3 s, 20 steps, 0 problems | `docs/v8/REHEARSAL.md`, section "Rehearsal 2", Timings table, row "stage path walked" | Machine-paced, not the human-paced 5-minute run (stated in that section); one laptop, local clone, real model via local gateway |
| 8 (notes) | `ops\start.ps1 -Stage` green in 22 s | same, Timings table, row "`ops\start.ps1 -Stage`" | Notes only, not spoken; 2 MANUAL rows (phone, Chrome GPU) remained |
| 8 (notes) | Offline kit build 40 s (`ops\make-kit.ps1`) | same, Timings table, row "Offline kit" | Notes only; needs a laptop that already ran setup online |
| 9 (notes), scripts | Offline install from the USB kit in 82 s, network blocked for that shell | same, Timings table, row "Offline install"; also `docs/v8/RUN_SHEET.md` (venue step) | Python 3.13 and Windows x64 only; Sugandhi's laptop not verified (same file, "Not verified here"); firewall prompt for a new venv not seen |
| 9 (notes), scripts | "The venue needs only git pull; the USB kit is the backup" | `docs/v8/RUN_SHEET.md` (venue rows and the git pull / kit commands); `docs/v8/REHEARSAL.md` "Breaks found" 1 | A plan, not a result: a fresh GitHub clone did not finish at about 26 KB/s (repo about 400 MB), so installs are done at home first |
| 3 | Young person 16+; agent 18+ | `docs/v8/ONE-PAGER.md` ("Young people (16+)", item 8); `docs/v8/JUDGE-QA.md` line 90 | n/a |
| 3, 2, 10 | "A 17-year-old has none at all" | `docs/v8/ONE-PAGER.md` Problem section | A narrow claim; we have no evidence volunteering gets youth hired (`JUDGE-QA.md` line 99) |

## Non-numeric claims

| Slide | Claim | Source | Caveat |
|---|---|---|---|
| 5 | OR-Tools CP-SAT decides the crew; READY = every must slot filled and a standby for every critical slot | `docs/v8/ARCHITECTURE.md` (Crew solver row); `docs/EVAL_RESULTS.md` line 47 area ("Ready is the Ready Crew verdict") | n/a |
| 5 | Phone, email, ID numbers and names masked before any model call; safety roles accept host-checked skills only | `docs/v8/ONE-PAGER.md` item 2; ARCHITECTURE.md (LLM provider chain) | n/a |
| 5 | Every AI step has a rules fallback | `docs/v8/ARCHITECTURE.md` (LLM provider chain, last bullet) | n/a |
| 7 | Truth gate: lines must cite fact ids; failing line shown red; resume with a failing line is held | `docs/v8/ARCHITECTURE.md` (Truth gate row) | On the real backend the red line is not reachable in the digest; only in `?mock=1` (`DEMO-SCRIPT.md` beat 5c) |
| 7 | Live / saved / rules labels | `docs/HACKDAY.md` section "Live vs saved AI answers" (lines 69-78) | Say "saved", never "live", when saved |
| 7 | Scam shield: AI adds holds only with a verbatim quote, never clears a rules hold; organiser releases with a written note; a hold is a pause, not a verdict | `docs/v8/ARCHITECTURE.md` (Scam shield row); `docs/v8/JUDGE-QA.md` lines 35-38 | Cost of the rule: the set-3 false positive needs a human release |
| 7 | Under 18: agent only suggests; guardian consent required; application refused without it | `docs/AGENT-PORTAL-PLAN.md` line 58 and 67; `docs/v8/JUDGE-QA.md` line 90; `backend/app/portal/agent.py` lines 230-232, 546-547 | Never say "compliant" (the plan cites DPDP s.9 as a design reason; no audit) |
| 9 | Not done: real login, asymmetric signing (HMAC today), real-phone QR scan, field pilot, live OpenAI untested, different-family judge | `docs/v8/JUDGE-QA.md` section D (lines 101-114), section E; `docs/v8/ONE-PAGER.md` "What is honestly not done" | Roadmap items are not delivery promises |
| 9, 1, 10 (notes) | Idea-stage prototype for this event; prepared-code rules unconfirmed | `ADR.md` ADR-001; `docs/v8/JUDGE-QA.md` line 111 | Follow whatever the organisers say on the day |
| 10 | Complement to MY Bharat, not a replacement; not found on its official pages is "not proof of absence" | `ADR.md` ADR-002; `docs/v8/JUDGE-QA.md` line 96 | Never claim exclusivity |
| 10 | Team of two: Shubh Saxena (lead: AI, code, demo), Sugandhi Agrawal (pitch and QA) | Team update of 5 Dec 2026; `docs/HACKDAY.md` "Who owns what" | Roles describe the event split, not who wrote which file |
| 11 (optional) | Pathway: six types, one explained match, locks say why; what-if re-runs the match on a copy; passport HMAC, pseudonymous, QR not yet scanned on a real phone | `docs/v8/ONE-PAGER.md` items 5-6; `docs/v8/ARCHITECTURE.md` (What-if, Seva Passport); `docs/v8/JUDGE-QA.md` line 105 | Numbers visible in the screenshots (8 verified hours, 71%) are demo data and are not quoted |
| 12 (optional) | Schemes check is rules, no model | `docs/v8/TIMINGS-LIVE.md` row 24 | No accuracy claim |

## PENDING
PENDING: numbers from bench/scale, fix/redteam-3, fix/openai-path branches. Not merged, not measured: no scale benchmark, no third red-team round and no OpenAI provider path is described as done in the deck or scripts. Add source lines here only when those branches land and the numbers are in a committed file.

## Screenshots (real captures, synthetic data)
`docs/screens/v6/chapter-05-verdict.png`, `chapter-06-gap.png`, `chapter-07-dropout.png` (slide 6); `docs/screens/pathway-real/02-pathway.png`, `08-internship-unlocked.png`, `09-passport.png` (slide 11); `docs/screens/interview/01-questions-with-sources.png`, `docs/screens/schemes/01-groups.png`, `docs/screens/teams/01-teams-formed.png` (slide 12). None edited. The v6 and pathway-real captures predate wave 2; the app may look slightly different on the day.

## Wanted but not sourced (not in the deck)
- Any user, pilot or field-impact number: none exists.
- Human-paced timing of the 5-minute demo and a venue-speed clone: not measured (REHEARSAL.md, Rehearsal 2).
- "Compliant" with any law: not claimed anywhere.
- An ATS-gain number: the repo shows none on the synthetic set.
- Excel export carries no taxonomy id: reported by the team but the repo has no Excel export code (`JUDGE-QA.md` line 107); left out.
- Role extraction recall/precision 1.00 on 30 briefs (`PROJECT_REPORT.md`, `JUDGE-QA.md` line 79) exists but is an easy team-written set, so it is not on a slide.
- Team roles beyond the brief; the pitch slot length (scripts assume 3 min and 90 s as asked).
