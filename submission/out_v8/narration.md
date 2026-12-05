# SevaSetu submission video, narration script (DRAFT)

For the team to read over the draft video. No voice was synthesised. Times are positions in `sevasetu-demo-v8-draft.mp4` (total 4:12). The "Say" column is the on-screen caption; each cue is timed at about 150 words a minute, so read at a calm pace and let the screen action finish.

If you re-record or change the cut, regenerate this file (see README.md): the AI wording below depends on what that capture actually showed.

What this capture showed (so the lines below are true):
- Role draft on the console: "AI DRAFT Claude Sonnet 5.5 · AI model answer (saved earlier)" (a saved answer).
- Evidence cards: answered from the saved cache (0.3 s).
- Scam badge on the posting made for this run: "rules + AI check · Claude Sonnet 5.5 · saved AI answer · AI 93%", ai_source = saved.
- Resume read and overnight agent tailoring: simple rules, no model.

| Time | On screen | Say |
|---|---|---|
| 0:00 - 0:04 | Title card | A district organiser has willing young volunteers and a task. |
| 0:04 - 0:13 | Title card | The hard part is turning them into a crew that can actually run, and later showing who really did what. That is SevaSetu. |
| 0:13 - 0:17 | Title card | AI reads and drafts. A solver decides. A person approves. |
| 0:17 - 0:25 | Architecture diagram | Deterministic engines decide: a CP-SAT solver picks the crew, rules check the evidence, a truth gate checks resume lines. |
| 0:25 - 0:34 | Architecture diagram | The AI layer only reads and drafts. Personal details are masked before any model call, and every AI step has a rules fallback. |
| 0:34 - 0:41 | Architecture diagram | State is in memory and there is no real authentication: stated limits. |
| 0:41 - 0:51 | Story page, section "brief": click a highlighted phrase | AI reads the Hindi brief and proposes roles. Each role points at the words it came from. This sample brief is a saved model answer. |
| 0:51 - 0:59 | Section "crew": click Plan the crew | A solver, not the AI, picks the crew from people who opted in, weighing skills, availability and travel. |
| 0:59 - 1:04 | Section "verdict" | READY means every essential role is filled and every critical role has a standby. |
| 1:04 - 1:12 | Section "gap" (task-05) | A drive that cannot run says NOT READY and writes the recruit request: who is missing, which skill, which slot. |
| 1:12 - 1:18 | Section "dropout": click drop a volunteer | Someone drops out. The plan re-runs live and says honestly what is still missing. |
| 1:18 - 1:22 | Console: Hindi sample, Extract roles, Build crew | The same flow for real work. AI drafts, a person reviews. |
| 1:22 - 1:28 | Console role draft with its AI label | The role draft on screen is a saved model answer, labelled as saved. |
| 1:28 - 1:40 | Console, Evidence tab: type host notes, Draft contribution cards | After the drive the host fills in the notes, here the prepared sample, and the AI drafts a contribution card for each volunteer. Rules check every card against the attendance sheet. |
| 1:40 - 1:52 | Contribution cards; flags seen: 5 hours is a round number shared by at least 3 cards in this batch; worth a quick spot-check, but round shifts are normal and this is not a rejection. | 5 hours is a round number shared by at least 3 cards in this batch; worth a quick spot-check, but round shifts are normal and this is not a rejection. | Claims 8 hours but attendance records at most 5; ask the host to check the difference. | The label says these cards came from a saved model answer. A card claims 8 hours where the sheet records 5, so rules flagged it for the host. |
| 1:52 - 1:58 | Ledger tab: Verify hash chain | Every decision is in a hash-chained log. It shows edits, not truth. Truth comes from the host. |
| 1:58 - 2:07 | /profile: age 19, Education + Health, Sat morning, upload resume | A young person uploads a resume. We list each fact we read, and selecting one shows the line it came from. |
| 2:07 - 2:16 | /pathway: locked Community data internship (needs 8 verified hours) | Six kinds of opportunity. The data internship is locked: it needs 8 verified hours and the person has 0. A locked card stays visible. |
| 2:16 - 2:22 | /profile as host: 14 h, Hygiene volunteer, Confirm hours | A host confirms 14 hours. That, not a self-claim, builds the verified record. |
| 2:22 - 2:24 | /pathway as organiser: Community data internship open | The internship unlocked. |
| 2:24 - 2:33 | /trust: postings held by the scam shield | Postings that look like fee or deposit scams are held for a person to check. A hold is a pause, not a verdict. |
| 2:33 - 2:41 | Badge on the held posting | The badge on this held posting reads "rules + AI check · Claude Sonnet 5.5", labelled as a saved answer. |
| 2:41 - 2:49 | Trust page | The other held postings show rules-only check: rules alone held them, and each badge says which check ran. |
| 2:49 - 3:03 | Slide: scam shield blind sets, with caveats | On two blind sets of 30 synthetic postings, rules plus AI held all 15 scams both times; rules alone caught 40 and 80 percent. The sets were written by LLMs, so treat this as optimistic. |
| 3:03 - 3:12 | /profile: Issue my passport | The verified record becomes a signed passport with a QR. It carries only a pseudonymous label and the confirmed hours, never a name. |
| 3:12 - 3:19 | Passport verify page: Valid | Opened here on the laptop: the server re-checks the signature and says Valid. No real phone scan yet. |
| 3:19 - 3:27 | /agent: consent, Save mandate, Run overnight | A simulated night. The agent applies within a standing mandate, skips weak matches, and queues the rest for one tap. |
| 3:27 - 3:34 | Digest: View tailored resume, Truth gate: PASS, fact chip | Tailored lines show the facts they came from, and the truth gate checks them. This resume passes. |
| 3:34 - 3:57 | Backup slide: fabrication contrast with caveats | A naive AI rewrite put an invented line in 32 percent of lines on dev and 37 percent on blind. The gate path had none in 157 and 80 lines. Zero means none in this sample: 12 plus 12 resumes, one model, synthetic. The gate also wrongly held 7 lines, and ATS keyword coverage did not improve. |
| 3:57 - 4:11 | Closing card | AI reads and drafts. A solver decides. A person approves. Nothing is called verified without a host. All data is synthetic and we are not affiliated with MY Bharat, the UP government or IIIT Lucknow. |

Not in this draft: the optional measured-claim line (READY on 7 of 10 vs 1 of 10), the what-if panel, the host-confirm click on a card, the "Not valid" tamper check and the red held line of the truth gate (not reachable on the real backend). Say "synthetic" and "n = 10" if you add the measured claim.
