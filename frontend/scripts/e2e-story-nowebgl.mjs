// E2E: the story page must keep working when the 3D ring cannot run. Two cases, each in its own browser:
//  A. no WebGL at all (--disable-webgl --disable-3d-apis): the page's GL probe fails and it shows the SVG fallback.
//  B. the probe passes but the renderer cannot get a context (what an Intel HD 3000 laptop did): canvases attached to the page get no
//     WebGL context, so three.js throws inside <Canvas>. Before SceneBoundary this unmounted the whole page.
// In both: the heading and the "Plan the crew" button are there, and planning a crew works against the real API.
// Same harness as e2e-whatif.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-story-nowebgl.mjs
// Env: SEWA_PYTHON, E2E_STATE, API_PORT (8067), WEB_PORT (5202). If BASE_URL is set, that already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8067'
const WEB_PORT = process.env.WEB_PORT ?? '5202'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-nowebgl-state')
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
const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
const GL_NOISE = /WebGL|webgl|THREE\.|CanvasImpl|error boundary|Error creating/   // expected in these two cases; anything else is a problem

// case B: the GL probe uses a detached canvas, three.js renders into one attached to the page; refuse WebGL only to attached canvases
const breakAttachedWebgl = () => {
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (/webgl/i.test(String(type)) && this.isConnected) return null
    return orig.call(this, type, ...rest)
  }
}

async function runCase(name, args, init) {
  const browser = await chromium.launch({ headless: true, args })
  const problems = [], glErrors = []
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage()
    await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser') })
    if (init) await page.addInitScript(init)
    page.on('pageerror', e => (GL_NOISE.test(e.message) ? glErrors : problems).push('pageerror: ' + e.message.slice(0, 160)))
    page.on('console', m => { if (m.type() !== 'error') return; const t = m.text(); if (/favicon|Failed to load resource/.test(t)) return; (GL_NOISE.test(t) ? glErrors : problems).push('console.error: ' + t.slice(0, 160)) })
    page.on('response', r => { if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`) })
    expect((await page.request.post(`${base}/api/demo/reset`, { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'demo reset')
    await page.goto(base, { waitUntil: 'load' })
    await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 15000 })
    await page.evaluate(() => document.getElementById('crew').scrollIntoView({ block: 'center' }))
    const plan = page.getByRole('button', { name: 'Plan the crew' })
    await plan.waitFor({ timeout: 15000 })
    await page.waitForFunction(() => [...document.querySelectorAll('#crew button')].some(b => !b.disabled), null, { timeout: 15000 })
    await plan.click()
    await page.locator('#crew .meta').waitFor({ timeout: 30000 })
    // the scene mounts on first scroll (or after 6 s) and three.js loads lazily, so on a slow machine the renderer failure can
    // come after planning: in case B wait for it, then check the page is still mounted
    if (init) { const t0 = Date.now(); while (glErrors.length === 0 && Date.now() - t0 < 20000) await page.waitForTimeout(250) }
    expect(await page.getByRole('heading', { level: 1 }).count() === 1, 'page still mounted after planning')
    const fallback = await page.evaluate(() => ({ svg: Boolean(document.querySelector('.stage-fallback')), still: Boolean(document.querySelector('.stage-still img')) }))
    expect(problems.length === 0, `${name}: unexpected errors: ${problems.join(' | ')}`)
    return { fallback, glErrors: glErrors.length }
  } finally { await browser.close() }
}

let failed = false
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  const a = await runCase('A no WebGL', ['--disable-webgl', '--disable-3d-apis'])
  expect(a.fallback.svg, 'A: the SVG fallback is shown when WebGL is off')
  console.log(`ok  A no WebGL: SVG fallback shown, heading and "Plan the crew" work, crew planned`)

  const b = await runCase('B renderer context fails', [], breakAttachedWebgl)
  expect(b.glErrors > 0, 'B: the renderer failure was actually triggered (no WebGL error seen, so this case tested nothing)')
  expect(b.fallback.still && !b.fallback.svg, 'B: the still image stays when the 3D scene fails after the probe passed')
  console.log(`ok  B probe passes, renderer fails (${b.glErrors} GL errors caught): still image kept, page stays mounted, crew planned`)
  console.log('\nE2E PASSED: 2 cases, story page survives without a working WebGL renderer.')
} catch (e) {
  failed = true
  console.error('\nE2E FAILED: ' + e.message)
} finally {
  killAll()
}
process.exit(failed ? 1 : 0)
