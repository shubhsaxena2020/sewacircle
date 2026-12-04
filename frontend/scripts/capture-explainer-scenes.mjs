import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const output = new URL('../../docs/screens/v4/video/', import.meta.url)
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  async function capture(name, selector) {
    const target = page.locator(selector).first()
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (!box) throw new Error(`Missing scene target: ${selector}`)
    const width = 620
    const height = 430
    const x = Math.max(0, Math.min(1440 - width, Math.round(box.x + box.width / 2 - width / 2)))
    const y = Math.max(0, Math.min(900 - height, Math.round(box.y + box.height / 2 - height / 2)))
    await page.screenshot({ path: new URL(`${name}.png`, output).pathname.slice(1), clip: { x, y, width, height } })
    console.log(`${name}: ${x},${y} ${width}x${height}`)
  }
  await page.goto('http://127.0.0.1:4173/console?mock=1')
  await page.locator('textarea').first().waitFor()
  await capture('brief', '.work-panel textarea')
  await page.getByRole('button', { name: 'Extract roles' }).click()
  await capture('roles', '.role-editor')
  await page.getByRole('button', { name: 'Build crew' }).click()
  await capture('crew', '.verdict-panel')
  await capture('decision', '.crew-role')
  await page.locator('.crew-person button').first().click()
  await capture('dropout', '.dropout-result')
  await page.locator('.console-nav-item').nth(3).click()
  await page.getByRole('textbox', { name: /Host notes/ }).fill('Volunteer C worked 5 hours. Volunteer F worked 8 hours.')
  await page.getByRole('button', { name: 'Draft contribution cards' }).click()
  await capture('evidence', '.contribution-card')
  await page.locator('.contribution-card').first().getByRole('button', { name: 'Confirm', exact: true }).click()
  await page.locator('.console-nav-item').nth(4).click()
  await capture('ledger', '.ledger-block')
} finally {
  await browser.close()
}
