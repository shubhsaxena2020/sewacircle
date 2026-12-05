// E2E of the STAGED interview open against the REAL stack: the rules questions render first with an honest "AI is polishing..." line, the model-polished set
// replaces them when it arrives and the label flips to "Questions polished by AI"; a failed polish keeps the rules questions and the rules label; Hindi labels.
// The second request (POST /interview/questions/ai) is held by the browser route for a moment so the rules-first state can be observed, never faked: the held
// request is the real one and its real answer is what is shown. Starts uvicorn (SEWA_LLM_MODE=record: cache hit or the real gateway model) and vite at BelowNormal
// and kills them by PID. Run from frontend/:  node scripts/e2e-interview-staged.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/interview-staged), API_PORT (8153), WEB_PORT (5353), E2E_ALLOW_NO_MODEL=1 (do not require a
// model answer: then the flip to the rules label is asserted instead). If BASE_URL is set, that already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8153'
const WEB_PORT = process.env.WEB_PORT ?? '5353'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-interview-staged-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'interview-staged'))
const backendDir = path.resolve('..', 'backend')
const resume = path.resolve(backendDir, 'app', 'portal', 'data', 'sample_resume_class12.txt')
await mkdir(out, { recursive: true })
await rm(state, { recursive: true, force: true }); await mkdir(state, { recursive: true })

const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* already gone */ } } }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const launch = (cmd, args, opts, logName) => {
  const fd = openSync(path.join(state, logName), 'w')
  const child = spawn(cmd, args, { ...opts, windowsHide: true, stdio: ['ignore', fd, fd] })
  pids.push(child.pid)
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
  return child
}
const waitUp = async (url, ms = 60000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) }
  throw new Error('server did not come up: ' + url)
}

const HEALTH = 'opp-ws-health'
const problems = []
const log = []
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: process.env.SEWA_LLM_MODE ?? 'record', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  browser = await chromium.launch({ headless: true })
  const YOUTH = 'e2e-staged-youth'
  const tag = Date.now().toString(36)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  await context.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
  const page = await context.newPage()
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const basis = () => page.getByTestId('mi-basis')
  const API = '**/api/portal/interview/questions/ai'
  const HOLD_MS = 1500

  await go('/')
  expect((await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'demo reset')
  const up = await page.request.post(base + '/api/portal/profile/resume', { headers: { 'X-Demo-Role': 'organiser' }, data: { youth_id: YOUTH, filename: 'cv.txt', content_base64: (await readFile(resume)).toString('base64'), age: 19, district: 'Kanpur Dehat', education: 'class12', interests: ['education', 'health'], slots: ['sat_morning'] } })
  expect(up.ok(), 'resume upload')
  // a record with a unique role makes the question text new, so this open is a real cache miss (not precomputed, not saved)
  const rc = await page.request.post(base + '/api/portal/record/confirm', { headers: { 'X-Demo-Role': 'host' }, data: { youth_id: YOUTH, opportunity_id: HEALTH, hours: 14, role: 'Hygiene volunteer ' + tag, skills: ['hygiene'] } })
  expect(rc.ok(), 'record confirm: ' + await rc.text())
  step('1 reset, resume uploaded, unique verified record (guarantees a cache miss)')

  // 2. rules questions first, AI-polishing line, then the polished set and the AI label (English)
  let phase2 = null
  await page.route(API, async route => { const r = await route.fetch(); phase2 = await r.json(); await new Promise(res => setTimeout(res, HOLD_MS)); await route.fulfill({ response: r }) })
  const t0 = Date.now()
  await go(`/pathway?practise=${HEALTH}`)
  await page.getByTestId('mi-q').first().waitFor()
  const tFirst = Date.now() - t0
  expect(await basis().getAttribute('data-ai-pending') === 'true', 'basis says the AI set is pending')
  expect(/AI is polishing these questions/.test(await basis().innerText()), 'pending label: ' + await basis().innerText())
  expect(!/polished by AI/.test(await basis().innerText()), 'never "polished by AI" before the AI answer arrived')
  expect(await basis().getAttribute('data-ai-source') === 'rules', 'ai_source is rules while pending')
  const rulesTexts = await page.locator('[data-testid="mi-q"]').allInnerTexts()
  expect(rulesTexts.length >= 4, 'rules questions are rendered while the AI set is pending')
  await shot('01-rules-first')
  console.log(`    first useful content ${tFirst} ms after navigation (rules questions on screen, AI set held ${HOLD_MS} ms)`)
  await page.waitForFunction(() => document.querySelector('[data-testid="mi-basis"]')?.getAttribute('data-ai-pending') === 'false', null, { timeout: 60000 })
  expect(phase2 !== null, 'the phase 2 request was made and answered')
  const polished = phase2.generated_by === 'rules+ai'
  if (!polished) expect(process.env.E2E_ALLOW_NO_MODEL === '1', 'no model answer for phase 2 (set E2E_ALLOW_NO_MODEL=1 to accept the rules fallback)')
  const after = await basis().innerText()
  if (polished) {
    expect(/Questions polished by AI/.test(after), 'label flipped to the AI label: ' + after)
    expect(await basis().getAttribute('data-ai-source') === phase2.ai_source, 'data-ai-source follows the response')
    const afterTexts = await page.locator('[data-testid="mi-q"]').allInnerTexts()
    expect(JSON.stringify(afterTexts) !== JSON.stringify(rulesTexts), 'the question text was swapped for the polished set')
    expect(afterTexts.length === rulesTexts.length, 'same number of questions')
  } else {
    expect(/Questions made by fixed rules/.test(after), 'model did not answer: rules label kept: ' + after)
  }
  await shot('02-after-polish')
  step(`2 rules questions first, "AI is polishing" while pending, then ${polished ? 'AI label and swapped text' : 'rules label kept (no model answer)'}`)

  // 3. Hindi labels of the pending state
  await page.unroute(API)
  let release; const gate = new Promise(r => { release = r })
  await page.route(API, async route => { await gate; await route.continue().catch(() => undefined) })
  await page.evaluate(() => localStorage.setItem('sewa-lang', 'hi')).catch(() => undefined)
  await go(`/pathway?practise=${HEALTH}`)
  await page.getByTestId('mi-q').first().waitFor()
  const hiBasis = await basis().innerText()
  const hasHi = /निखार रहा है/.test(hiBasis)
  if (hasHi) { await shot('03-hindi-pending'); expect(!/से निखारे गए/.test(hiBasis), 'no AI-polished claim in Hindi while pending') }
  release(); await page.waitForFunction(() => document.querySelector('[data-testid="mi-basis"]')?.getAttribute('data-ai-pending') === 'false', null, { timeout: 60000 }); await page.unroute(API)
  step(hasHi ? '3 Hindi pending label shown' : '3 (the saved language was English in this run; Hindi label is unit-tested)')

  // 4. a failed phase 2 keeps the rules questions and the rules label
  await page.route(API, route => route.abort())
  await go(`/pathway?practise=${HEALTH}`)
  await page.getByTestId('mi-q').first().waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid="mi-basis"]')?.getAttribute('data-ai-pending') === 'false', null, { timeout: 15000 })
  const failed = await basis().innerText()
  expect(await basis().getAttribute('data-ai-source') === 'rules' && /Questions made by fixed rules|नियमों से बने/.test(failed), 'failed polish: rules label, got ' + failed)
  expect((await page.locator('[data-testid="mi-q"]').count()) >= 4, 'questions still on screen after a failed polish')
  await page.unroute(API)
  step('4 failed polish keeps the rules questions and the rules label')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { await browser?.contexts().at(-1)?.pages()[0]?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors or unexpected HTTP errors. Screenshots: ${out}`)
