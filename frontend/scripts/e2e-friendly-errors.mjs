// Red-team B6 + B8, real stack (no mock).
//   B6: story page "/" with the browser offline -> Plan the crew shows a friendly line (EN and HI), never "Failed to fetch".
//   B8: "/youth" with age -5 or 200 -> a visible message next to the button and no API call; age 19 still matches.
// Own ports, killed by PID. Run from frontend/:  node scripts/e2e-friendly-errors.mjs   Env: SEWA_PYTHON, API_PORT (8274), WEB_PORT (5474), OUT_DIR.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8274'
const WEB_PORT = process.env.WEB_PORT ?? '5474'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const stateRoot = path.join(os.tmpdir(), 'sewa-e2e-friendly-errors-state')
const out = path.resolve(process.env.OUT_DIR ?? path.join(os.tmpdir(), 'sewa-friendly-errors'))
const backendDir = path.resolve('..', 'backend')
await mkdir(out, { recursive: true })
await rm(stateRoot, { recursive: true, force: true }); await mkdir(stateRoot, { recursive: true })

const T = 20000
const UNREACHABLE = {
  en: "Can't reach the SevaSetu server right now. Nothing was changed; check the connection and try again.",
  hi: 'अभी सेवासेतु सर्वर से संपर्क नहीं हो पा रहा। कुछ नहीं बदला; कनेक्शन जाँचें और फिर कोशिश करें।',
}
const PLAN = { en: 'Plan the crew', hi: 'टीम बनाएँ' }
const AGE_BAD = 'Enter an age from 14 to 35.'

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

const dataDir = path.join(stateRoot, 'data'); await mkdir(dataDir, { recursive: true })
const env = { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: dataDir, SEWA_LLM_MODE: 'replay' }
const be = launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env }, 'uvicorn.log')
const vite = launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
let browser
try {
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
  browser = await chromium.launch({ headless: true })

  // B6: story page, browser offline
  for (const lang of ['en', 'hi']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.addInitScript(l => localStorage.setItem('sewa-lang', l), lang)
    await page.goto(`${base}/`, { waitUntil: 'load', timeout: T })
    const btn = page.getByRole('button', { name: PLAN[lang], exact: true })
    await btn.waitFor({ timeout: T }); await page.waitForFunction(n => [...document.querySelectorAll('button')].some(b => b.textContent === n && !b.disabled), PLAN[lang], { timeout: T })
    await context.setOffline(true)
    await btn.click()
    const toast = page.locator('.toast-error')
    await toast.waitFor({ timeout: T })
    const text = (await toast.innerText()).trim()
    check(text === UNREACHABLE[lang], `B6 ${lang}: story Plan the crew offline shows the friendly line: "${text}"`)
    check(!/failed to fetch/i.test((await page.locator('body').innerText())), `B6 ${lang}: no "Failed to fetch" anywhere on the page`)
    await page.screenshot({ path: path.join(out, `b6-story-offline-${lang}.png`), animations: 'disabled' })
    await context.setOffline(false)
    await context.close()
  }

  // B8: youth form, invalid age
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('sewa-lang', 'en'))
  let recommendCalls = 0
  page.on('request', r => { if (r.url().endsWith('/api/youth/recommend')) recommendCalls++ })
  await page.goto(`${base}/youth`, { waitUntil: 'load', timeout: T })
  await page.getByRole('button', { name: 'Fill a sample profile' }).click()
  const find = page.getByRole('button', { name: 'Show my top projects' })
  await page.waitForFunction(() => { const b = document.querySelector('button.youth-go'); return b && !b.disabled }, null, { timeout: T })
  const ageInput = page.getByLabel('Age')
  for (const bad of ['-5', '200']) {
    await ageInput.fill(bad); await find.click()
    const msg = page.getByTestId('age-error')
    await msg.waitFor({ timeout: T })
    check((await msg.innerText()).trim() === AGE_BAD, `B8 age ${bad}: message next to the button: "${(await msg.innerText()).trim()}"`)
    check(await msg.isVisible() && await msg.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), `B8 age ${bad}: the message is on screen, not scrolled away`)
    check(await ageInput.getAttribute('aria-invalid') === 'true', `B8 age ${bad}: the age field is marked invalid`)
    if (bad === '-5') await page.screenshot({ path: path.join(out, 'b8-youth-age.png'), animations: 'disabled' })
  }
  check(recommendCalls === 0, `B8: no /api/youth/recommend call for an invalid age (got ${recommendCalls})`)
  await ageInput.fill('19')
  check(await page.getByTestId('age-error').count() === 0, 'B8: typing a valid age clears the message')
  const resp = page.waitForResponse(r => r.url().endsWith('/api/youth/recommend') && r.request().method() === 'POST', { timeout: T })
  await find.click()
  check((await resp).status() === 200, 'B8 age 19: matching still works (200)')
  await context.close()
} finally { if (browser) await browser.close().catch(() => undefined); killOne(vite.pid); killOne(be.pid); killAll() }
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall checks passed', '- screenshots:', out)
process.exit(problems.length ? 1 : 0)
