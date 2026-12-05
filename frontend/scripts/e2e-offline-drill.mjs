// Venue-failure drill for the stage demo: walks the DEMO-SCRIPT stage path twice against the REAL stack (no mock) and records, per beat,
// works / degraded / broken, seconds and the AI label the page shows.
//   A. Model unreachable: backend in SEWA_LLM_MODE=record with the model endpoint pointing at a dead address (127.0.0.1:9) FOR THAT PROCESS ONLY.
//   B. No internet: backend in SEWA_LLM_MODE=replay with the same dead model URL, AND the browser aborts every request that is not to
//      localhost/127.0.0.1 (context.route), so any CDN font/script/image dependency shows up in "external requests".
// Nothing touches the machine's network settings, firewall, hosts file, adapters or proxies.
// Hard limits asserted: every step finishes inside HARD_MS (20 s; an AI step must answer or fall back honestly inside that), no page error,
// and no AI label may claim a live model answer (a cached answer must say "saved"; with no model the label must say rules).
// Self-starting like e2e-whatif.mjs: uvicorn + vite at BelowNormal on MY ports (API 8193 / web 5393, never 8010/5173), killed by PID.
// Run from frontend/:  node scripts/e2e-offline-drill.mjs
// Env: SEWA_PYTHON, API_PORT (8193), WEB_PORT (5393), OUT_DIR (default <tmp>/sewa-offline-drill), ONLY=A|B, E2E_STATE.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8193'
const WEB_PORT = process.env.WEB_PORT ?? '5393'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const base = `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const stateRoot = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-offline-state')
const out = path.resolve(process.env.OUT_DIR ?? path.join(os.tmpdir(), 'sewa-offline-drill'))
const backendDir = path.resolve('..', 'backend')
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
const selftest = JSON.parse(await readFile(path.resolve('..', 'ops', 'scam-ai-selftest.json'), 'utf8'))
const demoInputs = JSON.parse(await readFile(path.resolve('..', 'ops', 'demo-inputs.json'), 'utf8'))   // the prepared stage text (voice words, interview answer)
await mkdir(out, { recursive: true })
await rm(stateRoot, { recursive: true, force: true }); await mkdir(stateRoot, { recursive: true })

const HARD_MS = 20000                     // anything slower than this is a bug (the task's hang limit)
const DEAD_MODEL = 'http://127.0.0.1:9'   // discard port: nothing listens, connect is refused
const SCENARIOS = [
  { id: 'A', title: 'Model unreachable (record mode, dead model endpoint)', blockNet: false,
    env: { SEWA_LLM_MODE: 'record', SEWA_PORTAL_LLM: '1' } },
  { id: 'B', title: 'No internet (replay mode, dead model endpoint, browser blocks every non-localhost request)', blockNet: true,
    env: { SEWA_LLM_MODE: 'replay' } },
].filter(s => !process.env.ONLY || process.env.ONLY === s.id)

const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* already gone */ } } }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const launch = (cmd, args, opts, logName) => {
  const fd = openSync(path.join(stateRoot, logName), 'w')
  const child = spawn(cmd, args, { ...opts, windowsHide: true, stdio: ['ignore', fd, fd] })
  pids.push(child.pid)
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
  return child
}
const killOne = pid => { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* gone */ } const i = pids.indexOf(pid); if (i >= 0) pids.splice(i, 1) }
const waitUp = async (url, ms = 60000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) }
  throw new Error('server did not come up: ' + url)
}
const isLocal = u => /^(http|ws)s?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(u) || /^(data|blob|about):/.test(u)
// A label may claim an AI answer only if it says "saved". Rules labels are always fine. "live" is never acceptable here (no model can answer).
const AI_CLAIM = /read by the ai model|polished by ai(?! \(saved)|tips from the ai coach|rules \+ ai check|ai model answer|ai draft|drafted by (the )?ai/i
const labelProblem = label => {
  if (!label) return null
  if (/data-ai-source=live|\bsource=live\b/i.test(label)) return 'label says live'
  if (AI_CLAIM.test(label) && !/saved/i.test(label) && !/rules-only|no ai model|simple rules|fixed rules/i.test(label)) return 'AI claim without "saved"'
  return null
}

const vite = launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
const report = { dead_model: DEAD_MODEL, hard_ms: HARD_MS, scenarios: [] }
const allProblems = []
let browser
try {
  browser = await chromium.launch({ headless: true })
  for (const sc of SCENARIOS) {
    const dataDir = path.join(stateRoot, 'data-' + sc.id)
    await mkdir(dataDir, { recursive: true })
    const env = { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: dataDir, SEWA_LLM_BASE_URL: DEAD_MODEL, SEWA_LLM_API_KEY: 'dummy-not-a-real-key',
      LLM_PROVIDER: '', OPENAI_API_KEY: '', OPENAI_BASE_URL: '', NINEROUTER_API_KEY: '', ...sc.env }
    const be = launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env }, `uvicorn-${sc.id}.log`)
    const rows = [], problems = [], external = new Set(), blocked = new Set()
    try {
      await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(base + '/')
      const health = await (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).json()
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
      await context.route('**/*', route => {
        const u = route.request().url()
        if (isLocal(u)) return route.continue()
        external.add(route.request().resourceType() + ' ' + u.slice(0, 140))
        if (sc.blockNet) { blocked.add(u.slice(0, 140)); return route.abort('internetdisconnected') }
        return route.continue()
      })
      const page = await context.newPage()
      await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'drill-youth') })
      page.on('pageerror', e => problems.push('pageerror: ' + e.message))
      page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text().slice(0, 200)) })
      page.on('response', r => {
        const u = r.url(), s = r.status()
        if (s < 400 || !isLocal(u) || /\.(woff2?|ttf)(\?|$)/.test(u)) return
        if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return          // "nothing saved yet": same allowance as e2e-whatif.mjs
        if (s === 502 && r.request().method() === 'POST' && u.endsWith('/api/extract-roles')) { expected502++; return }   // the honest "AI unavailable" for a NEW brief
        apiErrors.push(`${s} ${r.request().method()} ${new URL(u).pathname}`)
      })
      let expected502 = 0
      const apiErrors = []

      let beat = ''
      const step = async (name, fn, { ai = false } = {}) => {
        const t0 = performance.now()
        let status = 'works', error = null, label = null
        try { label = (await fn()) ?? null } catch (e) { status = 'broken'; error = String(e.message ?? e).split('\n')[0].slice(0, 220) }
        const ms = Math.round(performance.now() - t0)
        if (status === 'works' && ai && /rules|no ai model|unavailable|enter the roles|manually/i.test(label ?? '')) status = 'degraded'
        const lp = labelProblem(label)
        if (lp) { problems.push(`[${beat}] ${name}: ${lp}: ${label}`); status = 'broken' }
        if (ms > HARD_MS) { problems.push(`[${beat}] ${name}: took ${ms} ms (> ${HARD_MS} ms)`); status = 'broken' }
        if (error) problems.push(`[${beat}] ${name}: ${error}`)
        rows.push({ beat, step: name, status, seconds: +(ms / 1000).toFixed(1), ai, label, error })
        console.log(`${sc.id} ${status.padEnd(8)} ${(ms / 1000).toFixed(1).padStart(5)} s  [${beat}] ${ai ? '(AI) ' : ''}${name}${label ? '  => ' + label.slice(0, 150) : ''}${error ? '  -> ' + error : ''}`)
      }
      const shot = n => page.screenshot({ path: path.join(out, `${sc.id}-${n}.png`), animations: 'disabled' }).catch(() => undefined)
      const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load', timeout: HARD_MS }); await page.waitForSelector('main h1, main h2', { timeout: HARD_MS }) }
      const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }
      const text = async loc => ((await loc.first().innerText()).replace(/\s+/g, ' ').trim())
      // The evidence cards carry no AI label in the UI (HACKDAY says so); the API response says who drafted them.
      const draftedBy = async click => {
        const resp = page.waitForResponse(r => r.url().endsWith('/api/evidence/draft') && r.request().method() === 'POST', { timeout: HARD_MS })
        await click()
        const cards = await (await resp).json()
        const by = [...new Set(cards.map(c => c.drafted_by))].join(',')
        await page.locator('.contribution-card').first().waitFor({ timeout: HARD_MS })
        return by === 'human' ? `drafted_by=human: fixed-rules parser, no model (${cards.length} cards)` : `drafted_by=${by}: from the saved cache, the model was unreachable (${cards.length} cards)`
      }
      const T = HARD_MS
      const hdr = { 'X-Demo-Role': 'organiser' }
      await context.request.post(`${base}/api/demo/reset`, { headers: hdr })

      beat = '0 hook'
      await step('open / (Story)', async () => { await go('/'); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: T }) })
      beat = '1a brief'
      await step('click a highlighted phrase in the Hindi brief', async () => { await page.locator('.phrase').first().scrollIntoViewIfNeeded(); await page.locator('.phrase').first().click({ timeout: T }) })
      beat = '1b-1e V0 story'
      await step('Plan the crew -> crew shown', async () => { await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
      await step('verdict section visible', async () => { await page.locator('#verdict').scrollIntoViewIfNeeded(); await page.locator('#verdict').waitFor({ timeout: T }) })
      await step('gap section: NOT READY + recruit request', async () => { await page.locator('#gap').scrollIntoViewIfNeeded(); await page.locator('#gap .recruit li').first().waitFor({ timeout: T }) })
      await step('drop a volunteer -> result', async () => { await page.locator('#dropout').scrollIntoViewIfNeeded(); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }) })

      beat = '1f console'
      await step('open /console', async () => { await go('/console') })
      await step('Hindi sample -> Extract roles (sample brief, saved answer)', async () => {
        await page.getByRole('button', { name: 'Hindi sample' }).click()
        await page.getByRole('button', { name: 'Extract roles' }).click()
        await Promise.race([page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T }), page.locator('.error-box').waitFor({ timeout: T })])
        if (await page.locator('.error-box').count()) return 'ERROR BOX: ' + await text(page.locator('.error-box'))
        await shot('1f-roles')
        return `data-ai-source=${await page.getByTestId('extract-model').getAttribute('data-ai-source')}; ` + await text(page.locator('.info-strip'))
      }, { ai: true })
      await step('Build crew -> crew board', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }) })
      beat = '1g evidence'
      await step('Evidence tab -> Draft contribution cards (prepared notes)', async () => {
        const nav = page.getByRole('navigation', { name: 'Organiser console' })
        await nav.getByRole('button', { name: /Evidence/ }).click()
        await page.getByLabel('Host notes').fill('The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5.')
        for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
        const lab = await draftedBy(() => page.getByRole('button', { name: 'Draft contribution cards' }).click()); await shot('1g-evidence')
        return lab
      }, { ai: true })
      beat = '1h-1i confirm + ledger'
      await step('host role: Confirm first card', async () => {
        await setRole('host')
        await page.getByRole('button', { name: 'Confirm', exact: true }).first().click()
        await page.locator('.contribution-card', { hasText: /confirmed/i }).first().waitFor({ timeout: T })
      })
      await step('Ledger tab -> Verify hash chain -> "Chain verified"', async () => {
        await setRole('organiser')
        await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Ledger/ }).click()
        await page.getByRole('button', { name: 'Verify hash chain' }).click()
        await page.getByText('Chain verified').first().waitFor({ timeout: T })
      })
      beat = '1f NEW brief (not in the cache)'
      await step('type a NEW brief -> Extract roles: honest answer inside the limit', async () => {
        await go('/console')
        await page.waitForFunction(() => (document.querySelector('textarea')?.value ?? '').length > 20, null, { timeout: T })   // the sample brief loads async and would overwrite a fill
        const brief = 'Drill brief 4471: we need three people to run a blood donation desk at the Kanpur Dehat block office on Sunday, one with first aid.'
        await page.locator('textarea').first().fill(brief)
        await page.waitForTimeout(500)
        if ((await page.locator('textarea').first().inputValue()) !== brief) throw new Error('the typed brief was overwritten (script race)')
        await page.getByRole('button', { name: 'Extract roles' }).click()
        await Promise.race([page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T }), page.locator('.error-box').waitFor({ timeout: T })])
        await shot('1f-new-brief')
        if (await page.locator('.error-box').count()) return 'ERROR BOX: ' + await text(page.locator('.error-box'))
        return `data-ai-source=${await page.getByTestId('extract-model').getAttribute('data-ai-source')}`
      }, { ai: true })
      await step('NEW evidence notes -> Draft contribution cards falls back to the rules parser', async () => {
        await go('/console')
        await page.getByRole('button', { name: 'Hindi sample' }).click()
        await page.getByRole('button', { name: 'Extract roles' }).click()
        await Promise.race([page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T }), page.locator('.error-box').waitFor({ timeout: T })])
        if (await page.locator('.error-box').count()) return 'ERROR BOX (extract): ' + await text(page.locator('.error-box'))
        await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T })
        await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
        await page.getByLabel('Host notes').fill('Drill notes 4471: the team ran the desk well and stayed late. Nobody left early.')
        for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
        const lab = await draftedBy(() => page.getByRole('button', { name: 'Draft contribution cards' }).click()); await shot('1g-evidence-new')
        return lab
      }, { ai: true })

      beat = '2a profile + resume'
      await step('open /profile, fill age and interests', async () => {
        await go('/profile')
        await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
        for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
        await page.getByRole('button', { name: 'Sat morning' }).click()
      })
      await step('upload sample resume -> facts (rules parser; model refinement tried only when SEWA_PORTAL_LLM=1)', async () => {
        await page.getByTestId('resume-file').setInputFiles(fixture)
        await page.getByRole('button', { name: 'Upload and read resume' }).click()
        await page.getByTestId('facts').locator('li').first().waitFor({ timeout: T })
        return 'facts shown: ' + await page.getByTestId('facts').locator('li').count()
      })
      beat = 'x voice'
      await step('Hinglish "Read my words" -> chips', async () => {
        await page.getByTestId('voice-panel').scrollIntoViewIfNeeded()
        await page.getByTestId('voice-text').fill(demoInputs.voice.text)
        await page.getByTestId('voice-extract').click()
        await page.getByTestId('voice-result').waitFor({ timeout: T }); await shot('voice')
        return `data-source=${await page.getByTestId('voice-result').getAttribute('data-source')}; ` + await text(page.getByTestId('voice-note')) + `; chips=${await page.getByTestId('voice-chip').count()}`
      }, { ai: true })
      await step('voice: NEW words (not cached)', async () => {
        await page.getByTestId('voice-text').fill('Drill words 4471: mujhe khana banana aur bachchon ko sambhalna aata hai, main Sunday free hoon.')
        await page.getByTestId('voice-extract').click()
        await page.waitForTimeout(300)
        await page.getByTestId('voice-result').waitFor({ timeout: T })
        return `data-source=${await page.getByTestId('voice-result').getAttribute('data-source')}; ` + await text(page.getByTestId('voice-note')) + `; chips=${await page.getByTestId('voice-chip').count()}`
      }, { ai: true })
      beat = '2b-2c pathway'
      await step('open /pathway: locked row visible', async () => {
        await go('/pathway'); await page.locator('.pw-card').first().waitFor({ timeout: T })
        await page.locator('.pw-card[data-locked="true"]').first().waitFor({ timeout: T })
      })
      await step('join a drive (gives the host form a drive to confirm hours against)', async () => {
        const c = page.locator('.pw-card[data-type="volunteer_drive"]').first()
        await c.getByRole('button', { name: 'Join this drive' }).click(); await c.getByText('Submitted (demo)').waitFor({ timeout: T })
      })
      await step('what-if: click first skill chip -> result', async () => {
        await page.getByTestId('whatif-panel').scrollIntoViewIfNeeded()
        await page.getByTestId('whatif-chips').locator('button').first().click()
        await page.getByTestId('whatif-headline').waitFor({ timeout: T })
      })
      beat = 'x interview'
      await step('Practise interview -> questions shown', async () => {
        await page.locator('.pw-card[data-locked="false"]').filter({ has: page.getByTestId('practise-btn') }).first().getByTestId('practise-btn').click()
        await page.getByTestId('mi-q').first().waitFor({ timeout: T }); await shot('interview-q')
        return await text(page.getByTestId('mi-basis'))
      }, { ai: true })
      const scoreAnswer = async answer => {
        await page.getByTestId('mi-answer').first().fill(answer)
        const resp = page.waitForResponse(r => r.url().endsWith('/api/portal/interview/score') && r.request().method() === 'POST', { timeout: T })
        await page.getByTestId('mi-score').first().click()
        await resp
        await page.getByTestId('mi-score-value').first().waitFor({ timeout: T })
        const c = await page.getByTestId('mi-comment').count()
        return `score=${await page.getByTestId('mi-score-value').first().innerText()}; model comment shown=${c > 0}${c > 0 ? ': ' + await text(page.getByTestId('mi-comment')) : ' (rules score only)'}`
      }
      await step('type the prepared answer -> Score it -> rules score + tips from the saved model answer', () => scoreAnswer(demoInputs.interview.answer), { ai: true })
      await step('type a NEW answer -> Score it -> rules score (+ tips only if a model answered)', () => scoreAnswer('Drill answer 4471: I ran a small health camp in my village in March, kept the attendance sheet and explained hand washing to about 40 people.'), { ai: true })
      await step('close interview panel', async () => { await page.getByTestId('mi-close').click() })
      beat = '2d-2e host confirm + unlock'
      await step('host confirms 14 h', async () => {
        await setRole('host'); await go('/profile')
        await page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select').selectOption({ index: 1 })
        await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
        await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
        await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
        await page.getByRole('button', { name: 'Confirm hours' }).click()
        await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T })
      })
      await step('/pathway: fellowship unlocked', async () => {
        await setRole('organiser'); await go('/pathway')
        await page.locator('.pw-card[data-type="fellowship"][data-locked="false"]').first().waitFor({ timeout: T })
      })

      beat = 'x interview after 2d'
      await step('Practise interview again after the host confirmed 14 h -> questions shown', async () => {
        await page.locator('.pw-card[data-locked="false"]').filter({ has: page.getByTestId('practise-btn') }).first().getByTestId('practise-btn').click()
        await page.getByTestId('mi-q').first().waitFor({ timeout: T }); await shot('interview-q-after')
        const lab = await text(page.getByTestId('mi-basis'))
        await page.getByTestId('mi-close').click()
        return lab
      }, { ai: true })

      beat = '3 scam shield'
      await step('/post: the scam self-test posting (cached answer) -> held, with the AI check label', async () => {
        await go('/post')
        await page.getByTestId('post-type').selectOption('job')
        await page.getByLabel('Title', { exact: true }).fill(selftest.title)
        await page.getByLabel('Organisation name').fill(selftest.org_name)
        await page.locator('label.field', { hasText: /^Mode/ }).locator('select').selectOption('remote')
        await page.getByLabel('Summary').fill(selftest.summary)
        await page.getByLabel('Pay type').selectOption('salary')
        await page.getByLabel('Pay from (Rs)').fill('15000'); await page.getByLabel('Pay up to (Rs)').fill('15000')
        await page.getByLabel('Minimum age').fill('18')
        const resp = page.waitForResponse(r => r.url().endsWith('/api/portal/opportunities') && r.request().method() === 'POST', { timeout: T })
        await page.getByRole('button', { name: 'Post it' }).click()
        const j = await (await resp).json()
        await Promise.race([page.getByTestId('post-held').waitFor({ timeout: T }), page.getByTestId('posted').waitFor({ timeout: T })])
        return `POST: scam_check="${j.scam_check}" held=${j.held} scam_ai_source=${j.scam_ai_source}`
      }, { ai: true })
      await step('/trust: held posting + check badge text', async () => {
        await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T })
        const badges = await page.getByTestId('scam-check').allInnerTexts()
        if (badges.length === 0) throw new Error('no scam-check badge on the Trust page')
        await shot('trust')
        return 'badge: ' + badges.map(b => b.replace(/\s+/g, ' ').trim()).join(' | ')
      }, { ai: true })
      const newPosting = async (data, wantHeld) => {
        const t0 = performance.now()
        const r = await context.request.post(`${base}/api/portal/opportunities`, { headers: hdr, data, timeout: HARD_MS + 5000 })
        if (!r.ok()) throw new Error('POST failed ' + r.status())
        const j = await r.json()
        if (j.scam_check !== 'rules-only check' || j.scam_ai_source === 'live') throw new Error('expected the rules-only label: ' + JSON.stringify({ check: j.scam_check, src: j.scam_ai_source }))
        if (j.held !== wantHeld) throw new Error(`held=${j.held}, expected ${wantHeld}`)
        return `scam_check="${j.scam_check}" held=${j.held} scam_ai_source=${j.scam_ai_source} (${Math.round(performance.now() - t0)} ms)`
      }
      await step('NEW obvious fee scam (not cached) -> rules hold it, label "rules-only check"', () => newPosting({ ...selftest, title: 'Sample: Data entry from home drill 4471',
        summary: 'Pay a registration fee of Rs 500 as a refundable security deposit by UPI first, then start work. Drill marker 4471.' }, true), { ai: true })
      await step('NEW subtle scam (not cached; rules alone miss it) -> NOT held, honestly labelled "rules-only check"', () => newPosting({ ...selftest, title: selftest.title + ' drill 4471', summary: selftest.summary + ' Drill marker 4471.' }, false), { ai: true })

      beat = '4 passport'
      let href = null
      await step('/profile: Issue my passport -> QR', async () => {
        await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T })
        if (!await page.getByTestId('passport-qr').evaluate(img => img.complete && img.naturalWidth > 0)) throw new Error('QR did not render')
        href = await page.getByTestId('verify-link').getAttribute('href')
      })
      await step('open verify link -> Valid', async () => { await page.goto(new URL(href, base).toString(), { waitUntil: 'load' }); await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }) })

      beat = '5 agent'
      await step('open /agent, tick consent, save mandate', async () => { await go('/agent'); await page.getByTestId('consent').check(); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T }) })
      await step('Run overnight -> digest', async () => { await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').first().waitFor({ timeout: T }) })
      await step('applied resume: Truth gate PASS + fact chip', async () => {
        await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click()
        await page.getByTestId('gate-badge').waitFor({ timeout: T }); return await text(page.getByTestId('gate-badge'))
      })
      await step('withdraw one application', async () => {
        const v = page.getByTestId('tailored-viewer'); if (await v.count()) await v.getByRole('button', { name: 'Close' }).click()
        await page.locator('.dg-applied li').first().getByRole('button', { name: 'Withdraw' }).click(); await page.locator('.dg-withdrawn').first().waitFor({ timeout: T })
      })
      beat = '6 close'
      await step('open /method', async () => { await go('/method') })

      // Network-off extra: the page must not rely on anything outside localhost (fonts, CDN scripts, images, map tiles, analytics).
      if (sc.blockNet && blocked.size) problems.push(`${blocked.size} external request(s) were blocked: ${[...blocked].join(' ; ')}`)
      for (const e of apiErrors) problems.push('HTTP error from the backend: ' + e)
      await context.close()
      report.scenarios.push({ id: sc.id, title: sc.title, health: { model: health.model, llm_mode: health.llm_mode }, rows, external_requests: [...external], blocked_requests: [...blocked], problems })
    } catch (e) {
      problems.push(String(e.stack ?? e))
      report.scenarios.push({ id: sc.id, title: sc.title, rows, external_requests: [...external], blocked_requests: [...blocked], problems })
    } finally {
      killOne(be.pid)
    }
    allProblems.push(...problems.map(p => `${sc.id}: ${p}`))
  }
} catch (e) {
  allProblems.push(String(e.stack ?? e))
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'offline-drill-results.json'), JSON.stringify({ ...report, problems: allProblems }, null, 1)).catch(() => undefined)
for (const s of report.scenarios) {
  const c = k => s.rows.filter(r => r.status === k).length
  console.log(`\nScenario ${s.id}: ${s.rows.length} steps: ${c('works')} works, ${c('degraded')} degraded, ${c('broken')} broken; slowest ${Math.max(...s.rows.map(r => r.seconds))} s; external requests seen: ${s.external_requests.length}`)
}
if (allProblems.length) { console.error('\nOFFLINE DRILL FAILED\n' + allProblems.join('\n')); process.exit(1) }
console.log(`\nOFFLINE DRILL PASSED: every step inside ${HARD_MS / 1000} s, no AI label claims a live answer, no external request. Results: ${path.join(out, 'offline-drill-results.json')}`)
