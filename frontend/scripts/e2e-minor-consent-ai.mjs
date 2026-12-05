// E2E of "under 18 without guardian consent gets no AI" against the REAL stack (no mock): a synthetic 16-year-old without consent opens the interview
// practice and sees "waiting for guardian consent" (EN and HI) where the AI would appear, the rules score still works; the guardian grants consent on the
// guardian page and the interview then shows no waiting line (replay mode: a cache miss falls back to rules, so only the non-blocked state is asserted);
// revoking brings the waiting line back. Same pattern as e2e-guardian-view.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself
// at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-minor-consent-ai.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR, SEWA_API_PORT or API_PORT (8243), WEB_PORT (5443). If BASE_URL is set, that stack is used. Take the shared lock first.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.SEWA_API_PORT ?? process.env.API_PORT ?? '8243'
const WEB_PORT = process.env.WEB_PORT ?? '5443'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-minor-consent-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join(os.tmpdir(), 'sewa-e2e-minor-consent-shots'))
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

const problems = []
const log = []
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  // GPU flags: the machine has a real GPU, so keep rendering off the CPU.
  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const MINOR = 'e2e-minor-consent-ai'
  await page.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en'); if (!localStorage.getItem('sewa-youth-id')) localStorage.setItem('sewa-youth-id', id) }, MINOR)
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
    if (s === 404 && /\/api\/portal\/guardian\//.test(u)) return      // expected for the 18+ profile (asserted below)
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const DEVANAGARI = /[\u0900-\u097F]/
  const NOW = '2026-12-08T22:00:00'
  const body = (await readFile(resume)).toString('base64')
  const upload = (id, age, consent) => page.request.post(base + '/api/portal/profile/resume', { data: { youth_id: id, filename: 'cv.txt', content_base64: body, age, district: 'Kanpur Dehat', education: 'class12', interests: ['health', 'education'], slots: ['sat_morning', 'sun_morning', 'sat_afternoon'], guardian_consent: consent } })

  // 1. a synthetic 16-year-old, no consent yet
  await go('/')
  expect((await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'demo reset')
  const up = await upload(MINOR, 16, false); expect(up.ok(), 'minor upload ' + await up.text())
  const OPP = 'opp-intern-data'
  const qApi = async () => (await (await page.request.post(base + '/api/portal/interview/questions', { data: { youth_id: MINOR, opportunity_id: OPP } })).json())
  const q0 = await qApi()
  expect(q0.ai_blocked?.en === 'waiting for guardian consent' && q0.ai_source === 'rules' && q0.questions.length > 0, 'API: blocked, rules questions: ' + JSON.stringify(q0.ai_blocked))
  step('1 minor without consent: the API answers with rules questions and the reason')

  // 2. the interview panel says "waiting for guardian consent" (EN), the rules score still works
  const answer = 'Last month I helped 12 families fill a form and learned to check every field, so I want to do this work.'
  await go(`/pathway?practise=${OPP}`)
  await page.getByTestId('mi-panel').waitFor(); await page.getByTestId('mi-q').first().waitFor()
  expect(await page.getByTestId('mi-ai-blocked').innerText() === 'waiting for guardian consent', 'EN label on the panel')
  expect(await page.getByTestId('mi-basis').getAttribute('data-ai-source') === 'rules', 'basis line says rules, never live or saved')
  await page.getByTestId('mi-answer').first().fill(answer)
  await page.getByTestId('mi-score').first().click()
  await page.getByTestId('mi-result').first().waitFor()
  expect(Number(await page.getByTestId('mi-result').first().getAttribute('data-score')) > 0, 'the rules score is still given')
  expect(await page.getByTestId('mi-result').first().getAttribute('data-ai-state') === 'idle', 'no "AI coach coming" state')
  expect(await page.getByTestId('mi-ai-waiting').first().innerText() === 'waiting for guardian consent', 'EN label where the AI tip would be')
  expect(await page.getByTestId('mi-ai-pending').count() === 0, 'no pending line')
  await shot('01-interview-waiting-en'); step('2 EN: waiting for guardian consent shown, rules score kept')

  // 3. Hindi
  await page.locator('.lang-button').click()
  await page.waitForFunction(() => document.documentElement.lang === 'hi')
  const hi = await page.getByTestId('mi-ai-blocked').innerText()
  expect(DEVANAGARI.test(hi) && hi.includes('सहमति'), 'HI label: ' + hi)
  await shot('02-interview-waiting-hi'); step('3 HI: ' + hi)
  await page.locator('.lang-button').click()
  await page.waitForFunction(() => document.documentElement.lang === 'en')

  // 4. the guardian grants consent on the guardian page: the next request is no longer blocked
  await go('/guardian')
  await page.getByTestId('grant-consent').click()
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'granted', null, { timeout: 15000 })
  const q1 = await qApi()
  expect(q1.ai_blocked === null, 'API after grant: not blocked')
  await go(`/pathway?practise=${OPP}`)
  await page.getByTestId('mi-q').first().waitFor()
  expect(await page.getByTestId('mi-ai-blocked').count() === 0, 'no waiting label after consent')
  expect(['rules', 'live', 'saved'].includes(await page.getByTestId('mi-basis').getAttribute('data-ai-source')), 'basis line renders (replay mode: rules on a cache miss)')
  await page.getByTestId('mi-answer').first().fill(answer)
  await page.getByTestId('mi-score').first().click()
  await page.getByTestId('mi-result').first().waitFor()
  expect(await page.getByTestId('mi-ai-waiting').count() === 0, 'no waiting label on the result after consent')
  await shot('03-interview-after-grant'); step('4 grant on the guardian page: interview no longer waiting')

  // 5. revoke: blocked again on the next request
  await go('/guardian')
  await page.getByTestId('revoke-consent').click()
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'revoked', null, { timeout: 15000 })
  expect((await qApi()).ai_blocked?.en === 'waiting for guardian consent', 'API after revoke: blocked again')
  await go(`/pathway?practise=${OPP}`)
  await page.getByTestId('mi-ai-blocked').waitFor()
  step('5 revoke: waiting for guardian consent is back')

  // 6. an adult is never blocked
  expect((await upload('e2e-minor-consent-adult', 19, null)).ok(), 'adult upload')
  const qa = await (await page.request.post(base + '/api/portal/interview/questions', { data: { youth_id: 'e2e-minor-consent-adult', opportunity_id: OPP } })).json()
  expect(qa.ai_blocked === null, 'adult: not blocked')
  step('6 adult: not blocked')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts()[0]?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors or unexpected HTTP errors. Screenshots: ${out}`)
