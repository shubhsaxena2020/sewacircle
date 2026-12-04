// E2E of team-up against the REAL stack (no mock): reset, ten youth apply to a workshop (set up through the API: the UI path is long), the organiser forms
// balanced teams and reads the explanations and metrics, locks and swaps a member (re-solve), confirms, a youth sees "Your team" without contact data, Hindi.
// Same pattern as e2e-pathway-real.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-team-up.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/teams), API_PORT (8082), WEB_PORT (5282). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8082'
const WEB_PORT = process.env.WEB_PORT ?? '5282'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-team-up-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'teams'))
const backendDir = path.resolve('..', 'backend')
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
  const OPP = 'opp-ws-health'
  const ORG = { 'X-Demo-Role': 'organiser' }
  const open = async (role, youthId, lang = 'en') => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const pg = await context.newPage()
    await pg.addInitScript(([r, id, l]) => { localStorage.setItem('sewa-role', r); localStorage.setItem('sewa-youth-id', id); localStorage.setItem('sewa-lang', l) }, [role, youthId, lang])
    pg.on('pageerror', e => problems.push('pageerror: ' + e.message))
    pg.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
    pg.on('response', r => {
      const s = r.status(), u = r.url()
      if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
      if (s === 404 && /\/api\/(portal\/profile|agent\/mandate|teams\/)/.test(u)) return          // "no profile yet", "no teams formed yet" are normal first reads
      problems.push(`HTTP ${s} ${u}`)
    })
    return pg
  }
  const page = await open('organiser', 'e2e-team-organiser')
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = (pg, name) => pg.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async (pg, p) => { await pg.goto(`${base}${p}`, { waitUntil: 'load' }); await pg.waitForSelector('main h1') }
  const api = async (method, url, role, body) => {
    const r = await page.request.fetch(base + url, { method, headers: { 'X-Demo-Role': role, 'Content-Type': 'application/json' }, data: body === undefined ? undefined : JSON.stringify(body) })
    return r
  }
  const panel = () => page.getByTestId('teams-panel')
  const members = () => panel().locator('[data-testid="team-member"]')
  const teamOf = async appId => Number(await panel().locator(`[data-testid="team-member"][data-app="${appId}"]`).locator('xpath=ancestor::article').getAttribute('data-team'))
  const settled = () => page.waitForFunction(() => !document.querySelector('[data-testid="teams-form"]')?.hasAttribute('disabled'))

  // 1. reset
  await go(page, '/')
  const reset = await page.request.post(base + '/api/demo/reset', { headers: ORG })
  expect(reset.ok(), 'demo reset')
  step('1 demo reset')

  // 2. ten youth apply to the workshop (API setup: skills, districts, three with verified hours, one minor whose consent is withdrawn after applying)
  const SK = [['first_aid', 'health_education'], ['communication', 'hindi'], ['first_aid', 'canva'], ['health_education', 'python'], ['hindi', 'communication'],
              ['first_aid', 'hindi'], ['canva', 'health_education'], ['python', 'communication'], ['health_education', 'hindi'], ['first_aid']]
  const DIST = ['Gorakhpur', 'Gorakhpur', 'Gorakhpur', 'Gorakhpur', 'Gorakhpur', 'Lucknow', 'Lucknow', 'Lucknow', 'Varanasi', 'Varanasi']
  const HOURS = { 0: 24, 5: 12, 8: 9 }
  for (let i = 0; i < 10; i++) {
    const id = `e2e-team-youth-${i}`, minor = i === 9
    expect((await api('PUT', '/api/portal/profile', 'organiser', { youth_id: id, age: minor ? 17 : 19, district: DIST[i], education: 'class12', skills: SK[i], guardian_consent: minor ? true : null })).ok(), 'profile ' + i)
    if (HOURS[i]) expect((await api('POST', '/api/portal/record/confirm', 'host', { youth_id: id, opportunity_id: 'opp-ws-digital', hours: HOURS[i], skills: SK[i] })).ok(), 'hours ' + i)
    const ap = await api('POST', '/api/portal/apply', 'volunteer', { youth_id: id, opportunity_id: OPP })
    expect(ap.ok(), `apply ${i}: ${ap.status()} ${await ap.text()}`)
    if (minor) expect((await api('PUT', '/api/portal/profile', 'organiser', { youth_id: id, guardian_consent: null })).ok(), 'withdraw consent')
  }
  const opps = await (await api('GET', '/api/teams/opportunities', 'organiser')).json()
  expect(opps.opportunities.find(o => o.id === OPP)?.applicants === 10, 'ten applicants: ' + JSON.stringify(opps.opportunities.find(o => o.id === OPP)))
  step('2 ten youth applied to ' + OPP + ' (API setup)')

  // 3. the organiser forms teams from the Applicants page and reads explanations and balance metrics
  await go(page, '/applicants')
  await panel().waitFor()
  await page.getByTestId('teams-select').selectOption(OPP)
  await page.getByTestId('teams-form').click()
  await page.getByTestId('teams-metrics').waitFor()
  const nTeams = await panel().locator('[data-testid="team-card"]').count()
  expect(nTeams === 2, 'two teams for 9 teamable youth at size 4: ' + nTeams)
  expect(await members().count() === 9, 'nine members teamed (the minor without consent is not): ' + await members().count())
  for (const w of await members().all()) expect((await w.getByTestId('member-why').innerText()).includes(':'), 'every member has an explanation')
  const whys = await panel().getByTestId('member-why').allInnerTexts()
  expect(whys.some(w => /first-timer paired with .* who has \d+ verified hours/.test(w)), 'a first-timer line names the experienced teammate and hours: ' + whys[0])
  expect(whys.some(w => /same district \(.+\) as \d+ teammate/.test(w)) && whys.every(w => /covers|adds/.test(w)), 'district and skill reasons shown')
  expect(/In-person work/.test(await page.getByTestId('teams-rule').innerText()) && await page.getByTestId('teams-rule').getAttribute('data-rule') === 'colocate', 'district rule is explicit')
  const metrics = await page.getByTestId('teams-metrics').innerText()
  expect(/skill coverage per team/i.test(metrics) && /teams with no experienced member\s*0/i.test(metrics.replace(/\n/g, ' ')), 'balance metrics: ' + metrics.replace(/\n/g, ' '))
  expect(/not teamed until consent/i.test(await page.getByTestId('teams-excluded').innerText()), 'the minor without consent is listed as not teamed')
  expect(!/@|phone|email|mobile/i.test(await panel().innerText()), 'no contact data in the organiser view')
  await panel().scrollIntoViewIfNeeded()
  await shot(page, '01-teams-formed'); step('3 formed ' + nTeams + ' teams with explanations, rule, metrics and the excluded minor')

  // 4. lock a member: stays in its team through a re-solve
  const lockApp = await members().first().getAttribute('data-app')
  const lockTeam = await teamOf(lockApp)
  await panel().locator(`[data-app="${lockApp}"]`).getByTestId('lock-btn').click()
  await panel().locator(`[data-app="${lockApp}"][data-locked="true"]`).waitFor()
  await settled()
  expect(await teamOf(lockApp) === lockTeam, 'a locked member stays in team ' + lockTeam)
  await shot(page, '02-member-locked'); step('4 locked ' + lockApp + ' in team ' + lockTeam)

  // 5. swap two members and re-solve: they exchange teams
  const other = await panel().locator(`[data-testid="team-card"]:not([data-team="${lockTeam}"]) [data-testid="team-member"]`).first().getAttribute('data-app')
  const otherTeam = await teamOf(other)
  await panel().locator(`[data-app="${lockApp}"]`).getByTestId('swap-select').selectOption(other)
  await page.waitForFunction(([a, b]) => { const t = id => document.querySelector(`[data-testid="team-member"][data-app="${id}"]`)?.closest('article')?.getAttribute('data-team'); return t(a) !== null && t(b) !== null }, [lockApp, other])
  await settled()
  expect(await teamOf(lockApp) === otherTeam && await teamOf(other) === lockTeam, `swap: ${lockApp} ${lockTeam}->${await teamOf(lockApp)}, ${other} ${otherTeam}->${await teamOf(other)}`)
  expect(await members().count() === 9 && await panel().locator('[data-testid="team-card"]').count() === 2, 'still nine members in two teams after the re-solve')
  await shot(page, '03-after-swap'); step('5 swapped ' + lockApp + ' and ' + other + ' (teams ' + lockTeam + ' and ' + otherTeam + ') and re-solved')

  // 6. confirm
  await page.getByTestId('teams-confirm').click()
  await page.getByTestId('teams-confirmed').waitFor()
  await shot(page, '04-confirmed'); step('6 organiser confirmed the teams')

  // 7. a youth sees "Your team": labels, skills and why; no contact data
  const teamsJson = await (await api('GET', '/api/teams/' + OPP, 'organiser')).json()
  expect(teamsJson.confirmed === true, 'server says confirmed')
  const youthPage = await open('volunteer', 'e2e-team-youth-1')
  await go(youthPage, '/youth')
  const card = youthPage.getByTestId('your-team')
  await card.waitFor()
  const mates = await card.getByTestId('mate').count()
  expect(mates >= 2, 'at least two teammates shown: ' + mates)
  const why = await card.getByTestId('your-team-why').innerText()
  expect(/covers|adds/.test(why), 'the card says why: ' + why)
  const text = await card.innerText()
  expect(!/@|phone|email|mobile|whatsapp|e2e-team-youth|app-\d/i.test(text), 'no contact data or ids on the youth card: ' + text.replace(/\n/g, ' | '))
  const mine = await (await youthPage.request.get(base + '/api/teams/my?youth_id=e2e-team-youth-1')).text()
  expect(!/phone|email|e2e-team-youth|app-\d/i.test(mine), 'the API payload has no contact data either')
  await card.scrollIntoViewIfNeeded()
  await shot(youthPage, '05-your-team'); step('7 youth sees "Your team" with ' + mates + ' teammates and the reason, no contact data')

  // 8. Hindi (youth card and organiser panel)
  await youthPage.getByRole('button', { name: 'हिन्दी' }).click()
  await youthPage.getByRole('heading', { name: 'आपकी टीम' }).waitFor()
  expect(/[\u0900-\u097F]/.test(await youthPage.getByTestId('your-team-why').innerText()), 'Hindi reason on the youth card')
  await card.scrollIntoViewIfNeeded()
  await shot(youthPage, '06-your-team-hindi')
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await page.getByRole('heading', { name: 'टीम बनाएँ' }).waitFor()
  expect(/[\u0900-\u097F]/.test(await page.getByTestId('teams-rule').innerText()) && /सत्यापित घंटे|सक्षम/.test((await panel().getByTestId('member-why').allInnerTexts()).join(' ')), 'Hindi rule and explanations on the organiser panel')
  await panel().scrollIntoViewIfNeeded()
  await shot(page, '07-organiser-hindi'); step('8 Hindi labels, reasons and rule on both screens')

  // 9. organiser-only, held postings and non-team types
  for (const role of ['host', 'volunteer', 'viewer']) expect((await api('POST', `/api/teams/${OPP}/form`, role, {})).status() === 403, role + ' may not form teams')
  expect((await api('POST', '/api/teams/opp-intern-data/form', 'organiser', {})).status() === 422, 'internships get no teams')
  step('9 only the organiser may form teams; internships are refused')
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
