// E2E for borrows B3 (trust strip, verified badge, report-and-hold) and B5 (profile strength meter).
// Run against a live API + vite: BASE_URL=http://localhost:5182 node scripts/e2e-borrow-trust.mjs
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const base = process.env.BASE_URL ?? 'http://localhost:5173'
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'borrow'))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
const page = await context.newPage()
await page.addInitScript(() => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-lang', 'en') })
const pageErrors = []
page.on('pageerror', e => pageErrors.push(e.message))
const steps = []
const ok = (name, detail = '') => { steps.push({ name, detail }); console.log('PASS', name, detail) }
const check = (cond, msg) => { if (!cond) throw new Error(msg) }
const shot = name => page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' })
const meterScore = async () => Number((await page.locator('[data-testid=strength-meter] .match-ring span').innerText()).replace(/\D/g, ''))
const card = title => page.locator('.match-card', { has: page.getByRole('heading', { name: title }) })
const find = async () => { await page.getByRole('button', { name: 'Show my top projects' }).click(); await page.locator('.match-card').first().waitFor({ timeout: 15000 }) }
const TITLE = 'Water and hygiene camp'

try {
  // 1. reset
  const reset = await page.request.post(`${base}/api/demo/reset`, { headers: { 'X-Demo-Role': 'organiser' } })
  check(reset.ok(), `reset failed: HTTP ${reset.status()}`)
  ok('reset', `HTTP ${reset.status()}`)

  // 2. youth page, trust strip, sample profile, strength meter and a clickable suggestion
  await page.goto(`${base}/youth`, { waitUntil: 'load' })
  await page.locator('.trust-strip').waitFor()
  check((await page.locator('.trust-strip').innerText()).includes('SevaSetu never asks for money to join a drive. If anyone does, report the drive.'), 'trust strip wording')
  await shot('b3-trust-strip')
  ok('trust strip visible')
  await page.getByRole('button', { name: 'Fill a sample profile' }).click()
  await page.locator('[data-testid=strength-meter]').waitFor({ timeout: 10000 })
  await page.waitForFunction(() => document.querySelector('[data-testid=strength-meter] .match-ring span')?.textContent?.startsWith('100'), null, { timeout: 10000 })
  // make the profile thinner so there is something honest to suggest: keep only Saturday morning
  await page.getByRole('button', { name: 'Sun morning', exact: true }).click()
  await page.getByRole('button', { name: 'Sat afternoon', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=strength-meter] .match-ring span')?.textContent?.startsWith('87'), null, { timeout: 10000 })
  const before = await meterScore()
  await find()
  const matchesBefore = await page.locator('.match-card').count()
  const percentsBefore = await page.locator('.match-list .match-ring').allInnerTexts()
  const suggestion = page.locator('[data-testid=strength-meter] button.suggest', { hasText: 'Sunday morning' })
  await suggestion.waitFor({ timeout: 10000 })
  const tipText = await suggestion.innerText()
  check(/unlock \d+ more project/.test(tipText), `suggestion text: ${tipText}`)
  await shot('b5-meter')
  await suggestion.click()
  await page.waitForFunction(b => Number(document.querySelector('[data-testid=strength-meter] .match-ring span')?.textContent?.replace(/\D/g, '')) > b, before, { timeout: 10000 })
  const after = await meterScore()
  check((await page.getByRole('button', { name: 'Sun morning', exact: true }).getAttribute('aria-pressed')) === 'true', 'suggestion did not select the slot chip')
  await find()
  const percentsAfter = await page.locator('.match-list .match-ring').allInnerTexts()
  check(after > before && JSON.stringify(percentsAfter) !== JSON.stringify(percentsBefore), 'score or matches did not change after the tip')
  ok('strength meter + suggestion', `score ${before} -> ${after}; matches ${percentsBefore.join(',').replace(/\n/g, '')} -> ${percentsAfter.join(',').replace(/\n/g, '')}`)

  // Hindi strip and tip text
  await page.getByRole('button', { name: 'हिन्दी' }).click()
  check((await page.locator('.trust-strip').innerText()).includes('कभी पैसे नहीं माँगता'), 'Hindi trust strip')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.locator('.trust-strip', { hasText: 'never asks for money' }).waitFor()
  ok('Hindi trust strip and back')

  // 3. verified badges
  await find()
  const verified = await page.locator('.verified-badge.verified').allInnerTexts()
  check(verified.length >= 1 && verified.every(t => t.includes('Verified by District Youth Office (demo)')), `verified badge: ${verified}`)
  const unverified = await page.locator('.verified-badge.unverified').allInnerTexts()
  check(unverified.length === 1 && unverified[0].includes('Not verified yet'), `expected one Not verified yet badge, got ${unverified.length}`)
  ok('badges', `${verified.length} verified, ${unverified.length} not verified yet`)

  // 4. report a drive as a non-organiser role; nobody but the organiser sees the Reports link
  await page.getByLabel('Demo role (simulation, not authentication)').selectOption('volunteer')
  await page.waitForFunction(() => !document.querySelector('nav a[href="/trust"]'))
  const c = card(TITLE)
  await c.getByRole('button', { name: 'Report', exact: true }).click()
  await c.getByRole('radio', { name: 'Asks for money' }).check()
  await c.locator('textarea').fill('They asked for 200 rupees at the gate')
  await c.getByRole('button', { name: 'Send report' }).click()
  await c.getByText('Reported. This drive is on hold while it is reviewed.').waitFor({ timeout: 10000 })
  await c.scrollIntoViewIfNeeded()
  await shot('b3-reported')
  ok('reported', TITLE)

  // 5. find again: the drive is under "Not open to you" with the hold reason
  await find()
  check(await card(TITLE).count() === 0, 'held drive still ranked')
  const excluded = await page.locator('.excluded').innerText()
  check(excluded.includes(TITLE) && excluded.includes('On hold: under review after a report'), `excluded block: ${excluded}`)
  ok('held drive excluded with reason')

  // 6. organiser opens /trust and releases it
  await page.getByLabel('Demo role (simulation, not authentication)').selectOption('organiser')
  await page.locator('nav a[href="/trust"]').waitFor({ timeout: 10000 })
  await page.locator('nav a[href="/trust"]').click()
  await page.getByRole('heading', { name: 'Held drives', exact: true }).waitFor()
  await page.locator('.trust-item', { hasText: TITLE }).waitFor({ timeout: 10000 })
  check((await page.locator('.trust-page').innerText()).includes('They asked for 200 rupees at the gate'), 'report note missing on /trust')
  // scope to the held-drives section: the scam-shield section has its own release boxes with the same labels
  const heldDrives = page.locator('section', { has: page.getByRole('heading', { name: 'Held drives', exact: true }) })
  const resolution = heldDrives.getByRole('textbox', { name: 'Resolution note (required)' })
  await resolution.fill('Called the district office; the drive is genuine and free.')
  await shot('b3-reports-page')
  await heldDrives.getByRole('button', { name: 'Release', exact: true }).click()
  await page.getByText('No drive is on hold.').waitFor({ timeout: 10000 })
  ok('released on /trust')

  // 7. find again: the drive is back
  await page.goto(`${base}/youth`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Fill a sample profile' }).click()
  await find()
  await card(TITLE).waitFor({ timeout: 10000 })
  ok('drive is back after release')

  check(pageErrors.length === 0, `page errors: ${pageErrors.join(' | ')}`)
  console.log(JSON.stringify({ ok: true, steps: steps.map(s => s.name), pageErrors }, null, 2))
} catch (e) {
  console.error('FAIL', e.message)
  await page.screenshot({ path: path.join(out, 'e2e-failure.png') }).catch(() => {})
  process.exitCode = 1
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
}
