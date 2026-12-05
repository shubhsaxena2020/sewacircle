// E2E: the crew verdict markup on the public share page and the District page is UNCHANGED for the normal demo drives.
// After the CP-SAT UNKNOWN work added a third "Could not decide in time" state, a drive that the solver DID decide must still show
//  - share page  /drive/<key>: <div class="share-verdict ready">READY… or <div class="share-verdict not-ready">NOT READY…
//  - District    /districts:   <article.district-drive> with <b>READY</b> / <b>NOT READY</b>
// and nowhere an element with class "undecided", the text "Could not decide in time", or "Not computed" for a planned drive.
// Needs at least one READY and one NOT READY demo drive (the seeded demo has both). Same pattern as e2e-impact-report.mjs: starts uvicorn
// (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-verdict-markup.mjs
// Env: SEWA_PYTHON, E2E_STATE, API_PORT (8234), WEB_PORT (5434). If BASE_URL is set, that already-running stack is used and no servers are started.
// Take the shared lock directory (C:\Users\shubh\Projects\_sewa_e2e.lock) before running.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8234'
const WEB_PORT = process.env.WEB_PORT ?? '5434'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-verdict-state')
const backendDir = path.resolve('..', 'backend')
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
const step = s => { log.push(s); console.log('ok  ' + s) }
const expect = (cond, msg) => { if (!cond) throw new Error('EXPECT FAILED: ' + msg) }
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')
  const api = (method, p, body) => fetch(base + '/api' + p, { method, headers: { 'X-Demo-Role': 'organiser', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const json = async (method, p, body) => { const r = await api(method, p, body); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${await r.text()}`); return r.json() }

  // 0. plan every demo drive with the real solver; remember who came out READY and who NOT READY
  await json('POST', '/demo/reset')
  const tasks = await json('GET', '/tasks')
  const verdict = {}
  for (const task of tasks) {
    const r = (await json('POST', '/roster', { task, options: { fairness: true, resilience: true, mentor_pairing: true, forced_in: [], forced_out: [], opted_in_only: true, time_limit_s: 10, seed: 7 }, lang: 'en' })).cp_sat
    expect(r.undecided !== true, `${task.id}: the demo drive is decided by the solver (not undecided)`)
    verdict[task.id] = r.ready
  }
  const readyTask = tasks.find(t => verdict[t.id] === true), notReadyTask = tasks.find(t => verdict[t.id] === false)
  expect(readyTask && notReadyTask, 'the demo has at least one READY and one NOT READY drive: ' + JSON.stringify(verdict))
  step(`0 planned ${tasks.length} demo drives; READY e.g. ${readyTask.id}, NOT READY e.g. ${notReadyTask.id}`)

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en') })
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  const noUndecided = async label => {
    expect(await page.locator('.undecided').count() === 0, `${label}: no element has class "undecided"`)
    const body = await page.locator('body').innerText()
    expect(!/Could not decide in time/i.test(body), `${label}: no "Could not decide in time" text`)
  }

  // 1. share page: exact class + text per verdict
  for (const [task, cls, text] of [[readyTask, 'ready', 'READY'], [notReadyTask, 'not-ready', 'NOT READY']]) {
    const { share_key } = await json('POST', '/drive/share', { task_id: task.id })
    await page.goto(`${base}/drive/${share_key}`, { waitUntil: 'domcontentloaded' })
    const badge = page.locator('.share-verdict')
    await badge.waitFor({ timeout: 20000 })
    const klass = (await badge.getAttribute('class')).trim()
    expect(klass === `share-verdict ${cls}`, `${task.id} share badge class is exactly "share-verdict ${cls}": "${klass}"`)
    const shown = (await badge.innerText()).split('\n')[0].trim()
    expect(shown === text, `${task.id} share badge text is "${text}": "${shown}"`)
    expect(!/Not computed/.test(await badge.innerText()), `${task.id} share badge does not say Not computed`)
    await noUndecided(`share ${task.id}`)
  }
  step('1 share page shows share-verdict ready / READY and share-verdict not-ready / NOT READY, no undecided')

  // 2. District page: the drive's row carries the plain READY / NOT READY label in the drive's own district
  await page.goto(base + '/districts', { waitUntil: 'domcontentloaded' })
  for (const [task, text] of [[readyTask, 'READY'], [notReadyTask, 'NOT READY']]) {
    await page.locator('.district-picker select').waitFor({ timeout: 20000 })
    await page.locator('.district-picker select').selectOption(task.district)
    const row = page.locator('.district-drive', { hasText: task.title })
    await row.first().waitFor({ timeout: 20000 })
    const label = (await row.first().locator('b').innerText()).replace(/ · stale$/, '').trim()
    expect(label === text, `${task.id} District row label is "${text}": "${label}"`)
    await noUndecided(`district ${task.id}`)
  }
  step('2 District rows show READY and NOT READY for the demo drives, no undecided')
} catch (e) {
  problems.push(String(e.stack ?? e))
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps`)
