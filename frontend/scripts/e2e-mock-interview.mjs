// E2E of the opportunity-specific mock interview against the REAL stack (no mock): reset, upload the sample resume, open a workshop on the Pathway and
// practise (questions with their sources, a weak typed answer, "Practise again" with a better one: the score rises and the tips change), a verified record
// adds a record-based question, the agent digest links into the same panel, Hindi labels, a fake microphone fills the textarea, and nothing in the
// youth's profile, record, applications or matches changed because of practice.
// Same pattern as e2e-whatif.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir, so the optional AI layer falls back to rules) and vite itself at
// BelowNormal and kills them by PID. Run from frontend/:  node scripts/e2e-mock-interview.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/interview), API_PORT (8081), WEB_PORT (5281). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8081'
const WEB_PORT = process.env.WEB_PORT ?? '5281'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-interview-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'interview'))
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

const WORKSHOP = 'opp-ws-resume', INTERN = 'opp-intern-data', HEALTH = 'opp-ws-health'
const WEAK = 'i want it'
const BETTER = 'I want to join this resume and interview workshop because I finish class 12 next year and want my first job. Last month I tried to write my resume alone and got stuck, so I want to learn how to practise interview answers and improve my communication. After the workshop I will apply for 3 jobs.'
const SKILL_ANSWER = 'Last year our village camp had 120 families to register and the paper list was a problem. I made an Excel sheet with formulas and I taught two friends to fill it, so we finished in 2 days instead of 4.'
const HEARD_HI = 'मैंने गाँव के शिविर में एक्सेल शीट बनाई थी'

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

  browser = await chromium.launch({ headless: true })
  const YOUTH = 'e2e-interview-youth'
  const newContext = async (initScript) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    await context.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
    if (initScript) await context.addInitScript(initScript)
    const pg = await context.newPage()
    pg.on('pageerror', e => problems.push('pageerror: ' + e.message))
    pg.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
    pg.on('response', r => {
      const s = r.status(), u = r.url()
      if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
      if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
      problems.push(`HTTP ${s} ${u}`)
    })
    return pg
  }
  const page = await newContext()
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = (name, pg = page) => pg.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async (p, pg = page) => { await pg.goto(`${base}${p}`, { waitUntil: 'load' }); await pg.waitForSelector('main h1') }
  const panel = (pg = page) => pg.getByTestId('mi-panel')
  const q = (qid, pg = page) => pg.locator(`[data-testid="mi-q"][data-qid="${qid}"]`)
  const scoreQ = async (qid, answer, pg = page) => {
    const item = q(qid, pg)
    await item.getByTestId('mi-answer').fill(answer)
    await item.getByTestId('mi-score').click()
    await item.getByTestId('mi-result').waitFor()
    // phase 1 (rules score) is on screen; wait, explicitly, for phase 2 (the AI coach) to settle: pending -> none (replay mode has no model answer)
    await pg.waitForFunction(id => { const r = document.querySelector(`[data-qid="${id}"] [data-testid="mi-result"]`); return r && r.getAttribute('data-ai-state') !== 'pending' && !document.querySelector(`[data-qid="${id}"] [data-testid="mi-score"]`)?.hasAttribute('disabled') }, qid)
    return { score: Number(await item.getByTestId('mi-result').getAttribute('data-score')), tips: await item.getByTestId('mi-tips').locator('li').allInnerTexts() }
  }
  // Two-phase score, pinned: hold the follow-up request, see the rules score and the plain pending line, release it, see it settle as "did not answer".
  const twoPhase = async pg => {
    let release; const gate = new Promise(r => { release = r })
    await pg.route('**/api/portal/interview/score/ai', async route => { await gate; await route.continue() })
    const item = pg.getByTestId('mi-q').first()
    const qid = await item.getAttribute('data-qid')
    await item.getByTestId('mi-answer').fill(SKILL_ANSWER)
    await item.getByTestId('mi-score').click()
    await item.getByTestId('mi-result').waitFor()
    await item.getByTestId('mi-ai-pending').waitFor()
    expect(/AI coach tip coming/.test(await item.getByTestId('mi-ai-pending').innerText()), 'pending line says the AI tip is coming')
    expect(Number(await item.getByTestId('mi-result').getAttribute('data-score')) >= 0 && (await item.getByTestId('mi-tips').locator('li').count()) >= 1, 'the rules score and tips are already visible while the AI part is pending')
    expect(await item.getByTestId('mi-comment').count() === 0, 'no AI comment while pending')
    release()
    await item.getByTestId('mi-ai-none').waitFor()
    await pg.unroute('**/api/portal/interview/score/ai')
    expect(await item.getByTestId('mi-ai-pending').count() === 0 && await item.getByTestId('mi-comment').count() === 0, 'after phase 2 (no model in replay mode) the pending line is gone and no AI comment is invented')
    return qid
  }
  const snap = async () => {
    const get = async u => (await page.request.get(base + u, { headers: { 'X-Demo-Role': 'organiser' } })).text()
    const match = await page.request.post(base + '/api/portal/match', { data: { youth_id: YOUTH } })
    return JSON.stringify([await get('/api/portal/profile?youth_id=' + YOUTH), await get('/api/portal/record?youth_id=' + YOUTH), await get('/api/youth/applications?youth_id=' + YOUTH), await match.text(), await get('/api/portal/opportunities')])
  }

  // 1. reset
  await go('/')
  const reset = await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })
  expect(reset.ok(), 'demo reset')
  step('1 demo reset')

  // 2. upload the sample resume on the Profile page
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  await page.locator('label.field', { hasText: 'District' }).locator('input').fill('Kanpur Dehat')
  await page.locator('label.field', { hasText: 'Education' }).locator('select').selectOption('class12')
  await page.getByTestId('resume-file').setInputFiles(resume)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor()
  step('2 sample resume uploaded and parsed')

  // 3. Pathway: open the workshop's practice panel; 4+ questions, each with its source; no record yet so no record question
  await go('/pathway')
  const wcard = page.locator(`.pw-card[data-opp="${WORKSHOP}"]`)
  await wcard.waitFor()
  const before = await snap()
  expect(/^Practise for this workshop$/.test((await wcard.getByTestId('practise-btn').innerText()).trim()), 'button says "Practise for this workshop"')
  await wcard.getByTestId('practise-btn').click()
  await panel().waitFor(); await page.getByTestId('mi-q').first().waitFor()
  expect(/private to you/.test(await page.getByTestId('mi-private').innerText()), 'the panel says practice is private')
  const nq = await page.getByTestId('mi-q').count()
  expect(nq >= 4 && nq <= 6, 'four to six questions: ' + nq)
  const srcs = await page.getByTestId('mi-source').evaluateAll(els => els.map(e => ({ kind: e.getAttribute('data-source-kind'), field: e.getAttribute('data-field'), text: e.textContent })))
  expect(srcs.every(s => s.kind === 'posting' && /^From: /.test(s.text)), 'every question cites the posting: ' + JSON.stringify(srcs))
  expect(await page.getByTestId('mi-answer').count() === nq && await page.getByTestId('mi-answer').first().isVisible(), 'a textarea is visible for every question')
  expect(/no verified hours yet/.test(await page.getByTestId('mi-basis').innerText()), 'no record: the panel says every question comes from the posting')
  await panel().scrollIntoViewIfNeeded(); await shot('01-questions-with-sources'); step(`3 practice panel: ${nq} questions, each with its posting source, textarea always visible`)

  // 4. a weak typed answer, then "Practise again" with a better one: the score rises, the tips change, progress and delta show
  const weak = await scoreQ('q-motivation', WEAK)
  expect(weak.score < 40 && weak.tips.length >= 1 && weak.tips.length <= 3, `weak answer scores low with tips: ${weak.score} ${weak.tips}`)
  await shot('02-weak-answer-scored')
  expect(await page.getByTestId('mi-again').isEnabled(), '"Practise again" is available once an answer is scored')
  await page.getByTestId('mi-again').click()
  await page.waitForFunction(() => document.querySelector('[data-testid="mi-panel"]')?.getAttribute('data-attempt') === '2')
  expect(await q('q-motivation').getByTestId('mi-answer').inputValue() === '' && await q('q-motivation').getByTestId('mi-result').count() === 0, 'attempt 2 starts with empty answers')
  const better = await scoreQ('q-motivation', BETTER)
  expect(better.score > weak.score + 20, `the better answer scores clearly higher: ${weak.score} -> ${better.score}`)
  expect(JSON.stringify(better.tips) !== JSON.stringify(weak.tips), 'the tips changed')
  const delta = Number(await q('q-motivation').getByTestId('mi-delta').getAttribute('data-delta'))
  expect(delta === better.score - weak.score, 'the delta against the previous attempt is shown: ' + delta)
  const prog = page.getByTestId('mi-progress')
  expect(Number(await prog.getAttribute('data-change')) > 20 && /Attempt 1:[\s\S]*Attempt 2:/.test(await prog.innerText()), 'progress across attempts: ' + await prog.innerText())
  await panel().scrollIntoViewIfNeeded(); await shot('03-practise-again-improved'); step(`4 weak ${weak.score} -> better ${better.score} (+${delta}); tips changed; progress shown`)

  // 5. nothing about the youth changed
  expect(await snap() === before, 'profile, record, applications, matches and postings are identical after practising')
  step('5 practice changed nothing: profile, record, applications, matches and postings identical')

  // 6. a verified record adds a record-based question citing the host-confirmed fact; the internship is no longer locked
  const conf = await page.request.post(base + '/api/portal/record/confirm', { headers: { 'X-Demo-Role': 'host' }, data: { youth_id: YOUTH, opportunity_id: HEALTH, hours: 10, role: 'Registration desk volunteer', skills: ['first_aid'] } })
  expect(conf.ok(), 'host confirms 10 hours (demo API)')
  await go(`/pathway?practise=${INTERN}`)
  await panel().waitFor(); await page.getByTestId('mi-q').first().waitFor()
  const rq = page.locator('[data-testid="mi-q"][data-kind="record"]')
  expect(await rq.count() === 1, 'one record-based question')
  expect(/10 hours as Registration desk volunteer/.test(await rq.getByTestId('mi-text').innerText()), 'it quotes the host-confirmed hours and role')
  expect(/your verified record/.test(await rq.getByTestId('mi-source').innerText()) && /V1/.test(await rq.getByTestId('mi-source').innerText()), 'its source is the verified record, V1')
  const skillQ = page.locator('[data-testid="mi-q"][data-kind="skill"]').first()
  expect(await skillQ.count() === 1, 'a question from the posting skills')
  expect(/Using your verified record/.test(await page.getByTestId('mi-basis').innerText()), 'the panel says the record was used')
  await panel().scrollIntoViewIfNeeded(); await shot('04-record-question'); step('6 verified record adds a question citing V1 and the confirmed hours')

  // 7. the agent digest links into the same panel
  await go('/agent')
  await page.locator('label.field', { hasText: 'Minimum match' }).locator('input').fill('0')
  await page.getByTestId('expiry-days').fill('30')
  await page.getByTestId('consent').check()
  await page.getByRole('button', { name: 'Save mandate' }).click()
  await page.getByText('Mandate saved').waitFor()
  await page.getByRole('button', { name: 'Run overnight' }).click()
  await page.locator('.dg-applied').waitFor()
  const dlink = page.locator(`.dg-applied li[data-opp="${INTERN}"]`).getByTestId('digest-practise')
  expect(await dlink.count() === 1 && /^Practise for this internship$/.test((await dlink.innerText()).trim()), 'the applied internship has a "Practise for this internship" link')
  await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await shot('05-digest-link')
  const before2 = await snap()
  await dlink.click()
  await page.waitForURL(/\/pathway\?practise=opp-intern-data/)
  await panel().waitFor(); await page.getByTestId('mi-q').first().waitFor()
  expect(await panel().getAttribute('data-opp') === INTERN, 'the digest link opened the internship panel')
  const sk = await scoreQ(await skillQ.getAttribute('data-qid'), SKILL_ANSWER)
  expect(sk.score >= 60, 'a concrete skill answer scores well: ' + sk.score)
  step(`7 agent digest link opened the panel for ${INTERN}; skill answer scored ${sk.score}`)

  // 8. Hindi labels
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await panel().getByRole('heading', { name: /इंटरव्यू का अभ्यास/ }).waitFor()
  expect(/केवल आपके लिए है/.test(await page.getByTestId('mi-private').innerText()), 'Hindi privacy note')
  expect(/स्रोत: /.test(await page.getByTestId('mi-source').first().innerText()) && /[\u0900-\u097F]/.test(await page.getByTestId('mi-text').first().innerText()), 'Hindi question text and source label')
  expect(await page.getByTestId('mi-again').innerText() === 'फिर से अभ्यास करें', 'Hindi "practise again" button')
  expect(/बूत|ठीक रास्ते|मेहनत चाहिए/.test(await skillQ.getByTestId('mi-result').innerText()), 'Hindi band label on a saved result')
  await panel().scrollIntoViewIfNeeded(); await shot('06-hindi'); step('8 Hindi: heading, privacy note, questions, sources, button, band')
  await page.getByRole('button', { name: 'English' }).click()

  // 9. a fake microphone fills the textarea (the stub emits a fixed transcript); typing still works
  const fake = () => {
    window.SpeechRecognition = class { constructor() { this.lang = '' } start() { window.__micLang = this.lang; setTimeout(() => { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: window.__heard }], { isFinal: true })] }); this.onend?.() }, 30) } stop() { this.onend?.() } }
    window.__heard = 'मैंने गाँव के शिविर में एक्सेल शीट बनाई थी'
  }
  const mic = await newContext(fake)
  await go(`/pathway?practise=${INTERN}`, mic)
  await panel(mic).waitFor(); await mic.getByTestId('mi-q').first().waitFor()
  await mic.getByTestId('mi-lang-hi-IN').click()
  const mq = q(await skillQ.getAttribute('data-qid'), mic)
  await mq.getByTestId('mi-answer').fill('typed first.')
  await mq.getByTestId('mi-mic').click()
  await mic.waitForFunction(h => document.querySelector('[data-testid="mi-answer"]') && [...document.querySelectorAll('[data-testid="mi-answer"]')].some(t => t.value.includes(h)), HEARD_HI)
  expect(await mic.evaluate(() => window.__micLang) === 'hi-IN', 'the recogniser was started in hi-IN')
  const filled = await mq.getByTestId('mi-answer').inputValue()
  expect(filled === 'typed first. ' + HEARD_HI, 'the transcript is appended to what was typed: ' + filled)
  await mq.getByTestId('mi-score').click(); await mq.getByTestId('mi-result').waitFor()
  await mq.scrollIntoViewIfNeeded(); await shot('07-fake-mic', mic)
  step('9 fake microphone (hi-IN) filled the textarea and the answer was scored from the transcript')

  // 9b. two-phase score: the rules score shows first, the AI tip is announced as coming, then settles (no model here, so it says so)
  await go(`/pathway?practise=${HEALTH}`, mic); await panel(mic).waitFor(); await mic.getByTestId('mi-q').first().waitFor()
  await twoPhase(mic)
  step('9b two-phase score: rules score and tips first, "AI coach tip coming" while pending, then settled without inventing an AI comment')

  // 10. still nothing changed by the later practice
  expect(await snap() === before2, 'practice from the digest link, in Hindi and by voice changed nothing')
  step('10 profile, record, applications, matches and postings unchanged after all practice')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts().at(-1)?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors or unexpected HTTP errors. Screenshots: ${out}`)
