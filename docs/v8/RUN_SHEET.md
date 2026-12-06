# RUN SHEET (print this page) - SevaSetu, AI Kaushal, IIIT Lucknow

**Shubh** = lead: AI, code, merges, drives the demo. **Sugandhi** = pitch, QA, timekeeping. Details: `docs/HACKDAY.md`; beats: `docs/v8/DEMO-SCRIPT.md`; answers: `docs/v8/JUDGE-QA.md`.

## Times (IST)
| When | What |
|---|---|
| Sun 6 / Mon 7 Dec, at home | **Install on both laptops** (pre-check: `docs/v8/INSTALL-CHECKLIST.md`): clone + `setup.ps1` + one `-Stage` run in a visible window (click Allow on the Firewall prompt). After the 7 Dec 18:00 freeze, build the USB kit: `ops\make-kit.ps1` (40 s) and copy the folder to a USB stick. The kit bundles the **local `main` at build time** and `main` freezes again Wed 03:00, so Gate 3 re-checks it |
| Tue 8 Dec 08:00 / 09:00 | Report / registration closes |
| Tue 11:00 | Build starts. **No fresh clone at the venue** (the repo is about 400 MB; at the 26 KB/s measured on 5 Dec a clone takes hours). `git pull` only; if it fails, the USB kit (82 s offline, 5 Dec) |
| Tue 15:00 | **Gate 1**: stage path green live on the stage laptop, `replay` green on the second |
| Tue 18:00-19:00 | No new code after 19:00 unless it fixes a red step |
| Tue 19:00-20:00 | **Gate 2**: full timed rehearsal under 5 min |
| Wed 03:00 | `main` frozen |
| Wed 07:00-09:00 | **Gate 3**: `git pull` of frozen `main` (or clone the kit's bundle), `-Stage` green, one clean rehearsal. Compare `git rev-parse --short HEAD` with the `commit=` line in the kit's `kit.txt`; if they differ, rebuild the kit (`ops\make-kit.ps1`) |
| Wed 10:30 | Everything uploaded (portal closes **11:00**): **3-5 min video** + slides/docs (format given on the day) + repo link. Both open each upload from their own device |
| Wed 16:00-19:00 | Final demos (if selected) |

## Commands (stage laptop, PowerShell, repo root)
```
# at home (6-7 Dec), online:
git clone <repo>; cd sewacircle; git checkout main
powershell -ExecutionPolicy Bypass -File ops\setup.ps1
# at the venue: only this
git pull
# venue, git pull failed (no network): from the USB kit (E: = the stick), in an empty folder
git clone E:\sewa-kit\sewacircle-main.bundle sewacircle; cd sewacircle; git checkout main
powershell -ExecutionPolicy Bypass -File ops\setup.ps1 -Offline -Kit E:\sewa-kit   # needs Python 3.13, Windows x64
# every time:
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Stage   # internet + model
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Lan     # internet down, Wi-Fi/hotspot still joined: set SEWA_LLM_MODE=replay in .env first
powershell -ExecutionPolicy Bypass -File ops\start.ps1          # NO network joined at all: replay in .env; laptop-only, no phone scan (-Lan exits 1 without an adapter that is Up with a default gateway)
curl.exe http://127.0.0.1:8010/api/health                           # "ok": true, model, llm_mode
```
Site http://localhost:5173 (phone: the printed `Phone URL`). No backend at all: http://localhost:5173/?mock=1.
First call with the organisers' key: `docs/v8/FIRST-LIVE-CALL.md` (5 min) before `-Stage`. **Saved AI answers are per model:** if the organisers' model differs from the one the cache was warmed on (for example an OpenAI key), `-Stage` must run its prewarm on that model, so allow the extra minutes (`docs/v8/TIMINGS-GPT.md`). `-Stage` must end all green. A red "live model probe" means no model: switch to `replay` and run `-Lan` (Wi-Fi/hotspot joined) or plain `ops\start.ps1` (no network joined), do not wait it out. To reset the demo by hand during a `-Lan`/`-Stage` run, restart `ops\start.ps1 -Stage`: it resets at the end. Do not click inside the `-Stage` window (Windows QuickEdit pauses it).

## Before going on stage (5 min)
- [ ] After `-Stage` is green (it ends with a demo reset), post the scam self-test once, so beat 3b has a "rules + AI check" badge (it says "saved AI answer"; a live badge needs a new posting typed on `/post`):
  `curl.exe -s --max-time 40 -X POST -H "X-Demo-Role: organiser" -H "Content-Type: application/json" --data-binary "@ops\scam-ai-selftest.json" http://127.0.0.1:8010/api/portal/opportunities`
- [ ] Notice bar reads **"AI: live when the model answers"** (stage) or **"AI: saved answers only (replay mode)"** (offline). In replay never say "live".
- [ ] Chrome graphics acceleration ON; `chrome://gpu` says WebGL "Hardware accelerated".
- [ ] Phone on the same Wi-Fi/hotspot; Firewall prompt allowed; issue a passport, scan, "Valid". Fallback: open the verify link on the laptop.
- [ ] Do not reset the demo after issuing the passport that the judge will scan.
- [ ] Weak laptop (bench/low-end, LOW-END.md): after `-Stage` is green, open /console, /profile, /pathway, /trust and /agent once to warm the browser and vite cache, then reset the demo.
- [ ] Phone (bench/low-end, LOW-END.md): only for the passport QR / verify link (venue Wi-Fi or laptop hotspot), not the full path; keep `?mock=1` as backup.
- [ ] Passports live in memory: after any backend restart, issue the passport again before the QR beat.
- [ ] Laptop on charger; `?mock=1` tab open as a backup; slides open on the second laptop. Mock mode is read on page load: a reload or a typed URL without `?mock=1` leaves it, so use the nav links inside that tab. The bar there says "MOCK · not live"; never say "live" in it.

## Demo beats (Shubh clicks, Sugandhi calls time)
| Time | Beat | Must say |
|---|---|---|
| 0:00 | Hook | (pitch line) |
| 0:20 | Brief -> roles -> **Plan the crew** -> READY -> NOT READY gap -> drop a volunteer | "A solver, not the AI, picks the crew." |
| 1:30 | Console: Hindi sample -> Extract -> Build crew -> Evidence **Use sample notes** (greyed out unless the built crew has all four stage-crew names) -> set every hours box to 5 -> **Draft contribution cards** -> role switch to host, **Confirm** -> Verify hash chain | "Nothing is called verified without a host." |
| 2:20 | Profile + resume -> Pathway (locked internship) -> what-if -> host confirms 14 h -> unlocked | "Locked is never hidden." |
| 3:30 | Trust: held postings, badge | "A hold is a pause, not a verdict." No model: say "rules-only", recall 0.40 (set 3) |
| 3:55 | Passport QR, judge scans | "Only a pseudonymous label and confirmed hours." |
| 4:15 | Agent: mandate -> Run overnight -> Truth gate PASS -> Withdraw | "Under 18 the agent only suggests." |
| 4:50 | Close | "All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow." |
**Running long, cut in order:** Beat 5 down to 5c; 2c + 2e; 1h + ledger click. **Never cut:** READY/NOT READY, drop a volunteer, "synthetic", the scam caveat.

## If something breaks
| Symptom | Do |
|---|---|
| Red banner "The SevaSetu backend is not running or not reachable" | Restart `ops\start.ps1`; meanwhile continue in the `?mock=1` tab (no 1d gap there) |
| "AI is offline right now" box | Click **Hindi sample** (saved answer) or enter roles by hand; say "saved earlier" |
| Phone cannot load the site | Phone hotspot, re-run `-Lan`; else verify the passport on the laptop |
| An AI beat shows no result after 15 s (model slow, not dead) | Do not wait: click **Hindi sample** / sample notes (saved answer, 1 s) and say "saved earlier". The notice bar stays "live" even when the model is down; the per-answer tag is the true one. `docs/v8/FLAKY-MODEL.md` |
| "Could not decide in time" on the verdict | Say it is a time-out, not a verdict; rebuild the crew; the demo drive is small so this should not appear |
| A number a judge asks for is not in JUDGE-QA | "Not measured." Never guess |

## Judge questions
Shubh: A scam, B match/resumes, G AI wrong, H cost (Rs 13.9 per journey = Claude Sonnet 5.5 at list price, median of 3 live runs; on gpt-5.6-luna an ESTIMATE of Rs 1.4-1.6, not a measured run), I scale, J offline, F technical. Sugandhi: C design, D known limits (say them first), K vs Naukri/Internshala/MY Bharat, L data, M bias, O government, P Hindi/accessibility. The one not answering watches the time.
