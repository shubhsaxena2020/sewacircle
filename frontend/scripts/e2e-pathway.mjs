// E2E of the SevaSetu Pathway journey in ?mock=1 mode (no backend).
// Run:  npx vite --port 5183 --strictPort   then   BASE_URL=http://localhost:5183 node scripts/e2e-pathway.mjs
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const base = process.env.BASE_URL ?? 'http://localhost:5183'
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'pathway'))
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'e2e-youth') })
const problems = []
page.on('pageerror', e => problems.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
// Failed loads are checked here instead. Font files can answer 403 when node_modules is a junction outside vite's fs.allow; that is an environment artefact, not an app error.
page.on('response', r => { if (r.status() >= 400 && !/\/@fs\/.*\.(woff2?|ttf)$/.test(r.url())) problems.push('HTTP ' + r.status() + ' ' + r.url()) })
const log = []
const step = (name) => { log.push(name); console.log('ok  ' + name) }
const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
const go = async p => { await page.goto(`${base}${p}${p.includes('?') ? '&' : '?'}mock=1`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }

try {
  // 1. profile: upload the synthetic resume, see facts, click one to highlight its source line
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Sat morning' }).click()
  await page.getByTestId('resume-file').setInputFiles(fixture)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor()
  const nFacts = await page.getByTestId('facts').locator('li').count()
  expect(nFacts >= 6, `expected several facts, got ${nFacts}`)
  await page.getByTestId('facts').getByRole('button', { name: /Library Book Tracker/ }).click()
  const marked = await page.locator('.pf-lines mark').allInnerTexts()
  expect(marked.length >= 2 && marked.some(t => t.includes('Library Book Tracker')), 'clicked fact must highlight its source lines: ' + JSON.stringify(marked))
  expect((await page.locator('.pf-source').innerText()).includes('[email]'), 'resume lines must be redacted')
  await shot('p1-profile'); step(`profile: ${nFacts} facts, ${marked.length} source lines highlighted`)

  // 2. pathway: six types, a locked fellowship with its reason
  await go('/pathway')
  await page.locator('.pw-card').first().waitFor()
  const typeChips = await page.locator('.pw-filters button.pick[data-type]').count()
  expect(typeChips === 6, `expected 6 type chips, got ${typeChips}`)
  for (const ty of ['volunteer_drive', 'workshop', 'program', 'internship', 'fellowship', 'job']) expect(await page.locator(`.pw-card[data-type="${ty}"]`).count() > 0, `no card of type ${ty}`)
  const locked = page.locator('.pw-card[data-type="fellowship"][data-locked="true"]')
  expect(await locked.count() === 1, 'fellowship must be locked before hours')
  expect((await locked.innerText()).includes('Needs 12 verified hours, you have 0'), 'locked reason text')
  expect((await page.locator('.pw-card').first().innerText()).includes('%'), 'first card shows a percent')
  expect(await page.locator('.pw-sample').first().innerText().then(t => t.startsWith('Sample · modelled on')), 'sample label')
  await shot('p2-pathway')
  await locked.getByRole('button', { name: 'How to unlock' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.pw-card').length > 0 && [...document.querySelectorAll('.pw-card')].every(c => ['volunteer_drive', 'workshop'].includes(c.dataset.type)))
  step('pathway: 6 types, locked fellowship, unlock link filters to drives and workshops')
  await page.getByRole('button', { name: 'All types' }).click()
  await page.locator('.pw-card[data-type="job"]').first().waitFor()
  await page.locator('.pw-card[data-type="volunteer_drive"]').first().getByRole('button', { name: 'Join this drive' }).click()
  await page.locator('.pw-card[data-type="volunteer_drive"]').first().getByText('Submitted (demo)').waitFor()

  // 3. a host confirms hours (role switch) and the fellowship unlocks
  await setRole('host')
  await go('/profile')
  await page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select').selectOption('drive-1')
  await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
  await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
  await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
  await page.getByRole('button', { name: 'Confirm hours' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14')
  expect((await page.getByTestId('record-entries').innerText()).includes('confirmed by host'), 'record entry says confirmed by host')
  await setRole('organiser')
  await go('/pathway')
  await page.locator('.pw-card[data-type="fellowship"]').waitFor()
  expect(await page.locator('.pw-card[data-type="fellowship"][data-locked="false"]').count() === 1, 'fellowship must unlock after 14 verified hours')
  expect((await page.getByTestId('verified-hours').innerText()) === '14', 'pathway shows 14 verified hours')
  await page.locator('.pw-card[data-type="fellowship"]').scrollIntoViewIfNeeded()
  await shot('p3-unlocked'); step('host confirmed 14 h; fellowship unlocked')

  // 4. issue the passport and see the QR
  await go('/profile')
  await page.getByRole('button', { name: 'Issue my passport' }).click()
  await page.getByTestId('passport-qr').waitFor()
  const qrOk = await page.getByTestId('passport-qr').evaluate(img => img.complete && img.naturalWidth > 0)
  expect(qrOk, 'QR image must have rendered')
  const href = await page.getByTestId('verify-link').getAttribute('href')
  expect(href.includes('/passport/SP-') && href.includes('#'), 'verify link shape: ' + href)
  await page.getByTestId('passport-card').scrollIntoViewIfNeeded()
  await shot('p4-passport'); step('passport issued with QR')

  // 5. verify page: valid
  const u = new URL(href); u.searchParams.set('mock', '1')
  await page.goto(u.toString(), { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Valid · signed by SevaSetu (demo key)' }).waitFor()
  expect(!(await page.locator('main').innerText()).includes('Meera'), 'verify page must not show a name')
  await shot('p5-verify'); step('verify page: Valid')

  // 6. tamper with the hash: not valid
  const obj = JSON.parse(Buffer.from(u.hash.slice(1), 'base64url').toString('utf8'))
  obj.claims.hours = 99
  const t2 = new URL(u.toString()); t2.hash = Buffer.from(JSON.stringify(obj)).toString('base64url')
  await page.goto(t2.toString(), { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Not valid' }).waitFor()
  step('tampered passport: Not valid')

  // 7. agent: mandate, research, overnight run, digest
  await go('/agent')
  await page.locator('label.field', { hasText: 'Mandate lasts' }).locator('input').fill('99')
  expect(await page.getByTestId('expiry-days').inputValue() === '30', 'expiry must clamp to 30 days')
  await page.locator('label.pick', { hasText: 'Nagar Survey Co' }).click()
  await page.getByTestId('consent').check()
  await page.getByRole('button', { name: 'Save mandate' }).click()
  await page.getByText('Mandate saved').waitFor()
  expect(await page.getByTestId('perm-table').locator('tbody tr').count() === 6, 'permission table has 6 rows')
  await page.getByRole('button', { name: 'Research my field' }).click()
  await page.getByTestId('provider').waitFor()
  expect(/offline|cache|live/i.test(await page.getByTestId('provider').innerText()), 'provider badge')
  expect(await page.getByTestId('sim-time').innerText().then(s => /Simulated night of 8 Dec 2026/.test(s) && s.includes('9 Dec 2026, 06:00 IST')), 'simulated clock starts at the next 06:00')
  await page.getByRole('button', { name: 'Run overnight' }).click()
  await page.locator('.dg-applied').waitFor()
  expect(await page.getByTestId('sim-time').innerText().then(s => /Simulated night of 9 Dec 2026/.test(s) && s.includes('10 Dec 2026, 06:00 IST')), 'clock stepped a day')
  for (const k of ['applied', 'held_by_truth_gate', 'queued_for_approval', 'skipped', 'enrolled']) expect(await page.locator(`.dg-${k}`).count() === 1, `digest group ${k} missing`)
  expect((await page.locator('.dg-skipped').innerText()).includes('excluded list'), 'excluded org is skipped with a reason')
  await page.locator('.ag-digest').scrollIntoViewIfNeeded()
  await shot('p6-agent-digest'); step('agent: mandate, research, overnight run, digest with applied, held and queued')

  // 8. tailored resume: a fact chip, then a red held line
  await page.locator('.dg-applied li', { hasText: 'Python and data' }).getByRole('button', { name: 'View tailored resume' }).click()
  await page.getByTestId('tailored-viewer').waitFor()
  expect((await page.getByTestId('gate-badge').innerText()).includes('PASS'), 'applied resume passes the gate')
  await page.locator('.fact-chip').first().hover()
  expect((await page.getByTestId('fact-detail').innerText()).length > 12 && !(await page.getByTestId('fact-detail').innerText()).startsWith('Hover'), 'hovering a chip shows the fact text')
  expect(await page.locator('.ats-track').count() === 1, 'ATS bar')
  await page.getByTestId('tailored-viewer').getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-held_by_truth_gate').getByRole('button', { name: 'View tailored resume' }).click()
  await page.locator('.ag-lines li.line-bad').waitFor()
  expect((await page.getByTestId('gate-badge').innerText()).includes('HELD'), 'held resume badge')
  expect((await page.locator('.line-problems').first().innerText()).includes('not in the cited facts'), 'problems listed')
  await page.getByTestId('tailored-viewer').scrollIntoViewIfNeeded()
  await shot('p7-tailored'); step('tailored resume: fact chip and red held line')

  // 9. withdraw one, approve one
  await page.getByTestId('tailored-viewer').getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'Withdraw' }).click()
  await page.locator('.dg-withdrawn').waitFor()
  await page.locator('.dg-queued_for_approval').getByRole('button', { name: 'Approve (one tap)' }).click()
  await page.locator('.dg-queued_for_approval').waitFor({ state: 'detached' })
  step('withdrew one action, approved one queued action')

  // 10. organiser posts an opportunity
  await go('/post')
  await page.getByTestId('post-type').selectOption('fellowship')
  await page.locator('label.field', { hasText: 'Title' }).first().locator('input').fill('Sample: Rural youth fellowship')
  await page.locator('label.field', { hasText: 'Organisation name' }).locator('input').fill('Gomti Civic Trust (sample)')
  await page.locator('label.field', { hasText: 'Minimum verified volunteer hours' }).locator('input').fill('12')
  await page.getByRole('button', { name: 'Post it' }).click()
  await page.getByTestId('posted').waitFor()
  await shot('p8-post'); step('organiser posted an opportunity')
  await setRole('volunteer'); await go('/post')
  await page.getByTestId('post-blocked').waitFor(); step('non-organiser sees the post page blocked')
} catch (e) {
  problems.push(String(e.stack ?? e))
  await page.screenshot({ path: path.join(out, 'e2e-failure.png') }).catch(() => undefined)
}
await browser.close()
if (problems.length) { console.error('\nE2E FAILED\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} journey steps, no page errors. Screenshots: ${out}`)
