// Friendly "AI is offline" message, real stack (no mock): the organiser console with the model unreachable.
//   A. record mode + dead model endpoint (127.0.0.1:9)   B. replay mode (cache miss), same dead endpoint.
// Asserts, for a NEW brief (EN and HI) and for the evidence draft that fell back to rules: the visible text is the friendly line, the raw
// error is only inside the CLOSED <details> "Technical details", and no "WinError" / URL / "cache miss" is visible. Own ports, killed by PID.
// Run from frontend/:  node scripts/e2e-friendly-offline.mjs   Env: SEWA_PYTHON, API_PORT (8273), WEB_PORT (5473), OUT_DIR, ONLY=A|B|C, FAKE_MODEL_PORT (8283).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync, readdirSync, rmSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8273'
const WEB_PORT = process.env.WEB_PORT ?? '5473'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const stateRoot = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-friendly-state')
const out = path.resolve(process.env.OUT_DIR ?? path.join(os.tmpdir(), 'sewa-friendly-offline'))
const backendDir = path.resolve('..', 'backend')
await mkdir(out, { recursive: true })
await rm(stateRoot, { recursive: true, force: true }); await mkdir(stateRoot, { recursive: true })

const T = 20000
const DEAD_MODEL = 'http://127.0.0.1:9'
const EN = 'AI is offline right now. Use a sample brief (saved answers) or enter roles manually.'
const HI = 'AI अभी ऑफ़लाइन है। नमूना विवरण (सहेजे गए उत्तर) लें या भूमिकाएँ खुद लिखें।'
const EN_RULES = 'The AI did not answer this time, so these are rule-based results.'
const OFFLINE = { code: null, en: EN, hi: HI, title: { en: 'AI offline', hi: 'AI ऑफ़लाइन' } }
// C: the model answers, but with no roles list. That is not "offline", so the page must not say so.
const NOROLES = { en: "AI couldn't produce roles for this brief. Use a sample brief or enter roles manually.", hi: 'AI इस विवरण से भूमिकाएँ नहीं बना सका। नमूना विवरण लें या भूमिकाएँ खुद लिखें।', title: { en: 'No AI roles', hi: 'AI से भूमिकाएँ नहीं मिलीं' } }
const FAKE_PORT = process.env.FAKE_MODEL_PORT ?? '8283'
const SCENARIOS = [
  { id: 'A', env: { SEWA_LLM_MODE: 'record' }, raw: /model endpoint unreachable \(http:\/\/127\.0\.0\.1:9\)/, code: 'model_unreachable', want: OFFLINE },
  { id: 'B', env: { SEWA_LLM_MODE: 'replay' }, raw: /replay mode: cache miss for extract/, code: 'replay_cache_miss', want: OFFLINE },
  { id: 'C', env: { SEWA_LLM_MODE: 'record', SEWA_LLM_BASE_URL: `http://127.0.0.1:${FAKE_PORT}` }, raw: /model returned no roles list/, code: 'llm_unavailable', want: NOROLES, fake: true },
].filter(s => !process.env.ONLY || process.env.ONLY === s.id)
const LEAK = /WinError|10061|127\.0\.0\.1|https?:\/\/|cache miss|model endpoint unreachable|AI unavailable/i
const UNTRUE_OFFLINE = /offline|ऑफ़लाइन|बंद/i

// A stand-in model for scenario C: answers every chat call with JSON that has no "roles" list. Record mode writes its answer into
// backend/data/llm_cache, so the files it adds are removed afterwards.
const cacheDir = path.join(backendDir, 'data', 'llm_cache')
const startFakeModel = () => new Promise(resolve => {
  const srv = http.createServer((req, res) => {
    req.resume(); req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ note: 'no roles here' }) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }))
    })
  })
  srv.listen(Number(FAKE_PORT), '127.0.0.1', () => resolve(srv))
})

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
  browser = await chromium.launch({ headless: true })
  for (const sc of SCENARIOS) {
    const dataDir = path.join(stateRoot, 'data-' + sc.id); await mkdir(dataDir, { recursive: true })
    const env = { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: dataDir, SEWA_LLM_BASE_URL: DEAD_MODEL, SEWA_LLM_API_KEY: 'dummy-not-a-real-key',
      LLM_PROVIDER: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: '', NINEROUTER_API_KEY: '', ...sc.env }
    const fake = sc.fake ? await startFakeModel() : null
    const cacheBefore = sc.fake ? new Set(readdirSync(cacheDir)) : null
    const be = launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env }, `uvicorn-${sc.id}.log`)
    try {
      await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
      for (const lang of ['en', 'hi']) {
        const tag = `${sc.id}/${lang}`
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
        const page = await context.newPage()
        await page.addInitScript(l => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', l) }, lang)
        await page.goto(`${base}/console`, { waitUntil: 'load', timeout: T })
        await page.waitForFunction(() => (document.querySelector('textarea')?.value ?? '').length > 20, null, { timeout: T })
        const brief = 'Friendly brief 5530: we need three people to run a blood donation desk at the Kanpur Dehat block office on Sunday, one with first aid.'
        await page.locator('textarea').first().fill(brief); await page.waitForTimeout(500)
        const resp = page.waitForResponse(r => r.url().endsWith('/api/extract-roles') && r.request().method() === 'POST', { timeout: T })
        await page.getByRole('button', { name: lang === 'hi' ? 'भूमिकाएँ पहचानें' : 'Extract roles' }).click()
        const body = await (await resp).json()
        check(body.code === sc.code, `${tag} API error code is ${body.code}`)
        await page.locator('.error-box').waitFor({ timeout: T })
        const box = page.locator('.error-box')
        const visible = (await box.locator('p').first().innerText()).trim()
        check(visible === sc.want[lang], `${tag} visible line is the friendly text: "${visible}"`)
        const heading = (await box.locator('strong').first().innerText()).trim()
        check(heading === sc.want.title[lang], `${tag} box heading is "${sc.want.title[lang]}", not "Request failed": "${heading}"`)
        if (sc.fake) check(!UNTRUE_OFFLINE.test(`${heading} ${visible}`), `${tag} a reachable model is never called "offline"`)
        const details = box.locator('details[data-testid="error-technical"]')
        check(await details.count() === 1 && !(await details.evaluate(d => d.open)), `${tag} Technical details exists and is closed`)
        const shownText = (await box.innerText()).replace(/\s+/g, ' ')
        check(!LEAK.test(shownText), `${tag} no raw error / URL in the visible text of the box`)
        check(sc.raw.test(await details.evaluate(d => d.textContent)), `${tag} the raw error is inside the details`)
        check(!LEAK.test((await page.locator('main').innerText()).replace(/\s+/g, ' ')), `${tag} no raw error / URL anywhere visible on the page`)
        await page.screenshot({ path: path.join(out, `${sc.id}-${lang}-new-brief.png`), animations: 'disabled' })
        // red-team 77 bug 1: a failed extraction must not show the drive's preset roles as an AI draft
        const rolesTitle = (await page.getByTestId('roles-title').innerText()).trim()
        check(rolesTitle === (lang === 'hi' ? 'भूमिकाएँ लिखें' : 'Enter the roles'), `${tag} roles heading is the manual one: "${rolesTitle}"`)
        check(await page.locator('.role-editor').count() === 1, `${tag} exactly one blank role row for manual entry (got ${await page.locator('.role-editor').count()})`)
        check((await page.locator('.role-editor input').first().inputValue()) === '', `${tag} the role row is blank, not a preset role`)
        check(await page.locator('.role-source').count() === 0 && await page.locator('.draft-tag').count() === 0, `${tag} no AI draft tag, source phrase or confidence shown`)
        check(await page.getByRole('button', { name: lang === 'hi' ? 'टीम बनाएँ' : 'Build crew', exact: true }).isDisabled(), `${tag} Build crew stays disabled until a role is typed`)
        if (lang === 'en' && !sc.fake) {   // the evidence draft falls back to rules: the page says so in one plain line
          await page.goto(`${base}/console`, { waitUntil: 'load', timeout: T })   // the failed extract moved the page to the roles step
          await page.getByRole('button', { name: 'Hindi sample' }).click()
          await page.getByRole('button', { name: 'Extract roles' }).click()
          await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T })
          await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T })
          await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
          await page.getByLabel('Host notes').fill('Friendly notes 5530: the team ran the desk well and stayed late. Nobody left early.')
          for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
          await page.getByRole('button', { name: 'Draft contribution cards' }).click()
          await page.locator('.contribution-card').first().waitFor({ timeout: T })
          const note = page.getByTestId('draft-offline-note')
          await note.waitFor({ timeout: T })
          check((await note.innerText()).trim() === EN_RULES, `${tag} rules-result note: "${(await note.innerText()).trim()}"`)
          await page.screenshot({ path: path.join(out, `${sc.id}-en-evidence-rules.png`), animations: 'disabled' })
        }
        await context.close()
      }
    } finally {
      killOne(be.pid)
      if (fake) await new Promise(r => fake.close(r))
      if (cacheBefore) for (const f of readdirSync(cacheDir)) if (!cacheBefore.has(f)) rmSync(path.join(cacheDir, f), { force: true })
    }
  }
} finally { if (browser) await browser.close().catch(() => undefined); killOne(vite.pid); killAll() }
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nall checks passed', '- screenshots:', out)
process.exit(problems.length ? 1 : 0)
