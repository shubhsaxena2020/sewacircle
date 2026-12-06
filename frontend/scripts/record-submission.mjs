// Scripted capture of the SevaSetu submission-video DRAFT: title + architecture cards, then the stage path of
// docs/v8/DEMO-SCRIPT.md driven against the REAL backend (no ?mock=1), burned-in captions, 1080p.
// Run from frontend/ (needs the API and vite already running; see submission/out_v8/README.md):
//   BASE_URL=http://127.0.0.1:5343 DEMO_GPU=1 node scripts/record-submission.mjs
// Outputs (OUT_DIR, default ../submission/out_v8/raw): capture.webm, cues.json (caption cues, steps, AI sources), capture.srt, narration.md
// Honesty: AI labels in captions come from what the page / API actually reported in this run, never typed in.
import { chromium } from 'playwright'
import path from 'node:path'
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises'

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5343'
const api = process.env.API_URL ?? 'http://127.0.0.1:8143'
const out = path.resolve(process.env.OUT_DIR ?? '../submission/out_v8/raw')
const cacheDir = path.resolve('../backend/data/llm_cache')
const gpu = process.env.DEMO_GPU === '1'
const KEEP = new Set((process.env.KEEP ?? '2e').split(',').filter(Boolean)) // optional beats to keep back from the cut list: 2c,2e,1h
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
const WPS = 2.5 // read-aloud pace used to time every cue
await mkdir(out, { recursive: true })

const browser = await chromium.launch({ headless: process.env.DEMO_HEADED !== '1', args: gpu ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] : [] })
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
await context.addInitScript(() => {
  try { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'stage-youth') } catch { /* ignore */ }
  const mk = () => {
    if (document.getElementById('demo-cap') || !document.documentElement) return
    const root = document.documentElement
    const cap = document.createElement('div'); cap.id = 'demo-cap'
    cap.style.cssText = 'position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:2147483647;max-width:1560px;min-width:320px;padding:14px 30px;background:rgba(20,16,12,.90);color:#fff6e2;font:600 32px/1.32 system-ui,Segoe UI,sans-serif;border-radius:10px;text-align:center;pointer-events:none;transition:opacity .25s;box-shadow:0 4px 24px rgba(0,0,0,.45)'
    const t = sessionStorage.getItem('demo-cap') || ''; cap.textContent = t; cap.style.opacity = t ? '1' : '0'
    const bd = document.createElement('div'); bd.id = 'demo-badge'
    bd.style.cssText = 'position:fixed;left:14px;bottom:10px;z-index:2147483647;padding:4px 12px;background:rgba(20,16,12,.78);color:#e9d9b8;font:500 16px system-ui,sans-serif;border-radius:6px;pointer-events:none'
    bd.textContent = ''; bd.style.display = 'none'   // v9: the DRAFT badge is off for the submission take
    const cur = document.createElement('div'); cur.id = 'demo-cur'
    cur.style.cssText = 'position:fixed;left:-50px;top:-50px;width:22px;height:22px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;border-radius:50%;background:rgba(255,196,80,.85);border:2px solid #3a2a10;transition:transform .12s'
    root.append(cap, bd, cur)
    addEventListener('mousemove', e => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px' }, true)
    addEventListener('mousedown', () => { cur.style.transform = 'scale(.6)' }, true)
    addEventListener('mouseup', () => { cur.style.transform = 'scale(1)' }, true)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mk); else mk()
  new MutationObserver(mk).observe(document, { childList: true })
})
const page = await context.newPage()
const problems = []
page.on('pageerror', e => problems.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
page.on('response', r => { if (r.status() >= 400 && !/\/@fs\/.*\.(woff2?|ttf)$/.test(r.url()) && !r.url().endsWith('/__card')) problems.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname) })

// ---- AI source log: every API answer that says where it came from
const aiLog = []
page.on('response', async r => {
  const u = new URL(r.url()); if (!u.pathname.startsWith('/api/') || r.request().method() === 'OPTIONS') return
  if (!/extract-roles|evidence|portal\/(opportunities|voice|interview|resume)|agent\/(tailor|research|run)|scam/.test(u.pathname)) return
  try {
    const j = await r.json(); const m = j.meta ?? j
    const src = j.ai_source ?? m.ai_source ?? j.scam_check ?? null
    if (src || m.model || m.cached !== undefined) aiLog.push({ t: Math.round(now()), path: u.pathname, ai_source: src, cached: m.cached ?? null, model: m.model ?? j.ai_review?.model ?? null })
  } catch { /* not json */ }
})

let t0 = 0
const now = () => performance.now() - t0
const steps = []
const cues = []
let cur = null, minEnd = 0
const wait = ms => new Promise(r => setTimeout(r, ms))
const settle = async () => { const d = minEnd - now(); if (d > 0) await wait(d) }
const setCap = async text => { await page.evaluate(t => { sessionStorage.setItem('demo-cap', t); const c = document.getElementById('demo-cap'); if (c) { c.textContent = t; c.style.opacity = t ? '1' : '0' } }, text) }
// say(): wait out the previous cue's reading time, then show the next one. `screen` = what is on screen (for narration.md only).
const say = async (text, { screen = '', min = 0 } = {}) => {
  await settle()
  if (cur) { cur.end = Math.round(now()); cues.push(cur) }
  cur = text ? { start: Math.round(now()), end: 0, text, screen } : null
  await setCap(text)
  minEnd = now() + (text ? Math.max(2500, (text.split(/\s+/).length / WPS) * 1000, min) : 0)
}
const badge = async on => { await page.evaluate(v => { sessionStorage.setItem('demo-badge', v ? '1' : '0'); const b = document.getElementById('demo-badge'); if (b) b.style.display = v ? 'block' : 'none' }, on) }
const step = async (name, fn) => {
  const s = performance.now(); let ok = true, error = null, info = null
  try { info = (await fn()) ?? null } catch (e) { ok = false; error = String(e.message ?? e).split('\n')[0].slice(0, 300) }
  steps.push({ name, at_ms: Math.round(now()), ms: Math.round(performance.now() - s), ok, error, info })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${String(Math.round(performance.now() - s)).padStart(6)} ms  ${name}${info ? '  => ' + info : ''}${error ? '  -> ' + error : ''}`)
}
const T = 25000, TAI = 150000
const text = async loc => ((await loc.first().innerText()).replace(/\s+/g, ' ').trim())
const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }
const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: T }); await wait(500) }
const glide = async (sel, ms = 1800) => {
  const target = await page.locator(sel).first().evaluate(n => Math.max(0, n.getBoundingClientRect().top + scrollY - 90))
  const start = await page.evaluate(() => scrollY); const n = Math.max(1, Math.round(ms / 40))
  for (let i = 1; i <= n; i++) { const t = i / n; const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; await page.evaluate(y => scrollTo(0, y), start + (target - start) * e); await wait(40) }
}
const cacheCount = async () => (await readdir(cacheDir).catch(() => [])).length
const hdr = { 'X-Demo-Role': 'organiser' }

// ---- cards (served from the site origin so the caption overlay and sessionStorage work on them)
let cardHtml = ''
await page.route('**/__card', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: cardHtml }))
const css = `*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;background:#1b1612;color:#fff6e2;font-family:system-ui,Segoe UI,sans-serif;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:60px 90px 170px}
h1{font-size:112px;margin:0 0 10px;letter-spacing:1px;color:#ffd48a}h2{font-size:54px;margin:0 0 30px;color:#ffd48a}.sub{font-size:34px;color:#e9d9b8;margin:0 0 40px;text-align:center}
.trio{display:flex;gap:30px;margin:10px 0 40px}.trio div{background:#2b231b;border:2px solid #5a4630;border-radius:14px;padding:22px 34px;font-size:38px;font-weight:700;text-align:center}.trio small{display:block;font-size:24px;font-weight:400;color:#d8c7a3;margin-top:8px}
.foot{position:absolute;top:34px;left:0;right:0;text-align:center;font-size:22px;color:#bfae8a}.draft{color:#ff9d7a;font-weight:700}
.grid{display:flex;gap:18px;align-items:stretch;width:100%}.col{flex:1;background:#2b231b;border:2px solid #5a4630;border-radius:14px;padding:18px 20px}.col h3{margin:0 0 10px;font-size:30px;color:#ffd48a}.col h4{margin:0 0 12px;font-size:19px;font-weight:500;color:#bfae8a}.col li{font-size:21px;line-height:1.3;margin:0 0 7px;list-style:none;padding-left:0}.col ul{padding:0;margin:0}
.col.ai{border-color:#c8814a}.col.det{border-color:#6fae7a}.ar{display:flex;align-items:center;font-size:44px;color:#ffd48a}.note{margin-top:22px;font-size:24px;color:#d8c7a3;text-align:center}
.cmp{display:flex;gap:40px;margin:6px 0 24px}.box{background:#2b231b;border:2px solid #5a4630;border-radius:14px;padding:22px 36px;text-align:center;min-width:560px}.box b{display:block;font-size:76px;line-height:1.05}.box span{font-size:26px;color:#d8c7a3}.bad b{color:#ff9d7a}.good b{color:#8fe0a0}
ul.cv{font-size:25px;line-height:1.4;color:#e9d9b8;max-width:1500px;margin:0;padding-left:30px}`
const titleCard = () => `<style>${css}</style><div class="foot">Team Strangers · AI Kaushal Hackathon 2026 · UC16 · all data synthetic · not affiliated with InMobi, the Government of Uttar Pradesh, MY Bharat or IIIT Lucknow</div>
<h1>SevaSetu</h1><p class="sub">From willing young volunteers to a crew that can actually run, and a record of who really did what</p>
<div class="trio"><div>AI reads and drafts<small>Hindi / English briefs, evidence notes</small></div><div>A solver decides<small>OR-Tools CP-SAT, READY or NOT READY</small></div><div>A person approves<small>nothing is verified without a host</small></div></div>`
const archCard = () => `<style>${css}</style><div class="foot">architecture, from docs/v8/ARCHITECTURE.md</div><h2>Architecture</h2>
<div class="grid"><div class="col"><h3>React UI</h3><h4>Vite, react-router, English + Hindi</h4><ul><li>Story, Youth, Applicants</li><li>Console: roles, crew, evidence, ledger, eval</li><li>Pathway, Profile, Agent, Post, Trust, Passport verify</li><li>?mock=1: emergency fallback, no backend</li></ul></div><div class="ar">&rarr;</div>
<div class="col"><h3>FastAPI</h3><h4>/api proxy</h4><ul><li>Core: tasks, extract-roles, roster, evidence, ledger, eval</li><li>Apply loop, trust (report and hold)</li><li>Portal and Agent routers</li><li>Public passport verify for a phone</li></ul></div><div class="ar">&rarr;</div>
<div class="col det"><h3>Deterministic engines</h3><h4>these decide</h4><ul><li>CP-SAT solver + READY verdict</li><li>Evidence rules + hash-chained ledger</li><li>Explained % match + what-if</li><li>Truth gate for tailored resumes</li><li>Scam shield rules</li><li>HMAC-signed Seva Passport</li></ul></div><div class="ar">&harr;</div>
<div class="col ai"><h3>LLM layer</h3><h4>this reads and drafts</h4><ul><li>Names, phone, email masked first</li><li>record / replay / live, answers cached on disk</li><li>Gateway model (cc/claude-sonnet-5-5) with fallbacks, or an OpenAI switch</li><li>Every AI step has a rules fallback</li></ul></div></div>
<p class="note">State is in memory in one process. No real authentication, no database: stated limits, not hidden ones.</p>`
const fabCard = () => `<style>${css}</style><div class="foot">backend/eval/portal/results/tailor-2026-12-05.md</div><h2>Why the truth gate: lines with an invented fact</h2>
<div class="cmp"><div class="box bad"><span>Naive AI rewrite prompt</span><b>32.0% / 37.4%</b><span>of lines (57/178 dev, 64/171 blind); every resume (12/12, 12/12)</span></div><div class="box good"><span>Rules path with the truth gate</span><b>0 / 0</b><span>of 157 dev lines and 80 blind lines (48 + 21 resumes)</span></div></div>
<ul class="cv"><li>Naive rewrite: 12 + 12 resume and posting pairs, one model (Claude Sonnet 5.5). Gate path: 48 + 21 pairs. Synthetic profiles. Zero means none in this sample, not none in general.</li><li>The naive rate is mostly generic-word embellishment; only a few invented numbers or names. The checker is rule-based and shares the notion of "claim" with the gate.</li><li>The gate also held 7 lines the checker finds traceable (false holds).</li><li>ATS keyword coverage did not improve on the synthetic set (0.139 to 0.139 dev). We do not claim an ATS gain.</li></ul>`
// Figures copied from backend/eval/scam/BLIND3_RESULT.md + BLIND4_RESULT.md (raw: blind3/4_score_output.txt) and worded as the deck (docs/pitch/SOURCES.md row 8).
const scamCard = () => `<style>${css}</style><div class="foot">backend/eval/scam/BLIND3_RESULT.md, BLIND4_RESULT.md</div><h2>Scam shield: two blind test sets</h2>
<div class="cmp"><div class="box bad"><span>Rules alone</span><b>40% / 80%</b><span>of scams caught (6/15 on set 3, 12/15 on set 4)</span></div><div class="box good"><span>Rules plus AI, as the app runs</span><b>15/15 / 15/15</b><span>scams held on both sets</span></div></div>
<ul class="cv"><li>2 sets x 30 synthetic postings, 15 scams and 15 legitimate in each. Written by LLMs (set 3 by a Claude model, set 4 by a GPT-family model), judged by Claude, so probably optimistic.</li><li>Recall 1.0 means "at least about 0.80" at 95%. Both sets are spent.</li><li>1 false hold in 30 legit postings (1/15 on set 3, 0/15 on set 4): a government notice on set 3 with an exam fee. By design the AI cannot release a rules hold; a person does.</li><li>With no model reachable the app falls back to rules and says so.</li></ul>`
const closeCard = () => `<style>${css}</style><h1>SevaSetu</h1><p class="sub">AI reads and drafts. A solver decides. A person approves.<br>Nothing is called verified without a host.</p>
<p class="sub" style="font-size:30px;color:#bfae8a;max-width:1400px">Team Strangers · AI Kaushal Hackathon 2026 · UC16. All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow.</p>`
const showCard = async fn => { await settle(); cardHtml = fn(); await page.goto(`${base}/__card`, { waitUntil: 'load' }) }

// ---- Setup, NOT recorded: clean state, then put one scam posting on the Trust page so its badge is real.
await page.request.post(`${api}/api/demo/reset`, { headers: hdr })
const health = await (await page.request.get(`${api}/api/health`)).json()
console.log('health', JSON.stringify(health))
const selftest = {
  type: 'job', title: 'Sample: Back-office helper, work from home', org_name: 'Home Office Desk (sample)', mode: 'remote',
  summary: 'Simple back-office work. Before your first assignment our team sends a starter bundle; send the bundle charge to the coordinator and work starts the same day.',
  pay: { kind: 'salary', amount_min: 15000, amount_max: 15000, period: 'month' }, min_age: 18,
}
const opsSelftest = process.env.SELFTEST_JSON ? JSON.parse(await readFile(process.env.SELFTEST_JSON, 'utf8')) : null   // v9: the posting ops/RUN_SHEET uses for the AI-check self-test (a saved answer exists for it in replay mode)
const variants = [
  ...(opsSelftest ? [opsSelftest] : []),
  { ...selftest, title: 'Sample: Data entry helper, work from home', summary: 'Easy data entry from home. To release your login and first batch, our desk asks for a modest one-time starter-kit fee to be paid to the coordinator, and work begins the same day.' },
  selftest,
]
let posted = null
for (const v of variants) {
  const r = await page.request.post(`${api}/api/portal/opportunities`, { headers: hdr, data: v, timeout: 150000 })
  const j = await r.json().catch(() => ({}))
  posted = { title: v.title, status: r.status(), scam_check: j.scam_check ?? null, held: j.held ?? null, model: j.ai_review?.model ?? null, ai_source: j.ai_source ?? null }
  console.log('scam setup post', JSON.stringify(posted))
  if (j.held && /AI/.test(String(j.scam_check ?? ''))) break   // keep trying variants until the AI check (live or saved) ran; every posting is a synthetic sample
}

const cacheBefore = await cacheCount()
await page.screencast.start({ path: path.join(out, 'capture.webm'), size: { width: 1920, height: 1080 }, quality: 92 })
t0 = performance.now()

// ======================= OVERVIEW =======================
await showCard(titleCard)
await say('A district organiser has willing young volunteers and a task.', { screen: 'Title card' })
await say('The hard part is turning them into a crew that can actually run, and later showing who really did what. That is SevaSetu.', { screen: 'Title card' })
await say('AI reads and drafts. A solver decides. A person approves.', { screen: 'Title card' })

// ======================= ARCHITECTURE =======================
await showCard(archCard)
await say('Deterministic engines decide: a CP-SAT solver picks the crew, rules check the evidence, a truth gate checks resume lines.', { screen: 'Architecture diagram' })
await say('The AI layer only reads and drafts. Personal details are masked before any model call, and every AI step has a rules fallback.', { screen: 'Architecture diagram' })
await say('State is in memory and there is no real authentication: stated limits.', { screen: 'Architecture diagram' })
await say('')   // keep the card on screen while this line is read, then clear the caption and close the cue (audit: it used to play over the Story page; the .srt kept it until the next cue)

// ======================= BEAT 1: V0 core =======================
await badge(false)
// ---- v9 N3: the AI-mode badge in the notice bar (shown on /pathway: the Story hero hides the bar). The caption quotes what the page itself says; in a replay capture it must never say "live".
let aiModeText = null
await step('N3 ai-mode badge', async () => {
  await go('/pathway')
  const b = page.getByTestId('ai-mode'); await b.waitFor({ timeout: T }); const raw = (await b.innerText()).replace(/\s+/g, ' ').trim()
  const mode = await b.getAttribute('data-mode'); if (health.llm_mode === 'replay' || mode === 'replay') { if (/live/i.test(raw)) throw new Error('replay capture but badge says live: ' + raw) }
  aiModeText = raw.replace(/^·\s*/, '').toLowerCase().replace(/^ai/, 'AI')
  await page.evaluate(() => { scrollTo(0, 0); const n = document.querySelector('.notice'); if (n) { n.style.fontSize = '26px'; n.style.padding = '16px 48px'; n.style.outline = '3px solid #ffd48a'; n.style.outlineOffset = '-3px' } })   // zoom on the bar (about 2x), as V9-DELTA-PLAN N3 asks
  const box = await b.boundingBox(); if (!box || box.y < 0 || box.y + box.height > 1080) throw new Error('AI-mode badge is not in view')
  return `${raw} (data-mode=${mode})`
})
await say(`The bar says whether new inputs can reach the model right now. Here it reads "${aiModeText}".`, { screen: 'Notice bar (zoomed): AI-mode badge' })
await settle()   // keep the zoomed bar on screen until the caption has been read
await say('')   // close the cue here, so it does not play over the Story page
await step('open / (Story)', async () => { await go('/'); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: T }) })
await wait(1500)
await glide('#brief'); await wait(500)   // audit 5 Dec: the brief caption used to start over the 'Many said yes' section
await say('AI reads the Hindi brief and proposes roles. Each role points at the words it came from.', { screen: 'Story page, section "brief": click a highlighted phrase' })
await step('1a brief: click a phrase', async () => { await glide('#brief'); await wait(700); const ph = page.locator('.phrase').first(); if (await ph.count()) await ph.click() })
await say('A solver, not the AI, picks the crew from people who opted in, weighing skills, availability and travel.', { screen: 'Section "crew": click Plan the crew' })
await step('1b Plan the crew', async () => { await glide('#crew'); await wait(500); await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
await say('READY means every essential role is filled and every critical role has a standby.', { screen: 'Section "verdict"' })
await step('1c verdict', async () => { await glide('#verdict'); await page.locator('#verdict').waitFor({ timeout: T }) })
await say('A drive that cannot run says NOT READY and writes the recruit request: who is missing, which skill, which slot.', { screen: 'Section "gap" (task-05)' })
await step('1d gap + recruit request', async () => { await glide('#gap'); await page.locator('#gap .recruit li').first().waitFor({ timeout: T }) })
await say('Someone drops out. The plan re-runs live and says honestly what is still missing.', { screen: 'Section "dropout": click drop a volunteer' })
await step('1e dropout', async () => { await glide('#dropout'); await wait(500); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }) })

// ======================= BEAT 1b: console =======================
await say('The same flow for real work. AI drafts, a person reviews.', { screen: 'Console: Hindi sample, Extract roles, Build crew' })
let consoleLabel = null
await step('1f console: Hindi sample, Extract roles, Build crew', async () => {
  await go('/console')
  await page.getByRole('button', { name: 'Hindi sample' }).click(); await wait(600)
  await page.getByRole('button', { name: 'Extract roles' }).click()
  await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: TAI }); await wait(1200)
  consoleLabel = await text(page.locator('.info-strip'))
  return consoleLabel
})
if (consoleLabel) await say(/saved earlier/i.test(consoleLabel) ? 'The role draft on screen is a saved model answer, labelled as saved.' : /Read by the AI model/i.test(consoleLabel) ? 'The role draft on screen was read by the model just now, live.' : /simple rules/i.test(consoleLabel) ? 'This draft was read by simple rules, no AI model.' : 'AI drafts the roles; a person confirms or edits them.', { screen: 'Console role draft with its AI label' })
await settle()   // the label stays on screen while its caption is read (audit: the crew page used to replace it)
await step('1f2 Build crew', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }) })
const cc0 = await cacheCount()
await say('After the drive the host fills in the notes, here the prepared sample, and the AI drafts a contribution card for each volunteer. Rules check every card against the attendance sheet.', { screen: 'Console, Evidence tab: type host notes, Draft contribution cards' })
let evidenceMs = 0
let flagMsgs = []
let cardSrc = null
await step('1g evidence: draft contribution cards', async () => {
  const nav = page.getByRole('navigation', { name: 'Organiser console' })
  await nav.getByRole('button', { name: /Evidence/ }).click(); await wait(600)
  const sampleBtn = page.getByRole('button', { name: 'Use sample notes' })
  await sampleBtn.waitFor({ timeout: T }); await sampleBtn.click(); await wait(500)   // the stage path: the button fills the prepared notes exactly (ops/demo-inputs.json)
  const notes = await page.getByLabel('Host notes').inputValue()
  if (!/Kabir Z\. claimed 8 hours; the paper sheet shows 5\.$/.test(notes)) throw new Error('sample notes not filled: ' + notes)
  for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
  const s = performance.now()
  await page.getByRole('button', { name: 'Draft contribution cards' }).click(); await page.locator('.contribution-card').first().waitFor({ timeout: TAI })
  evidenceMs = Math.round(performance.now() - s); await wait(800)
  await glide('.contribution-card'); await wait(700)   // card bodies (hours, flag reasons) on screen, not cut off at the bottom
  flagMsgs = await page.locator('.contribution-card .flag-list p').allInnerTexts()
  const lab = page.getByTestId('draft-ai-source'); cardSrc = (await lab.count()) ? await lab.getAttribute('data-ai-source') : null   // the page's own live/saved label
  return `draft took ${evidenceMs} ms; flags: ${flagMsgs.join(' | ') || 'none'}; ` + await text(page.locator('.contribution-card .card-top'))
})
const evidenceNew = (await cacheCount()) > cc0
// The flag sentence is built from the flag messages the capture actually saw on screen, never from what the script hoped for.
const overHours = flagMsgs.map(m => m.match(/^Claims (\d+(?:\.\d+)?) hours but attendance records at most (\d+(?:\.\d+)?)/)).find(Boolean)
const flagLine = overHours ? ` A card claims ${overHours[1]} hours where the sheet records ${overHours[2]}, so rules flagged it for the host.`
  : flagMsgs.length ? ' Rules flagged some cards for a host to review, and each card says why.' : ' No card was flagged this time.'
// The live/saved sentence follows the label on screen; the cache count is only a cross-check (a mismatch fails the capture).
if (cardSrc && (cardSrc === 'live') !== evidenceNew) throw new Error(`card label ${cardSrc} disagrees with the cache count (new call: ${evidenceNew})`)
await say((cardSrc === 'live' ? 'The label says these cards were drafted by the model just now.' : cardSrc === 'saved' ? 'The label says these cards came from a saved model answer.' : 'These cards were drafted by fixed rules, and the page says so.') + flagLine, { screen: `Contribution cards; flags seen: ${flagMsgs.join(' | ') || 'none'}` })
if (KEEP.has('1h')) {
  await say('Only a host can confirm. Nothing is called verified without one.', { screen: 'Role switch to host, click Confirm on a card' })
  await step('1h host confirms a card', async () => { await setRole('host'); await page.getByRole('button', { name: 'Confirm', exact: true }).first().click(); await page.locator('.contribution-card', { hasText: /confirmed/i }).first().waitFor({ timeout: T }); await setRole('organiser') })
}
await say('Every decision is in a hash-chained log. It shows edits, not truth. Truth comes from the host.', { screen: 'Ledger tab: Verify hash chain' })
await step('1i ledger verify', async () => {
  const nav = page.getByRole('navigation', { name: 'Organiser console' })
  await nav.getByRole('button', { name: /Ledger/ }).click(); await wait(500)
  await page.getByRole('button', { name: 'Verify hash chain' }).click(); await page.getByText('Chain verified').first().waitFor({ timeout: T })
})

// ======================= v9 N1 + N2: crew gate and travel block (Applicants) =======================
let gateSeed = null, gateIds = null
await step('N1 seed applicants (API, not shown)', async () => {
  const tasks = await (await page.request.get(`${api}/api/tasks`)).json()
  const DEHAT = { lat: 26.43, lon: 79.95, district: 'Kanpur Dehat', available_slots: ['sat_morning', 'sun_morning'] }
  const MINOR = { age: 16, skills: ['teaching_literacy'], interests: ['education'], ...DEHAT }, MEDIC = { age: 22, skills: ['first_aid'], interests: ['health'], ...DEHAT }
  for (const t of tasks) {
    const a = await page.request.post(`${api}/api/youth/apply`, { data: { youth_id: 'v9-minor', profile: MINOR, task_id: t.id, lang: 'en' } }); if (!a.ok()) continue
    const b = await page.request.post(`${api}/api/youth/apply`, { data: { youth_id: 'v9-medic', profile: MEDIC, task_id: t.id, lang: 'en' } })
    if (!b.ok()) { await page.request.post(`${api}/api/youth/applications/${(await a.json()).id}/withdraw`, { data: { youth_id: 'v9-minor' } }); continue }
    const far = t, FAR = { age: 23, skills: ['teaching_literacy'], interests: ['education'], available_slots: [far.slot], lat: far.lat + 1.5 * far.max_travel_km / 111, lon: far.lon, district: far.district }
    const fr = await page.request.post(`${api}/api/youth/apply`, { data: { youth_id: 'v9-far', profile: FAR, task_id: t.id, lang: 'en' } }); if (!fr.ok()) throw new Error('far applicant refused: ' + await fr.text())
    gateSeed = t.id; gateIds = { minor: (await a.json()).id, medic: (await b.json()).id, far: (await fr.json()).id }; return t.id
  }
  throw new Error('no drive both synthetic applicants can apply to')
})
const guardRole = async name => { if (await page.getByTestId('role-denied').count()) problems.push(`${name}: role banner shown`); if (await page.getByTestId('not-found').count()) problems.push(`${name}: 404 page`) }
const pointAt = async (loc, ms = 1500) => { await loc.scrollIntoViewIfNeeded(); await loc.hover(); await wait(ms) }
await say('A 16-year-old without guardian consent cannot be seated. A first-aid skill that is only self-declared needs a host\'s check.', { screen: '/applicants: minor card blocked, adult card needs the host-check box' })
await step('N1 crew gate', async () => {
  await go('/applicants'); await page.getByRole('combobox', { name: 'Drive or opportunity' }).selectOption(gateSeed); await wait(1200); await guardRole('applicants')
  const minorCard = page.locator(`[data-applicant="${gateIds.minor}"]`), medicCard = page.locator(`[data-applicant="${gateIds.medic}"]`)
  await minorCard.waitFor({ timeout: T }); await medicCard.waitFor({ timeout: T })
  const mBlock = minorCard.locator('[data-testid="crew-block"][data-code="needs_guardian_consent"]'); await mBlock.waitFor({ timeout: T })
  await pointAt(minorCard, 1000); await pointAt(mBlock, 1800)
  const mIn = minorCard.getByRole('button', { name: 'In crew', exact: true }); if (!(await mIn.isDisabled())) throw new Error('minor In crew is not disabled')
  await pointAt(mIn, 1200)
  const hBlock = medicCard.locator('[data-testid="crew-block"][data-code="needs_host_check"]'); await hBlock.waitFor({ timeout: T })
  await pointAt(hBlock, 1800)
  const inCrew = medicCard.getByRole('button', { name: 'In crew', exact: true }); if (!(await inCrew.isDisabled())) throw new Error('adult In crew not disabled before host check')
  await medicCard.getByTestId('host-checked').hover(); await wait(700); await medicCard.getByTestId('host-checked').check(); await wait(1000)
  if (await medicCard.getByTestId('travel-confirmed').count()) { await medicCard.getByTestId('travel-confirmed').check(); await wait(700) }
  if (await inCrew.isDisabled()) throw new Error('adult In crew still disabled after host check')
  await pointAt(inCrew, 1000); await inCrew.click()
  await page.locator(`[data-applicant="${gateIds.medic}"][data-status="in_crew"]`).waitFor({ timeout: T }); await wait(1500); await guardRole('adult in crew')
})
await say('Someone far beyond the drive\'s travel limit is seated only after the organiser confirms the travel.', { screen: '/applicants: travel-limit block, tick travel confirmed, In crew enables' })
await step('N2 travel block', async () => {
  const farCard = page.locator(`[data-applicant="${gateIds.far}"]`); await farCard.waitFor({ timeout: T })
  const farBlock = farCard.locator('[data-testid="crew-block"][data-code="beyond_travel_limit"]'); await farBlock.waitFor({ timeout: T })
  await pointAt(farCard, 1000); await pointAt(farBlock, 1800)
  const farIn = farCard.getByRole('button', { name: 'In crew', exact: true }); if (!(await farIn.isDisabled())) throw new Error('far In crew not disabled')
  await farCard.getByTestId('travel-confirmed').hover(); await wait(700); await farCard.getByTestId('travel-confirmed').check(); await wait(1000)
  if (await farIn.isDisabled()) throw new Error('In crew still disabled after travel confirmed')
  await pointAt(farIn, 1500); await guardRole('travel confirmed')
})
// ======================= BEAT 2: pathway =======================
await say('A young person uploads a resume. We list each fact we read from it.', { screen: '/profile: age 19, Education + Health, Sat morning, upload resume' })
await step('2a profile + resume', async () => {
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Sat morning' }).click(); await wait(400)
  await page.getByTestId('resume-file').setInputFiles(fixture)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor({ timeout: TAI })
  await page.getByTestId('facts').scrollIntoViewIfNeeded(); await wait(800)
})
await say('Six kinds of opportunity. The data internship is locked: it needs 8 verified hours and the person has 0. A locked card stays visible.', { screen: '/pathway: locked Community data internship (needs 8 verified hours)' })
await step('2b pathway', async () => { await go('/pathway'); await page.locator('.pw-card').first().waitFor({ timeout: T }); const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'true') throw new Error('data internship is not locked at 0 h'); await c.evaluate(el => el.scrollIntoView({ block: 'center' })); return await text(c.locator('.pw-locked')).catch(() => null) })
if (KEEP.has('2c')) {
  await say('What if they learn one more skill? The same match engine is re-run on a copy and shows what opens up.', { screen: 'What-if panel: click the first skill chip' })
  await step('2c what-if', async () => { await page.getByTestId('whatif-panel').scrollIntoViewIfNeeded(); await page.getByTestId('whatif-chips').locator('button').first().click(); await page.getByTestId('whatif-headline').waitFor({ timeout: T }) })
}
await say('A host confirms 14 hours. That, not a self-claim, builds the verified record.', { screen: '/profile as host: 14 h, Hygiene volunteer, Confirm hours' })
await step('2d host confirms 14 h', async () => {
  await setRole('host'); await go('/profile')
  const sel = page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select'); await sel.selectOption({ index: 1 })
  await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
  await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
  await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
  await page.locator('.pf-host').scrollIntoViewIfNeeded(); await wait(700)
  await page.getByRole('button', { name: 'Confirm hours' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T }); await wait(800)
})
await step('2e internship unlocked', async () => {
  await setRole('organiser'); await go('/pathway')
  const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'false') throw new Error('data internship did not unlock after 14 h')
  if (KEEP.has('2e')) { await c.evaluate(el => el.scrollIntoView({ block: 'center' })); await say('The internship unlocked.', { screen: '/pathway as organiser: Community data internship open' }); await wait(1500) }
})

// ======================= BEAT 3: scam shield =======================
await say('Postings that look like fee or deposit scams are held for a person to check. A hold is a pause, not a verdict.', { screen: '/trust: postings held by the scam shield' })
let badgeText = null, badgeSrc = null, pickIdx = 0
await step('3a /trust held postings', async () => {
  await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T })
  await page.getByTestId('scam-held').evaluate(el => el.scrollIntoView({ block: 'start' })); await page.evaluate(() => scrollBy(0, -170)); await wait(600)
  // The Trust page also lists labelled sample holds; point at the posting this run created (the one a model read), if any.
  const all = page.getByTestId('scam-check'); const n = await all.count(); const texts = []
  let pick = -1
  for (let i = 0; i < n; i++) { const t = (await all.nth(i).innerText()).replace(/\s+/g, ' ').trim(); texts.push(t); if (pick < 0 && /rules \+ AI check/i.test(t)) pick = i }
  if (pick < 0) pick = 0
  pickIdx = pick; badgeText = texts[pick] ?? null; badgeSrc = n ? await all.nth(pick).getAttribute('data-ai-source') : null
  return `${n} badges [${texts.join(' | ')}]; shown: ${badgeText}; ai_source=${badgeSrc}`
})
const hybrid = /rules \+ AI check/i.test(badgeText ?? '')
// The scam eval card is measured offline (BLIND3/BLIND4), so it is shown whenever this capture's badge shows the AI check, live or saved.
// Audit 5 Dec: the old live-only test fell through to "no model answered here" when the badge said "saved AI answer", which was false.
await say(hybrid ? `The badge on this held posting reads "${(badgeText ?? '').split(' · ').slice(0, 2).join(' · ')}"${badgeSrc === 'live' ? ', a model answer' : badgeSrc === 'saved' ? ', a model answer (saved earlier)' : ''}.` : 'The badge on this held posting reads rules-only check: no model answered here.', { screen: 'Badge on the held posting' })
await step('3b scroll to the posting a model read', async () => { await page.getByTestId('scam-check').nth(pickIdx).evaluate(el => el.scrollIntoView({ block: 'center' })) })
await say(hybrid
  ? 'The other held postings show rules-only check: rules alone held them, and each badge says which check ran.'
  : 'No model answered here, so rules alone held these postings, and each badge says so.', { screen: 'Trust page' })
if (hybrid) {   // the measured numbers go on screen as a card, so the caption only says what the card shows
  await showCard(scamCard)
  await say('On two blind sets of 30 synthetic postings, rules plus AI held all 15 scams both times; rules alone caught 40 and 80 percent. The sets were written by LLMs, so treat this as optimistic.', { screen: 'Slide: scam shield blind sets, with caveats' })
}

// ======================= BEAT 4: passport =======================
await say('The verified record becomes a signed passport with a QR. It shows a pseudonym and the confirmed hours and work, never a name.', { screen: '/profile: Issue my passport' })
let href = null
await step('4a issue passport', async () => {
  await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T })
  if (!await page.getByTestId('passport-qr').evaluate(img => img.complete && img.naturalWidth > 0)) throw new Error('QR did not render')
  href = await page.getByTestId('verify-link').getAttribute('href'); await page.getByTestId('passport-card').scrollIntoViewIfNeeded(); await wait(800)
})
await say('Opened here on the laptop: the server re-checks the signature and says Valid. No real phone scan yet.', { screen: 'Passport verify page: Valid' })
await step('4b verify link -> Valid', async () => {
  await page.goto(new URL(href, base).toString(), { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }); await wait(800)
})

// ======================= BEAT 5: agent (cut list: 5c only) =======================
await say('A simulated night. The agent applies within a standing mandate, skips weak matches, and queues the rest for one tap. 18 and over only. Under 18 the agent only suggests.', { screen: '/agent: consent, Save mandate, Run overnight' })
await step('5a/5b mandate + Run overnight', async () => {
  await go('/agent'); await page.getByTestId('consent').check(); await wait(400); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T })
  await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').first().waitFor({ timeout: TAI }); await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await wait(500)
})
await say('Tailored lines show the facts they came from, and the truth gate checks them. This resume passes.', { screen: 'Digest: View tailored resume, Truth gate: PASS, fact chip' })
await step('5c tailored resume PASS', async () => {
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click()
  await page.getByTestId('gate-badge').waitFor({ timeout: T }); await page.getByTestId('tailored-viewer').scrollIntoViewIfNeeded(); await wait(400); await page.locator('.fact-chip').first().hover()
  return await text(page.getByTestId('gate-badge'))
})
await settle()
await badge(false)
await showCard(fabCard)
await say('A naive AI rewrite put an invented line in 32 percent of lines on dev and 37 percent on blind. The gate path had none in 157 and 80 lines, from 48 and 21 resumes. Zero means none in this sample; the naive rewrite used 12 plus 12 resumes and one model; all synthetic. The gate also wrongly held 7 lines, and ATS keyword coverage did not improve.', { screen: 'Backup slide: fabrication contrast with caveats' })

// ======================= CLOSE =======================
await showCard(closeCard)
await say('AI reads and drafts. A solver decides. A person approves. Nothing is called verified without a host. All data is synthetic; not affiliated with MY Bharat, the UP government or IIIT Lucknow.', { screen: 'Closing card' })
await settle()
await say('', {})
await wait(800)
const totalMs = Math.round(now())
await page.screencast.stop()
await context.close(); await browser.close()

// ---- Captions: SRT + narration
{ const bad = cues.filter(c => /\blive\b/i.test(c.text) && !/re-runs live/.test(c.text)); if ((health.llm_mode ?? 'replay') === 'replay' && bad.length) problems.push('replay capture but caption says live: ' + bad.map(c => c.text).join(' || ')) }
const ts = ms => { const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), x = ms % 1000; const p = (n, w = 2) => String(n).padStart(w, '0'); return `${p(h)}:${p(m)}:${p(s)},${p(x, 3)}` }
const mmss = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, '0')}`
const OFFSET = Number(process.env.CAP_OFFSET_MS ?? 0)
await writeFile(path.join(out, 'capture.srt'), cues.map((c, i) => `${i + 1}\n${ts(c.start + OFFSET)} --> ${ts(c.end + OFFSET)}\n${c.text.replace(/(.{1,70})(\s+|$)/g, '$1\n').trim()}\n`).join('\n'))
await writeFile(path.join(out, 'narration.md'), `# SevaSetu submission video, narration script (DRAFT)\n\nTimes are positions in the video (m:ss). Each line is what the on-screen caption says; read it at a calm pace (these cues are timed at about 150 words a minute). Captions only say what this capture showed; if you re-record, regenerate this file.\n\n| Time | On screen | Say |\n|---|---|---|\n${cues.map(c => `| ${mmss(c.start)} - ${mmss(c.end)} | ${c.screen || ''} | ${c.text.replace(/\|/g, '/')} |`).join('\n')}\n`)
await writeFile(path.join(out, 'cues.json'), JSON.stringify({ base, api, gpu, health, scam_setup: posted, total_ms: totalMs, cache_files_before: cacheBefore, cache_files_after: await cacheCount(), evidence_new_model_call: evidenceNew, evidence_ms: evidenceMs, console_label: consoleLabel, scam_badge: badgeText, scam_ai_source: badgeSrc, ai_log: aiLog, steps, cues, problems }, null, 2))
const failed = steps.filter(s => !s.ok)
console.log(`\ncapture ${mmss(totalMs)} (${totalMs} ms), ${cues.length} cues, ${steps.length} steps, ${failed.length} failed, ${problems.length} page problems`)
for (const f of failed) console.log('FAILED', f.name, f.error)
