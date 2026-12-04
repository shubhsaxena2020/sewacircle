// E2E of the skill-gap "What if..." panel against the REAL stack (no mock): reset, upload the sample resume, the Pathway shows the panel with chips,
// the hours slider at 8 unlocks the data internship, a skill chip changes the count and offers "Get it here", the link opens the card, Hindi.
// Same pattern as e2e-pathway-real.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-whatif.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/whatif), API_PORT (8065), WEB_PORT (5200). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8065'
const WEB_PORT = process.env.WEB_PORT ?? '5200'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-whatif-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'whatif'))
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
  const YOUTH = 'e2e-whatif-youth'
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
  const panel = () => page.getByTestId('whatif-panel')
  const headline = () => panel().getByTestId('whatif-headline')
  const settled = () => page.waitForFunction(() => document.querySelector('[data-testid="whatif-result"]')?.getAttribute('data-busy') === 'false')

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

  // 3. Pathway: the panel with suggestion chips and no result yet
  await go('/pathway')
  await panel().waitFor()
  await panel().getByTestId('whatif-chips').locator('[data-skill]').first().waitFor()
  const nSkillChips = await panel().locator('[data-testid="whatif-chips"] [data-skill]').count()
  expect(nSkillChips >= 1 && await panel().locator('[data-hours-chip]').count() === 1, 'skill chips and the +8 hours chip are shown: ' + nSkillChips)
  expect(/open/.test(await panel().locator('[data-hours-chip]').innerText()), 'the hours chip shows its count')
  expect(await headline().count() === 0, 'no projection before anything is chosen')
  await panel().scrollIntoViewIfNeeded()
  await shot('01-panel-chips'); step('3 Pathway shows the What if panel with ' + nSkillChips + ' skill chips and the hours chip')

  // 4. hours slider to 8: the data internship (needs 8) is unlocked, with the reason it was locked
  await panel().getByTestId('whatif-hours').fill('8')
  await panel().getByTestId('whatif-unlocked').locator('[data-opp="opp-intern-data"]').waitFor()
  await settled()
  const row = panel().getByTestId('whatif-unlocked').locator('[data-opp="opp-intern-data"]')
  expect(/Needs 8 verified hours, you have 0/.test(await row.innerText()), 'unlocked row says why it was locked: ' + await row.innerText())
  expect(Number(await headline().getAttribute('data-opens')) >= 1 && /open opportunit/.test(await headline().innerText()), 'headline: ' + await headline().innerText())
  expect(/not a promise of selection/.test(await panel().getByTestId('whatif-note').innerText()), 'honest note is shown')
  expect(await page.locator('.pw-card[data-opp="opp-intern-data"]').getAttribute('data-locked') === 'true', 'the real card is still locked: the projection saved nothing')
  await panel().scrollIntoViewIfNeeded()
  await shot('02-hours-8-unlocks'); step('4 slider at 8 hours unlocks opp-intern-data (' + (await headline().innerText()) + ')')

  // 5. pick a skill chip (hours back to 0): the count changes and a free way to get it is offered
  await panel().getByTestId('whatif-hours').fill('0')
  await page.waitForFunction(() => !document.querySelector('[data-testid="whatif-unlocked"]'), null, { timeout: 15000 }).catch(() => undefined)
  let chosen = null, link = null
  const chips = panel().locator('[data-testid="whatif-chips"] [data-skill]')
  for (let i = 0; i < await chips.count(); i++) {
    const chip = chips.nth(i)
    await chip.click()
    await settled()
    await page.waitForTimeout(400)
    await settled()
    if (await panel().getByTestId('whatif-get-link').count() > 0) { chosen = { skill: await chip.getAttribute('data-skill'), text: (await chip.innerText()).replace(/\s+/g, ' ') }; link = panel().getByTestId('whatif-get-link').first(); break }
    await chip.click()                                                            // no free way for this one: deselect and try the next
  }
  expect(chosen && link, 'at least one suggested skill has a free workshop, programme or drive to get it')
  const m = /\+(\d+) open/.exec(chosen.text)
  expect(m && Number(await headline().getAttribute('data-opens')) === Number(m[1]), `headline count equals the chip's (${chosen.text}) : ${await headline().getAttribute('data-opens')}`)
  expect(/Free|Get it here/.test(await panel().locator('.wi-way').first().innerText()), 'a free way is offered')
  await panel().scrollIntoViewIfNeeded()
  await shot('03-skill-chip-get-it-here'); step('5 skill chip ' + chosen.skill + ' -> ' + (await headline().innerText()) + ' with a "Get it here" link')

  // 6. click the link: the opportunity card opens (listed, scrolled to, highlighted)
  const target = await link.getAttribute('data-opp')
  await link.click()
  const tcard = card(target)
  await tcard.waitFor()
  await page.waitForFunction(id => document.querySelector(`.pw-card[data-opp="${id}"]`)?.getAttribute('data-focus') === 'true', target)
  expect(await tcard.isVisible(), 'the card is visible')
  await shot('04-card-opened'); step('6 "Get it here" opened the card ' + target)

  // 7. Hindi
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await panel().getByRole('heading', { name: 'अगर आप कुछ नया सीख लें तो?' }).waitFor()
  await settled()
  await page.waitForFunction(() => /खुलेंगे/.test(document.querySelector('[data-testid="whatif-headline"]')?.textContent ?? ''))
  await panel().getByTestId('whatif-note').filter({ hasText: 'चयन का वादा नहीं' }).waitFor()
  expect(await panel().locator('[data-hours-chip]').filter({ hasText: 'सत्यापित घंटे' }).count() === 1, 'Hindi hours chip')
  await panel().scrollIntoViewIfNeeded()
  await shot('05-hindi'); step('7 Hindi: heading, headline, hours chip and the not-a-promise note')
  await page.getByRole('button', { name: 'English' }).click()

  // 8. nothing was saved: the stored profile and record are unchanged
  const rec = await (await page.request.get(base + '/api/portal/record?youth_id=' + YOUTH)).json()
  expect(rec.hours === 0 && rec.entries.length === 0, 'record still has 0 hours: ' + JSON.stringify(rec))
  step('8 the what-if saved nothing (verified hours still 0)')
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
