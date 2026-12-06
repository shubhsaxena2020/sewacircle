# SevaSetu - one page

Team Strangers · AI Kaushal Hackathon 2026 · UC16 "AI Youth Volunteer and Community Project Matcher". All data is synthetic. Not affiliated with InMobi, the Government of Uttar Pradesh, MY Bharat or IIIT Lucknow.

## Problem
Platforms already help young people find volunteering. A district organiser still has to turn a pool of willing people into a crew with every role filled, a backup for every critical role, and a plan for dropouts; then document who actually did what. Today that is a phone-call and spreadsheet job. A young person who did the work has no record an employer or programme can check, and a 17-year-old has none at all.

## Who it serves
- **District organisers and NGOs:** a verdict on whether a drive can run, and what to recruit if it cannot.
- **Young people (16+):** an explained match for drives, workshops, programmes, internships, fellowships and jobs, with the reason for every lock.
- **Hosts:** confirm what volunteers really did; nothing is called verified without a host.

## What it does
1. **READY / NOT READY verdict** from a deterministic solver (OR-Tools CP-SAT): every must slot filled, a standby for every critical slot. NOT READY comes with the exact recruit request (who, which skill, which slot, how far).
2. **AI reads, a solver decides, a human approves.** The model turns a Hindi/English brief into roles and drafts contribution cards; phone, email and ID numbers are masked before any model call, and names too on the organiser-side brief and host-notes path (not on the youth-side calls; JUDGE-QA.md section F). Safety-critical roles accept only host-checked skills.
3. **Drop a volunteer:** the plan heals live from standbys and says what is still missing. If the planner runs out of time on a very large pool, the screen says "Could not decide in time", which is not a NOT READY verdict.
4. **Evidence ledger:** rule checks flag claims against the attendance sheet; a host confirms; a hash-chained log records every step (it shows edits, not truth).
5. **Pathway:** the host-verified record unlocks other opportunity types through one explained % match; locked opportunities show why. A what-if view shows what one more skill or some verified hours would open.
6. **Seva Passport:** a signed, QR-verifiable summary of confirmed hours with only a pseudonymous label, no name.
7. **Scam shield:** rules hold fee/deposit-style postings; an AI second opinion adds holds with a quote from the posting. An organiser can release a hold.
8. **Personal agent (18+, opt-in mandate):** drafts tailored resumes from facts the person actually has, a truth gate holds any line it cannot trace, and a morning digest shows every action with one-tap withdraw.

## What is measured (synthetic data, small sets, see JUDGE-QA.md for caveats)
| Area | Result | Source |
|---|---|---|
| Crew planner, 10 drives, 80 volunteers | READY on 7/10 (careful organiser 7/10, nearest-skill 1/10); dropout robustness 0.760 vs 0.153 for nearest-skill; fewer repeat picks than a careful organiser | `docs/EVAL_RESULTS.md` |
| Role extraction, 30 briefs | recall 1.00, precision 1.00 (easy, team-written set) | `PROJECT_REPORT.md` |
| Opportunity match, 24 profiles x 34 opportunities | precision@10 0.6375 DEV / 0.6571 BLIND; nDCG@10 0.9632 / 0.9594; 0 ineligible shown as open | `docs/EVAL_RESULTS.md` |
| Tailored resumes, fabrication | gate path 0/157 and 0/80 lines; naive LLM prompt 32.0% and 37.4% of lines | `backend/eval/portal/results/tailor-2026-12-05.md` |
| Scam shield, two blind sets of 30 | hybrid recall 1.0 on both; precision 0.938 (set 3) and 1.0 (set 4); rules-only recall 0.40 and 0.80 | `backend/eval/scam/BLIND3_RESULT.md`, `BLIND4_RESULT.md` |

## What is honestly not done
- All data is synthetic; no field pilot; no real-user outcome measured.
- No evidence that volunteering gets youth hired; our claim is only that a host-verified record is something many young people lack.
- Scam sets were written and judged by LLMs (Claude judge on both); intervals are wide; set 4 has no Hindi legitimate cases; rules-only recall is 0.40 / 0.80 when no model is reachable.
- ATS keyword coverage did not improve on the synthetic set.
- The passport QR has not been scanned on a real phone yet; it is HMAC-signed, so only our server can verify; no real authentication (a demo role switch and a browser-made id).
- Excel export carries no taxonomy id; live OpenAI calls untested before the event; prepared-code rules unconfirmed by the organisers (ADR-001).
