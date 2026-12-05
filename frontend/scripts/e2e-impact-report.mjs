// E2E of the drive impact report against the REAL stack (no mock): reset the demo, plan the crew for a drive, draft the contribution cards,
// have a host confirm some of them (the rest stay undecided), then as organiser open the report from the console link and check that
//  - every figure on the page equals what GET /api/impact/{id} says AND what we recompute from the cards ourselves,
//  - unconfirmed cards add nothing, and the fields the data does not hold (date, people reached) are named, not shown,
//  - the CSV downloads, has one row per confirmed contribution and carries no volunteer name,
//  - the print stylesheet hides the site nav and the sheet prints on exactly ONE A4 page (EN and HI),
//  - Hindi renders (Devanagari headings, footer, line-height >= 1.5), and host / viewer get 403 and no link.
// Same pattern as e2e-whatif.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-impact-report.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/impact-report), API_PORT (8233), WEB_PORT (5433). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8233'
const WEB_PORT = process.env.WEB_PORT ?? '5433'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-impact-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'impact-report'))
const backendDir = path.resolve('..', 'backend')
const TASK = 'task-08'   // Cleanliness drive: one group lead + four cleaning volunteers, a plain READY plan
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
const step = s => { log.push(s); console.log('ok  ' + s) }
const expect = (cond, msg) => { if (!cond) throw new Error('EXPECT FAILED: ' + msg) }
const hdr = role => ({ 'X-Demo-Role': role })
const pdfPages = buf => (buf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length
// Every role row of the API payload must be visible and readable: text colour differs from the effective background (contrast >= 4.5).
const checkRoleRows = async (page, report, label) => {
  const rows = page.getByTestId('impact-role-row')
  expect(await rows.count() === report.metrics.roles.rows.length, `${label}: ${await rows.count()} role rows = ${report.metrics.roles.rows.length} roles in the API payload`)
  const res = await rows.evaluateAll(els => {
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const parse = s => (s.match(/[\d.]+/g) ?? []).map(Number)
    const bgOf = e => { for (let n = e; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0) return c } return [255, 255, 255] }
    return els.flatMap(tr => [...tr.querySelectorAll('td')].map(td => {
      const fg = parse(getComputedStyle(td).color), bg = bgOf(td), r = td.getBoundingClientRect()
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
      return { text: td.innerText.trim(), visible: r.width > 0 && r.height > 4, differs: getComputedStyle(td).color !== getComputedStyle(td).backgroundColor, ratio: (a + 0.05) / (b + 0.05) }
    }))
  })
  expect(res.length > 0 && res.every(x => x.visible && x.text), `${label}: every role cell is visible and has text`)
  expect(res.every(x => x.differs && x.ratio >= 4.5), `${label}: role-row text colour differs from its background with contrast >= 4.5 (min ${Math.min(...res.map(x => x.ratio)).toFixed(2)})`)
  const th = await page.locator('.impact-table th').evaluateAll(els => els.map(e => getComputedStyle(e).color))
  expect(th.every(c => c !== 'rgb(243, 237, 226)' && c !== 'rgb(255, 255, 255)'), `${label}: table headers are dark on the white sheet: ${th}`)
}
const axeSheet = async (page, label) => {
  const r = await new AxeBuilder({ page }).include('.impact-sheet').withRules(['color-contrast']).analyze()
  expect(r.violations.length === 0, `${label}: axe color-contrast on the sheet: ${JSON.stringify(r.violations.map(v => v.nodes.map(n => n.html.slice(0, 80))))}`)
}
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')
  const api = async (method, p, body, role = 'organiser') => {
    const r = await fetch(base + '/api' + p, { method, headers: { ...hdr(role), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    return r
  }
  const json = async (method, p, body, role) => { const r = await api(method, p, body, role); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${await r.text()}`); return r.json() }

  // 0. the demo as the demo does it: reset, plan the crew, draft cards from host notes + the attendance sheet, a host confirms some
  await json('POST', '/demo/reset')
  const task = (await json('GET', '/tasks')).find(t => t.id === TASK)
  const roster = (await json('POST', '/roster', { task, options: { fairness: true, resilience: true, mentor_pairing: true, forced_in: [], forced_out: [], opted_in_only: true, time_limit_s: 10, seed: 7 }, lang: 'en' })).cp_sat
  expect(roster.assignments.length >= 4, 'roster has a crew: ' + roster.assignments.length)
  const rows = roster.assignments.map((a, i) => ({ volunteer_id: a.volunteer_id, task_id: TASK, hours: [4, 5, 3, 2.5, 4, 4][i % 6] }))
  const cards = await json('POST', '/evidence/draft', { task, host_notes: 'The group cleaned the Maitha market lane and the team lead kept the attendance sheet.', attendance_rows: rows, assignments: roster.assignments })
  expect(cards.length === roster.assignments.length, 'one card per rostered volunteer')
  const toConfirm = cards.slice(0, 3), toCorrect = cards[3]
  for (const c of toConfirm) await json('POST', `/evidence/${c.id}/confirm`, { actor: 'host' }, 'host')
  if (toCorrect) await json('POST', `/evidence/${toCorrect.id}/correct`, { actor: 'host', claimed_hours: 2 }, 'host')
  const decided = [...toConfirm, ...(toCorrect ? [toCorrect] : [])]
  const undecided = cards.length - decided.length
  const volunteers = await json('GET', '/volunteers')
  step(`0 demo reset, crew planned (${roster.assignments.length}), ${cards.length} cards drafted, ${decided.length} confirmed/corrected by a host, ${undecided} left undecided`)

  // our own recomputation from the stored cards, independent of the report endpoint
  const stored = (await json('GET', '/evidence/cards')).filter(c => c.task_id === TASK && ['confirmed', 'corrected'].includes(c.status))
  const expectHours = Math.round(stored.reduce((a, c) => a + c.claimed_hours, 0) * 10) / 10
  expect(stored.length === decided.length, 'stored confirmed cards = decided cards')
  const report = await json('GET', `/impact/${TASK}`)
  expect(report.metrics.hours_confirmed.total === expectHours, `API hours ${report.metrics.hours_confirmed.total} = recomputed ${expectHours}`)
  expect(report.metrics.volunteers.total === stored.length, 'API volunteers = confirmed cards')
  expect(report.excluded_not_confirmed.total === undecided, 'API excludes the undecided cards: ' + report.excluded_not_confirmed.total)
  expect(report.omitted.some(o => o.field === 'people_reached') && report.omitted.some(o => o.field === 'date'), 'date and people reached are named as omitted')
  expect(!('people_reached' in report.metrics), 'no people-reached figure exists')
  step(`1 API report matches our recomputation from the stored cards (${stored.length} volunteers, ${expectHours} h)`)

  // capability: host / viewer / volunteer are refused, organiser is not
  for (const role of ['host', 'viewer', 'volunteer']) expect((await api('GET', `/impact/${TASK}`, undefined, role)).status === 403, role + ' gets 403')
  expect((await api('GET', `/impact/${TASK}/csv`, undefined, 'host')).status === 403, 'host gets 403 on the CSV')
  step('2 host, viewer and volunteer get 403 (JSON and CSV)')

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true })
  const page = await context.newPage()
  await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); if (!localStorage.getItem('sewa-lang')) localStorage.setItem('sewa-lang', 'en') })
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })

  // 3. the console link for the current drive opens the report
  await page.goto(base + '/console', { waitUntil: 'domcontentloaded' })
  await page.getByRole('combobox', { name: 'Choose a drive' }).selectOption(TASK)
  await page.getByTestId('impact-link').click()
  await page.getByTestId('impact-sheet').waitFor({ timeout: 20000 })
  expect(page.url().endsWith('/impact/' + TASK), 'route is /impact/' + TASK + ': ' + page.url())
  step('3 console link for the current drive opens /impact/' + TASK)

  // 4. the figures on the page equal the API
  const val = async id => Number(await page.getByTestId(id).getAttribute('data-value'))
  expect(await val('impact-volunteers') === report.metrics.volunteers.total, 'page volunteers = API')
  expect(await val('impact-hours') === report.metrics.hours_confirmed.total, 'page hours = API')
  expect(await val('impact-roles-filled') === report.metrics.roles.must_filled, 'page essential roles filled = API')
  const rowsOnPage = await page.getByTestId('impact-role-row').evaluateAll(els => els.map(e => [e.getAttribute('data-role-id'), Number(e.getAttribute('data-required')), Number(e.getAttribute('data-filled'))]))
  expect(JSON.stringify(rowsOnPage) === JSON.stringify(report.metrics.roles.rows.map(r => [r.role_id, r.required, r.filled])), 'role rows = API: ' + JSON.stringify(rowsOnPage))
  if (report.metrics.first_time) expect(await val('impact-first-time') === report.metrics.first_time.count, 'page first-time = API')
  expect((await page.getByTestId('impact-excluded').innerText()).includes(String(undecided)), 'page names the ' + undecided + ' excluded cards')
  const omittedFields = await page.getByTestId('impact-omitted').locator('li').evaluateAll(els => els.map(e => e.getAttribute('data-field')))
  expect(omittedFields.includes('people_reached') && omittedFields.includes('date'), 'page lists people reached and date as not shown: ' + omittedFields)
  expect(!(await page.getByTestId('impact-sheet').innerText()).match(/people reached[^:]*\s\d/i), 'no people-reached number on the page')
  expect((await page.getByTestId('impact-footer').innerText()) === 'Computed from host-confirmed records, no AI. All data synthetic.', 'EN footer')
  const sheetText = await page.getByTestId('impact-sheet').innerText()
  for (const v of volunteers) expect(!sheetText.includes(v.display_name), 'no volunteer name on the page: ' + v.display_name)
  await checkRoleRows(page, report, 'EN screen'); await axeSheet(page, 'EN screen')
  await page.screenshot({ path: path.join(out, 'report-en.png'), fullPage: true })
  step('4 page figures, role rows, exclusions and omissions match the API; footer line exact; no names')

  // 5. CSV download
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
  const csvPath = path.join(state, 'impact.csv'); await dl.saveAs(csvPath)
  const csv = await readFile(csvPath, 'utf8')
  const lines = csv.trim().split('\n')
  expect(lines[0] === 'drive_id,drive,volunteer_label,source,role,confirmed_hours,first_time,home_district,skills_built', 'CSV header: ' + lines[0])
  const dataRows = lines.slice(1).filter(l => !l.startsWith('#') && !l.startsWith('"#'))
  expect(dataRows.length === stored.length, `CSV rows ${dataRows.length} = confirmed cards ${stored.length}`)
  const csvHours = Math.round(dataRows.reduce((a, l) => a + Number(l.split(',').at(-4)), 0) * 10) / 10
  expect(csvHours === expectHours, `CSV hours ${csvHours} = ${expectHours}`)
  for (const v of volunteers) { expect(!csv.includes(v.display_name), 'no name in CSV: ' + v.display_name); expect(!new RegExp(`\\b${v.id}\\b`).test(csv), 'no raw id in CSV: ' + v.id) }
  expect(lines.at(-1).includes('no AI'), 'CSV carries the footer line')
  expect(dl.suggestedFilename() === `impact-${TASK}.csv`, 'CSV file name: ' + dl.suggestedFilename())
  step(`5 CSV downloaded: ${dataRows.length} rows, ${csvHours} h, no names or ids`)

  // 6. print stylesheet: nav hidden, one A4 page
  await page.emulateMedia({ media: 'print' })
  const shown = sel => page.locator(sel).first().evaluate(e => getComputedStyle(e).display !== 'none').catch(() => false)
  expect(!(await shown('.site-header')) && !(await shown('.notice')) && !(await shown('.site-footer')) && !(await shown('.impact-actions')), 'print hides the header, notice, footer and buttons')
  expect(await shown('.impact-sheet'), 'print shows the sheet')
  await checkRoleRows(page, report, 'EN print')
  const pdfEn = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })
  expect(pdfPages(pdfEn) === 1, 'EN report prints on ' + pdfPages(pdfEn) + ' A4 page(s)')
  await writeFile(path.join(out, 'report-en.pdf'), pdfEn)
  await page.emulateMedia({ media: 'screen' })
  step('6 print stylesheet hides nav, header and buttons; EN prints on exactly 1 A4 page')

  // 7. Hindi
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  await page.getByRole('heading', { name: 'उपयोग हुए कौशल' }).waitFor({ timeout: 15000 })
  expect(await page.locator('html').getAttribute('lang') === 'hi', 'html lang=hi')
  expect((await page.getByTestId('impact-footer').innerText()) === 'होस्ट द्वारा पुष्ट रिकॉर्ड से गणना, कोई AI नहीं। सारा डेटा काल्पनिक है।', 'HI footer')
  expect(/[\u0900-\u097F]/.test(await page.locator('.impact-sheet h2').first().innerText()), 'Hindi headings contain Devanagari')
  expect(await page.getByRole('button', { name: 'CSV डाउनलोड करें' }).count() === 1 && await page.getByRole('button', { name: 'प्रिंट करें / PDF सहेजें' }).count() === 1, 'Hindi buttons')
  const lh = await page.locator('.impact-sheet').locator('p, td, th, li, small, span, footer').evaluateAll(els => els.map(e => { const s = getComputedStyle(e); return parseFloat(s.lineHeight) / parseFloat(s.fontSize) }))
  expect(lh.length > 10 && Math.min(...lh) >= 1.5, 'Hindi line-height >= 1.5 everywhere on the sheet (min ' + Math.min(...lh).toFixed(2) + ')')
  expect(await val('impact-volunteers') === report.metrics.volunteers.total && await val('impact-hours') === report.metrics.hours_confirmed.total, 'Hindi page keeps the same numbers')
  const hi = await json('GET', `/impact/${TASK}?lang=hi`)
  expect(hi.metrics.hours_confirmed.total === expectHours, 'HI API hours unchanged')
  await checkRoleRows(page, report, 'HI screen'); await axeSheet(page, 'HI screen')
  await page.screenshot({ path: path.join(out, 'report-hi.png'), fullPage: true })
  await page.emulateMedia({ media: 'print' })
  await checkRoleRows(page, report, 'HI print')
  const pdfHi = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })
  expect(pdfPages(pdfHi) === 1, 'HI report prints on ' + pdfPages(pdfHi) + ' A4 page(s)')
  await writeFile(path.join(out, 'report-hi.pdf'), pdfHi)
  await page.emulateMedia({ media: 'screen' })
  step('7 Hindi: headings, buttons, footer, same numbers, line-height >= 1.5, prints on 1 A4 page')
  await page.getByRole('button', { name: 'English' }).click()

  // 8. host and viewer: no link in the console, and the route says organisers only
  for (const role of ['host', 'viewer']) {
    await page.getByLabel('Demo role (simulation, not authentication)').selectOption(role)
    await page.goto(base + '/console', { waitUntil: 'domcontentloaded' })
    await page.getByRole('combobox', { name: 'Choose a drive' }).selectOption(TASK).catch(() => undefined)
    expect(await page.getByTestId('impact-link').count() === 0, role + ' sees no impact link')
    await page.goto(base + '/impact/' + TASK, { waitUntil: 'domcontentloaded' })
    await page.getByRole('alert').waitFor({ timeout: 15000 })
    expect((await page.getByRole('alert').innerText()).includes('organisers only'), role + ' sees the organisers-only message')
    expect(await page.getByTestId('impact-sheet').count() === 0, role + ' sees no sheet')
  }
  step('8 host and viewer: no console link, the route answers "organisers only", no figures rendered')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts()[0]?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors. Screenshots: ${out}`)
