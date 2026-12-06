# RUN SHEET (print this page) - SevaSetu, AI Kaushal, IIIT Lucknow
**Shubh** = lead: AI, code, merges, drives the demo. **Sugandhi** = pitch, QA, timekeeping. Detail: `docs/HACKDAY.md` ("Run-day detail"); beats: `docs/v8/DEMO-SCRIPT.md`; answers: `docs/v8/JUDGE-QA.md`.
## Times (IST)
| When | What |
|---|---|
| Sun 6 / Mon 7 Dec, home | Install both laptops (`docs/v8/INSTALL-CHECKLIST.md`). Mon 18:00 feature freeze (fixes only), then build the USB kit `ops\make-kit.ps1` |
| Tue 8 Dec 08:00 / 09:00 / 11:00 | Report / registration closes / build starts. **No fresh clone at the venue**: `git pull`; if it fails, the USB kit |
| Tue 15:00 | **Gate 1**: stage path green live on the stage laptop, `replay` green on the second |
| Tue 19:00 | After this only fixes for a red stage step. 19:00-20:00 **Gate 2**: timed rehearsal under 5 min |
| Wed 03:00 / 07:00-09:00 | `main` frozen / **Gate 3**: `git pull`, `-Stage` green, one clean rehearsal. Kit fresh? HACKDAY "Kit freshness" |
| Wed 10:30 / 16:00-19:00 | Upload done (portal closes **11:00**): 3-5 min video + slides/docs + repo link / final demos (if selected) |
## Commands (stage laptop, PowerShell, repo root)
```
git pull                                                        # venue (home setup and USB kit: HACKDAY)
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Stage   # internet + model; must end all green
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Lan     # no internet, Wi-Fi/hotspot joined; SEWA_LLM_MODE=replay in .env
powershell -ExecutionPolicy Bypass -File ops\start.ps1          # no network at all: replay in .env, laptop only
curl.exe http://127.0.0.1:8010/api/health                       # "ok": true, model, llm_mode
```
Site http://localhost:5173 (phone: printed `Phone URL`); no backend: `/?mock=1`. Do not click inside the `-Stage` window (QuickEdit pauses it).
Red "live model probe" = no model: set replay, run `-Lan`, never wait it out. **If `-Lan` exits 1, use plain `ops\start.ps1` and verify the passport on the laptop.**
Organisers' model differs from the warmed one: first `docs/v8/FIRST-LIVE-CALL.md`; the `-Stage` prewarm then takes extra minutes (HACKDAY).
**Reset (one rule)**
- Plain run: `curl.exe -s -X POST http://127.0.0.1:8010/api/demo/reset` (no token needed).
- `-Stage` run: restart `ops\start.ps1 -Stage` (it resets at the end; red with no model, it forces record mode).
- `-Lan` run: reset is token-locked and a restart alone keeps saved cards: Ctrl+C, plain `ops\start.ps1`, the curl above, Ctrl+C, `-Lan` again.
- Never reset after issuing the passport a judge will scan (reset and restarts lose passports).
## Before going on stage (5 min)
- [ ] After `-Stage` is green, post the scam self-test once (gives beat 3b its badge; "saved AI answer" is normal):
  `curl.exe -s --max-time 40 -X POST -H "X-Demo-Role: organiser" -H "Content-Type: application/json" --data-binary "@ops\scam-ai-selftest.json" http://127.0.0.1:8010/api/portal/opportunities`
- [ ] Bar says **"AI: live when the model answers"** (stage) or **"AI: saved answers only (replay mode)"** (offline). In replay never say "live".
- [ ] Chrome graphics acceleration ON; `chrome://gpu` WebGL "Hardware accelerated".
- [ ] Phone on same Wi-Fi/hotspot, Firewall allowed: issue a passport, scan, "Valid" (fallback: verify link on the laptop).
- [ ] Weak laptop / phone: warm-up and limits in `docs/v8/low-end/LOW-END.md`.
- [ ] Charger in; `?mock=1` tab open (bar says "MOCK · not live"; use nav links in it, a reload leaves mock); slides open on laptop 2.
## Demo beats (Shubh clicks, Sugandhi calls time)
| Time | Beat | Must say |
|---|---|---|
| 0:00 | Hook | (pitch line) |
| 0:20 | Brief -> roles -> **Plan the crew** -> READY -> NOT READY gap -> drop a volunteer | "A solver, not the AI, picks the crew." |
| 1:30 | Console: Hindi sample -> Extract -> Build crew -> Evidence -> hours 5 -> **Draft cards** -> host **Confirm** -> hash chain | "Nothing is called verified without a host." |
| 2:20 | Profile + resume -> Pathway (locked) -> what-if -> host confirms 14 h -> unlocked | "Locked is never hidden." |
| 3:30 | Trust: held postings, badge | "A hold is a pause, not a verdict." No model: "rules-only", recall 0.40 (set 3) / 0.80 (set 4) |
| 3:55 | Passport QR, judge scans | "Only a pseudonymous label and confirmed hours." |
| 4:15 | Agent: mandate -> Run overnight -> Truth gate PASS -> Withdraw | "Under 18 the agent only suggests." |
| 4:50 | Close | "All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow." |
**Running long, cut:** Beat 5 to 5c; 2c + 2e; 1h + ledger click. **Never cut:** READY/NOT READY, drop a volunteer, "synthetic", the scam caveat.
## If something breaks
| Symptom | Do |
|---|---|
| Red banner "The SevaSetu backend is not running or not reachable" | Restart `ops\start.ps1`; meanwhile use the `?mock=1` tab |
| "AI is offline right now" box, or spinner past 15 s | Box: click **Task** (left list). Spinner: F5 (Extract is disabled while busy). Then **Hindi sample**, Extract roles; say "saved earlier". Never wait for the 45 s box. See FLAKY-MODEL.md |
| Phone cannot load the site | Phone hotspot, re-run `-Lan`; else verify the passport on the laptop |
| "Could not decide in time" on the verdict | A time-out, not a verdict; rebuild the crew |
| A number a judge asks for is not in JUDGE-QA | "Not measured." Never guess |
## Judge questions
Shubh: A scam, B match/resumes, G AI wrong, H cost, I scale, J offline, F technical. Sugandhi: C design, D limits (say first), K vs Naukri/Internshala/MY Bharat, L data, M bias, O government, P Hindi/accessibility. The other watches the time.
Cost (H): Rs 13.9 per journey (Claude Sonnet 5.5, median of 3 live runs). If asked on the organisers' OpenAI key: "Rs 13.9 measured on Claude; on GPT only an estimate of Rs 1.4-1.6".
