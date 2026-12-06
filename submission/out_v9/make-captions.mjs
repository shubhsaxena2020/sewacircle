// v9: turns raw/cues.json (cue times on the capture's own clock) into the final .srt and narration.md.
// Playwright's screencast runs ~1 percent longer than the clock the cues were logged on, so cue times are scaled by
// (video duration / logged capture length).
// Work dir (outside the repo; video files are never committed): V9_DIR, default C:/Users/shubh/Projects/_sewa_video_v9. Reads <work>/raw/{capture.webm,cues.json}.
// Run from the repo root: node submission/out_v9/make-captions.mjs
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const work = process.env.V9_DIR ?? 'C:/Users/shubh/Projects/_sewa_video_v9'
const cues = JSON.parse(await readFile(path.join(work, 'raw', 'cues.json'), 'utf8'))
const videoSec = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(work, 'raw', 'capture.webm')]).toString().trim())
const k = videoSec / (cues.total_ms / 1000)
const T = ms => Math.round(ms * k)
const p = (n, w = 2) => String(n).padStart(w, '0')
const srtTime = ms => `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms % 3600000 / 60000))}:${p(Math.floor(ms % 60000 / 1000))},${p(ms % 1000, 3)}`
const mmss = ms => `${Math.floor(ms / 60000)}:${p(Math.floor(ms % 60000 / 1000))}`
const wrap = t => t.replace(/(.{1,64})(\s+|$)/g, '$1\n').trim()

const srt = cues.cues.map((c, i) => `${i + 1}\n${srtTime(T(c.start))} --> ${srtTime(T(c.end))}\n${wrap(c.text)}\n`).join('\n')
await writeFile(path.join(work, 'sevasetu-demo-v9.srt'), srt)
await writeFile(path.join(dir, 'sevasetu-demo-v9.srt'), srt)
const rows = cues.cues.map(c => `| ${mmss(T(c.start))} - ${mmss(T(c.end))} | ${c.screen || ''} | ${c.text.replace(/\|/g, '/')} |`).join('\n')
await writeFile(path.join(dir, 'narration.md'), `# SevaSetu submission video v9, narration script

For the team to read over the video. No voice was synthesised. Times are positions in \`sevasetu-demo-v9.mp4\` (total ${mmss(T(cues.total_ms))}). The "Say" column is the on-screen caption; each cue is timed at about 150 words a minute.

What this capture showed (so the lines below are true):
- Backend mode: ${cues.health?.llm_mode ?? 'n/a'} (replay means saved answers only; no caption says an AI answer is live).
- Role draft on the console: ${cues.console_label ? '"' + cues.console_label + '"' : 'n/a'}.
- Evidence cards: ${cues.evidence_new_model_call ? 'a new model call' : 'answered from the saved cache'} (${(cues.evidence_ms / 1000).toFixed(1)} s).
- Scam badge on the posting made for this run: "${cues.scam_badge}", ai_source = ${cues.scam_ai_source}.
- Resume read and overnight agent tailoring: simple rules, no model.

| Time | On screen | Say |
|---|---|---|
${rows}
`)
await copyFile(path.join(work, 'raw', 'cues.json'), path.join(dir, 'capture-report.json'))
console.log(`scale ${k.toFixed(4)}; ${cues.cues.length} cues; video ${videoSec}s`)
