// Red-team B9 + B10, real stack (no mock).
//   B9: role Host (left over from DEMO-SCRIPT 2d) -> /schemes: a banner names the role and offers "Switch to Organiser"; one click reloads
//       the page as organiser and the schemes load. The raw "may not check_schemes" line is no longer the only thing on screen.
//   B10: /teams, /impact and a typo show "Page not found" with a link home, not a blank page.
// Own ports, killed by PID. Run from frontend/:  node scripts/e2e-role-404.mjs   Env: SEWA_PYTHON, API_PORT (8275), WEB_PORT (5475), OUT_DIR.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8275'
const WEB_PORT = process.env.WEB_PORT ?? '5475'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const stateRoot = path.join(os.tmpdir(), 'sewa-e2e-role-404-state')
const out = path.resolve(process.env.OUT_DIR ?? path.join(os.tmpdir(), 'sewa-role-404'))
const backendDir = path.resolve('..', 'backend')
await mkdir(out, { recursive: true })
await rm(stateRoot, { recursive: true, force: true }); await mkdir(stateRoot, { recursive: true })
const T = 20000
const YOUTH = 'e2e-role404-youth'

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
const be = launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: dataDir, SEWA_LLM_MODE: 'replay' } }, 'uvicorn.log')
const vite = launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
let browser
try {
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
  const put = await fetch(`http://127.0.0.1:${API_PORT}/api/portal/profile`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Demo-Role': 'organiser' },
    body: JSON.stringify({ youth_id: YOUTH, age: 19, district: 'Kanpur Dehat', education: 'class12', domicile_up: true }) })
  check(put.ok, `test profile saved (${put.status})`)
  browser = await chromium.launch({ headless: true })

  // B9
  for (const lang of ['en', 'hi']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await context.addInitScript(([id, l]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('sewa-role', 'host'); sessionStorage.setItem('seeded', '1') } localStorage.setItem('sewa-youth-id', id); localStorage.setItem('sewa-lang', l) }, [YOUTH, lang])
    await page.goto(`${base}/schemes`, { waitUntil: 'load', timeout: T })
    const banner = page.getByTestId('role-denied')
    await banner.waitFor({ timeout: T })
    const text = (await banner.innerText()).replace(/\s+/g, ' ').trim()
    const want = lang === 'en' ? { you: 'You are Host.', btn: 'Switch to Organiser' } : { you: 'आप अभी होस्ट हैं।', btn: 'आयोजक पर जाएँ' }
    check(text.includes(want.you), `B9 ${lang}: banner names the current role: "${text}"`)
    await page.screenshot({ path: path.join(out, `b9-host-schemes-${lang}.png`), animations: 'disabled' })
    const nav = page.waitForEvent('load', { timeout: T })
    await banner.getByRole('button', { name: want.btn }).click()
    await nav
    check(await page.evaluate(() => localStorage.getItem('sewa-role')) === 'organiser', `B9 ${lang}: the role is now organiser`)
    await page.locator('[data-scheme]').first().waitFor({ timeout: T })
    check(await page.getByTestId('role-denied').count() === 0, `B9 ${lang}: no banner after the switch`)
    check(!/may not check_schemes/.test(await page.locator('main').innerText()), `B9 ${lang}: schemes load, no "may not" line`)
    await context.close()
  }

  // B10
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  await context.addInitScript(() => localStorage.setItem('sewa-lang', 'en'))
  for (const p of ['/teams', '/impact', '/consle']) {
    await page.goto(base + p, { waitUntil: 'load', timeout: T })
    const nf = page.getByTestId('not-found')
    await nf.waitFor({ timeout: T })
    check((await nf.locator('h1').innerText()).trim() === 'Page not found', `B10 ${p}: "Page not found"`)
    if (p === '/teams') await page.screenshot({ path: path.join(out, 'b10-teams.png'), animations: 'disabled' })
  }
  await page.getByRole('link', { name: 'Go to the story' }).click()
  await page.waitForURL(base + '/', { timeout: T })
  const gone = await page.getByTestId('not-found').waitFor({ state: 'detached', timeout: T }).then(() => true, () => false)   // the story chunk loads lazily
  check(gone && await page.locator('[data-chapter]').count() > 0, 'B10: the home link leads to the story')
  await page.goto(base + '/console', { waitUntil: 'load', timeout: T })
  check(await page.getByTestId('not-found').count() === 0, 'B10: a real page is not caught by the 404 route')
  await context.close()
} finally { if (browser) await browser.close().catch(() => undefined); killOne(vite.pid); killOne(be.pid); killAll() }
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall checks passed', '- screenshots:', out)
process.exit(problems.length ? 1 : 0)
