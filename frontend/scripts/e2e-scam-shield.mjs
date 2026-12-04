// E2E of the scam shield against the REAL stack (no mock): organiser posts a scam-pattern posting and sees it held with signals;
// the youth Pathway shows it locked (never its text); the organiser releases it on /trust and it opens.
// Same pattern as e2e-pathway-real.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-scam-shield.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/scam), API_PORT (8063), WEB_PORT (5198). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8063'
const WEB_PORT = process.env.WEB_PORT ?? '5198'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-scam-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'scam'))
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
  const YOUTH = 'e2e-scam-youth'
  await page.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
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
  const card = id => page.locator(`.pw-card[data-opp="${id}"]`)
  const TITLE = 'Work-from-home typing internship, Rs 60,000/month'
  const SCAM_TEXT = 'Rs 499 registration fee to confirm your seat. Contact only on WhatsApp 90000 00000.'

  // 1. reset, and give the demo youth a profile through the API
  await go('/')
  const reset = await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })
  expect(reset.ok(), 'demo reset')
  const prof = await page.request.post(base + '/api/portal/profile/resume', { data: { youth_id: YOUTH, filename: 'cv.txt', content_base64: (await readFile(resume)).toString('base64'), age: 20, district: 'Kanpur Dehat', education: 'class12', interests: [], slots: [], guardian_consent: null } })
  expect(prof.ok(), 'profile upload ' + await prof.text())
  step('1 reset and youth profile')

  // 2. organiser posts a scam-pattern posting: held, with signals
  await go('/post')
  await page.locator('label.field', { hasText: 'Title' }).locator('input').fill(TITLE)
  await page.locator('label.field', { hasText: 'Organisation name' }).locator('input').fill('Quick Earn Services (e2e sample)')
  await page.locator('label.field', { hasText: 'Summary' }).locator('textarea').fill('Earn Rs 60,000 per month typing at home. ' + SCAM_TEXT)
  await page.locator('label.field', { hasText: 'Pay from' }).locator('input').fill('60000')
  await page.locator('label.field', { hasText: 'Pay up to' }).locator('input').fill('60000')
  await page.getByRole('button', { name: 'Post it' }).click()
  await page.getByTestId('post-held').waitFor()
  const codes = await page.getByTestId('post-signals').locator('li').evaluateAll(l => l.map(x => x.dataset.code))
  expect(['fee', 'too_good', 'whatsapp_only'].every(c => codes.includes(c)), 'signals shown: ' + codes)
  expect(await page.getByTestId('posted').count() === 0, 'a held post is not announced as posted')
  await shot('01-organiser-post-held'); step('2 organiser sees the posting held with signals: ' + codes.join(', '))

  const list = await (await page.request.get(base + '/api/trust/reports', { headers: { 'X-Demo-Role': 'organiser' } })).json()
  const mine = list.scam_held.find(x => x.title === TITLE)
  expect(mine, 'the posting is in scam_held')
  const id = mine.opportunity_id

  // 3. youth: locked, never the text; money promise visible; apply refused
  await page.evaluate(() => localStorage.setItem('sewa-role', 'volunteer'))
  await go('/pathway')
  await card(id).waitFor()
  const c = card(id)
  expect(await c.getAttribute('data-locked') === 'true' && await c.getAttribute('data-held') === 'true', 'held card is locked')
  const text = await c.innerText()
  expect(/On hold: SevaSetu is checking this posting/.test(text), 'hold reason shown: ' + text)
  const bodyText = await page.locator('main').innerText()
  expect(!/registration fee|WhatsApp|60,000|Quick Earn/.test(bodyText.replace(/Never pay anyone/g, '')), 'no scam text anywhere on the youth page')
  expect(await page.getByTestId('money-promise').isVisible() && await page.getByTestId('money-note').first().isVisible(), 'money promise banner and card note')
  expect(await c.getByRole('button', { name: /Apply|Enrol/ }).count() === 0, 'no apply button on a held card')
  const apply = await page.request.post(base + '/api/portal/apply', { data: { youth_id: YOUTH, opportunity_id: id, lang: 'en' } })
  expect(apply.status() === 409 && (await apply.json()).detail.code === 'on_hold', 'apply gives 409 on_hold, got ' + apply.status())
  await page.locator('.pw-card[data-held="true"]').first().scrollIntoViewIfNeeded()
  await shot('02-youth-pathway-locked'); step('3 youth sees it locked with the hold reason, money promise shown, apply 409')

  // 4. Hindi
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await page.getByTestId('money-promise').filter({ hasText: 'सेवासेतु आपसे कभी पैसे नहीं माँगता' }).waitFor()
  await page.locator('.pw-card[data-held="true"]', { hasText: 'रोक पर' }).first().waitFor()
  await shot('03-youth-pathway-hindi'); step('4 Hindi money promise and Hindi hold reason')
  await page.getByRole('button', { name: 'English' }).click()

  // 5. other roles cannot release; organiser releases on /trust
  const denied = await page.request.post(base + `/api/drive/${id}/release`, { data: { resolution: 'x' }, headers: { 'X-Demo-Role': 'host' } })
  expect(denied.status() === 403, 'host release is 403, got ' + denied.status())
  await page.evaluate(() => localStorage.setItem('sewa-role', 'organiser'))
  await go('/trust')
  const row = page.locator(`[data-testid="scam-held"] li[data-opp="${id}"]`)
  await row.waitFor()
  expect(await row.locator('li[data-code="fee"]').count() === 1, 'signals listed on the Reports page')
  await row.locator('input').fill('Called the organiser, checked the posting, fee removed.')
  await shot('04-trust-reports-held')
  await row.getByTestId('scam-release').click()
  await row.waitFor({ state: 'detached' })
  await shot('05-trust-released'); step('5 host gets 403, organiser releases on /trust with a note')

  // 6. youth: now open
  await page.evaluate(() => localStorage.setItem('sewa-role', 'volunteer'))
  await go('/pathway')
  await card(id).waitFor()
  expect(await card(id).getAttribute('data-held') === 'false', 'released card is no longer held')
  expect(await card(id).getAttribute('data-locked') === 'false', 'released card is open: ' + await card(id).innerText())
  await card(id).scrollIntoViewIfNeeded()
  await shot('06-youth-pathway-released'); step('6 after release the posting opens on the Pathway')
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
