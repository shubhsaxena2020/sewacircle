# SevaSetu submission video v9 (local only, never uploaded by the agent)

Capture of the app at origin/main c1abc2b in replay mode (saved answers only), 1080p, about 4:46. Video files are git-ignored; this folder holds only scripts, captions, narration and the capture report.

- `run-v9.ps1 -App <worktree of origin/main>`: bounded wait for the shared e2e lock, servers on 8075/5235, capture, captions, encode. Output goes to `C:\Users\shubh\Projects\_sewa_video_v9` (outside the repo).
- `make-captions.mjs`, `encode.ps1`: as in v8, with the work dir taken from `V9_DIR`.
- `sevasetu-demo-v9.srt`, `narration.md`, `capture-report.json`: what the capture said and saw.

Changes from v8: DRAFT badge and "DRAFT for team review" prefixes removed; scam caption says "a model answer" (saved: "a model answer (saved earlier)"); under-18 agent line added; N1 crew gate, N2 travel block and N3 AI-mode badge are driven inside the capture (not spliced clips) so they carry the same burned-in captions; closing card carries "All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow."
Replay mode: the capture fails if any caption says an AI answer is "live" (the solver "re-runs live" is fine). The scam setup posts the ops/scam-ai-selftest.json posting first so the saved AI check shows.
