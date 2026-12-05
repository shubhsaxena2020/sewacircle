// E2E of the crew gate on the organiser Applicants page (red-team 77, bug B2) against the REAL stack (no mock): an under-18 applicant with
// no guardian consent cannot be put "In crew" or on "Standby" (buttons disabled, the reason shown in EN and HI, and the API refuses with 409);
// an adult whose first-aid skill is only self-declared needs the host-check box ticked, and then goes in crew with the check in the timeline.
// Same harness as e2e-erase-export.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-crew-gate.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default: a temp folder), API_PORT or SEWA_API_PORT (8233), WEB_PORT (5433). If BASE_URL is set,
// that already-running stack is used and no servers are started. Take the shared lock directory first (see the team's e2e rule).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.SEWA_API_PORT ?? process.env.API_PORT ?? '8233'
const WEB_PORT = process.env.WEB_PORT ?? '5433'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-crewgate-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join(os.tmpdir(), 'sewa-e2e-crewgate-shots'))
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true })
  const page = await context.newPage()
  await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); if (!localStorage.getItem('sewa-lang')) localStorage.setItem('sewa-lang', 'en') })
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)/.test(u)) return    // pages probe a profile the organiser does not have
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const ORG = { 'X-Demo-Role': 'organiser' }
  const DEHAT = { lat: 26.43, lon: 79.95, district: 'Kanpur Dehat', available_slots: ['sat_morning', 'sun_morning'] }
  const MINOR = { age: 16, skills: ['teaching_literacy'], interests: ['education'], ...DEHAT }
  const MEDIC = { age: 22, skills: ['first_aid'], interests: ['health'], ...DEHAT }

  // 1. both apply (API) to the first drive that takes both of them
  const tasks = await (await page.request.get(base + '/api/tasks')).json()
  let taskId = null, minorApp = null, medicApp = null
  for (const t of tasks) {
    const a = await page.request.post(base + '/api/youth/apply', { data: { youth_id: 'e2e-gate-minor', profile: MINOR, task_id: t.id, lang: 'en' } })
    if (!a.ok()) continue
    const b = await page.request.post(base + '/api/youth/apply', { data: { youth_id: 'e2e-gate-medic', profile: MEDIC, task_id: t.id, lang: 'en' } })
    if (!b.ok()) { await page.request.post(`${base}/api/youth/applications/${(await a.json()).id}/withdraw`, { data: { youth_id: 'e2e-gate-minor' } }); continue }
    taskId = t.id; minorApp = await a.json(); medicApp = await b.json(); break
  }
  expect(taskId, 'a drive that both synthetic applicants can apply to')
  step(`1 a 16-year-old and an adult with self-declared first aid applied to ${taskId}`)

  // 2. organiser opens Applicants for that drive
  await page.goto(`${base}/applicants`, { waitUntil: 'load' }); await page.waitForSelector('main h1')
  await page.getByRole('combobox', { name: 'Drive or opportunity' }).selectOption(taskId)
  // red-team 77 (c): every page says when new inputs cannot reach a model (this harness runs the backend in replay)
  const mode = page.getByTestId('ai-mode'); await mode.waitFor({ timeout: 20000 })
  expect(await mode.getAttribute('data-mode') === 'replay' && /saved answers only \(replay mode\)/i.test(await mode.innerText()), 'notice bar says replay mode: ' + await mode.innerText())
  const minorCard = page.locator(`[data-applicant="${minorApp.id}"]`), medicCard = page.locator(`[data-applicant="${medicApp.id}"]`)
  await minorCard.waitFor({ timeout: 20000 }); await medicCard.waitFor({ timeout: 20000 })
  const mBlock = minorCard.locator('[data-testid="crew-block"][data-code="needs_guardian_consent"]')
  expect(await mBlock.count() === 1, 'minor card shows the consent block')
  expect(/guardian consent/i.test(await mBlock.innerText()), 'consent reason in English')
  expect(await minorCard.getByRole('button', { name: 'In crew', exact: true }).isDisabled(), 'In crew disabled for the minor')
  expect(await minorCard.getByRole('button', { name: 'Standby', exact: true }).isDisabled(), 'Standby disabled for the minor')
  expect(await minorCard.getByTestId('host-checked').count() === 0, 'no host-check box can override missing consent')
  const api409 = await page.request.post(`${base}/api/applications/${minorApp.id}/decide`, { headers: ORG, data: { decision: 'in_crew', host_checked: true } })
  expect(api409.status() === 409 && (await api409.json()).detail.code === 'needs_guardian_consent', 'the API refuses too, even with host_checked')
  await shot('01-minor-blocked-en')
  step('2 minor without consent: reason shown, In crew / Standby disabled, API 409')

  // 3. adult with a self-declared safety skill: blocked until the host-check box is ticked
  expect(await medicCard.locator('[data-testid="crew-block"][data-code="needs_host_check"]').count() === 1, 'medic card shows the host-check block')
  const inCrew = medicCard.getByRole('button', { name: 'In crew', exact: true })
  expect(await inCrew.isDisabled(), 'In crew disabled before the host check')
  await medicCard.getByTestId('host-checked').check()
  if (await medicCard.getByTestId('travel-confirmed').count()) {   // this drive may also be beyond the medic's travel limit
    expect(await inCrew.isDisabled(), 'still disabled until the travel is confirmed too')
    await medicCard.getByTestId('travel-confirmed').check()
  }
  expect(!(await inCrew.isDisabled()), 'In crew enabled after the host check')
  await shot('02-medic-checked')
  await inCrew.click()
  await page.locator(`[data-applicant="${medicApp.id}"][data-status="in_crew"]`).waitFor({ timeout: 20000 })
  const apps = await (await page.request.get(`${base}/api/youth/applications?youth_id=e2e-gate-medic`)).json()
  const tl = apps.find(x => x.id === medicApp.id).timeline
  expect(/checked in person by organiser/.test(tl[tl.length - 1].note), 'the host check is recorded in the timeline')
  step('3 adult first-aid applicant: host check ticked, then In crew; check recorded')

  // 3b. B7: an adult 1.5x the travel limit away can apply, sees the limit on their own card, and is seated only after the organiser confirms the travel
  const far = tasks.find(t => t.id === taskId)
  const FAR = { age: 23, skills: ['teaching_literacy'], interests: ['education'], available_slots: [far.slot], lat: far.lat + 1.5 * far.max_travel_km / 111, lon: far.lon, district: far.district }
  const fr = await page.request.post(base + '/api/youth/apply', { data: { youth_id: 'e2e-gate-far', profile: FAR, task_id: taskId, lang: 'en' } })
  expect(fr.ok(), 'far applicant may apply (under twice the limit): ' + await fr.text())
  const farApp = await fr.json()
  expect(farApp.match.reasons.some(r => /beyond the \d+ km travel limit: the organiser must confirm you can travel/.test(r)), 'the youth saw the travel limit on their own match')
  await page.goto(`${base}/applicants`, { waitUntil: 'load' }); await page.waitForSelector('main h1')
  await page.getByRole('combobox', { name: 'Drive or opportunity' }).selectOption(taskId)
  const farCard = page.locator(`[data-applicant="${farApp.id}"]`)
  await farCard.waitFor({ timeout: 20000 })
  const farBlock = farCard.locator('[data-testid="crew-block"][data-code="beyond_travel_limit"]')
  expect(new RegExp(`limit is ${Math.round(far.max_travel_km)} km`).test(await farBlock.innerText()), 'travel block names the limit')
  const farIn = farCard.getByRole('button', { name: 'In crew', exact: true })
  expect(await farIn.isDisabled(), 'In crew disabled beyond the travel limit')
  await farCard.getByTestId('travel-confirmed').check()
  expect(!(await farIn.isDisabled()), 'enabled after the organiser confirms the travel')
  await shot('02b-far-confirmed')
  await farIn.click()
  await page.locator(`[data-applicant="${farApp.id}"][data-status="in_crew"]`).waitFor({ timeout: 20000 })
  step('3b beyond the travel limit: block shown, seated only after the travel is confirmed')

  // 4. Hindi
  await page.evaluate(() => localStorage.setItem('sewa-lang', 'hi'))
  await page.goto(`${base}/applicants`, { waitUntil: 'load' }); await page.waitForSelector('main h1')
  await page.locator(`select[aria-label]:has(option[value="${taskId}"])`).first().selectOption(taskId)
  const hiBlock = page.locator(`[data-applicant="${minorApp.id}"]`).locator('[data-testid="crew-block"][data-code="needs_guardian_consent"]')
  await hiBlock.waitFor({ timeout: 20000 })
  expect(/अभिभावक की सहमति/.test(await hiBlock.innerText()), 'consent reason in Hindi')
  await shot('03-minor-blocked-hi')
  step('4 Hindi: the consent reason is in Hindi')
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
