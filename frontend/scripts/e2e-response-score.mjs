// E2E of the organiser response score against the REAL stack (no mock): Pathway badges (green and red), the youth applies to a slow organiser
// and sees "Expected reply by", the organiser sees the nudge and decides, the youth's timeline shows the reply and no more "expected"; Hindi.
// Same pattern as e2e-pathway-real.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-response-score.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/response), API_PORT (8064), WEB_PORT (5199). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8064'
const WEB_PORT = process.env.WEB_PORT ?? '5199'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-response-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'response'))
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
  const YOUTH = 'e2e-response-youth'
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
  const pickOpp = async id => { await page.locator('.drive-pick select').selectOption(id) }
  const card = id => page.locator(`.pw-card[data-opp="${id}"]`)
  const TITLE = 'Work-from-home typing internship, Rs 60,000/month'
  const SCAM_TEXT = 'Rs 499 registration fee to confirm your seat. Contact only on WhatsApp 90000 00000.'

  const SLOW = 'opp-job-support'                       // org-odw: the sample history says 31% answered within 2 days (red)
  const expectedTxt = /Expected reply by \d{1,2} [A-Z][a-z]{2} 20\d\d \(based on this organiser's history\)/
  const myApp = () => page.locator('.app-item', { hasText: 'Customer support associate' })

  // 1. reset, and give the demo youth a profile through the API
  await go('/')
  const reset = await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })
  expect(reset.ok(), 'demo reset')
  const prof = await page.request.post(base + '/api/portal/profile/resume', { data: { youth_id: YOUTH, filename: 'cv.txt', content_base64: (await readFile(resume)).toString('base64'), age: 20, district: 'Kanpur Dehat', education: 'class12', interests: [], slots: [], guardian_consent: null } })
  expect(prof.ok(), 'profile upload ' + await prof.text())
  step('1 reset and youth profile')

  // 2. Pathway: badges, at least one green and one red, the slow organiser's card carries the visible nudge line
  await page.evaluate(() => localStorage.setItem('sewa-role', 'volunteer'))
  await go('/pathway')
  await card(SLOW).waitFor()
  await page.locator('[data-testid="resp-badge"]').first().waitFor()
  const tiers = await page.locator('[data-testid="resp-badge"]').evaluateAll(l => l.map(x => x.dataset.tier))
  expect(tiers.includes('green') && tiers.includes('red'), 'a green and a red badge are visible: ' + tiers.join(','))
  const badge = card(SLOW).getByTestId('resp-badge')
  expect(await badge.getAttribute('data-tier') === 'red', 'the slow organiser is red')
  expect(/^Often doesn't reply · \d+% answered in 2 days$/.test((await badge.innerText()).trim()), 'red badge text: ' + await badge.innerText())
  expect(/sample history \(invented sample data/.test(await badge.getAttribute('title')), 'tooltip labels the sample data')
  expect(/^Organiser often doesn't reply: −3$/.test((await card(SLOW).getByTestId('resp-nudge').innerText()).trim()), 'visible nudge line in the breakdown')
  const green = page.locator('.pw-card:has([data-testid="resp-badge"][data-tier="green"])').first()
  expect(/^Replies within 2 days · \d+%$/.test((await green.getByTestId('resp-badge').innerText()).trim()), 'green badge text')
  expect(await green.getByTestId('resp-nudge').count() === 0, 'a green organiser has no nudge line')
  await card(SLOW).scrollIntoViewIfNeeded()
  await shot('01-pathway-badges'); step('2 Pathway shows green and red badges, tooltip says sample, the red card shows its -3 line: ' + [...new Set(tiers)].join(','))

  // 3. the youth applies to the slow organiser; My applications shows the expected date
  await card(SLOW).getByRole('button', { name: 'Apply' }).click()
  await card(SLOW).getByRole('button', { name: 'Submitted (demo)' }).waitFor()
  await go('/youth')
  await myApp().waitFor()
  const exp = myApp().getByTestId('expected-reply')
  await exp.waitFor()
  const expText = (await exp.innerText()).trim()
  expect(expectedTxt.test(expText) && await exp.getAttribute('data-state') === 'expected', 'expected-reply line: ' + expText)
  await myApp().scrollIntoViewIfNeeded()
  await shot('02-youth-expected-reply'); step('3 youth applied; timeline says: ' + expText)

  // 4. Hindi on the same timeline
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await myApp().getByTestId('expected-reply').filter({ hasText: 'जवाब की अपेक्षित तिथि' }).waitFor()
  const hiDate = (await myApp().getByTestId('expected-reply').innerText()).trim()
  expect(/जवाब की अपेक्षित तिथि \d{1,2} (जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर) \d{4}/.test(hiDate) && !/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/.test(hiDate), 'Hindi date uses a Hindi month name: ' + hiDate)
  await shot('03-youth-expected-reply-hindi')
  await go('/pathway'); await card(SLOW).waitFor()
  await card(SLOW).getByTestId('resp-badge').filter({ hasText: 'अक्सर जवाब नहीं देते' }).waitFor()
  await card(SLOW).getByTestId('resp-nudge').filter({ hasText: 'आयोजक अक्सर जवाब नहीं देते: −3' }).waitFor()
  await page.locator('[data-testid="resp-badge"][data-tier="green"]').filter({ hasText: '2 दिन के भीतर जवाब' }).first().waitFor()
  await shot('04-pathway-hindi'); step('4 Hindi: expected-reply line, badges and the nudge line')
  await page.getByRole('button', { name: 'English' }).click()

  // 5. organiser: the nudge on the Applicants page, then decide
  await page.evaluate(() => localStorage.setItem('sewa-role', 'organiser'))
  await go('/applicants'); await pickOpp(SLOW)
  await page.locator('.applicant').first().waitFor()
  const head = page.getByTestId('resp-head')
  await head.waitFor()
  expect(await head.getByTestId('resp-badge').getAttribute('data-tier') === 'red', 'organiser sees their own red badge')
  const nudge = (await head.getByTestId('resp-organiser-nudge').innerText()).trim()
  expect(nudge === 'Reply to 1 waiting applicant to improve your badge', 'organiser nudge: ' + nudge)
  await shot('05-organiser-applicants-nudge')
  await page.locator('.applicant').first().getByRole('button', { name: 'In crew' }).click()
  await page.locator('.applicant[data-status="in_crew"]').waitFor()
  await page.getByTestId('resp-head').waitFor()
  await page.waitForFunction(() => !document.querySelector('[data-testid="resp-organiser-nudge"]'), null, { timeout: 15000 })
  step('5 organiser saw "' + nudge + '", decided in_crew, and the nudge cleared')

  // 6. youth: the reply shows, nothing is "expected" any more
  await page.evaluate(() => localStorage.setItem('sewa-role', 'volunteer'))
  await go('/youth')
  await page.locator('.app-item[data-status="in_crew"]', { hasText: 'Customer support associate' }).waitFor()
  expect(await myApp().getByTestId('expected-reply').count() === 0, 'no "Expected reply" line after the decision')
  expect(await myApp().locator('li[data-step="seen"][data-state="done"]').count() === 1 && await myApp().locator('li[data-step="decision"][data-state="done"]').count() === 1, 'timeline shows seen and the decision as done')
  expect(!/Expected reply/.test(await myApp().innerText()), 'no expected text anywhere in the card')
  await myApp().scrollIntoViewIfNeeded()
  await shot('06-youth-replied'); step('6 youth timeline shows the reply and no more "expected"')

  // 7. the live reply now counts in the stats (basis says so)
  const st = await (await page.request.get(base + '/api/portal/orgs/org-odw/response')).json()
  expect(st.n_live === 1 && st.basis === 'sample history + live' && st.n_sample > 0, 'live reply counted on top of the sample history: ' + JSON.stringify(st))
  step('7 the live reply is counted (n_live 1, basis "' + st.basis + '")')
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
