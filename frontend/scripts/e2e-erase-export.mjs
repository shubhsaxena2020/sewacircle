// E2E of "Download my data" / "Delete my data" against the REAL stack (no mock): a synthetic adult downloads a JSON file, is refused as organiser,
// deletes with the typed word DELETE, and the passport they shared then shows as revoked on the public verify page; a synthetic 17-year-old's
// guardian downloads and deletes through the guardian page; the demo reset still works afterwards. English and Hindi labels are checked.
// Same pattern as e2e-guardian-view.mjs: starts uvicorn (SEWA_LLM_MODE=replay, scratch data dir) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-erase-export.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default: a temp folder), API_PORT or SEWA_API_PORT (8223), WEB_PORT (5423). If BASE_URL is set,
// that already-running stack is used and no servers are started. Take the shared lock directory first (see the team's e2e rule).
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.SEWA_API_PORT ?? process.env.API_PORT ?? '8223'
const WEB_PORT = process.env.WEB_PORT ?? '5423'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-erase-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join(os.tmpdir(), 'sewa-e2e-erase-shots'))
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true })
  const page = await context.newPage()
  const ADULT = 'e2e-erase-adult', MINOR = 'e2e-erase-minor'
  await page.addInitScript(id => { localStorage.setItem('sewa-role', 'volunteer'); localStorage.setItem('sewa-lang', 'en'); if (!localStorage.getItem('sewa-youth-id')) localStorage.setItem('sewa-youth-id', id) }, ADULT)
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('response', r => {
    const s = r.status(), u = r.url()
    if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
    if (s === 404 && /\/api\/(portal\/profile|agent\/mandate|portal\/guardian\/)/.test(u)) return    // after a delete the profile is gone: expected
    if (s === 403 && /\/api\/volunteers/.test(u)) return                                         // the organiser-only roster call a page makes under another role
    if (s === 410 && /\/api\/passport\//.test(u)) return                                           // the revoked passport (asserted below)
    problems.push(`HTTP ${s} ${u}`)
  })
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const DEVANAGARI = /[\u0900-\u097F]/
  const VOL = { 'X-Demo-Role': 'volunteer' }, ORG = { 'X-Demo-Role': 'organiser' }
  const body = (await readFile(resume)).toString('base64')
  const upload = (id, age, consent) => page.request.post(base + '/api/portal/profile/resume', { data: { youth_id: id, filename: 'cv.txt', content_base64: body, age, district: 'Kanpur Dehat', education: 'class12', interests: ['health', 'education'], slots: ['sat_morning', 'sun_morning'], guardian_consent: consent } })
  const toggleLang = async to => { await page.locator('.lang-button').click(); await page.waitForFunction(l => document.documentElement.lang === l, to) }

  // 1. reset; a synthetic adult with a profile and 4 host-confirmed hours
  await go('/')
  expect((await page.request.post(base + '/api/demo/reset', { headers: ORG })).ok(), 'demo reset')
  expect((await upload(ADULT, 19, null)).ok(), 'adult upload')
  const opps = await (await page.request.get(base + '/api/portal/opportunities')).json()
  const drive = opps.find(o => o.type === 'volunteer_drive')
  const conf = await page.request.post(base + '/api/portal/record/confirm', { headers: { 'X-Demo-Role': 'host' }, data: { youth_id: ADULT, opportunity_id: drive.id, hours: 4, role: 'Helper', skills: ['teamwork'] } })
  expect(conf.ok(), 'host confirms hours: ' + await conf.text())
  step('1 synthetic adult with a profile and verified hours')

  // 2. issue a passport on the profile page and open its verify link: valid
  await go('/profile')
  await page.getByRole('button', { name: 'Issue my passport' }).click()
  await page.getByTestId('passport-card').waitFor()
  const passportId = await page.getByTestId('passport-id').innerText()
  const verifyHref = await page.getByTestId('verify-link').getAttribute('href')
  expect(/\/passport\/SP-/.test(verifyHref), 'verify link is by id: ' + verifyHref)
  await go(new URL(verifyHref).pathname)
  await page.waitForFunction(() => document.querySelector('[data-testid=verify-result]')?.getAttribute('data-state') === 'valid', null, { timeout: 15000 })
  step('2 passport issued, verify page says valid: ' + passportId)

  // 3. download my data (English): a real .json file with the profile, record and passport
  await go('/profile')
  const dl = page.waitForEvent('download')
  await page.getByTestId('download-data').click()
  const file = await dl
  expect(/^sevasetu-my-data-e2e-erase-adult-\d{4}-\d{2}-\d{2}\.json$/.test(file.suggestedFilename()), 'file name: ' + file.suggestedFilename())
  const saved = path.join(out, file.suggestedFilename()); await file.saveAs(saved)
  const dump = JSON.parse(await readFile(saved, 'utf8'))
  expect(dump.youth_id === ADULT && dump.profile.age === 19, 'profile in the file')
  expect(dump.verified_record.hours === 4 && dump.verified_record.entries.length === 1, 'record in the file')
  expect(dump.passports.some(p => p.passport_id === passportId), 'passport in the file')
  expect(dump.evidence_ledger.items.length === 0 && /volunteer roster/.test(dump.evidence_ledger.note), 'ledger note in the file')
  await page.getByTestId('data-saved').waitFor()
  await shot('01-profile-data-en'); step('3 downloaded ' + file.suggestedFilename())

  // 4. Hindi labels
  await toggleLang('hi')
  const hiDl = await page.getByTestId('download-data').innerText(), hiDel = await page.getByTestId('delete-data').innerText()
  expect(hiDl === 'मेरा डेटा डाउनलोड करें' && hiDel === 'मेरा डेटा मिटाएँ', 'HI button labels: ' + hiDl + ' / ' + hiDel)
  await page.getByTestId('delete-data').click()
  expect(DEVANAGARI.test(await page.getByTestId('delete-confirm').innerText()), 'HI confirm text')
  await shot('02-delete-confirm-hi')
  await page.getByTestId('delete-cancel').click()
  await toggleLang('en'); step('4 Hindi labels and confirm text, cancel works')

  // 5. the organiser role cannot download or delete (buttons disabled, the server answers 403, nothing is lost)
  const asOrg = await page.request.post(base + '/api/portal/erase', { headers: ORG, data: { youth_id: ADULT, confirm: 'DELETE' } })
  expect(asOrg.status() === 403, 'organiser erase is 403, got ' + asOrg.status())
  expect((await page.request.get(`${base}/api/portal/export?youth_id=${ADULT}`, { headers: ORG })).status() === 403, 'organiser export is 403')
  await go('/profile')
  await page.locator('select[aria-label^="Demo role"]').selectOption('organiser')
  expect(await page.getByTestId('download-data').isDisabled() && await page.getByTestId('delete-data').isDisabled(), 'buttons disabled for the organiser role')
  await page.getByTestId('data-role-note').waitFor()
  await page.locator('select[aria-label^="Demo role"]').selectOption('volunteer')
  expect((await page.request.get(`${base}/api/portal/profile?youth_id=${ADULT}`)).ok(), 'profile still there')
  step('5 organiser is refused (403) and the buttons are disabled')

  // 6. delete with the typed confirmation
  await go('/profile')
  await page.getByTestId('delete-data').click()
  expect(await page.getByTestId('delete-confirm-button').isDisabled(), 'confirm button locked before typing')
  await page.getByTestId('delete-confirm-input').fill('DELET')
  expect(await page.getByTestId('delete-confirm-button').isDisabled(), 'still locked for DELET')
  const noWord = await page.request.post(base + '/api/portal/erase', { headers: VOL, data: { youth_id: ADULT, confirm: 'delete' } })
  expect(noWord.status() === 422, 'the server refuses a delete without the word: ' + noWord.status())
  await page.getByTestId('delete-confirm-input').fill('DELETE')
  await shot('03-delete-confirm-en')
  await page.getByTestId('delete-confirm-button').click()
  await page.getByTestId('data-erased').waitFor()
  const receipt = await page.getByTestId('data-erased').innerText()
  expect(/deleted/.test(receipt) && /passports revoked/.test(receipt), 'receipt: ' + receipt)
  expect((await page.request.get(`${base}/api/portal/profile?youth_id=${ADULT}`)).status() === 404, 'profile gone')
  expect((await page.request.get(`${base}/api/youth/applications?youth_id=${ADULT}`)).ok(), 'applications call ok')
  expect((await page.request.get(`${base}/api/portal/export?youth_id=${ADULT}`, { headers: VOL })).status() === 404, 'nothing left to export')
  const rec = await (await page.request.get(`${base}/api/portal/record?youth_id=${ADULT}`)).json()
  expect(rec.entries.length === 0 && rec.hours === 0, 'record gone')
  await shot('04-erased'); step('6 deleted with the typed word; profile and record gone')

  // 7. the passport shared earlier now shows as revoked, in English and Hindi, with no personal data
  await go(`/passport/${passportId}`)
  await page.waitForFunction(() => document.querySelector('[data-testid=verify-result]')?.getAttribute('data-state') === 'revoked', null, { timeout: 15000 })
  const revokedEn = await page.getByTestId('verify-result').innerText()
  expect(/Revoked/.test(revokedEn) && !/Valid/.test(revokedEn), 'EN revoked text: ' + revokedEn)
  expect(await page.locator('.pv-claims').count() === 0, 'no claims shown on a revoked passport')
  await shot('05-passport-revoked-en')
  await toggleLang('hi')
  expect((await page.getByTestId('verify-result').innerText()).includes('रद्द'), 'HI revoked text')
  await toggleLang('en')
  step('7 verify page shows the passport as revoked (not invalid, not valid)')

  // 8. under 18: the guardian downloads and deletes through the guardian page
  expect((await upload(MINOR, 17, true)).ok(), 'minor upload')
  const mand = { youth_id: MINOR, types: ['workshop', 'volunteer_drive'], keywords: [], districts: [], remote_ok: true, min_pay: 0, exclude_org_ids: [], max_per_day: 5, per_org_days: 7, min_match: 0, starts_at: '2026-12-08T00:00:00', expires_at: '2027-01-05T00:00:00', active: true, consent_text: 'I agree to this mandate.', consented_at: '2026-12-08T00:00:00' }
  expect((await page.request.put(base + '/api/agent/mandate', { data: mand })).ok(), 'mandate')
  expect((await page.request.post(base + '/api/agent/run', { data: { youth_id: MINOR, now: '2026-12-08T22:00:00' } })).ok(), 'agent run')
  await page.evaluate(id => localStorage.setItem('sewa-youth-id', id), MINOR)
  await go('/guardian')
  await page.getByTestId('data-rights').waitFor()
  const gdl = page.waitForEvent('download')
  await page.getByTestId('download-data').click()
  const gfile = await gdl; const gsaved = path.join(out, gfile.suggestedFilename()); await gfile.saveAs(gsaved)
  const gdump = JSON.parse(await readFile(gsaved, 'utf8'))
  expect(gdump.youth_id === MINOR && gdump.profile.age === 17 && gdump.consent.guardian_consent === true, 'guardian export holds the minor profile and consent')
  expect(gdump.agent.actions.length > 0, 'guardian export holds the agent history')
  expect((await page.request.get(`${base}/api/portal/guardian/${MINOR}/export`, { headers: ORG })).status() === 403, 'organiser cannot use the guardian export')
  expect((await page.request.post(`${base}/api/portal/guardian/${MINOR}/erase`, { headers: ORG, data: { confirm: 'DELETE' } })).status() === 403, 'organiser cannot use the guardian erase')
  await page.getByTestId('delete-data').click()
  await page.getByTestId('delete-confirm-input').fill('DELETE')
  await page.getByTestId('delete-confirm-button').click()
  await page.getByTestId('data-erased').waitFor()
  expect((await page.request.get(`${base}/api/portal/profile?youth_id=${MINOR}`)).status() === 404, 'minor profile gone')
  expect((await page.request.get(`${base}/api/portal/guardian/${MINOR}`)).status() === 404, 'guardian page has nothing left')
  const ghistory = await (await page.request.get(`${base}/api/agent/digest?youth_id=${MINOR}`)).json().catch(() => null)
  expect(!ghistory || !(ghistory.items ?? []).length, 'agent history gone')
  await shot('06-guardian-erased'); step('8 guardian downloaded and deleted an under-18; organiser refused')

  // 9. an 18+ profile has no guardian route
  expect((await upload('e2e-erase-grown', 19, null)).ok(), 'grown upload')
  const adultG = await page.request.post(`${base}/api/portal/guardian/e2e-erase-grown/erase`, { headers: VOL, data: { confirm: 'DELETE' } })
  expect(adultG.status() === 404 && (await adultG.text()).includes('not applicable'), 'guardian erase of an adult is 404 not applicable')
  step('9 guardian erase is not applicable to an 18+')

  // 10. the stage demo reset still works after deletes, and the same identity can start over
  expect((await page.request.post(base + '/api/demo/reset', { headers: ORG })).ok(), 'demo reset after deletes')
  expect((await page.request.get(`${base}/api/passport/${passportId}`)).status() === 404, 'after a reset the old revocation is gone: the id is simply unknown')
  expect((await upload(ADULT, 19, null)).ok(), 'upload again after reset')
  await page.evaluate(id => localStorage.setItem('sewa-youth-id', id), ADULT)
  await go('/profile')
  await page.getByTestId('label').waitFor()
  step('10 demo reset works after a delete; profile can be rebuilt')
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
