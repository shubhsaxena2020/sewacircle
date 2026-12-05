// Stage-path walker: the DEMO-SCRIPT beats against an already running stack (default the -Stage instance, BASE_URL=http://localhost:5173),
// click-paced, no video, no captions. Times each beat, checks the notice bar, and fails on a role banner, a 404 page or a raw
// "Failed to fetch". It CHANGES demo state (confirms hours, issues a passport, runs the agent): run POST /api/demo/reset afterwards,
// before the real demo. Run from frontend/:  node scripts/walk-stage.mjs   (rehearsal 2, docs/v8/REHEARSAL.md: 35.3 s, 0 problems)
import { chromium } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
const OUT = process.env.WALK_OUT ?? 'walk-out'; fs.mkdirSync(OUT, { recursive: true })
let idx = 0
const base = process.env.BASE_URL ?? 'http://localhost:5173'
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
const T = 25000, TAI = 150000
const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const problems = [], rows = []
page.on('pageerror', e => problems.push('pageerror: ' + e.message))
const wait = ms => page.waitForTimeout(ms)
const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }
const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: T }) }
const guard = async name => {
  if (await page.getByTestId('role-denied').count()) problems.push(`${name}: role banner shown: ${await page.getByTestId('role-denied').innerText()}`)
  if (await page.getByTestId('not-found').count()) problems.push(`${name}: 404 page`)
  if (/failed to fetch/i.test(await page.locator('body').innerText())) problems.push(`${name}: raw "Failed to fetch"`)
}
const step = async (name, fn) => {
  const s = performance.now(); let note = ''
  try { note = (await fn()) ?? '' } catch (e) { problems.push(`${name}: ${e.message.slice(0,120)}`); note = 'FAILED' }
  await guard(name)
  rows.push([name, ((performance.now() - s) / 1000).toFixed(1), note]); console.log(`${((performance.now() - s) / 1000).toFixed(1).padStart(6)} s  ${name}  ${note}`)
  try {
    const body = await page.locator('body').innerText(); const k = String(++idx).padStart(2, '0') + '-' + name.replace(/[^a-z0-9]+/gi, '_').slice(0, 30)
    fs.writeFileSync(path.join(OUT, k + '.txt'), body)
    const off = /AI is offline|AI offline|offline right now/i.test(body) ? 'OFFLINE-BOX' : ''
    const ban = (await page.locator('[role=alert], .banner, .err').allInnerTexts()).join(' | ').slice(0, 160)
    console.log('   META ' + JSON.stringify({ name, off, ban, notice: (await page.getByTestId('ai-mode').count()) ? (await page.getByTestId('ai-mode').innerText()).trim() : '' }))
    await page.screenshot({ path: path.join(OUT, k + '.png') })
  } catch (e) { console.log('   META-ERR ' + e.message.slice(0,120)) }
}
const t0 = performance.now()
await page.addInitScript(() => { if (!sessionStorage.getItem('w')) { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en'); sessionStorage.setItem('w', '1') } })
await step('0 notice bar', async () => { await go('/'); const m = page.getByTestId('ai-mode'); await m.waitFor({ timeout: T }); const t = (await m.innerText()).trim(); if (!/live when the model answers/i.test(t)) throw new Error('notice bar: ' + t); return t })
await step('1b Plan the crew', async () => { await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
await step('1c verdict', async () => { await page.locator('#verdict').scrollIntoViewIfNeeded(); return (await page.locator('#verdict').innerText()).split('\n').slice(0, 2).join(' / ') })
await step('1d gap + recruit request', async () => { await page.locator('#gap').scrollIntoViewIfNeeded(); await page.locator('#gap .recruit li').first().waitFor({ timeout: T }) })
await step('1e dropout', async () => { await page.locator('#dropout').scrollIntoViewIfNeeded(); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }) })
await step('1f console extract (Hindi sample)', async () => { await go('/console'); await page.getByRole('button', { name: 'Hindi sample' }).click(); await page.getByRole('button', { name: 'Extract roles' }).click(); await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: TAI }); return (await page.locator('.info-strip').innerText()).replace(/\s+/g, ' ').slice(0, 90) })
await step('1f2 Build crew', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }) })
await step('1g evidence: sample notes + draft', async () => {
  await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Evidence/ }).click()
  await page.getByRole('button', { name: 'Use sample notes' }).click()
  for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
  await page.getByRole('button', { name: 'Draft contribution cards' }).click(); await page.locator('.contribution-card').first().waitFor({ timeout: TAI })
  const lab = page.getByTestId('draft-ai-source'); return (await lab.count()) ? 'source=' + await lab.getAttribute('data-ai-source') : ''
})
await step('1h host confirms a card', async () => { await setRole('host'); await page.getByRole('button', { name: 'Confirm', exact: true }).first().click(); await page.locator('.contribution-card', { hasText: /confirmed/i }).first().waitFor({ timeout: T }); await setRole('organiser') })
await step('1i ledger verify', async () => { await page.getByRole('navigation', { name: 'Organiser console' }).getByRole('button', { name: /Ledger/ }).click(); await page.getByRole('button', { name: 'Verify hash chain' }).click(); await page.getByText('Chain verified').first().waitFor({ timeout: T }) })
await step('2a profile + resume', async () => {
  await go('/profile'); await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Sat morning' }).click()
  await page.getByTestId('resume-file').setInputFiles(fixture); await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor({ timeout: TAI })
})
await step('2b pathway: internship locked', async () => { await go('/pathway'); const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'true') throw new Error('not locked') })
await step('2c what-if', async () => { await page.getByTestId('whatif-panel').scrollIntoViewIfNeeded(); await page.getByTestId('whatif-chips').locator('button').first().click(); await page.getByTestId('whatif-headline').waitFor({ timeout: T }) })
await step('2d host confirms 14 h', async () => {
  await setRole('host'); await go('/profile')
  await page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select').selectOption({ index: 1 })
  await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
  await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
  await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
  await page.getByRole('button', { name: 'Confirm hours' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T })
})
await step('2e internship unlocked (organiser)', async () => { await setRole('organiser'); await go('/pathway'); const c = page.locator('.pw-card', { hasText: 'Community data internship' }).first(); await c.waitFor({ timeout: T }); if ((await c.getAttribute('data-locked')) !== 'false') throw new Error('did not unlock') })
await step('3a /trust held postings', async () => { await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T }); const b = await page.getByTestId('scam-check').allInnerTexts(); return `${b.length} badges: ${b.map(x => x.replace(/\s+/g, ' ').slice(0, 40)).join(' | ')}` })
let href = null
await step('4a issue passport', async () => { await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T }); href = await page.getByTestId('verify-link').getAttribute('href') })
await step('4b verify -> Valid', async () => { await page.goto(new URL(href, base).toString(), { waitUntil: 'load' }); await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }) })
await step('5a/5b mandate + Run overnight', async () => { await go('/agent'); await page.getByTestId('consent').check(); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T }); await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').first().waitFor({ timeout: TAI }) })
await step('5c tailored resume: truth gate', async () => { await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click(); await page.getByTestId('gate-badge').waitFor({ timeout: T }); return (await page.getByTestId('gate-badge').innerText()).trim() })
await browser.close()
console.log(`\nTOTAL ${((performance.now() - t0) / 1000).toFixed(1)} s machine-paced; ${problems.length} problem(s)`)
for (const p of problems) console.log('PROBLEM ' + p)
process.exit(problems.length ? 1 : 0)
