// E2E of the scheme eligibility checker against the REAL stack (no mock): reset, upload the sample resume, open Schemes, see the eligible and need-info groups
// with rule-by-rule reasons and the disclaimer, answer one "need info" question and watch the verdict update, Hindi, and confirm nothing reached the profile.
// Same pattern as e2e-whatif.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-schemes.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/schemes), API_PORT (8083), WEB_PORT (5284). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8083'
const WEB_PORT = process.env.WEB_PORT ?? '5284'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-schemes-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'schemes'))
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

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const YOUTH = 'e2e-schemes-youth'
  await page.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id); localStorage.setItem('sewa-lang', 'en') }, YOUTH)
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const group = v => page.getByTestId('group-' + v)
  const schemeCard = id => page.locator(`[data-scheme="${id}"]`)
  const settled = () => page.waitForFunction(() => document.querySelector('.sc-layout')?.getAttribute('data-busy') === 'false')
  const getProfile = async () => (await page.request.get(base + '/api/portal/profile?youth_id=' + YOUTH)).json()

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
  const profileBefore = await getProfile()
  step('2 sample resume uploaded and parsed')

  // 3. open Schemes from the navigation: groups, rule-by-rule reasons, disclaimer
  await page.getByRole('link', { name: 'Schemes', exact: true }).click()
  await page.waitForSelector('main h1')
  await page.getByTestId('schemes-disclaimer').waitFor()
  await settled()
  expect(await page.getByTestId('schemes-disclaimer').innerText() === 'Simplified demo rules, not an official eligibility decision. Always confirm on the official site.', 'disclaimer text: ' + await page.getByTestId('schemes-disclaimer').innerText())
  const nEligible = Number(await page.getByTestId('count-eligible').innerText()), nNeed = Number(await page.getByTestId('count-need_info').innerText()), nNot = Number(await page.getByTestId('count-not_eligible').innerText())
  expect(nEligible >= 1 && nNeed >= 1 && nNot >= 1 && nEligible + nNeed + nNot === 10 && nEligible === 4 && nNeed === 5 && nNot === 1, `groups (expected 4/5/1 after the 2026-12-05 source check): ${nEligible}/${nNeed}/${nNot}`)
  const nyks = group('eligible').locator('[data-scheme="mybharat-nyks"]')
  expect(/Age 19 is within 15 to 29: ok/.test(await nyks.innerText()), 'eligible card explains the age rule: ' + await nyks.innerText())
  expect(await nyks.getByTestId('scheme-site').getAttribute('href') === 'https://mybharat.gov.in', 'official link on the card')
  const naps = group('need_info').locator('[data-scheme="naps-apprenticeship"]')
  expect(/Needs your own bank account: not given yet: tell us to check/.test(await naps.innerText()) && /Age 19 meets the minimum of 14: ok/.test(await naps.innerText()), 'need-info card lists the passed and the unknown rule: ' + await naps.innerText())
  expect(/Aadhaar card/.test(await naps.innerText()), 'documents to keep ready')
  const pmi = group('not_eligible').locator('[data-scheme="up-cm-yuva"]')
  expect(/Age 19 is outside 21 to 40: not met/.test(await pmi.innerText()), 'not-eligible card says which rule failed: ' + await pmi.innerText())
  expect(await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"]').count() === 2, 'a bank-account question is offered')
  await shot('01-groups'); step(`3 Schemes page: ${nEligible} eligible, ${nNeed} need info, ${nNot} not eligible, with rule-by-rule reasons, documents, official links and the disclaimer`)

  // 4. answer one "need info" question: the verdict updates
  await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"][data-value="yes"]').click()
  await group('eligible').locator('[data-scheme="naps-apprenticeship"]').waitFor()
  await settled()
  expect(/Needs your own bank account: you said yes: ok/.test(await schemeCard('naps-apprenticeship').innerText()), 'rule text updated')
  expect(Number(await page.getByTestId('count-eligible').innerText()) === nEligible + 1 && Number(await page.getByTestId('count-need_info').innerText()) === nNeed - 1, 'counts moved by one')
  expect(await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"]').count() === 2, 'the answered question stays visible so it can be changed')
  await shot('02-answered-bank-account'); step('4 answering "bank account: yes" moved NAPS from need-info to eligible')
  await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"][data-value="no"]').click()
  await group('not_eligible').locator('[data-scheme="naps-apprenticeship"]').waitFor()
  step('4b answering "no" moves it to not eligible')
  await page.getByTestId('schemes-clear').click()
  await group('need_info').locator('[data-scheme="naps-apprenticeship"]').waitFor()
  step('4c clearing the answers puts it back in need-info')

  // 5. Hindi
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await page.getByRole('heading', { name: /कौन-सी सरकारी योजनाएँ/ }).waitFor()
  await page.waitForFunction(() => /आधिकारिक/.test(document.querySelector('[data-testid="schemes-disclaimer"]')?.textContent ?? ''))
  await settled()
  expect(/सरल डेमो नियम हैं, यह कोई आधिकारिक पात्रता निर्णय नहीं है/.test(await page.getByTestId('schemes-disclaimer').innerText()), 'Hindi disclaimer')
  expect(/आयु 19 वर्ष, सीमा 15 से 29 के भीतर है: ठीक/.test(await schemeCard('mybharat-nyks').innerText()), 'Hindi rule text: ' + await schemeCard('mybharat-nyks').innerText())
  expect(/आधार कार्ड/.test(await schemeCard('naps-apprenticeship').innerText()), 'Hindi documents')
  await shot('03-hindi'); step('5 Hindi: heading, disclaimer, rule explanations and documents')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByTestId('schemes-disclaimer').filter({ hasText: 'Simplified demo rules' }).waitFor()

  // 6. the self-declared answers changed nothing that is stored
  await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"][data-value="yes"]').click()
  await group('eligible').locator('[data-scheme="naps-apprenticeship"]').waitFor()
  const profileAfter = await getProfile()
  expect(JSON.stringify(profileAfter) === JSON.stringify(profileBefore), 'profile unchanged by the self-declared answers')
  expect(!/bank_account|income_band/.test(JSON.stringify(profileAfter)), 'no declared field in the profile')
  await page.reload({ waitUntil: 'load' }); await page.getByTestId('schemes-disclaimer').waitFor(); await settled()
  await group('need_info').locator('[data-scheme="naps-apprenticeship"]').waitFor()
  step('6 profile identical before/after; a reload forgets the answers (session only)')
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
