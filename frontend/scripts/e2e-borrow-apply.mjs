// E2E for the apply loop (B1 applicant breakdown, B2 youth timeline, B4 over-commit guard).
// Usage (API on :8031 with SEWA_LLM_MODE=replay, vite on :5181 proxying to it):
//   BASE_URL=http://localhost:5181 node scripts/e2e-borrow-apply.mjs      (use localhost, vite binds [::1])
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const base = process.env.BASE_URL ?? 'http://localhost:5173'
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'borrow'))
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const pageErrors = []
const serverErrors = []
page.on('pageerror', e => pageErrors.push(e.message))
page.on('response', r => { if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url()}`) })
const steps = []
const check = (name, ok, detail = '') => { steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) throw new Error(`Assertion failed: ${name} ${detail}`) }
const shot = name => page.screenshot({ path: path.join(out, name), animations: 'disabled' })
const selectRole = async role => { await page.getByLabel('Demo role (simulation, not authentication)').selectOption(role); await page.waitForTimeout(600) }

let failed = false
try {
  // 1. reset (organiser may reset); the youth part then runs as the "volunteer" role to show /youth/apply is open to any role
  await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'volunteer') })
  const reset = await page.request.post(`${base}/api/demo/reset`, { headers: { 'X-Demo-Role': 'organiser' } })
  check('1. demo reset', reset.ok(), `HTTP ${reset.status()}`)

  // 2. youth: sample profile, find, apply to the top project, timeline at Applied
  await page.goto(`${base}/youth`, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Fill a sample profile' }).click()
  await page.getByRole('button', { name: 'Show my top projects' }).click()
  await page.locator('.match-card').first().waitFor({ timeout: 30000 })
  const cards = page.locator('.match-card')
  const titles = await cards.locator('h3').allTextContents()
  check('2a. matches shown', titles.length >= 2, titles.join(' | '))
  const top = cards.first()
  const topTitle = (await top.locator('h3').innerText()).trim()
  await top.getByRole('button', { name: 'Apply', exact: true }).click()
  const appItem = page.locator('.app-item').first()
  await appItem.waitFor({ timeout: 15000 })
  check('2b. my applications lists the drive', (await appItem.locator('h3').innerText()).trim() === topTitle, topTitle)
  check('2c. timeline step Applied is done', await appItem.locator('[data-step="applied"][data-state="done"]').count() === 1)
  check('2d. next step is current (Seen by organiser)', await appItem.locator('[data-step="seen"][data-state="current"]').count() === 1)
  check('2e. apply button shows Applied', (await top.locator('.btn').last().innerText()).startsWith('Applied'))

  // 3. second project in the SAME slot: B4 conflict message
  const topSlot = (await top.locator('.match-title p').innerText()).split('·')[1].trim()
  let clash = null
  for (let i = 1; i < titles.length; i++) { const p = (await cards.nth(i).locator('.match-title p').innerText()).split('·')[1].trim(); if (p === topSlot) { clash = cards.nth(i); break } }
  check('3a. a second project shares the top project slot', clash !== null, topSlot)
  await clash.getByRole('button', { name: 'Apply', exact: true }).click()
  const callout = clash.locator('.apply-callout[data-code="slot_conflict"]')
  await callout.waitFor({ timeout: 15000 })
  const msg = await callout.innerText()
  check('3b. conflict callout names the other drive and the slot', msg.includes(topTitle) && /morning|afternoon|evening/.test(msg), msg.replace(/\s+/g, ' '))
  await clash.scrollIntoViewIfNeeded()
  await shot('b4-conflict.png')

  // 4. switch to organiser via the header select; 5. /applicants
  await selectRole('organiser')
  await page.getByRole('link', { name: 'Applicants' }).click()
  await page.locator('.drive-pick select').waitFor()
  const topTaskId = (await page.request.get(`${base}/api/youth/applications?youth_id=${await page.evaluate(() => localStorage.getItem('sewa-youth-id'))}`)).json().then(a => a[0].task_id)
  await page.locator('.drive-pick select').selectOption(await topTaskId)
  const applicant = page.locator('.applicant').first()
  await applicant.waitFor({ timeout: 15000 })
  check('5a. applicant shown by pseudonym', /^Youth [0-9A-F]{4}$/.test((await applicant.locator('h3').innerText()).trim()))
  check('5b. breakdown: 4-part bar, numbers, reasons, best role', await applicant.locator('.match-bar .seg').count() === 4 && await applicant.locator('.match-parts li').count() === 4 && await applicant.locator('.match-reasons li').count() >= 2 && await applicant.locator('.match-role').count() === 1)
  check('5c. pseudonymous / synthetic note', /Pseudonymous, synthetic/.test(await page.getByTestId('pseudonymous-note').innerText()))
  check('5d. organiser read marked it seen', (await applicant.locator('.app-pill').innerText()).trim().toLowerCase() === 'seen')
  await page.locator('.page-shell').first().scrollIntoViewIfNeeded()
  await shot('b1-applicants.png')
  await applicant.getByRole('button', { name: 'In crew', exact: true }).click()
  await page.locator('.applicant .app-pill', { hasText: 'In crew' }).waitFor({ timeout: 15000 })
  check('5e. decided In crew', true)

  // 6. back on /youth: timeline shows In crew; youth confirms
  await page.getByRole('link', { name: 'Find projects' }).click()
  await page.locator('.app-item [data-step="decision"][data-state="done"]').first().waitFor({ timeout: 15000 })
  const decision = (await page.locator('.app-item [data-step="decision"]').first().innerText())
  check('6a. timeline shows In crew', /In crew/.test(decision), decision.replace(/\s+/g, ' '))
  await page.getByRole('button', { name: 'Confirm I will come' }).click()
  await page.locator('.app-item [data-step="confirmed"][data-state="done"]').first().waitFor({ timeout: 15000 })
  check('6b. timeline shows Confirmed', true)
  await page.locator('#my-apps').scrollIntoViewIfNeeded()
  await shot('b2-timeline.png')

  // extra: host marks attended and confirms the contribution; the youth sees Host-confirmed
  await selectRole('host')
  await page.getByRole('link', { name: 'Applicants' }).click()
  await page.locator('.drive-pick select').selectOption(await topTaskId)
  await page.getByRole('button', { name: 'Mark attended' }).click()
  await page.getByRole('button', { name: 'Confirm contribution' }).click()
  await page.locator('.applicant .app-pill', { hasText: 'Host-confirmed' }).waitFor({ timeout: 15000 })
  await page.getByRole('link', { name: 'Find projects' }).click()
  await page.locator('.app-item [data-step="host_confirmed"][data-state="done"]').first().waitFor({ timeout: 15000 })
  check('7. host attended + confirmed, youth timeline complete', true)

  check('no page errors', pageErrors.length === 0, pageErrors.join(' | '))
  check('no 5xx responses', serverErrors.length === 0, serverErrors.join(' | '))
} catch (e) {
  failed = true
  console.error('E2E FAILED:', e.message)
  if (pageErrors.length) console.error('page errors:', pageErrors.join(' | '))
  await page.screenshot({ path: path.join(out, 'e2e-failure.png') }).catch(() => undefined)
} finally {
  await browser.close()
}
console.log(`${steps.filter(s => s.ok).length} checks passed${failed ? ', FAILED' : ''}`)
process.exit(failed ? 1 : 0)
