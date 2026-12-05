// Low-end bench: the stage path (walk-stage.mjs beats) in REPLAY mode under CDP CPU throttling, a phone profile (390x844, CPU x6, Fast-3G-like
// network), and the / page with WebGL off. CPU throttling is an EMULATION of a slower CPU for the page's renderer only; the backend and vite keep
// running at full speed, and the GPU is not throttled. It is not a real low-end device.
// Per beat: time to the key element, long tasks (count / total / max ms), long-animation-frame script sources (the component file, in dev), JS heap,
// transfer size and request count, console errors. Starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them
// by PID. Takes the shared e2e lock (C:\Users\shubh\Projects\_sewa_e2e.lock) and removes it in finally.
// Run from frontend/:  node scripts/bench-low-end.mjs
// Env: CONFIGS (comma list of baseline,x4,x6,phone,nowebgl,nowebgl-x4; default all), SERVE=dev|preview (dev = what ops/start.ps1 serves; preview = vite build + preview),
//      OUT (default ../docs/v8/low-end/results[-preview].json), SEWA_PYTHON, API_PORT (8060), WEB_PORT (5220), NO_LOCK=1 to skip the lock (never on the main laptop).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readdir, readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8060'
const WEB_PORT = process.env.WEB_PORT ?? '5220'
const SERVE = process.env.SERVE ?? 'dev'
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = path.join(os.tmpdir(), 'sewa-bench-low-end-state')
const backendDir = path.resolve('..', 'backend')
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
const LOCK = 'C:\\Users\\shubh\\Projects\\_sewa_e2e.lock'
const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']   // same as verify-v4 / dryrun
const FAST_3G = { offline: false, latency: 150, downloadThroughput: Math.round(1.6e6 / 8), uploadThroughput: Math.round(750e3 / 8) }
const CONFIGS = {
  baseline: { desc: 'no throttling, 1440x900', cpu: 1, view: { width: 1440, height: 900 }, args: GPU, mult: 1 },
  x4: { desc: 'CPU x4, 1440x900', cpu: 4, view: { width: 1440, height: 900 }, args: GPU, mult: 2 },
  x6: { desc: 'CPU x6, 1440x900', cpu: 6, view: { width: 1440, height: 900 }, args: GPU, mult: 3 },
  phone: { desc: 'phone: 390x844, CPU x6, Fast-3G-like (150 ms, 1.6/0.75 Mbps)', cpu: 6, view: { width: 390, height: 844 }, mobile: true, net: FAST_3G, args: GPU, mult: 6 },
  nowebgl: { desc: '/ with WebGL disabled, no throttling', cpu: 1, view: { width: 1440, height: 900 }, args: ['--disable-webgl', '--disable-3d-apis'], mult: 1, only: 'story' },
  'nowebgl-x4': { desc: '/ with WebGL disabled, CPU x4', cpu: 4, view: { width: 1440, height: 900 }, args: ['--disable-webgl', '--disable-3d-apis'], mult: 2, only: 'story' },
}
const wanted = (process.env.CONFIGS ?? 'baseline,x4,x6,phone,nowebgl,nowebgl-x4').split(',').map(s => s.trim()).filter(Boolean)
for (const w of wanted) if (!CONFIGS[w]) throw new Error('unknown config ' + w)

// ---- lock + servers -------------------------------------------------------------------------------------------------------------------------------
const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* already gone */ } } }
let haveLock = false
const releaseLock = async () => { if (!haveLock) return; haveLock = false; try { const o = await readFile(path.join(LOCK, 'owner.txt'), 'utf8').catch(() => ''); if (o.includes(`PID ${process.pid}`)) await rm(LOCK, { recursive: true, force: true }) } catch { /* best effort; never remove someone else's lock */ } }
const cleanup = async () => { killAll(); await releaseLock() }
process.on('SIGINT', async () => { await cleanup(); process.exit(130) })
const acquireLock = async () => {
  if (process.env.NO_LOCK) return
  for (;;) {
    try { await mkdir(LOCK); haveLock = true; await writeFile(path.join(LOCK, 'owner.txt'), `bench/low-end bench-low-end.mjs PID ${process.pid}\n`); return } catch (e) {
      if (e.code !== 'EEXIST') throw e
      console.log('lock held, waiting 60 s ...'); await new Promise(r => setTimeout(r, 60000))
    }
  }
}
const launch = (cmd, args, opts, logName) => {
  const fd = openSync(path.join(state, logName), 'w')
  const child = spawn(cmd, args, { ...opts, windowsHide: true, stdio: ['ignore', fd, fd] })
  pids.push(child.pid)
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
  return child
}
const runSync = (cmd, args, opts) => new Promise((res, rej) => { const c = launch(cmd, args, opts, 'build.log'); c.on('exit', code => (code === 0 ? res() : rej(new Error('exit ' + code)))) })
const waitUp = async (url, ms = 90000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) }
  throw new Error('server did not come up: ' + url)
}

// ---- one config ----------------------------------------------------------------------------------------------------------------------------------
async function runConfig(name) {
  const cfg = CONFIGS[name], T = 25000 * cfg.mult, TAI = 150000 * cfg.mult
  const browser = await chromium.launch({ headless: true, args: cfg.args })
  const ctx = await browser.newContext({ viewport: cfg.view, deviceScaleFactor: cfg.mobile ? 2 : 1, isMobile: Boolean(cfg.mobile), hasTouch: Boolean(cfg.mobile) })
  const page = await ctx.newPage()
  page.setDefaultNavigationTimeout(T)
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable'); await cdp.send('Performance.enable')
  if (cfg.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cfg.cpu })
  if (cfg.net) await cdp.send('Network.emulateNetworkConditions', cfg.net)
  const problems = [], rows = []
  let errs = [], bytes = 0, reqs = 0
  const sizes = new Map()
  cdp.on('Network.requestWillBeSent', () => { reqs++ })
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength ?? 0; sizes.set(e.requestId, e.encodedDataLength ?? 0) })
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 140)))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push('console.error: ' + m.text().slice(0, 140)) })
  page.on('response', r => { if (r.status() >= 400 && !/\/@fs\/.*\.(woff2?|ttf)$/.test(r.url())) errs.push(`HTTP ${r.status()} ${r.url().replace(base, '')}`) })
  // long tasks + long-animation-frame (script sources name the component file in dev) + a heap probe, collected per beat
  await page.addInitScript(() => {
    window.__lt = []; window.__loaf = []
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask', buffered: true }) } catch { /* unsupported */ }
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__loaf.push({ d: e.duration, s: (e.scripts ?? []).map(x => ({ u: x.sourceURL, f: x.sourceFunctionName || x.invoker, d: x.duration })) }) }).observe({ type: 'long-animation-frame', buffered: true }) } catch { /* unsupported */ }
    if (!sessionStorage.getItem('w')) { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en'); sessionStorage.setItem('w', '1') }
  })
  const setRole = async role => {
    const sel = page.locator('select[aria-label^="Demo role"]')
    if (await sel.isVisible().catch(() => false)) { await sel.selectOption(role); return }
    await page.evaluate(r => localStorage.setItem('sewa-role', r), role); await page.reload({ waitUntil: 'load' })   // phone layout may hide the switcher
  }
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: T }) }
  const guard = async n => {
    if (await page.getByTestId('role-denied').count()) problems.push(`${n}: role banner shown`)
    if (await page.getByTestId('not-found').count()) problems.push(`${n}: 404 page`)
    if (/failed to fetch/i.test(await page.locator('body').innerText())) problems.push(`${n}: raw "Failed to fetch"`)
  }
  const drain = async () => page.evaluate(() => { const lt = window.__lt.splice(0), lo = window.__loaf.splice(0); const m = performance.memory; return { lt, lo, heap: m ? m.usedJSHeapSize : null } }).catch(() => ({ lt: [], lo: [], heap: null }))
  const step = async (n, fn) => {
    await drain(); errs = []; bytes = 0; reqs = 0
    const s = performance.now(); let note = '', failed = false
    try { note = (await fn()) ?? '' } catch (e) { problems.push(`${n}: ${e.message.split('\n')[0]}`); note = 'FAILED: ' + e.message.split('\n')[0].slice(0, 100); failed = true }
    const ms = Math.round(performance.now() - s)
    await guard(n).catch(() => {})
    const d = await drain()   // after the key element: whatever main-thread work followed is still counted until here
    const scripts = {}
    for (const f of d.lo) for (const x of f.s) { const k = (x.u || '(inline)').replace(base, '').replace(/\?.*$/, '') ; scripts[k] = (scripts[k] ?? 0) + x.d }
    const top = Object.entries(scripts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v)}ms`)
    const row = { step: n, ms, failed, longTasks: d.lt.length, longTaskTotalMs: Math.round(d.lt.reduce((a, b) => a + b, 0)), longTaskMaxMs: Math.round(Math.max(0, ...d.lt)), heapMB: d.heap ? +(d.heap / 1048576).toFixed(1) : null, transferKB: Math.round(bytes / 1024), requests: reqs, topScripts: top, errors: [...errs], note: String(note).slice(0, 120) }
    rows.push(row)
    console.log(`${name.padEnd(10)} ${String(ms).padStart(6)} ms  lt ${String(row.longTasks).padStart(2)}/${String(row.longTaskTotalMs).padStart(5)} ms  ${n}${failed ? '  FAILED' : ''}`)
  }
  try {
    const reset = await page.request.post(`${base}/api/demo/reset`, { headers: { 'X-Demo-Role': 'organiser' } })
    if (!reset.ok()) throw new Error('demo reset failed ' + reset.status())
    await step('0 notice bar (first load of /)', async () => { await go('/'); const m = page.getByTestId('ai-mode'); await m.waitFor({ timeout: T }); const t = (await m.innerText()).trim(); if (!/saved answers only|live when/i.test(t)) throw new Error('notice bar: ' + t); return t })
    await step('0b WebGL state', async () => page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); return `webgl=${Boolean(gl)} fallbackSVG=${Boolean(document.querySelector('.stage-fallback'))} stillImg=${Boolean(document.querySelector('.stage-still img'))} canvases=${document.querySelectorAll('canvas').length}` }))
    await step('1b Plan the crew', async () => { await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
    if (cfg.only === 'story') return await finish()
    await step('1c verdict', async () => { await page.locator('#verdict').scrollIntoViewIfNeeded(); return (await page.locator('#verdict').innerText()).split('\n').slice(0, 2).join(' / ') })
    await step('1d gap + recruit request', async () => { await page.locator('#gap').scrollIntoViewIfNeeded(); await page.locator('#gap .recruit li').first().waitFor({ timeout: T }) })
    await step('1e dropout', async () => { await page.locator('#dropout').scrollIntoViewIfNeeded(); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }) })
    await step('1f console extract (Hindi sample)', async () => { await go('/console'); await page.getByRole('button', { name: 'Hindi sample' }).click(); await page.getByRole('button', { name: 'Extract roles' }).click(); await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: TAI }) })
    await step('1f2 Build crew', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }) })
    await step('1g evidence: sample notes + draft', async () => {
      await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
      await page.getByRole('button', { name: 'Use sample notes' }).click()
      for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
      await page.getByRole('button', { name: 'Draft contribution cards' }).click(); await page.locator('.contribution-card').first().waitFor({ timeout: TAI })
    })
    await step('1h host confirms a card', async () => { await setRole('host'); await page.getByRole('button', { name: 'Confirm', exact: true }).first().click(); await page.locator('.contribution-card', { hasText: /confirmed/i }).first().waitFor({ timeout: T }); await setRole('organiser') })
    await step('1i ledger verify', async () => { await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Ledger/ }).click(); await page.getByRole('button', { name: 'Verify hash chain' }).click(); await page.getByText('Chain verified').first().waitFor({ timeout: T }) })
    await step('2a profile + resume', async () => {
      await go('/profile'); await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
      for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
      await page.getByRole('button', { name: 'Sat morning' }).click()
      await page.getByTestId('resume-file').setInputFiles(fixture); await page.getByRole('button', { name: 'Upload and read resume' }).click()
      await page.getByTestId('facts').locator('li').first().waitFor({ timeout: TAI })
    })
    await step('2b pathway: internship locked', async () => { await go('/pathway'); const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'true') throw new Error('not locked') })
    await step('2c what-if', async () => { await page.getByTestId('whatif-panel').scrollIntoViewIfNeeded(); await page.getByTestId('whatif-chips').locator('button').first().click(); await page.getByTestId('whatif-headline').waitFor({ timeout: T }) })
    await step('2d host confirms 14 h', async () => {
      await setRole('host'); await go('/profile')
      await page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select').selectOption({ index: 1 })
      await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
      await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
      await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
      await page.getByRole('button', { name: 'Confirm hours' }).click()
      await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T })
    })
    await step('2e internship unlocked (organiser)', async () => { await setRole('organiser'); await go('/pathway'); const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'false') throw new Error('did not unlock') })
    await step('3a /trust held postings', async () => { await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T }) })
    let href = null
    await step('4a issue passport', async () => { await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T }); href = await page.getByTestId('verify-link').getAttribute('href') })
    await step('4b verify -> Valid', async () => { await page.goto(new URL(href, base).toString(), { waitUntil: 'load' }); await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }) })
    await step('5a/5b mandate + Run overnight', async () => { await go('/agent'); await page.getByTestId('consent').check(); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T }); await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').first().waitFor({ timeout: TAI }) })
    await step('5c tailored resume: truth gate', async () => { await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click(); await page.getByTestId('gate-badge').waitFor({ timeout: T }) })
    return await finish()
  } finally { await browser.close() }
  async function finish() { return { name, ...cfg, args: undefined, net: cfg.net ?? null, rows, problems, totalMs: rows.reduce((a, r) => a + r.ms, 0) } }
}

// ---- main ----------------------------------------------------------------------------------------------------------------------------------------
let failed = false
// PLAN="dev:phone;preview:baseline,x6,phone" runs several (serve mode : configs) groups in ONE lock hold. Default: SERVE with CONFIGS.
const plan = (process.env.PLAN ?? `${SERVE}:${wanted.join(',')}`).split(';').map(g => { const [serve, cs] = g.split(':'); return { serve, configs: cs.split(',').filter(Boolean) } })
for (const g of plan) for (const c of g.configs) if (!CONFIGS[c]) throw new Error('unknown config ' + c)
// before EVERY config: our own owner.txt must still be in the lock, else stop (another session took over)
const assertLock = async () => {
  if (process.env.NO_LOCK) return
  const o = await readFile(path.join(LOCK, 'owner.txt'), 'utf8').catch(() => '')
  if (!o.includes(`PID ${process.pid}`)) throw new Error('lock owner.txt is not ours any more (' + o.trim().slice(0, 80) + '): stopping')
}
const startApi = () => launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
try {
  await acquireLock()
  await rm(state, { recursive: true, force: true }); await mkdir(state, { recursive: true })
  const viteEnv = { ...process.env, SEWA_API_PORT: API_PORT }
  const viteJs = 'node_modules/vite/bin/vite.js'
  for (const g of plan) {
  await assertLock()
  if (pids.length) { killAll(); await new Promise(r => setTimeout(r, 1500)) }
  startApi()
  const SERVE = g.serve
  let bundle = null
  if (SERVE === 'preview') {
    await runSync(process.execPath, [viteJs, 'build', '--outDir', path.join(state, 'dist')], { cwd: process.cwd(), env: viteEnv })
    bundle = []
    const walk = async d => { for (const e of await readdir(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) await walk(f); else { const b = await readFile(f); bundle.push({ file: path.relative(path.join(state, 'dist'), f).split(path.sep).join('/'), bytes: b.length, gzip: /\.(js|css|html|svg|json)$/.test(f) ? gzipSync(b).length : null }) } } }
    await walk(path.join(state, 'dist')); bundle.sort((a, b) => b.bytes - a.bytes)
    launch(process.execPath, [viteJs, 'preview', '--port', WEB_PORT, '--strictPort', '--outDir', path.join(state, 'dist')], { cwd: process.cwd(), env: viteEnv }, 'vite.log')
  } else {
    launch(process.execPath, [viteJs, '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: viteEnv }, 'vite.log')
  }
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/api/health'); await waitUp(base + '/')
  // warm-up: vite dev optimises dependencies on the first visit, which is a one-off cost that is not the page's. Not measured.
  { const b = await chromium.launch({ headless: true, args: GPU }); const p = await b.newPage(); await p.goto(base, { waitUntil: 'load' }); await p.waitForTimeout(3000); for (const r of ['/console', '/profile', '/pathway', '/trust', '/agent']) { await p.goto(base + r, { waitUntil: 'load' }); await p.waitForTimeout(800) } await b.close() }
  const results = []
  for (const c of g.configs) { await assertLock(); console.log(`\n== ${c}: ${CONFIGS[c].desc} (${SERVE})`); results.push(await runConfig(c)) }
  const out = process.env.OUT ? path.resolve(process.env.OUT) : path.resolve('..', 'docs', 'v8', 'low-end', `results-${SERVE}-${g.configs.join('+')}.json`)
  await mkdir(path.dirname(out), { recursive: true })
  await writeFile(out, JSON.stringify({ when: new Date().toISOString(), serve: SERVE, bundle, node: process.version, note: 'CPU throttling is a CDP emulation (renderer only), not a real low-end device. One run per config.', results }, null, 1))
  console.log('\nwrote ' + out)
  for (const r of results) console.log(`${r.name}: total ${(r.totalMs / 1000).toFixed(1)} s, ${r.problems.length} problem(s)`)
  }
} catch (e) {
  failed = true
  console.error('\nBENCH FAILED: ' + e.message)
} finally {
  await cleanup()
}
process.exit(failed ? 1 : 0)
