// Before/after timing of the three slow AI steps of the stage demo (evidence draft, interview open, interview score), REAL backend + REAL model.
// For each step it records TWO times from the click: "first useful content" and "AI part filled". Code that has no two-phase UI (the "before" code)
// reports the same moment for both, because its first content IS the AI answer.
// Run from frontend/ (Playwright is resolved there):
//   CODE_ROOT=<worktree root to run> LABEL=after RUNS=2 SEWA_PYTHON=<python> node ../docs/v8/dryrun/latency3.mjs
// It starts uvicorn (SEWA_LLM_MODE=live, scratch data dir, API_PORT 8123) and vite (WEB_PORT 5323) from CODE_ROOT at BelowNormal priority, FRESH for
// every run (the precomputed interview answers live in the server's memory, so a reused server would cheat), and kills them by PID.
// The model key comes from the environment (NINEROUTER_API_KEY / SEWA_LLM_API_KEY); nothing is written to disk about it. Output: timings-latency-<LABEL>.json
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'
import { spawn, execSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { openSync } from 'node:fs'
const { chromium } = createRequire(path.resolve('package.json'))('@playwright/test')

const codeRoot = path.resolve(process.env.CODE_ROOT ?? '..')
const label = process.env.LABEL ?? 'run'
const runs = Number(process.env.RUNS ?? 2)
const API_PORT = process.env.API_PORT ?? '8123', WEB_PORT = process.env.WEB_PORT ?? '5323'
const python = process.env.SEWA_PYTHON ?? 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe'
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 15000)       // the "someone read the page for a moment" gap before opening the 2nd and 3rd practice panel
const outFile = path.resolve(process.env.OUT ?? path.join('..', 'docs', 'v8', 'dryrun', `timings-latency-${label}.json`))
const base = `http://localhost:${WEB_PORT}`
const state = path.join(os.tmpdir(), `sewa-latency-${label}`)
const T = 20000, TAI = 150000
const ANSWER = 'I helped run a small health awareness camp in my village in March. I handed out leaflets, kept the attendance sheet and explained hand washing to about 40 people in Hindi. It taught me to stay calm and to check the numbers twice.'
const hdr = { 'X-Demo-Role': 'organiser' }

const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* already gone */ } } }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const launch = (cmd, args, opts, logName) => {
  const fd = openSync(path.join(state, logName), 'w')
  const child = spawn(cmd, args, { ...opts, windowsHide: true, stdio: ['ignore', fd, fd] })
  pids.push(child.pid)
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
}
const waitUp = async (url, ms = 90000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) }
  throw new Error('server did not come up: ' + url)
}
const ms = t0 => Math.round(performance.now() - t0)

async function oneRun(n) {
  await rm(state, { recursive: true, force: true }); await mkdir(state, { recursive: true })
  launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: path.join(codeRoot, 'backend'), env: { ...process.env, SEWA_LLM_MODE: 'live', SEWA_DATA_DIR: state } }, 'uvicorn.log')
  launch(process.execPath, [path.join(codeRoot, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'), '--port', WEB_PORT, '--strictPort'], { cwd: path.join(codeRoot, 'frontend'), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
  const health = await (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).json()
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] })
  const res = { run: n, health: { model: health.model, llm_mode: health.llm_mode }, evidence: null, interview_open: [], interview_score: null, api: [], problems: [] }
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'lat-youth') })
    page.on('pageerror', e => res.problems.push('pageerror: ' + e.message))
    const started = new Map()
    page.on('request', r => { if (r.url().includes('/api/')) started.set(r, performance.now()) })
    page.on('requestfinished', r => { const t0 = started.get(r); if (t0 !== undefined) res.api.push({ method: r.method(), url: new URL(r.url()).pathname, ms: ms(t0) }) })
    const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: T }) }
    const text = async loc => ((await loc.first().innerText()).replace(/\s+/g, ' ').trim())

    // ---- setup, not timed
    await context.request.post(`${base}/api/demo/reset`, { headers: hdr })
    const put = await context.request.put(`${base}/api/portal/profile`, { headers: hdr, data: { youth_id: 'lat-youth', age: 19, district: 'Kanpur Dehat', interests: ['education', 'health'], slots: ['sat_morning'], skills: ['documentation_reporting', 'first_aid'] } })
    if (!put.ok()) throw new Error('profile setup failed: ' + put.status())

    // ---- EVIDENCE: Draft contribution cards
    await go('/console')
    await page.getByRole('button', { name: 'Hindi sample' }).click()
    await page.getByRole('button', { name: 'Extract roles' }).click()
    await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: TAI })
    await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T })
    await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
    await page.getByLabel('Host notes').fill('The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5.')
    for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
    const e0 = performance.now()
    await page.getByRole('button', { name: 'Draft contribution cards' }).click()
    const first = page.locator('.preview-card, .contribution-card').first().waitFor({ timeout: TAI }).then(() => ms(e0))
    const filled = page.locator('.contribution-card').first().waitFor({ timeout: TAI }).then(() => ms(e0))
    const [tFirst, tFilled] = [await first, await filled]
    res.evidence = { first_useful_ms: tFirst, ai_filled_ms: tFilled, first_was_preview: tFirst < tFilled - 50, label: await text(page.locator('.contribution-card .card-top')) }

    // ---- INTERVIEW OPEN: three cards. The 1st is opened the moment the cards are on screen; the 2nd and 3rd after SETTLE_MS of "reading the page".
    // SETUP=resume: the profile is saved by the resume upload (beat 2a) right before the pathway page opens, which is what starts the interview warm-up
    if (process.env.SETUP === 'resume') {
      const cv = await readFile(path.join(codeRoot, 'backend', 'app', 'portal', 'data', 'sample_resume_class12.txt'))
      const up = await context.request.post(`${base}/api/portal/profile/resume`, { headers: hdr, data: { youth_id: 'lat-youth', filename: 'cv.txt', content_base64: cv.toString('base64'), age: 19, district: 'Kanpur Dehat', education: 'class12', interests: ['education', 'health'], slots: ['sat_morning'] } })
      if (!up.ok()) throw new Error('resume upload failed: ' + up.status())
      res.resume_uploaded_at = performance.now()
    }
    await go('/pathway')
    await page.locator('.pw-card').first().waitFor({ timeout: T })
    const matches = await (await context.request.post(`${base}/api/portal/match`, { headers: hdr, data: { youth_id: 'lat-youth' } })).json()
    const top = matches.filter(m => !m.locked).slice(0, 3).map(m => m.opportunity_id)
    const pageUp = performance.now()
    for (let i = 0; i < top.length; i++) {
      if (i > 0) await page.waitForTimeout(i === 1 ? Math.max(0, SETTLE_MS - (performance.now() - pageUp)) : SETTLE_MS)   // explicit settle gap, measured and reported
      const btn = page.locator(`.pw-card[data-opp="${top[i]}"]`).getByTestId('practise-btn')
      await btn.scrollIntoViewIfNeeded()
      const sinceCards = ms(pageUp)
      const o0 = performance.now()
      await btn.click()
      await page.getByTestId('mi-q').first().waitFor({ timeout: TAI })
      const t = ms(o0)
      const basis = await page.getByTestId('mi-basis').getAttribute('data-ai-source')
      res.interview_open.push({ opp: top[i], click_after_cards_ms: sinceCards, open_ms: t, ai_source: basis, ...(res.resume_uploaded_at ? { click_after_resume_upload_ms: ms(res.resume_uploaded_at) - t } : {}) })
      if (i === 1) {
        // ---- INTERVIEW SCORE on this (2nd) panel
        await page.getByTestId('mi-answer').first().fill(ANSWER)
        const s0 = performance.now()
        await page.getByTestId('mi-score').first().click()
        const rules = page.getByTestId('mi-result').first().waitFor({ timeout: TAI }).then(() => ms(s0))
        const done = page.waitForFunction(() => { const r = document.querySelector('[data-testid="mi-result"]'); return !!r && r.getAttribute('data-ai-state') !== 'pending' }, null, { timeout: TAI }).then(() => ms(s0))
        const [tRules, tDone] = [await rules, await done]
        const c = await page.getByTestId('mi-comment').count()
        res.interview_score = { first_useful_ms: tRules, ai_filled_ms: tDone, score: await page.getByTestId('mi-score-value').first().innerText(), ai_comment_shown: c > 0, ai_source: c > 0 ? await page.getByTestId('mi-comment').getAttribute('data-ai-source') : null }
      }
      await page.getByTestId('mi-close').click()
    }
  } catch (e) { res.problems.push(String(e.stack ?? e).split('\n').slice(0, 3).join(' | ')) }
  finally { await browser.close(); killAll() }
  return res
}

const all = []
for (let n = 1; n <= runs; n++) { const r = await oneRun(n); all.push(r); console.log(JSON.stringify(r)) }
await writeFile(outFile, JSON.stringify({ label, code_root: path.basename(codeRoot), settle_ms: SETTLE_MS, runs: all }, null, 1))
console.log('wrote', outFile)
