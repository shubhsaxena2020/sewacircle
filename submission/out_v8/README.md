# SevaSetu submission video, v8 DRAFT

A draft for the team to review. Not uploaded or submitted anywhere. Video files are git-ignored (`submission/out_v8/*.mp4`, `raw/`, `frames/`); only the scripts, captions and narration are committed.

Files here:
- `sevasetu-demo-v8-draft.srt` - captions (the same text is also burned into the video).
- `narration.md` - timed read-aloud script for the voiceover (no voice is synthesised; the team records it).
- `encode.ps1` - encodes `raw/capture.webm` to `sevasetu-demo-v8-draft.mp4` on the Intel GPU (QSV).
- `make-captions.mjs` - builds the .srt and narration.md from the capture's cue log.
- `capture-report.json` - what the capture saw: AI sources, steps, page errors (copy of `raw/cues.json`).

## How it is made

1. **Capture** (`frontend/scripts/record-submission.mjs`): title and architecture cards (HTML, from `docs/v8/ARCHITECTURE.md` and `ONE-PAGER.md`), then the stage path of `docs/v8/DEMO-SCRIPT.md` driven against the REAL backend (no `?mock=1`), headless Chromium 1920x1080 with GPU flags. Captions are drawn into the page, so they are burned in. Cue timing is derived from word count (about 150 words a minute). The AI label said in a caption is read from the page or API in that run (live, saved, rules); the hybrid scam number is quoted only if the scam badge says the AI answer was live.
2. **Captions** (`make-captions.mjs`): writes the final `.srt` and `narration.md` from `raw/cues.json`, scaling cue times by video length / logged length (Playwright's screencast runs about 1 percent long).
3. **Encode** (`encode.ps1`): h264_qsv, 1080p, 25 fps, 4 threads, BelowNormal priority.

Cut list applied (from `DEMO-SCRIPT.md`): Beat 5 reduced to the run and 5c (truth gate), 2c (what-if) dropped, 1h (host confirm) dropped; the hash-chain line is kept. 2e (fellowship unlocked) is kept as a short cue.

## Regenerate

Needs: Playwright browsers, the shared venv, the local 9Router gateway on 127.0.0.1:20128 and `NINEROUTER_API_KEY` in the environment (never printed or committed). Take the shared lock first (`mkdir C:\Users\shubh\Projects\_sewa_e2e.lock`), remove it afterwards. Keep CPU under 75 percent: start everything BelowNormal.

```powershell
# backend in record mode (live model for new inputs, cache for repeats), scratch state dir
$env:SEWA_LLM_MODE='record'; $env:SEWA_API_PORT='8143'; $env:SEWA_DATA_DIR="$env:TEMP\sewa-video-state"
Start-Process <venv>\Scripts\python.exe -ArgumentList '-m','uvicorn','app.main:app','--port','8143' -WorkingDirectory backend
Start-Process node -ArgumentList 'node_modules/vite/bin/vite.js','--port','5343','--strictPort' -WorkingDirectory frontend
# capture (from frontend/)
$env:BASE_URL='http://127.0.0.1:5343'; $env:API_URL='http://127.0.0.1:8143'; $env:DEMO_GPU='1'
node scripts/record-submission.mjs        # writes ../submission/out_v8/raw/{capture.webm,capture.srt,narration.md,cues.json}
# captions + encode (from repo root)
node submission/out_v8/make-captions.mjs
powershell -File submission/out_v8/encode.ps1
```

LLM cache note: answers are cached by exact prompt text in `backend/data/llm_cache`. The capture types a host note and a scam posting that are new wording, so those are live calls the first time; running it again with the same wording turns them into saved answers and the captions change to say so. Change the wording (host note and the first scam variant in `record-submission.mjs`) to get a live pass again. Do not commit new cache files from a capture run.

## Caveats

- Real phone scan of the passport QR was not done; the verify link is opened on the laptop and the caption says so.
- The Hindi sample brief and role draft are saved answers in the cache; captions say so.
- Resume read is rules-only; agent tailoring is rules-only. The captions say "simple rules, no AI model" for the resume.
- All data is synthetic. Not affiliated with InMobi, the Government of Uttar Pradesh, MY Bharat or IIIT Lucknow.
