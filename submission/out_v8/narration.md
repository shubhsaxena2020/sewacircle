# SevaSetu submission video, narration script (DRAFT)

For the team to read over the draft video. No voice was synthesised. Times are positions in `sevasetu-demo-v8-draft.mp4` (total 4:12). The "Say" column is the on-screen caption; each cue is timed at about 150 words a minute, so read at a calm pace and let the screen action finish.

If you re-record or change the cut, regenerate this file (see README.md): the AI wording below depends on what that capture actually showed.

**Before recording the final cut:** the evidence-card notes and the scam self-test posting were live model calls only because their wording was new. Their answers are now in the cache, so a re-run with the same wording is served as a saved answer and the screen (and these captions) must then say "saved", not "live". To show a live call again, change the wording of those two inputs, or keep the "saved" wording. Check each AI label on screen against the caption before you keep a take.

What this capture showed (so the lines below are true):
- Role draft on the console: "AI DRAFT cc/claude-sonnet-5-5 · AI model answer (saved earlier)" (a saved answer).
- Evidence cards: a new live model call (5.0 s).
- Scam badge on the posting made for this run: "rules + AI check · cc/claude-sonnet-5-5 · AI 93%", ai_source = live.
- Resume read and overnight agent tailoring: simple rules, no model.

| Time | On screen | Say |
|---|---|---|
| 0:00 - 0:04 | Title card | A district organiser has willing young volunteers and a task. |
| 0:04 - 0:13 | Title card | The hard part is turning them into a crew that can actually run, and later showing who really did what. That is SevaSetu. |
| 0:13 - 0:17 | Title card | AI reads and drafts. A solver decides. A person approves. |
| 0:17 - 0:25 | Architecture diagram | Deterministic engines decide: a CP-SAT solver picks the crew, rules check the evidence, a truth gate checks resume lines. |
| 0:25 - 0:34 | Architecture diagram | The AI layer only reads and drafts. Personal details are masked before any model call, and every AI step has a rules fallback. |
| 0:34 - 0:39 | Architecture diagram | State is in memory and there is no real authentication: stated limits. |
| 0:39 - 0:49 | Story page, section "brief": click a highlighted phrase | AI reads the Hindi brief and proposes roles. Each role points at the words it came from. This sample brief is a saved model answer. |
| 0:49 - 0:56 | Section "crew": click Plan the crew | A solver, not the AI, picks the crew from people who opted in. Every pick has a reason. |
| 0:56 - 1:02 | Section "verdict" | READY means every essential role is filled and every critical role has a standby. |
| 1:02 - 1:10 | Section "gap" (task-05) | A drive that cannot run says NOT READY and writes the recruit request: who is missing, which skill, which slot. |
| 1:10 - 1:16 | Section "dropout": click drop a volunteer | Someone drops out. The plan re-runs live and says honestly what is still missing. |
| 1:16 - 1:20 | Console: Hindi sample, Extract roles, Build crew | The same flow for real work. AI drafts, a person reviews. |
| 1:20 - 1:25 | Console role draft with its AI label | The role draft on screen is a saved model answer, labelled as saved. |
| 1:25 - 1:35 | Console, Evidence tab: type host notes, Draft contribution cards | After the drive the AI drafts contribution cards. Rules check them against the attendance sheet and flag a claim of 8 hours against 5 recorded. |
| 1:35 - 1:40 | Contribution cards (flag for 8 h claimed vs 5 recorded) | This draft was a new model call, made live and then saved. |
| 1:40 - 1:47 | Ledger tab: Verify hash chain | Every decision is in a hash-chained log. It shows edits, not truth. Truth comes from the host. |
| 1:47 - 2:00 | /profile: age 19, Education + Health, Sat morning, upload resume | A young person uploads a resume. Contact details and names are masked before any model sees it. Each fact points at its source line. Here simple rules read it, no AI model. |
| 2:00 - 2:13 | /pathway: locked Community data internship (needs 8 verified hours) | Six kinds of opportunity, one explained match. The data internship is locked: it needs 8 verified hours and the person has 0. Locked is never hidden, and never traded against the score. |
| 2:13 - 2:18 | /profile as host: 14 h, Hygiene volunteer, Confirm hours | A host confirms 14 hours. That, not a self-claim, builds the verified record. |
| 2:18 - 2:21 | /pathway as organiser: Community data internship open | The internship unlocked. |
| 2:21 - 2:30 | /trust: postings held by the scam shield | Postings that look like fee or deposit scams are held for a person to check. A hold is a pause, not a verdict. |
| 2:30 - 2:37 | Badge on the held posting | The badge on this held posting reads "rules + AI check · cc/claude-sonnet-5-5", a live model answer. |
| 2:37 - 2:54 | Trust page | On two blind sets of 30 synthetic postings, the rules plus AI hybrid held every scam; rules alone caught 40 and 80 percent. With no model we fall back to rules and say so. The sets were LLM-written, so intervals are wide. |
| 2:54 - 3:03 | /profile: Issue my passport | The verified record becomes a signed passport with a QR. It carries only a pseudonymous label and the confirmed hours, never a name. |
| 3:03 - 3:10 | Passport verify page: Valid | Opened here on the laptop: the server re-checks the signature and says Valid. No real phone scan yet. |
| 3:10 - 3:19 | /agent: consent, Save mandate, Run overnight | A simulated night. The agent applies within a standing mandate, holds what it should not send, and queues the rest for one tap. |
| 3:19 - 3:34 | Digest: View tailored resume, Truth gate: PASS, fact chip | Every tailored line cites the facts it came from, and the gate checks it. This one passes. A line whose number, date, organisation or skill is not in the cited facts is held and never sent. |
| 3:34 - 3:57 | Backup slide: fabrication contrast with caveats | A naive AI rewrite put an invented line in 32 percent of lines on dev and 37 percent on blind. The gate path had none in 157 and 80 lines. Zero means none in this sample: 12 plus 12 resumes, one model, synthetic. The gate also wrongly held 7 lines, and ATS keyword coverage did not improve. |
| 3:57 - 4:11 | Closing card | AI reads and drafts. A solver decides. A person approves. Nothing is called verified without a host. All data is synthetic and we are not affiliated with MY Bharat, the UP government or IIIT Lucknow. |

Not in this draft: the optional measured-claim line (READY on 7 of 10 vs 1 of 10), the what-if panel, the host-confirm click on a card, the "Not valid" tamper check and the red held line of the truth gate (not reachable on the real backend). Say "synthetic" and "n = 10" if you add the measured claim.
