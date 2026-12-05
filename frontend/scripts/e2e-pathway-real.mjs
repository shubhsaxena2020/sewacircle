// E2E of the SevaSetu Pathway journey against the REAL stack (no mock): uvicorn (SEWA_LLM_MODE=replay, scratch data dir) + vite proxy.
// The script starts and stops both servers itself (by PID, even on failure) at BelowNormal priority.
// Run from frontend/:  node scripts/e2e-pathway-real.mjs
// Env: SEWA_PYTHON (python with the backend requirements), E2E_STATE (scratch data dir), SCREENSHOT_DIR, API_PORT (8061), WEB_PORT (5196).
// If BASE_URL is set, the script uses that already-running stack and starts no servers (e.g. the laptop-2 runner).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8061'
const WEB_PORT = process.env.WEB_PORT ?? '5196'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`   // localhost, not 127.0.0.1: vite binds [::1]
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-pathway-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'pathway-real'))
const backendDir = path.resolve('..', 'backend')
const pdf = path.resolve(backendDir, 'app', 'portal', 'data', 'sample_resume_bca.pdf')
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

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const YOUTH = 'e2e-youth-19'
  await page.addInitScript(id => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  // Expected: 409/422 guards, 404 "nothing yet" reads, and font files answering 403 through the node_modules junction (environment artefact).
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\/@fs\/.*\.(woff2?|ttf)$/.test(u) || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 409 || s === 422) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const setRole = async role => { await page.getByLabel('Demo role (simulation, not authentication)').selectOption(role); await page.waitForTimeout(500) }
  const pickOpp = async id => { await page.locator('.drive-pick select').selectOption(id) }
  const card = id => page.locator(`.pw-card[data-opp="${id}"]`)

  // 1. demo reset
  await go('/')
  const reset = await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })
  expect(reset.ok() && (await reset.json()).ok === true, 'demo reset must answer ok')
  step('1 demo reset')

  // 2. profile: upload the PDF, parsed skills, facts, strength meter
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  await page.locator('label.field', { hasText: 'District' }).locator('input').fill('Kanpur Dehat')
  await page.locator('label.field', { hasText: 'Education' }).locator('select').selectOption('ug_student')
  for (const n of ['Education', 'Health']) await page.locator('fieldset.chips').getByRole('button', { name: n, exact: true }).click()
  for (const n of ['Sat morning', 'Sun morning', 'Sat afternoon']) await page.getByRole('button', { name: n }).click()
  await page.getByTestId('resume-file').setInputFiles(pdf)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor()
  const nFacts = await page.getByTestId('facts').locator('li').count()
  const skills = await page.getByTestId('skills').locator('li').allInnerTexts()
  expect(nFacts >= 6, `expected several facts, got ${nFacts}`)
  expect(skills.includes('python') && skills.includes('sql'), 'parsed skills should include python and sql: ' + skills)
  await page.getByTestId('strength-meter').waitFor()
  expect(/\d+\s*%/.test(await page.getByTestId('strength-meter').innerText()), 'strength meter shows a percentage')
  await page.getByTestId('facts').getByRole('button', { name: /Library Book Tracker/ }).first().click()
  expect((await page.locator('.pf-lines mark').count()) >= 1, 'clicked fact highlights its source line')
  expect(!(await page.locator('.pf-source').innerText()).includes('@'), 'resume lines are redacted')
  await shot('01-profile'); step(`2 profile: ${nFacts} facts, ${skills.length} skills, strength meter`)

  // 3. pathway: six types with filters, the 8-hour internship is locked
  await go('/pathway')
  await page.locator('.pw-card').first().waitFor()
  expect(await page.locator('.pw-filters button.pick[data-type]').count() === 6, 'six type chips')
  for (const ty of ['volunteer_drive', 'workshop', 'program', 'internship', 'fellowship', 'job']) expect(await page.locator(`.pw-card[data-type="${ty}"]`).count() > 0, `a card of type ${ty}`)
  const locked = card('opp-intern-data')
  await locked.waitFor()
  expect(await locked.getAttribute('data-locked') === 'true', 'internship is locked before verified hours')
  expect((await locked.innerText()).includes('Needs 8 verified hours'), 'locked reason: ' + (await locked.innerText()))
  await shot('02-pathway')
  await page.locator('.pw-filters button.pick[data-type="workshop"]').click()
  await page.waitForFunction(() => { const c = [...document.querySelectorAll('.pw-card')]; return c.length > 0 && c.every(x => x.dataset.type === 'workshop') })
  await page.getByRole('button', { name: 'All types' }).click()
  await page.waitForFunction(() => new Set([...document.querySelectorAll('.pw-card')].map(x => x.dataset.type)).size === 6)
  step('3 pathway: 6 types, type filter works, internship locked "Needs 8 verified hours"')

  // 3b. interview practice on the real backend (replay mode, so no model answer): questions open, a score shows at once, the AI-tip phase settles by an explicit wait
  await card('opp-ws-resume').getByTestId('practise-btn').click()
  await page.getByTestId('mi-q').first().waitFor()
  const q1 = page.getByTestId('mi-q').first()
  await q1.getByTestId('mi-answer').fill('Last month I helped 3 friends write a resume, so I know how to practise interview answers.')
  await q1.getByTestId('mi-score').click()
  await q1.getByTestId('mi-result').waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid="mi-result"]')?.getAttribute('data-ai-state') !== 'pending')
  expect(await q1.getByTestId('mi-tips').locator('li').count() >= 1, 'rules tips are shown')
  await page.getByTestId('mi-close').click()
  step('3b interview practice: questions open, rules score at once, AI-tip phase settled')

  // 4. apply to two volunteer drives
  const DRIVES = ['task-01', 'task-08']
  for (const id of DRIVES) {
    await card(id).waitFor()
    expect(await card(id).getAttribute('data-locked') === 'false', id + ' is open')
    await card(id).getByRole('button', { name: 'Join this drive' }).click()
    await card(id).getByText('Submitted (demo)').waitFor()
  }
  await shot('03-applied'); step('4 applied to two drives from the Pathway')

  // 5. organiser: applicants with the breakdown, decide in_crew
  for (const id of DRIVES) {
    await go('/applicants'); await pickOpp(id)
    const a = page.locator('.applicant').first()
    await a.waitFor()
    expect(await page.locator('.applicant .match-parts li').count() >= 4, 'breakdown parts are shown')
    if (id === DRIVES[0]) await shot('04-organiser-applicants')
    await a.getByRole('button', { name: 'In crew' }).click()
    await page.locator('.applicant[data-status="in_crew"]').waitFor()
  }
  step('5 organiser saw the breakdown and decided in_crew for both')

  // 6. youth confirms
  await go('/youth')
  const conf = page.getByRole('button', { name: 'Confirm I will come' })
  await conf.first().waitFor()
  expect(await conf.count() === 2, 'two confirm buttons')
  await shot('05-youth-confirm')
  await conf.first().click(); await page.waitForFunction(() => document.querySelectorAll('.app-item[data-status="confirmed"]').length === 1)
  await conf.first().click(); await page.waitForFunction(() => document.querySelectorAll('.app-item[data-status="confirmed"]').length === 2)
  step('6 youth confirmed both')

  // 7. host marks attended and host-confirms both
  await setRole('host')
  for (const id of DRIVES) {
    await go('/applicants'); await pickOpp(id)
    await page.getByRole('button', { name: 'Mark attended' }).click()
    await page.locator('.applicant[data-status="attended"]').waitFor()
    await page.getByRole('button', { name: 'Confirm contribution' }).click()
    await page.locator('.applicant[data-status="host_confirmed"]').waitFor()
  }
  await shot('06-host-confirmed')
  await go('/profile')
  await page.waitForFunction(() => Number(document.querySelector('[data-testid=record-hours]')?.textContent) >= 8)
  const rec = Number(await page.getByTestId('record-hours').innerText())
  expect(rec >= 8, 'record shows at least 8 verified hours, got ' + rec)
  await shot('07-record'); step(`7 host attended and confirmed both: ${rec} verified hours`)

  // 8. internship unlocked
  await setRole('organiser')
  await go('/pathway'); await locked.waitFor()
  expect(await locked.getAttribute('data-locked') === 'false', 'internship unlocks after 8 verified hours')
  expect(await page.getByTestId('verified-hours').innerText() === String(rec), 'pathway shows the verified hours')
  await locked.scrollIntoViewIfNeeded(); await shot('08-internship-unlocked'); step('8 internship unlocked')

  // 9. passport: issue, QR, verify page valid, tampered one invalid
  await go('/profile')
  await page.getByRole('button', { name: 'Issue my passport' }).click()
  await page.getByTestId('passport-qr').waitFor()
  expect(await page.getByTestId('passport-qr').evaluate(i => i.complete && i.naturalWidth > 0), 'QR rendered')
  const href = await page.getByTestId('verify-link').getAttribute('href')
  expect(/\/passport\/SP-[0-9A-F]+$/.test(href), 'verify link carries only the passport id ' + href)
  if (process.env.PUBLIC_BASE_URL) expect(href.startsWith(process.env.PUBLIC_BASE_URL.replace(/\/+$/, '') + '/passport/'), `verify link/QR uses PUBLIC_BASE_URL (${process.env.PUBLIC_BASE_URL}), got ${href}`)
  expect(/^\d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d IST$/.test(await page.getByTestId('passport-issued').innerText()), 'passport issue time is shown in IST')
  expect(!/(e2e|zed|foo|dummy)/i.test(await page.getByTestId('passport-card').innerText()), 'no test strings on the passport card')
  await page.getByTestId('passport-card').scrollIntoViewIfNeeded(); await shot('09-passport')
  const passportId = (await page.getByTestId('passport-id').innerText()).trim()
  const u = new URL(href)
  // a phone opens the link cold: fresh browser context, no storage, no hash; the page fetches the passport by id and verifies server-side
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 })
  const phonePage = await phone.newPage()
  await phonePage.goto(`${base}${u.pathname}`, { waitUntil: 'load' })
  await phonePage.getByTestId('verify-result').filter({ hasText: 'Valid · signed by SevaSetu' }).waitFor()
  await phonePage.screenshot({ path: path.join(out, '10-passport-verify.png'), animations: 'disabled' })
  await phone.close()
  const served = await (await page.request.get(`${base}/api/passport/${passportId}`)).json()
  expect((await page.request.get(`${base}/api/passport/SP-0000000000`)).status() === 404, 'an unknown passport id answers 404')
  const obj = structuredClone(served)
  obj.claims.hours = 99
  await page.goto(`${base}${u.pathname}#${Buffer.from(JSON.stringify(obj)).toString('base64url')}`, { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Not valid' }).waitFor()
  step(`9 passport ${passportId} issued, QR rendered, /passport page Valid, tampered copy Not valid`)

  // post a fellowship (organiser) so the agent has one to queue for approval
  await go('/post')
  await page.getByTestId('post-type').selectOption('fellowship')
  await page.locator('label.field', { hasText: 'Title' }).first().locator('input').fill('Sample: Community fellowship')
  await page.locator('label.field', { hasText: 'Organisation name' }).locator('input').fill('Gomti Civic Trust (sample)')
  await page.locator('label.field', { hasText: 'District' }).first().locator('input').fill('Lucknow')
  await page.locator('label.field', { hasText: 'ATS keywords' }).locator('input').fill('civic')
  await page.locator('label.field', { hasText: 'Pay from' }).locator('input').fill('5000')
  await page.locator('label.field', { hasText: 'Seats' }).locator('input').fill('5')
  await page.locator('label.field', { hasText: 'Apply by' }).locator('input').fill('2026-12-30')
  await page.locator('label.field', { hasText: 'Start date' }).locator('input').fill('2027-01-10')
  await page.locator('label.field', { hasText: 'Duration' }).locator('input').fill('20')
  await page.locator('label.field', { hasText: 'Minimum age' }).locator('input').fill('18')
  await page.getByRole('button', { name: 'Post it' }).click()
  await page.getByTestId('posted').waitFor()
  await shot('11-post-fellowship')

  // 10. agent: mandate, overnight run on the simulated clock, digest
  await go('/agent')
  await page.locator('label.pick', { hasText: 'Internships' }).locator('input').isChecked() // default types: internship, workshop, fellowship
  await page.locator('label.field', { hasText: 'Minimum match' }).locator('input').fill('0')
  await page.getByTestId('expiry-days').fill('30')
  await page.getByTestId('consent').check()
  await page.getByRole('button', { name: 'Save mandate' }).click()
  await page.getByText('Mandate saved').waitFor()
  expect(await page.getByTestId('sim-time').innerText().then(s => s.includes('Simulated night of 8 Dec 2026') && s.includes('9 Dec 2026, 06:00 IST')), 'simulated clock is labelled and starts at the next 06:00')
  await page.getByRole('button', { name: 'Run overnight' }).click()
  await page.locator('.dg-applied').waitFor()
  for (const k of ['applied', 'enrolled', 'queued_for_approval', 'skipped']) expect(await page.locator(`.dg-${k}`).count() === 1, `digest group ${k}`)
  const skippedReasons = await page.locator('.dg-skipped li p').allInnerTexts()
  expect(skippedReasons.length > 0 && skippedReasons.every(r => r.trim().length > 5), 'every skipped item carries a reason')
  expect(await page.locator('.dg li').count() === await page.locator('.dg li p').count(), 'every digest item has a reason')
  expect(await page.locator('.dg-applied li[data-opp="opp-intern-data"]').count() === 1, 'the internship was applied to')
  expect(await page.locator('.dg-queued_for_approval li[data-opp="opp-posted-001"]').count() === 1, 'the posted fellowship is queued for approval')
  expect(await page.getByTestId('sim-time').innerText().then(s => s.includes('Simulated night of 9 Dec 2026') && s.includes('10 Dec 2026, 06:00 IST')), 'clock stepped a day')
  expect(/^Log shown at \(real time\): \d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d IST$/.test(await page.getByTestId('digest-real-time').innerText()), 'digest header shows the real time in IST')
  expect(!/(e2e|zed|foo|dummy)/i.test(await page.locator('.ag-digest').innerText()), 'no test strings in the digest')
  await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await shot('12-agent-digest')
  step('10 agent: mandate saved, overnight run, digest has applied, enrolled, queued and skipped with reasons')

  // 11. tailored resume: ATS bars, facts cited
  await page.locator('.dg-applied li[data-opp="opp-intern-data"]').getByRole('button', { name: 'View tailored resume' }).click()
  await page.getByTestId('tailored-viewer').waitFor()
  expect((await page.getByTestId('gate-badge').innerText()).includes('PASS'), 'resume passes the truth gate')
  expect(await page.locator('.ats-track .ats-before').isVisible() && await page.locator('.ats-track .ats-after').count() === 1, 'ATS before/after bars')
  const lines = await page.locator('.ag-lines li').count()
  expect(lines > 0, 'tailored lines exist')
  expect(await page.locator('.ag-lines li .fact-chip').count() >= lines, 'every line cites at least one fact')
  await page.locator('.fact-chip').first().hover()
  expect((await page.getByTestId('fact-detail').innerText()).length > 12, 'hovering a fact chip shows the fact')
  await page.getByTestId('tailored-viewer').scrollIntoViewIfNeeded(); await shot('13-tailored-resume')
  step(`11 tailored resume: ATS bars, ${lines} lines each citing facts`)

  // 12. withdraw one, approve the queued fellowship
  await page.getByTestId('tailored-viewer').getByRole('button', { name: 'Close' }).click()
  const wd = page.locator('.dg-applied li:not([data-opp="opp-intern-data"])').first()
  const wdTitle = await wd.locator('b').first().innerText()
  await wd.getByRole('button', { name: 'Withdraw' }).click()
  await page.locator('.dg-withdrawn', { hasText: wdTitle }).waitFor()
  await page.locator('.dg-queued_for_approval li[data-opp="opp-posted-001"]').getByRole('button', { name: 'Approve (one tap)' }).click()
  await page.locator('.dg-applied li[data-opp="opp-posted-001"]').waitFor()
  expect(await page.locator('.dg-queued_for_approval li[data-opp="opp-posted-001"]').count() === 0, 'the approved item leaves the queue')
  await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await shot('14-withdraw-approve')
  step(`12 withdrew "${wdTitle}", approved the queued fellowship (it is now applied)`)

  // 13. organiser sees the internship applicant with a valid passport
  await go('/applicants'); await pickOpp('opp-intern-data')
  await page.getByTestId('applicant-passport').waitFor()
  expect(await page.getByTestId('applicant-passport').getAttribute('data-valid') === 'true', 'applicant passport is valid')
  expect(/SP-/.test(await page.getByTestId('applicant-passport').innerText()), 'passport id shown')
  expect(await page.locator('.applicant .match-parts li').count() >= 5, 'non-drive breakdown has 5 parts')
  await shot('15-internship-applicant-passport'); step('13 internship applicants view shows a valid Seva Passport')

  // 14. Hindi on the agent page: no layout break
  await go('/agent')
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await page.getByText('आपका एजेंट').first().waitFor().catch(() => undefined)
  await page.locator('.ag-digest').waitFor()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow <= 1, 'no horizontal overflow in Hindi, got ' + overflow)
  expect(await page.locator('html').getAttribute('lang') === 'hi', 'html lang is hi')
  await shot('16-agent-hindi')
  await go('/pathway'); await page.locator('.pw-card').first().waitFor()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, 'no horizontal overflow on the Hindi pathway')
  await shot('17-pathway-hindi'); step('14 Hindi on agent and pathway pages: no layout break')
  await page.getByRole('button', { name: 'English' }).click().catch(() => undefined)
  // leave the stack pristine: reset must drop the posted fellowship and its org
  expect((await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'final demo reset')
  const after = await (await page.request.get(base + '/api/portal/opportunities')).json()
  expect(!after.some(o => /^opp-posted-/.test(o.id)), 'no posted opportunity survives the final reset')
  step('15 final demo reset leaves no posted opportunities')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts()[0]?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} journey steps, no console errors or unexpected HTTP errors. Screenshots: ${out}`)
