# Video v9 beats: raw captures

Raw browser captures of three new beats from `submission/out_v8/V9-DELTA-PLAN.md` section 2. Raw captures only; not edited into the video until Shubh reviews v8. The clips are git-ignored (`raw/`, `frames/`); `beats-report.json` records what was captured.

| Clip | Beat | Length |
|---|---|---|
| `raw/n1-crew-gate.webm` | N1 crew gate on /applicants: age-16 without consent blocked and "In crew" disabled; adult with self-declared first aid ticks host check, "In crew" | 21.0 s |
| `raw/n2-travel-block.webm` | N2 travel block: 38 km vs 25 km limit, tick travel-confirmed, "In crew" enables | 14.2 s |
| `raw/n3-ai-mode.webm` | N3 AI-mode badge on `/` in record mode: "AI: live when the model answers" (shown in capitals by CSS) | 7.9 s |

1920x1080, Playwright video, synthetic data, backend in `SEWA_LLM_MODE=record` on a scratch data dir. The role/404 guard (`guard()` from walk-stage.mjs) ran throughout: 0 problems.

Re-run (from `frontend/`, holding the shared e2e lock, CPU under 55 percent; ports default 8010/5173, override with API_PORT / WEB_PORT):

    node scripts/record-v9-beats.mjs

It starts its own backend and Vite at BelowNormal, seeds by API, and kills both by PID. No captions, encoding or editing is done here.
