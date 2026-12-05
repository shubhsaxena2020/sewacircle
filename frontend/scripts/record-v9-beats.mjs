// RAW captures of the three new v9 video beats (N1 crew gate, N2 travel block, N3 AI-mode badge), see submission/out_v8/V9-DELTA-PLAN.md.
// Starts its own backend (SEWA_LLM_MODE=record, scratch data dir) and vite at BelowNormal, seeds by API, records three separate clips, kills both by PID.
// Run from frontend/ while holding the shared e2e lock:  node scripts/record-v9-beats.mjs
// Env: SEWA_PYTHON, API_PORT (8010), WEB_PORT (5173), OUT_DIR (../submission/out_v9). Raw captures only: no captions, no editing, no encoding.
import { chromium } from 'playwright'
import { spawn, execSync, spawnSync } from 'node:child_process'
import { mkdir, rm, writeFile, rename } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8010'
const WEB_PORT = process.env.WEB_PORT ?? '5173'
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = path.join(os.tmpdir(), 'sewa-v9beats-state')
const outDir = path.resolve(process.env.OUT_DIR ?? '../submission/out_v9')
const rawDir = path.join(outDir, 'raw')
const backendDir = path.resolve('..', 'backend')
const VIEW = { width: 1920, height: 1080 }   // same size as record-submission.mjs
await mkdir(rawDir, { recursive: true })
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
const report = { captured_at: new Date().toISOString(), base, viewport: VIEW, llm_mode_requested: 'record', clips: [], ai_mode: null, block_reasons: {}, problems }
const wait = ms => new Promise(r => setTimeout(r, ms))
let browser
try {
  launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'record', SEWA_DATA_DIR: state } }, 'uvicorn.log')
  launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
  const ORG = { 'X-Demo-Role': 'organiser' }
  const newClip = async name => {
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, recordVideo: { dir: path.join(state, 'vid-' + name), size: VIEW } })
    await context.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en') })
    const page = await context.newPage()
    page.on('pageerror', e => problems.push(`${name} pageerror: ${e.message}`))
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(`${name} console.error: ${m.text()}`) })
    page.on('response', r => { const s = r.status(), u = r.url(); if (s >= 400 && !/\.(woff2?|ttf)(\?|$)/.test(u) && !(s === 404 && /\/api\/(portal\/profile|agent\/mandate)/.test(u))) problems.push(`${name} HTTP ${s} ${u}`) })
    const guard = async step => {   // copied from walk-stage.mjs
      if (await page.getByTestId('role-denied').count()) problems.push(`${name}/${step}: role banner shown: ${await page.getByTestId('role-denied').innerText()}`)
      if (await page.getByTestId('not-found').count()) problems.push(`${name}/${step}: 404 page`)
      if (/failed to fetch/i.test(await page.locator('body').innerText())) problems.push(`${name}/${step}: raw "Failed to fetch"`)
    }
    const t0 = Date.now()
    const finish = async () => {
      const ms = Date.now() - t0
      const vid = page.video(); await context.close()
      const dest = path.join(rawDir, `${name}.webm`)
      await rename(await vid.path(), dest)
      let dur = null
      const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dest], { encoding: 'utf8' })
      if (pr.status === 0 && pr.stdout.trim()) dur = Math.round(parseFloat(pr.stdout) * 100) / 100
      report.clips.push({ name, path: path.relative(path.resolve('..'), dest).replace(/\\/g, '/'), duration_s: dur ?? Math.round(ms / 10) / 100, duration_source: dur ? 'ffprobe' : 'wall clock' })
    }
    return { page, guard, finish }
  }

  // ---- Seed (not recorded): copied from e2e-crew-gate.mjs
  const seed = await browser.newContext(); const sp = seed.request
  const tasks = await (await sp.get(base + '/api/tasks')).json()
  const DEHAT = { lat: 26.43, lon: 79.95, district: 'Kanpur Dehat', available_slots: ['sat_morning', 'sun_morning'] }
  const MINOR = { age: 16, skills: ['teaching_literacy'], interests: ['education'], ...DEHAT }
  const MEDIC = { age: 22, skills: ['first_aid'], interests: ['health'], ...DEHAT }
  let taskId = null, minorApp = null, medicApp = null
  for (const t of tasks) {
    const a = await sp.post(base + '/api/youth/apply', { data: { youth_id: 'v9-minor', profile: MINOR, task_id: t.id, lang: 'en' } })
    if (!a.ok()) continue
    const b = await sp.post(base + '/api/youth/apply', { data: { youth_id: 'v9-medic', profile: MEDIC, task_id: t.id, lang: 'en' } })
    if (!b.ok()) { await sp.post(`${base}/api/youth/applications/${(await a.json()).id}/withdraw`, { data: { youth_id: 'v9-minor' } }); continue }
    taskId = t.id; minorApp = await a.json(); medicApp = await b.json(); break
  }
  if (!taskId) throw new Error('no drive that both synthetic applicants can apply to')
  const far = tasks.find(t => t.id === taskId)
  const FAR = { age: 23, skills: ['teaching_literacy'], interests: ['education'], available_slots: [far.slot], lat: far.lat + 1.5 * far.max_travel_km / 111, lon: far.lon, district: far.district }
  const fr = await sp.post(base + '/api/youth/apply', { data: { youth_id: 'v9-far', profile: FAR, task_id: taskId, lang: 'en' } })
  if (!fr.ok()) throw new Error('far applicant refused: ' + await fr.text())
  const farApp = await fr.json()
  await seed.close()
  report.seed = { task_id: taskId, minor_age: 16, adult_skill: 'first_aid (self-declared)', far_km_factor: 1.5, task_max_travel_km: far.max_travel_km }
  console.log('seeded on', taskId)

  const openApplicants = async (c, step) => {
    await c.page.goto(`${base}/applicants`, { waitUntil: 'load' }); await c.page.waitForSelector('main h1', { timeout: 25000 })
    await c.page.getByRole('combobox', { name: 'Drive or opportunity' }).selectOption(taskId); await wait(1200); await c.guard(step)
  }
  const pointAt = async (loc, ms = 1800) => { await loc.scrollIntoViewIfNeeded(); await loc.hover(); await wait(ms) }

  // ======= N1: crew gate =======
  {
    const c = await newClip('n1-crew-gate'); const { page } = c
    await openApplicants(c, 'open applicants'); await wait(1200)
    const minorCard = page.locator(`[data-applicant="${minorApp.id}"]`), medicCard = page.locator(`[data-applicant="${medicApp.id}"]`)
    await minorCard.waitFor({ timeout: 20000 }); await medicCard.waitFor({ timeout: 20000 })
    const mBlock = minorCard.locator('[data-testid="crew-block"][data-code="needs_guardian_consent"]')
    await mBlock.waitFor({ timeout: 20000 })
    report.block_reasons.minor_consent = (await mBlock.innerText()).replace(/\s+/g, ' ').trim()
    await pointAt(minorCard, 1800); await pointAt(mBlock, 2200)
    const mIn = minorCard.getByRole('button', { name: 'In crew', exact: true })
    if (!(await mIn.isDisabled())) problems.push('N1: minor In crew is not disabled')
    await pointAt(mIn, 2000); await c.guard('minor block')
    const hBlock = medicCard.locator('[data-testid="crew-block"][data-code="needs_host_check"]')
    await hBlock.waitFor({ timeout: 20000 })
    report.block_reasons.adult_host_check = (await hBlock.innerText()).replace(/\s+/g, ' ').trim()
    await pointAt(medicCard, 1500); await pointAt(hBlock, 2200)
    const inCrew = medicCard.getByRole('button', { name: 'In crew', exact: true })
    if (!(await inCrew.isDisabled())) problems.push('N1: adult In crew not disabled before host check')
    await medicCard.getByTestId('host-checked').hover(); await wait(900)
    await medicCard.getByTestId('host-checked').check(); await wait(1200)
    if (await medicCard.getByTestId('travel-confirmed').count()) { await medicCard.getByTestId('travel-confirmed').check(); await wait(900) }
    if (await inCrew.isDisabled()) problems.push('N1: adult In crew still disabled after host check')
    await pointAt(inCrew, 1500); await inCrew.click()
    await page.locator(`[data-applicant="${medicApp.id}"][data-status="in_crew"]`).waitFor({ timeout: 20000 }); await wait(2200); await c.guard('adult in crew')
    await c.finish()
  }

  // ======= N2: travel block =======
  {
    const c = await newClip('n2-travel-block'); const { page } = c
    await openApplicants(c, 'open applicants'); await wait(1200)
    const farCard = page.locator(`[data-applicant="${farApp.id}"]`); await farCard.waitFor({ timeout: 20000 })
    const farBlock = farCard.locator('[data-testid="crew-block"][data-code="beyond_travel_limit"]'); await farBlock.waitFor({ timeout: 20000 })
    report.block_reasons.beyond_travel_limit = (await farBlock.innerText()).replace(/\s+/g, ' ').trim()
    await pointAt(farCard, 1800); await pointAt(farBlock, 2400)
    const farIn = farCard.getByRole('button', { name: 'In crew', exact: true })
    if (!(await farIn.isDisabled())) problems.push('N2: far In crew not disabled')
    await pointAt(farIn, 1500)
    await farCard.getByTestId('travel-confirmed').hover(); await wait(900)
    await farCard.getByTestId('travel-confirmed').check(); await wait(1200)
    if (await farIn.isDisabled()) problems.push('N2: In crew still disabled after travel confirmed')
    await pointAt(farIn, 2200); await c.guard('travel confirmed')
    await c.finish()
  }

  // ======= N3: AI-mode badge =======
  {
    const c = await newClip('n3-ai-mode'); const { page } = c
    await page.goto(`${base}/`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: 25000 })
    const badge = page.getByTestId('ai-mode'); await badge.waitFor({ timeout: 20000 }); await wait(1500)
    const txt = (await badge.innerText()).replace(/\s+/g, ' ').trim(), mode = await badge.getAttribute('data-mode')
    report.ai_mode = { text: txt, data_mode: mode }
    if (/replay/i.test(txt) || mode === 'replay') problems.push('N3: badge says replay in a record-mode capture: ' + txt)
    await badge.hover(); await wait(3200); await c.guard('badge')
    await wait(1000)
    await c.finish()
  }
} catch (e) {
  problems.push(String(e.stack ?? e))
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(outDir, 'beats-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
if (problems.length) { console.error('\nPROBLEMS (' + problems.length + ')\n' + problems.join('\n')); process.exit(1) }
console.log('\nOK: 3 raw clips in ' + rawDir)
