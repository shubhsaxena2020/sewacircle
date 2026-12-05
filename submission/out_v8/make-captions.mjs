// Turns raw/cues.json (cue times on the capture's own clock) into the final .srt and narration.md, and copies the capture report.
// Playwright's screencast runs ~1 percent longer than the clock the cues were logged on, so cue times are scaled by
// (video duration / logged capture length). Checked against caption changes detected in the video (233 s logged -> 235.8 s in video).
// Run from the repo root: node submission/out_v8/make-captions.mjs
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const cues = JSON.parse(await readFile(path.join(dir, 'raw', 'cues.json'), 'utf8'))
const videoSec = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, 'raw', 'capture.webm')]).toString().trim())
const k = videoSec / (cues.total_ms / 1000)
const T = ms => Math.round(ms * k)
const p = (n, w = 2) => String(n).padStart(w, '0')
const srtTime = ms => `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms % 3600000 / 60000))}:${p(Math.floor(ms % 60000 / 1000))},${p(ms % 1000, 3)}`
const mmss = ms => `${Math.floor(ms / 60000)}:${p(Math.floor(ms % 60000 / 1000))}`
const wrap = t => t.replace(/(.{1,64})(\s+|$)/g, '$1\n').trim()

await writeFile(path.join(dir, 'sevasetu-demo-v8-draft.srt'), cues.cues.map((c, i) => `${i + 1}\n${srtTime(T(c.start))} --> ${srtTime(T(c.end))}\n${wrap(c.text)}\n`).join('\n'))
const rows = cues.cues.map(c => `| ${mmss(T(c.start))} - ${mmss(T(c.end))} | ${c.screen || ''} | ${c.text.replace(/\|/g, '/')} |`).join('\n')
await writeFile(path.join(dir, 'narration.md'), `# SevaSetu submission video, narration script (DRAFT)

For the team to read over the draft video. No voice was synthesised. Times are positions in \`sevasetu-demo-v8-draft.mp4\` (total ${mmss(T(cues.total_ms))}). The "Say" column is the on-screen caption; each cue is timed at about 150 words a minute, so read at a calm pace and let the screen action finish.

If you re-record or change the cut, regenerate this file (see README.md): the AI wording below depends on what that capture actually showed.

What this capture showed (so the lines below are true):
- Role draft on the console: ${cues.console_label ? '"' + cues.console_label + '"' : 'n/a'} (a saved answer).
- Evidence cards: ${cues.evidence_new_model_call ? 'a new live model call' : 'answered from the saved cache'} (${(cues.evidence_ms / 1000).toFixed(1)} s).
- Scam badge on the posting made for this run: "${cues.scam_badge}", ai_source = ${cues.scam_ai_source}.
- Resume read and overnight agent tailoring: simple rules, no model.

| Time | On screen | Say |
|---|---|---|
${rows}

Not in this draft: the optional measured-claim line (READY on 7 of 10 vs 1 of 10), the what-if panel, the host-confirm click on a card, the "Not valid" tamper check and the red held line of the truth gate (not reachable on the real backend). Say "synthetic" and "n = 10" if you add the measured claim.
`)
await copyFile(path.join(dir, 'raw', 'cues.json'), path.join(dir, 'capture-report.json'))
console.log(`scale ${k.toFixed(4)}; ${cues.cues.length} cues; video ${videoSec}s`)
