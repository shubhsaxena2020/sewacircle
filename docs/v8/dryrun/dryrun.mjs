// Timed dry run of the stage demo path in ?mock=1 mode (frontend only, no backend, no model).
// Run from frontend/:  BASE_URL=http://localhost:5283 node ../docs/v8/dryrun/dryrun.mjs
// Every step is timed with performance.now(); a failing step is recorded and the run continues so one break does not hide the rest.
import path from 'node:path'
import { createRequire } from 'node:module'
// Resolve playwright from the frontend/ working directory (this script lives outside frontend/).
const { chromium } = createRequire(path.resolve('package.json'))('@playwright/test')
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.BASE_URL ?? 'http://localhost:5283'
const outDir = path.resolve(process.env.OUT_DIR ?? path.join('..', 'docs', 'v8', 'dryrun'))
const shots = path.join(outDir, 'shots')
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
await mkdir(shots, { recursive: true })

// GPU by default (same flags as scripts/verify-v4.mjs): software GL overheated the laptop. DRY_GPU=0 opts out.
const gpu = process.env.DRY_GPU !== '0'
const browser = await chromium.launch(gpu ? { headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] } : { headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'dry-youth') })
const problems = []
page.on('pageerror', e => problems.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
page.on('response', r => { if (r.status() >= 400 && !/\/@fs\/.*\.(woff2?|ttf)$/.test(r.url())) problems.push('HTTP ' + r.status() + ' ' + r.url()) })

const rows = []
let beat = ''
const step = async (name, fn, { workaroundNote } = {}) => {
  const t0 = performance.now()
  let ok = true, error = null
  try { await fn() } catch (e) { ok = false; error = String(e.message ?? e).split('\n')[0].slice(0, 300) }
  const ms = Math.round(performance.now() - t0)
  rows.push({ beat, step: name, ms, ok, error, workaround: workaroundNote ?? null })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${String(ms).padStart(6)} ms  [${beat}] ${name}${error ? '  -> ' + error : ''}`)
}
const shot = n => page.screenshot({ path: path.join(shots, n + '.png'), animations: 'disabled' }).catch(() => undefined)
const go = async p => { await page.goto(`${base}${p}${p.includes('?') ? '&' : '?'}mock=1`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: 15000 }) }
const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }
const T = 15000

// ---- Beat 1: V0 core leads (Story page)
beat = '1 V0 story'
await step('open / (Story)', async () => { await go('/'); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: T }) })
await step('click "Plan the crew" -> crew shown', async () => { await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
await step('verdict section visible (READY)', async () => { await page.locator('#verdict').scrollIntoViewIfNeeded(); await page.locator('#verdict').waitFor({ timeout: T }); await shot('b1-verdict') })
await step('gap section: NOT READY + recruit request (mock cannot show it)', async () => {
  await page.locator('#gap').scrollIntoViewIfNeeded(); await page.waitForTimeout(2500); await shot('b1-gap')
  if (await page.locator('#gap .recruit li').count() === 0) throw new Error('gap section stays empty in mock: the mock drive list has no task-05, so the Story page never loads the gap roster; real NOT READY + recruit request needs the backend')
}, { workaroundNote: 'mock limitation: mock task list has no task-05; show this beat on the real backend' })
await step('click drop a volunteer -> result', async () => { await page.locator('#dropout').scrollIntoViewIfNeeded(); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }); await shot('b1-dropout') })

// ---- Beat 1b: Console, roles, crew, evidence card, ledger verify
beat = '1b V0 console'
await step('open /console', async () => { await go('/console') })
await step('Hindi sample -> Extract roles -> draft shown', async () => {
  await page.getByRole('button', { name: 'Hindi sample' }).click()
  await page.getByRole('button', { name: 'Extract roles' }).click()
  await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: T }); await shot('b1b-roles')
})
await step('Build crew -> crew board', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }); await shot('b1b-crew') })
await step('Evidence tab -> Draft contribution cards', async () => {
  const nav = page.getByRole('navigation', { name: 'Organiser console' })
  await nav.getByRole('button', { name: /Evidence/ }).click()
  await page.getByLabel('Host notes').fill('The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5.')
  for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
  await page.getByRole('button', { name: 'Draft contribution cards' }).click(); await page.locator('.contribution-card').first().waitFor({ timeout: T }); await shot('b1b-evidence')
})
await step('host role: Confirm first card', async () => {
  await setRole('host')
  await page.getByRole('button', { name: 'Confirm', exact: true }).first().click()
  await page.locator('.contribution-card', { hasText: /confirmed/i }).first().waitFor({ timeout: T })
})
await step('Ledger tab -> Verify hash chain -> "Chain verified"', async () => {
  await setRole('organiser')
  const nav = page.getByRole('navigation', { name: 'Organiser console' })
  await nav.getByRole('button', { name: /Ledger/ }).click()
  await page.getByRole('button', { name: 'Verify hash chain' }).click()
  await page.getByText('Chain verified').first().waitFor({ timeout: T }); await shot('b1b-ledger')
})

// ---- Beat 2: pathway (profile, locked fellowship, host confirm, unlock)
beat = '2 pathway'
await step('open /profile, fill age and interests', async () => {
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Sat morning' }).click()
})
await step('upload resume -> facts', async () => {
  await page.getByTestId('resume-file').setInputFiles(fixture)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor({ timeout: T }); await shot('b2-facts')
})
await step('open /pathway: 6 types, locked fellowship', async () => {
  await go('/pathway'); await page.locator('.pw-card').first().waitFor({ timeout: T })
  await page.locator('.pw-card[data-type="fellowship"][data-locked="true"]').waitFor({ timeout: T }); await shot('b2-pathway')
})
await step('join a drive', async () => {
  const c = page.locator('.pw-card[data-type="volunteer_drive"]').first()
  await c.getByRole('button', { name: 'Join this drive' }).click(); await c.getByText('Submitted (demo)').waitFor({ timeout: T })
})
await step('what-if: click first skill chip -> result', async () => {
  await page.getByTestId('whatif-panel').scrollIntoViewIfNeeded()
  await page.getByTestId('whatif-chips').locator('button').first().click()
  await page.getByTestId('whatif-headline').waitFor({ timeout: T }); await shot('b2-whatif')
})
await step('host confirms 14 h (role switch + form)', async () => {
  await setRole('host'); await go('/profile')
  await page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select').selectOption('drive-1')
  await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
  await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
  await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
  await page.getByRole('button', { name: 'Confirm hours' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T })
})
await step('/pathway: fellowship unlocked', async () => {
  await setRole('organiser'); await go('/pathway')
  await page.locator('.pw-card[data-type="fellowship"][data-locked="false"]').waitFor({ timeout: T }); await shot('b2-unlocked')
})

// ---- Beat 3: scam shield (Trust page)
beat = '3 scam shield'
await step('open /trust: held scam-pattern postings', async () => { await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T }); await shot('b3-trust') })
await step('"rules + AI check" badge visible (expected NOT in mock)', async () => {
  const n = await page.getByTestId('scam-check').count()
  if (n === 0) throw new Error('no scam-check badge in mock mode (the AI layer needs a live model)')
  await page.getByTestId('scam-check').first().waitFor({ timeout: 2000 })
}, { workaroundNote: 'cannot be shown in mock; needs live model (see DEMO-SCRIPT)' })

// ---- Beat 4: Seva Passport QR
beat = '4 passport'
let href = null
await step('/profile: Issue my passport -> QR', async () => {
  await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T })
  const ok = await page.getByTestId('passport-qr').evaluate(img => img.complete && img.naturalWidth > 0); if (!ok) throw new Error('QR did not render')
  href = await page.getByTestId('verify-link').getAttribute('href'); await page.getByTestId('passport-card').scrollIntoViewIfNeeded(); await shot('b4-passport')
})
await step('open verify link -> Valid', async () => {
  const u = new URL(href, base); u.searchParams.set('mock', '1')
  await page.goto(u.toString(), { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }); await shot('b4-verify')
})

// ---- Beat 5: agent overnight digest, truth gate
beat = '5 agent + truth gate'
await step('open /agent, tick consent, save mandate', async () => {
  await go('/agent'); await page.getByTestId('consent').check(); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T })
})
await step('Research my field (offline provider)', async () => { await page.getByRole('button', { name: 'Research my field' }).click(); await page.getByTestId('provider').waitFor({ timeout: T }) })
await step('Run overnight -> digest', async () => { await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').waitFor({ timeout: T }); await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await shot('b5-digest') })
await step('held (fabricated) resume: red line + HELD badge', async () => {
  await page.locator('.dg-held_by_truth_gate').getByRole('button', { name: 'View tailored resume' }).click()
  await page.locator('.ag-lines li.line-bad').waitFor({ timeout: T }); await page.getByTestId('tailored-viewer').scrollIntoViewIfNeeded(); await shot('b5-held')
})
await step('applied resume: PASS + fact chip hover', async () => {
  await page.getByTestId('tailored-viewer').getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click()
  await page.getByTestId('gate-badge').waitFor({ timeout: T }); await page.locator('.fact-chip').first().hover()
})
await step('withdraw one application', async () => {
  await page.getByTestId('tailored-viewer').getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'Withdraw' }).click(); await page.locator('.dg-withdrawn').waitFor({ timeout: T })
})

await browser.close()
const slow = rows.filter(r => r.ms > 3000), failed = rows.filter(r => !r.ok)
const result = { base, gpu, mode: 'mock (?mock=1, frontend only)', viewport: '1440x900 headless chromium', total_ms: rows.reduce((a, r) => a + r.ms, 0), steps: rows, over_3s: slow.map(r => ({ step: r.step, ms: r.ms })), failed: failed.map(r => ({ step: r.step, error: r.error })), page_problems: problems }
await writeFile(path.join(outDir, 'timings.json'), JSON.stringify(result, null, 2))
console.log(`\n${rows.length} steps, ${slow.length} over 3 s, ${failed.length} failed, ${problems.length} page problems, total ${result.total_ms} ms`)
