// "Use sample notes" button, real stack (no mock): console -> Hindi sample -> Extract roles -> Build crew -> Evidence -> Use sample notes.
// Asserts the textarea holds EXACTLY evidence.host_notes from ops/demo-inputs.json, then (hours all 5) Draft contribution cards hits the
// saved-answer cache with the model unreachable: drafted_by=ai on every card (a cache miss would fall back to rules = "human"), and
// exactly one card (Kabir Z.) is flagged "Claims 8 hours but attendance records at most 5". Backend: SEWA_LLM_MODE=replay, dead model URL.
// Own ports and state dir, processes killed by PID. Run from frontend/:  node scripts/e2e-sample-notes.mjs
// Env: SEWA_PYTHON, API_PORT (8293), WEB_PORT (5493), OUT_DIR, E2E_STATE.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8293'
const WEB_PORT = process.env.WEB_PORT ?? '5493'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const stateRoot = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-sample-notes-state')
const out = path.resolve(process.env.OUT_DIR ?? path.join(os.tmpdir(), 'sewa-sample-notes'))
const backendDir = path.resolve('..', 'backend')
await mkdir(out, { recursive: true })
await rm(stateRoot, { recursive: true, force: true }); await mkdir(stateRoot, { recursive: true })
const T = 20000
const wanted = JSON.parse(await readFile(path.resolve('..', 'ops', 'demo-inputs.json'), 'utf8')).evidence.host_notes

const pids = []
const killOne = pid => { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* gone */ } const i = pids.indexOf(pid); if (i >= 0) pids.splice(i, 1) }
const killAll = () => { for (const pid of [...pids]) killOne(pid) }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const launch = (cmd, args, opts, logName) => {
  const fd = openSync(path.join(stateRoot, logName), 'w')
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
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) problems.push(msg) }

const vite = launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
let browser
try {
  const dataDir = path.join(stateRoot, 'data'); await mkdir(dataDir, { recursive: true })
  const env = { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: dataDir, SEWA_LLM_MODE: 'replay', SEWA_LLM_BASE_URL: 'http://127.0.0.1:9',
    SEWA_LLM_API_KEY: 'dummy-not-a-real-key', LLM_PROVIDER: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: '', NINEROUTER_API_KEY: '' }
  const be = launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env }, 'uvicorn.log')
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
  browser = await chromium.launch({ headless: true })
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage()
  await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en') })
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  await page.goto(`${base}/console`, { waitUntil: 'load', timeout: T })
  const hindi = page.getByRole('button', { name: 'Hindi sample' })
  await page.waitForFunction(() => (document.querySelector('textarea')?.value ?? '').length > 20, null, { timeout: T })
  check(await hindi.isEnabled(), 'Hindi sample enabled once the drive data has loaded')
  await hindi.click()
  await page.getByRole('button', { name: 'Extract roles' }).click()
  await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T })
  await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T })
  await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
  const btn = page.getByRole('button', { name: 'Use sample notes' })
  await btn.waitFor({ timeout: T })
  await page.locator('.attendance-row').first().waitFor({ timeout: T })
  check(await btn.isEnabled(), 'Use sample notes enabled: the crew has the four stage-crew volunteers')
  await btn.click()
  const notes = page.getByLabel('Host notes')
  check(await notes.inputValue() === wanted, 'textarea value equals ops/demo-inputs.json evidence.host_notes exactly')
  for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
  const resp = page.waitForResponse(r => r.url().endsWith('/api/evidence/draft') && r.request().method() === 'POST', { timeout: T })
  await page.getByRole('button', { name: 'Draft contribution cards' }).click()
  const r = await resp
  check(r.status() === 200, `POST /api/evidence/draft -> ${r.status()}`)
  const cards = await r.json()
  await page.locator('.contribution-card').first().waitFor({ timeout: T })
  console.log('drafted_by:', [...new Set(cards.map(c => c.drafted_by))].join(','), '| cards:', cards.length)
  check(cards.length === 4 && cards.every(c => c.drafted_by === 'ai'), 'cache hit: all 4 cards drafted_by=ai with the model unreachable (a miss would fall back to rules)')
  const flagged = cards.filter(c => c.status === 'flagged' || c.flags.some(f => f.severity !== 'info'))
  check(flagged.length === 1 && /Claims 8 hours but attendance records at most 5/.test(flagged[0].flags.map(f => f.message).join(' ')), `exactly one card flagged with the 8-vs-5 claim (${flagged.length} flagged)`)
  check(await page.getByTestId('draft-offline-note').count() === 0, 'no "rule-based results" note on screen')
  check(cards.every(c => c.ai_source === 'saved'), `API says every card is a saved model answer: ai_source=${[...new Set(cards.map(c => c.ai_source))].join(',')}`)
  const srcLabel = page.getByTestId('draft-ai-source')
  await srcLabel.waitFor({ timeout: 20000 })
  check(await srcLabel.getAttribute('data-ai-source') === 'saved' && (await srcLabel.innerText()).trim() === 'Cards drafted by the AI model (saved earlier)', `page label says saved: "${(await srcLabel.innerText()).trim()}"`)
  check(!/just now|live/i.test(await srcLabel.innerText()), 'the label never calls the saved answer live')
  const shown = await page.locator('.contribution-card', { hasText: 'Kabir Z.' }).first().innerText()
  check(/Claims 8 hours but attendance records at most 5/.test(shown), 'the Kabir Z. card shows the flag text')
  await page.locator('.contribution-card').first().scrollIntoViewIfNeeded()
  const shotPath = path.join(out, 'sample-notes-evidence.png')
  await page.screenshot({ path: shotPath, animations: 'disabled', fullPage: true })
  console.log('screenshot:', shotPath)
  killOne(be.pid)
} catch (e) { problems.push('exception: ' + String(e.message ?? e).split('\n')[0]); console.log('FAIL', problems.at(-1)) }
finally { if (browser) await browser.close().catch(() => undefined); killOne(vite.pid); killAll() }
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall checks passed')
process.exit(problems.length ? 1 : 0)
