# SevaSetu submission video v9, narration script

For the team to read over the video. No voice was synthesised. Times are positions in `sevasetu-demo-v9.mp4` (total 4:46). The "Say" column is the on-screen caption; each cue is timed at about 150 words a minute.

What this capture showed (so the lines below are true):
- Backend mode: replay (replay means saved answers only; no caption says an AI answer is live).
- Role draft on the console: "AI DRAFT Claude Sonnet 5.5 · AI model answer (saved earlier)".
- Evidence cards: answered from the saved cache (0.3 s).
- Scam badge on the posting made for this run: "rules + AI check · Claude Sonnet 5.5 · saved AI answer · AI 88%", ai_source = saved.
- Resume read and overnight agent tailoring: simple rules, no model.

| Time | On screen | Say |
|---|---|---|
| 0:00 - 0:04 | Title card | A district organiser has willing young volunteers and a task. |
| 0:04 - 0:13 | Title card | The hard part is turning them into a crew that can actually run, and later showing who really did what. That is SevaSetu. |
| 0:13 - 0:17 | Title card | AI reads and drafts. A solver decides. A person approves. |
| 0:17 - 0:24 | Architecture diagram | Deterministic engines decide: a CP-SAT solver picks the crew, rules check the evidence, a truth gate checks resume lines. |
| 0:24 - 0:34 | Architecture diagram | The AI layer only reads and drafts. Personal details are masked before any model call, and every AI step has a rules fallback. |
| 0:34 - 0:39 | Architecture diagram | State is in memory and there is no real authentication: stated limits. |
| 0:40 - 0:48 | Notice bar (zoomed): AI-mode badge | The bar says whether new inputs can reach the model right now. Here it reads "AI: saved answers only (replay mode)". |
| 0:55 - 1:02 | Story page, section "brief": click a highlighted phrase | AI reads the Hindi brief and proposes roles. Each role points at the words it came from. |
| 1:02 - 1:09 | Section "crew": click Plan the crew | A solver, not the AI, picks the crew from people who opted in, weighing skills, availability and travel. |
| 1:09 - 1:15 | Section "verdict" | READY means every essential role is filled and every critical role has a standby. |
| 1:15 - 1:23 | Section "gap" (task-05) | A drive that cannot run says NOT READY and writes the recruit request: who is missing, which skill, which slot. |
| 1:23 - 1:28 | Section "dropout": click drop a volunteer | Someone drops out. The plan re-runs live and says honestly what is still missing. |
| 1:28 - 1:33 | Console: Hindi sample, Extract roles, Build crew | The same flow for real work. AI drafts, a person reviews. |
| 1:33 - 1:38 | Console role draft with its AI label | The role draft on screen is a saved model answer, labelled as saved. |
| 1:38 - 1:51 | Console, Evidence tab: type host notes, Draft contribution cards | After the drive the host fills in the notes, here the prepared sample, and the AI drafts a contribution card for each volunteer. Rules check every card against the attendance sheet. |
| 1:51 - 2:02 | Contribution cards; flags seen: 5 hours is a round number shared by at least 3 cards in this batch; worth a quick spot-check, but round shifts are normal and this is not a rejection. | 5 hours is a round number shared by at least 3 cards in this batch; worth a quick spot-check, but round shifts are normal and this is not a rejection. | Claims 8 hours but attendance records at most 5; ask the host to check the difference. | The label says these cards came from a saved model answer. A card claims 8 hours where the sheet records 5, so rules flagged it for the host. |
| 2:02 - 2:09 | Ledger tab: Verify hash chain | Every decision is in a hash-chained log. It shows edits, not truth. Truth comes from the host. |
| 2:09 - 2:22 | /applicants: minor card blocked, adult card needs the host-check box | A 16-year-old without guardian consent cannot be seated. A first-aid skill that is only self-declared needs a host's check. |
| 2:22 - 2:28 | /applicants: travel-limit block, tick travel confirmed, In crew enables | Someone far beyond the drive's travel limit is seated only after the organiser confirms the travel. |
| 2:28 - 2:34 | /profile: age 19, Education + Health, Sat morning, upload resume | A young person uploads a resume. We list each fact we read from it. |
| 2:34 - 2:44 | /pathway: locked Community data internship (needs 8 verified hours) | Six kinds of opportunity. The data internship is locked: it needs 8 verified hours and the person has 0. A locked card stays visible. |
| 2:44 - 2:49 | /profile as host: 14 h, Hygiene volunteer, Confirm hours | A host confirms 14 hours. That, not a self-claim, builds the verified record. |
| 2:49 - 2:51 | /pathway as organiser: Community data internship open | The internship unlocked. |
| 2:51 - 3:01 | /trust: postings held by the scam shield | Postings that look like fee or deposit scams are held for a person to check. A hold is a pause, not a verdict. |
| 3:01 - 3:09 | Badge on the held posting | The badge on this held posting reads "rules + AI check · Claude Sonnet 5.5", a model answer (saved earlier). |
| 3:09 - 3:16 | Trust page | The other held postings show rules-only check: rules alone held them, and each badge says which check ran. |
| 3:16 - 3:30 | Slide: scam shield blind sets, with caveats | On two blind sets of 30 synthetic postings, rules plus AI held all 15 scams both times; rules alone caught 40 and 80 percent. The sets were written by LLMs, so treat this as optimistic. |
| 3:30 - 3:39 | /profile: Issue my passport | The verified record becomes a signed passport with a QR. It shows a pseudonym and the confirmed hours and work, never a name. |
| 3:39 - 3:46 | Passport verify page: Valid | Opened here on the laptop: the server re-checks the signature and says Valid. No real phone scan yet. |
| 3:46 - 3:58 | /agent: consent, Save mandate, Run overnight | A simulated night. The agent applies within a standing mandate, skips weak matches, and queues the rest for one tap. 18 and over only. Under 18 the agent only suggests. |
| 3:58 - 4:05 | Digest: View tailored resume, Truth gate: PASS, fact chip | Tailored lines show the facts they came from, and the truth gate checks them. This resume passes. |
| 4:05 - 4:32 | Backup slide: fabrication contrast with caveats | A naive AI rewrite put an invented line in 32 percent of lines on dev and 37 percent on blind. The gate path had none in 157 and 80 lines, from 48 and 21 resumes. Zero means none in this sample; the naive rewrite used 12 plus 12 resumes and one model; all synthetic. The gate also wrongly held 7 lines, and ATS keyword coverage did not improve. |
| 4:32 - 4:45 | Closing card | AI reads and drafts. A solver decides. A person approves. Nothing is called verified without a host. All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow. |
