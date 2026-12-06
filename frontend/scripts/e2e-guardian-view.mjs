// E2E of the guardian view against the REAL stack (no mock): a synthetic 17-year-old with guardian consent has the agent queue opportunities;
// the guardian view shows the summary and the mandate in English and Hindi; revoking consent flips every line to "waiting for guardian
// consent" and an approve attempt is refused with 403; granting again restores it; an 18+ profile gets "not applicable".
// Same pattern as e2e-scam-shield.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-guardian-view.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default: a temp folder), API_PORT or SEWA_API_PORT (8093), WEB_PORT (5293). If BASE_URL is set,
// that already-running stack is used and no servers are started. Take the shared lock directory first (see the team's e2e rule).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.SEWA_API_PORT ?? process.env.API_PORT ?? '8093'
const WEB_PORT = process.env.WEB_PORT ?? '5293'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-guardian-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join(os.tmpdir(), 'sewa-e2e-guardian-shots'))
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const MINOR = 'e2e-guardian-minor', ADULT = 'e2e-guardian-adult'
  await page.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en'); if (!localStorage.getItem('sewa-youth-id')) localStorage.setItem('sewa-youth-id', id) }, MINOR)
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
    if (s === 404 && /\/api\/portal\/guardian\//.test(u)) return      // expected for the 18+ profile (asserted below)
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const DEVANAGARI = /[\u0900-\u097F]/
  const NOW = '2026-12-08T22:00:00'
  const body = (await readFile(resume)).toString('base64')
  const upload = (id, age, consent) => page.request.post(base + '/api/portal/profile/resume', { data: { youth_id: id, filename: 'cv.txt', content_base64: body, age, district: 'Kanpur Dehat', education: 'class12', interests: ['health', 'education'], slots: ['sat_morning', 'sun_morning', 'sat_afternoon'], guardian_consent: consent } })

  // 1. reset; a synthetic 17-year-old with consent; the agent queues opportunities for one tap
  await go('/')
  expect((await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'demo reset')
  const up = await upload(MINOR, 17, true); expect(up.ok(), 'minor upload ' + await up.text())
  const mand = { youth_id: MINOR, types: ['workshop', 'volunteer_drive', 'job'], keywords: [], districts: [], remote_ok: true, min_pay: 0, exclude_org_ids: [], max_per_day: 5, per_org_days: 7, min_match: 0, starts_at: '2026-12-08T00:00:00', expires_at: '2027-01-05T00:00:00', active: true, consent_text: 'I agree to this mandate.', consented_at: '2026-12-08T00:00:00' }
  expect((await page.request.put(base + '/api/agent/mandate', { data: mand })).ok(), 'mandate')
  const run = await (await page.request.post(base + '/api/agent/run', { data: { youth_id: MINOR, now: NOW } })).json()
  const queued = run.digest.items.filter(i => i.kind === 'queued_for_approval')
  expect(queued.length > 0, 'the agent queued something for the minor: ' + JSON.stringify(run.digest.counts))
  step(`1 minor with consent, agent queued ${queued.length} for one tap`)

  // 2. the profile page links to the guardian view for an under-18
  await go('/profile')
  await page.getByTestId('open-guardian').click()
  await page.getByTestId('guardian-page').waitFor()
  await page.getByTestId('consent-state').waitFor()
  step('2 guardian view opens from the minor profile')

  // 3. English summary and mandate
  const consentEn = await page.getByTestId('consent-state').innerText()
  expect(/Consent is given/.test(consentEn), 'EN consent text: ' + consentEn)
  expect(await page.getByTestId('consent-state').getAttribute('data-state') === 'granted', 'state granted')
  const mandateEn = await page.getByTestId('guardian-mandate').innerText()
  for (const phrase of ['only suggests', 'one tap', 'consent', 'hazardous', 'withdrawn']) expect(mandateEn.includes(phrase), 'EN mandate mentions ' + phrase)
  expect(await page.getByTestId('guardian-item').count() === queued.length, 'one line per queued opportunity')
  const itemsEn = await page.getByTestId('guardian-item').first().innerText()
  for (const w of ['Run by', 'Where', 'When', 'Hours', 'Money', 'In person', 'Scam check', 'What the young person would do']) expect(itemsEn.includes(w), 'EN item has ' + w + ': ' + itemsEn)
  const moneyEn = await page.getByTestId('item-money').allInnerTexts()
  expect(moneyEn.every(m => /No fee|Costs money/.test(m)), 'every item has a money line: ' + moneyEn.join(' | '))
  expect(!/\b[6-9]\d{9}\b|@[\w.-]+\.\w+/.test(await page.getByTestId('guardian-page').innerText()), 'no phone number or email on the page')
  await shot('01-guardian-en'); step('3 English summary, mandate, money lines')

  // 4. Hindi through the header toggle
  await page.locator('.lang-button').click()
  await page.waitForFunction(() => document.documentElement.lang === 'hi')
  const consentHi = await page.getByTestId('consent-state').innerText()
  expect(consentHi.includes('सहमति दी गई है'), 'HI consent text: ' + consentHi)
  const mandateHi = await page.getByTestId('guardian-mandate').innerText()
  expect(mandateHi.includes('सिर्फ़ सुझाव देता है') && DEVANAGARI.test(mandateHi), 'HI mandate: ' + mandateHi)
  const moneyHi = await page.getByTestId('item-money').allInnerTexts()
  expect(moneyHi.every(m => /कोई फीस|पैसे लगते हैं/.test(m)), 'HI money lines: ' + moneyHi.join(' | '))
  expect(DEVANAGARI.test(await page.getByTestId('guardian-item').first().innerText()), 'HI item text')
  expect(await page.getByTestId('revoke-consent').innerText() === 'सहमति वापस लें', 'HI revoke button label')
  await shot('02-guardian-hi'); step('4 Hindi summary, mandate, money lines')
  await page.locator('.lang-button').click()
  await page.waitForFunction(() => document.documentElement.lang === 'en')

  // 5. revoke: every line waits, consent timestamp shown, approve is refused with 403, nothing submitted
  await page.getByTestId('revoke-consent').click()
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'revoked')
  const statuses = await page.getByTestId('guardian-item').evaluateAll(l => l.map(x => x.dataset.status))
  expect(statuses.length === queued.length && statuses.every(s => s === 'waiting_consent'), 'all lines waiting: ' + statuses)
  expect((await page.getByTestId('consent-at').innerText()).length > 10, 'timestamp recorded')
  const refused = await page.request.post(`${base}/api/agent/actions/${queued[0].action_id}/approve`, { data: { youth_id: MINOR } })
  expect(refused.status() === 403, 'approve after revoke is refused, got ' + refused.status() + ' ' + await refused.text())
  expect((await refused.text()).includes('guardian consent'), 'refusal names guardian consent')
  const apps = await (await page.request.get(`${base}/api/youth/applications?youth_id=${MINOR}`)).json()
  expect(apps.length === 0, 'nothing was submitted')
  await shot('03-guardian-revoked'); step('5 revoke makes approve return 403, nothing submitted')

  // 6. grant again: the same approve now goes through and the line shows as sent
  await page.getByTestId('grant-consent').click()
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'granted')
  const ok = await page.request.post(`${base}/api/agent/actions/${queued[0].action_id}/approve`, { data: { youth_id: MINOR } })
  expect(ok.ok(), 'approve after grant: ' + await ok.text())
  await go('/guardian')
  // go() only waits for the page heading; the summary fetch can land later on a slow machine, so wait for the lines themselves
  const sent = await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=guardian-item]')].some(x => x.dataset.status === 'sent'), null, { timeout: 15000 }).then(() => true, () => false)
  expect(sent, 'approved line shows as sent: ' + await page.getByTestId('guardian-item').evaluateAll(l => l.map(x => x.dataset.status)))
  step('6 grant again restores one-tap approve')

  // 6b. a raw API re-upload that leaves guardian_consent out must keep the grant (bug 6); an explicit false still revokes
  const rawBody = { youth_id: MINOR, filename: 'cv.txt', content_base64: body, age: 17, district: 'Kanpur Dehat', education: 'class12', interests: ['health'], slots: ['sat_morning'] }
  const re = await page.request.post(base + '/api/portal/profile/resume', { data: rawBody })
  expect(re.ok() && (await re.json()).guardian_consent === true, 're-upload without the field keeps the grant: ' + await re.text())
  await go('/guardian')
  // go() only waits for the heading: wait for the consent element itself to carry the state, and for the sent line to still be there
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'granted', null, { timeout: 15000 })
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=guardian-item]')].some(x => x.dataset.status === 'sent'), null, { timeout: 15000 })
  expect(await page.getByTestId('revoke-consent').count() === 1, 'the guardian page still offers revoke, so consent is granted')
  const reFalse = await page.request.post(base + '/api/portal/profile/resume', { data: { ...rawBody, guardian_consent: false } })
  expect(reFalse.ok() && (await reFalse.json()).guardian_consent === false, 'explicit false on re-upload revokes')
  await go('/guardian')
  await page.waitForFunction(() => document.querySelector('[data-testid=consent-state]')?.getAttribute('data-state') === 'revoked', null, { timeout: 15000 })
  step('6b re-upload without guardian_consent keeps the grant; explicit false revokes')

  // 7. an 18+ profile: not applicable (404), and the page says so
  expect((await upload(ADULT, 18, null)).ok(), 'adult upload')
  const adultApi = await page.request.get(`${base}/api/portal/guardian/${ADULT}`)
  expect(adultApi.status() === 404 && (await adultApi.text()).includes('not applicable'), 'adult API is 404 not applicable')
  await page.evaluate(id => localStorage.setItem('sewa-youth-id', id), ADULT)
  await go('/guardian')
  await page.getByTestId('guardian-not-minor').waitFor()
  expect(await page.getByTestId('guardian-consent').count() === 0, 'no consent controls for an adult')
  step('7 18+ gets not applicable')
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
