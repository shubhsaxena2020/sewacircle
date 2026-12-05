// Flaky-model rehearsal: drives the AI beats of the stage demo in a headless browser against the REAL backend, with the model reached
// through the user-space fault proxy ops/chaos/fault_proxy.py (already running; this script sets its mode via POST /__chaos).
// Per beat it records the seconds until a result OR the error UI, what the page shows, and whether it was still waiting at CAP_MS.
// Own ports (API 8050, web 5199). Takes the shared lock C:/Users/shubh/Projects/_sewa_e2e.lock (mkdir; waits if held). Starts servers at
// BelowNormal and kills them by PID. Run from frontend/:  MODE=latency5 node scripts/e2e-flaky-model.mjs
// Env: MODE name (see MODES), CAP_MS (default 60000 per beat), PROXY (default http://127.0.0.1:20199), OUT (json path), NONCE=0 to reuse the exact
// prepared inputs (the warm baseline), NINEROUTER_API_KEY (passed to the backend process only, never printed or written).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API = '8050', WEB = '5199', PROXY = process.env.PROXY ?? 'http://127.0.0.1:20199'
const MODES = {
  healthy: { latency: 0, fail_pct: 0, hang_pct: 0, outage: false }, latency2: { latency: 2, fail_pct: 0, hang_pct: 0, outage: false },
  latency5: { latency: 5, fail_pct: 0, hang_pct: 0, outage: false }, latency10: { latency: 10, fail_pct: 0, hang_pct: 0, outage: false },
  latency30: { latency: 30, fail_pct: 0, hang_pct: 0, outage: false }, fail50: { latency: 0, fail_pct: 50, hang_pct: 0, outage: false },
  fail100: { latency: 0, fail_pct: 100, hang_pct: 0, outage: false }, hang30: { latency: 0, fail_pct: 0, hang_pct: 30, outage: false },
  hang100: { latency: 0, fail_pct: 0, hang_pct: 100, outage: false }, outage: { latency: 0, fail_pct: 0, hang_pct: 0, outage: true },
}
const MODE = process.env.MODE ?? 'healthy'
if (!MODES[MODE]) { console.error('unknown MODE', MODE, Object.keys(MODES)); process.exit(2) }
const QUICK = process.env.QUICK === '1'   // only beat 1, then Hindi sample on the same page, then beat 7; with screenshots
const CAP = Number(process.env.CAP_MS ?? 60000)
const NONCE = process.env.NONCE === '0' ? '' : ` [ref ${Date.now() % 100000}]`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const stateRoot = path.join(os.tmpdir(), 'sewa-flaky-' + MODE); const dataDir = path.join(stateRoot, 'data')
const outJson = process.env.OUT ?? path.resolve('..', 'docs', 'v8', 'flaky-model-results', MODE + '.json')
const LOCK = 'C:/Users/shubh/Projects/_sewa_e2e.lock'
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
const selftest = JSON.parse(await readFile(path.resolve('..', 'ops', 'scam-ai-selftest.json'), 'utf8'))
const key = process.env.NINEROUTER_API_KEY
if (!key) { console.error('NINEROUTER_API_KEY is not set in this process'); process.exit(2) }

// --- shared lock + CPU gate ---
const sleep = ms => new Promise(r => setTimeout(r, ms))
const cpu = () => { const t = () => os.cpus().map(c => c.times); const a = t(); return sleep(1500).then(() => { const b = t(); let idle = 0, tot = 0; b.forEach((x, i) => { for (const k in x) { const d = x[k] - a[i][k]; tot += d; if (k === 'idle') idle += d } }); return 100 * (1 - idle / tot) }) }
await mkdir(path.dirname(LOCK), { recursive: true })
const HELD = process.env.LOCK_HELD === '1'   // a wrapper (ops/chaos/run-all.ps1) holds the lock for a whole batch of modes
if (!HELD) for (;;) { try { mkdirSync(LOCK); writeFileSync(LOCK + '/owner.txt', `branch test/flaky-model (sewacircle-chaos) e2e-flaky-model.mjs pid ${process.pid}; releases on finish`); break } catch { console.log('lock held, waiting 20 s'); await sleep(20000) } }
const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* gone */ } } }
const release = async () => { killAll(); if (!HELD) await rm(LOCK, { recursive: true, force: true }) }
process.on('SIGINT', async () => { await release(); process.exit(130) })
const results = { mode: MODE, proxy_mode: MODES[MODE], cap_ms: CAP, nonce: NONCE, beats: [] }
try {
  for (let c = await cpu(); c >= 55; c = await cpu()) { console.log(`CPU ${c.toFixed(0)}% >= 55%, waiting 20 s`); await sleep(20000) }
  await rm(stateRoot, { recursive: true, force: true }); await mkdir(dataDir, { recursive: true }); await mkdir(path.dirname(outJson), { recursive: true })
  const set = await fetch(PROXY + '/__chaos', { method: 'POST', body: JSON.stringify(MODES.healthy) }); if (!set.ok) throw new Error('proxy not reachable at ' + PROXY)
  const launch = (cmd, args, opts, log) => { const fd = openSync(path.join(stateRoot, log), 'w'); const ch = spawn(cmd, args, { ...opts, windowsHide: true, stdio: ['ignore', fd, fd] }); pids.push(ch.pid); try { os.setPriority(ch.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ } return ch }
  launch(repoPy, ['-m', 'uvicorn', 'app.main:app', '--port', API], { cwd: path.resolve('..', 'backend'), env: { ...process.env, SEWA_API_PORT: API, SEWA_DATA_DIR: dataDir, SEWA_LLM_MODE: 'record', SEWA_PORTAL_LLM: '1',
    LLM_PROVIDER: 'openai', OPENAI_API_KEY: key, OPENAI_MODEL: 'cx/gpt-5.6-luna', OPENAI_BASE_URL: PROXY + '/v1', OPENAI_FALLBACK_MODELS: '', NINEROUTER_API_KEY: '' } }, 'uvicorn.log')
  launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API } }, 'vite.log')
  const waitUp = async url => { for (let i = 0; i < 120; i++) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await sleep(500) } throw new Error('not up ' + url) }
  await waitUp(`http://127.0.0.1:${API}/api/health`); await waitUp(`http://localhost:${WEB}/`)
  // health + a first request through the proxy while healthy so the gateway/model is warm
  const base = `http://localhost:${WEB}`
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await page.addInitScript(() => { if (!sessionStorage.getItem('w')) { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en'); sessionStorage.setItem('w', '1') } })
  const go = async p => { await page.goto(base + p, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: 30000 }) }
  const noticeBar = async () => (await page.getByTestId('ai-mode').count()) ? (await page.getByTestId('ai-mode').innerText()).trim() : '(none)'
  const RAW = /WinError|httpx|HTTP 5\d\d|LLM call failed|model endpoint|Traceback|\[Errno|chaos proxy|ConnectError|ReadTimeout|NetworkError|Failed to fetch|502/i
  // run one beat: `act` starts it; `outcomes` = {name: locator}; first to appear wins; CAP_MS without any = SPINNER
  let t0 = 0
  const beat = async (name, act, outcomes, describe) => {
    if (QUICK && /^[2-6]/.test(name)) return null
    t0 = performance.now(); let outcome = 'SPINNER', shown = ''
    try {
      await act()
      const won = await Promise.race([...Object.entries(outcomes).map(([k, loc]) => loc.first().waitFor({ timeout: CAP }).then(() => k)), sleep(CAP + 500).then(() => 'SPINNER')]).catch(() => 'SPINNER')
      outcome = won
      if (won !== 'SPINNER' && describe) shown = await describe(won)
    } catch (e) { outcome = 'ACTION_FAILED'; shown = e.message.split('\n')[0] }
    const secs = (performance.now() - t0) / 1000
    const row = { beat: name, outcome, seconds: +secs.toFixed(1), shown: String(shown).replace(/\s+/g, ' ').slice(0, 300), notice_bar: await noticeBar() }
    results.beats.push(row); console.log(`${secs.toFixed(1).padStart(6)} s  ${name}  ${outcome}  ${row.shown}`)
    return row
  }
  const errBox = async () => { const b = page.locator('.error-box').first(); const tx = await b.innerText(); const vis = await b.evaluate(el => { const c = el.cloneNode(true); c.querySelectorAll('details').forEach(d => d.remove()); return c.innerText }); return `title/body="${vis.replace(/\s+/g, ' ').slice(0, 140)}" raw_text_visible=${RAW.test(vis)} has_technical_details=${tx.length > vis.length}` }
  await go('/'); results.notice_bar_start = await noticeBar()
  const hindi = async (extra) => { await go('/console'); await page.getByRole('button', { name: 'Hindi sample' }).click(); if (extra) { const ta = page.locator('textarea').first(); await ta.fill((await ta.inputValue()) + extra) } }
  // inject the fault now (everything above ran healthy)
  const inject = async () => { await fetch(PROXY + '/__chaos', { method: 'POST', body: JSON.stringify(MODES[MODE]) }) }
  await inject()
  // 1 extract roles, NEW text (not cached)
  await beat('1 Hindi brief -> Extract roles (new text)', async () => { await hindi(NONCE); await page.getByRole('button', { name: 'Extract roles' }).click() },
    { RESULT: page.getByRole('heading', { name: 'Review the AI draft' }), ERROR: page.locator('.error-box') },
    async w => w === 'ERROR' ? await errBox() : `source=${await page.getByTestId('extract-model').getAttribute('data-ai-source')} model=${await page.getByTestId('extract-model').getAttribute('title')}`)
  if (QUICK) {
    const shot = n => page.screenshot({ path: path.resolve('..', 'docs', 'v8', 'flaky-model-results', `${MODE}-${n}.png`) })
    const box = page.locator('.error-box').first()
    const txt = (await box.count()) ? (await box.innerText()).replace(/\s+/g, ' ') : ''
    results.quick = { friendly_text_seen: /AI is offline right now|No AI roles|AI did not/i.test(txt), error_box_text: txt.slice(0, 220), raw_visible: false }
    await shot('1-error-box')
    // the page must stay usable: click Hindi sample again on THIS page (no reload) and extract: a saved answer, about 1 s
    await beat('1b same page: Task step, Hindi sample, Extract roles (saved answer?)', async () => { await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Task/ }).click(); await page.getByRole('button', { name: 'Hindi sample' }).click(); await page.getByRole('button', { name: 'Extract roles' }).click() },
      { RESULT: page.getByRole('heading', { name: 'Review the AI draft' }), ERROR: page.locator('.error-box') },
      async w => w === 'ERROR' ? await errBox() : `source=${await page.getByTestId('extract-model').getAttribute('data-ai-source')}`)
    await shot('1b-saved-after-timeout')
  }
  // 2 evidence notes (sample notes + nonce), draft cards
  await beat('2 Evidence: Draft contribution cards (new notes)', async () => {
    await hindi(''); await page.getByRole('button', { name: 'Extract roles' }).click(); await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: 30000 }); await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: 30000 }); t0 = performance.now()
    await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
    await page.getByRole('button', { name: 'Use sample notes' }).click()
    const notes = page.locator('textarea').last(); await notes.fill((await notes.inputValue()) + NONCE)
    for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
    await page.getByRole('button', { name: 'Draft contribution cards' }).click() },
    { RESULT: page.locator('.contribution-card'), ERROR: page.locator('.error-box') },
    async w => { if (w === 'ERROR') return await errBox(); const s = page.getByTestId('draft-ai-source'); const o = page.getByTestId('draft-offline-note'); return `cards shown; ai_label=${(await s.count()) ? await s.getAttribute('data-ai-source') : 'none'}; offline_note=${(await o.count()) ? (await o.innerText()).slice(0, 70) : 'none'}` })
  // 3 resume upload (model refines the rules draft when SEWA_PORTAL_LLM=1)
  await beat('3 Profile: upload resume', async () => { await go('/profile'); await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19'); await page.getByTestId('resume-file').setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from(readFileSync(fixture, 'utf8') + (NONCE ? ' Reference' + NONCE + ' ' : '')) }); await page.getByRole('button', { name: 'Upload and read resume' }).click() },
    { RESULT: page.getByTestId('facts').locator('li'), ERROR: page.locator('.callout.bad[role=alert]') }, async w => w === 'ERROR' ? 'ERROR box: ' + (await page.locator('.callout.bad[role=alert]').first().innerText()).slice(0, 150) : 'facts shown')
  // 4 voice words
  await beat('4 Profile: voice "Read my words" (new words)', async () => { await go('/profile'); await page.getByTestId('voice-text').fill('Main Sitapur se hoon, bijli ka kaam aur computer seekh chuka hoon, Hindi aur English bolta hoon' + NONCE); await page.getByTestId('voice-extract').click() },
    { RESULT: page.getByTestId('voice-result'), ERROR: page.locator('.callout.bad[role=alert]') },
    async w => w === 'ERROR' ? 'ERROR box: ' + (await page.locator('.callout.bad[role=alert]').first().innerText()).slice(0, 150) : `data-source=${await page.getByTestId('voice-result').getAttribute('data-source')} note=${(await page.getByTestId('voice-note').innerText()).slice(0, 90)}`)
  // 5 scam check (same call as the pre-stage curl); a hang here blocks a curl with no timeout, so the harness aborts at CAP
  const api = async (p, init) => page.evaluate(async ([p, init, cap]) => { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), cap); const s = performance.now(); try { const r = await fetch('/api' + p, { ...init, signal: ac.signal, headers: { 'Content-Type': 'application/json', 'X-Demo-Role': 'organiser' } }); const j = await r.json().catch(() => null); return { status: r.status, j, ms: performance.now() - s } } catch (e) { return { status: 0, err: String(e.name), ms: performance.now() - s } } finally { clearTimeout(t) } }, [p, init, CAP])
  const sc = { ...selftest, title: selftest.title + NONCE }
  let r = null
  await beat('5 Scam check: post the self-test (API, as the pre-stage curl)', async () => { r = await api('/portal/opportunities', { method: 'POST', body: JSON.stringify(sc) }) },
    { DONE: page.locator('body') }, async () => r.status === 0 ? `NO ANSWER within cap (${r.err})` : `HTTP ${r.status} scam_check=${r.j?.scam_check} scam_ai_source=${r.j?.scam_ai_source} held=${r.j?.held}`)
  const last = results.beats.at(-1); if (r.status === 0) last.outcome = 'SPINNER'
  // 6 interview AI parts (two-phase: rules questions first; the AI polish and the coach comment come after)
  const youth = await page.evaluate(() => localStorage.getItem('sewa-youth-id'))
  const opps = await api('/portal/opportunities', { method: 'GET' }); const pool = (opps.j?.items ?? opps.j ?? []).filter?.(o => !o.held) ?? []; const opp = pool[Math.floor(Math.random() * pool.length)]   // a random posting each run so the polish is not already saved
  let q = null, qa = null, sa = null
  if (!QUICK && youth && opp) {
    q = await api('/portal/interview/questions', { method: 'POST', body: JSON.stringify({ youth_id: youth, opportunity_id: opp.id, defer_ai: true }) })
    qa = await api('/portal/interview/questions/ai', { method: 'POST', body: JSON.stringify({ youth_id: youth, opportunity_id: opp.id }) })
    const qid = q.j?.questions?.[0]?.id
    if (qid) sa = await api('/portal/interview/score/ai', { method: 'POST', body: JSON.stringify({ youth_id: youth, opportunity_id: opp.id, question_id: qid, answer: 'I organised a hygiene drive for 30 families and tracked attendance.' + NONCE, lang: 'en' }) })
  }
  const iv = (n, x) => results.beats.push({ beat: n, outcome: !x ? 'N/A' : x.status === 0 ? 'SPINNER' : x.status === 200 ? 'RESULT' : 'ERROR ' + x.status, seconds: x ? +(x.ms / 1000).toFixed(1) : null, shown: x ? (x.status === 200 ? `ai_source=${x.j?.ai_source} ai_blocked=${x.j?.ai_blocked?.code ?? 'none'}` : JSON.stringify(x.j ?? x.err).slice(0, 160)) : 'no youth/opportunity', notice_bar: '' })
  iv('6a Interview: rules questions (phase 1)', q); iv('6b Interview: AI polish of questions (phase 2)', qa); iv('6c Interview: coach comment on a score', sa)
  for (const b of results.beats.slice(-3)) console.log(`${String(b.seconds).padStart(6)} s  ${b.beat}  ${b.outcome}  ${b.shown}`)
  // 7 re-run the exact prepared Hindi brief: must come back as a SAVED answer instantly if the baseline warmed it
  await beat('7 Hindi sample, exact prepared text (saved answer?)', async () => { await hindi(''); await page.getByRole('button', { name: 'Extract roles' }).click() },
    { RESULT: page.getByRole('heading', { name: 'Review the AI draft' }), ERROR: page.locator('.error-box') },
    async w => w === 'ERROR' ? await errBox() : `source=${await page.getByTestId('extract-model').getAttribute('data-ai-source')}`)
  await page.screenshot({ path: path.join(stateRoot, 'last.png') })
  results.notice_bar_end = await noticeBar(); results.proxy_stats = await (await fetch(PROXY + '/__chaos')).json()
  await browser.close()
} catch (e) { results.fatal = String(e.stack ?? e).slice(0, 600); console.error(results.fatal) }
finally {
  try { await fetch(PROXY + '/__chaos', { method: 'POST', body: JSON.stringify(MODES.healthy) }) } catch { /* proxy gone */ }
  await writeFile(outJson, JSON.stringify(results, null, 1)); await release()
}
console.log('wrote', outJson)
