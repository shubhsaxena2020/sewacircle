// axe-core accessibility audit of the SevaSetu pages, English and Hindi, desktop 1366x768 and phone 390x844.
// No backend and no model calls: every page runs on ?mock=1 (built-in demo data), so only vite is started.
// Run from frontend/:  node scripts/a11y-audit.mjs --label before     (writes ../docs/v8/a11y/<label>.json and <label>-summary.json)
// Env: WEB_PORT (default 5210), API_PORT (8050, only the vite proxy target; nothing listens there in mock mode).
// Take the shared lock directory (C:\Users\shubh\Projects\_sewa_e2e.lock) before running; this script does not.
import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { spawn, execSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const label = process.argv.includes('--label') ? process.argv[process.argv.indexOf('--label') + 1] : 'run'
const WEB_PORT = process.env.WEB_PORT ?? '5210'
const API_PORT = process.env.API_PORT ?? '8050'
const RESERVED = ['8010', '5173', '8030', '5190', '8040', '5195']
if (RESERVED.includes(WEB_PORT) || RESERVED.includes(API_PORT)) { console.error('refusing a reserved port'); process.exit(2) }
const outDir = path.resolve('..', 'docs', 'v8', 'a11y')
await mkdir(outDir, { recursive: true })
const base = `http://localhost:${WEB_PORT}`

const PAGES = [
  ['story', '/'], ['console', '/console'], ['pathway', '/pathway'], ['profile', '/profile'], ['trust', '/trust'], ['agent', '/agent'],
  ['post', '/post'], ['passport', null], ['schemes', '/schemes'], ['youth', '/youth'], ['applicants', '/applicants'], ['volunteer', '/volunteer'],
  ['districts', '/districts'], ['method', '/method'], ['guardian', '/guardian'], ['notfound', '/no-such-page'],
]
const VIEWPORTS = { desktop: { width: 1366, height: 768 }, phone: { width: 390, height: 844 } }
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* gone */ } } }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const waitUp = async (url, ms = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) } throw new Error('vite did not come up') }

const results = [], summary = {}
let browser
try {
  const fd = openSync(path.join(os.tmpdir(), 'sewa-a11y-vite.log'), 'w')
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT }, windowsHide: true, stdio: ['ignore', fd, fd] })
  pids.push(child.pid)
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
  await waitUp(base + '/?mock=1')
  browser = await chromium.launch()
  for (const lang of ['en', 'hi']) for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport, locale: lang === 'hi' ? 'hi-IN' : 'en-IN' })
    await ctx.addInitScript(l => { try { localStorage.setItem('sewa-lang', l); localStorage.setItem('sewa-role', 'organiser') } catch { /* no storage */ } }, lang)
    const page = await ctx.newPage()
    // A real signed passport from the mock backend, as a self-contained verify link (same as what the app issues in mock mode).
    let passportPath = '/passport/SP-0000'
    try {
      await page.goto(base + '/?mock=1', { waitUntil: 'domcontentloaded' })
      passportPath = await page.evaluate(async () => {
        const { mockPortalHandler: h } = await import('/src/mockPortal.ts')
        const { passportUrl } = await import('/src/pathwayLogic.ts')
        const content_base64 = btoa('Asha Verma\nSkills: teaching, teamwork\nTaught maths on Saturdays.')
        await h('POST', '/portal/profile/resume', { youth_id: 'a11y-1', filename: 'cv.txt', content_base64, age: 21 }, 'viewer')
        const p = await h('POST', '/agent/passport/issue', { youth_id: 'a11y-1' }, 'viewer')
        const u = passportUrl(location.origin, p.passport_id, JSON.stringify(p))
        return u.slice(location.origin.length)
      })
    } catch (e) { console.log('passport link build failed, auditing the unverifiable state:', e.message) }
    for (const [name, route] of PAGES) {
      const p = name === 'passport' ? passportPath : route
      const full = p.includes('#') ? base + p.replace('#', '?mock=1#') : base + p + '?mock=1'
      await page.goto(full, { waitUntil: 'domcontentloaded' })
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(2500)
      const docLang = await page.evaluate(() => document.documentElement.lang)
      const r = await new AxeBuilder({ page }).withTags(TAGS).analyze()
      const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 }
      const violations = r.violations.map(v => { counts[v.impact] += v.nodes.length; return { id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, samples: v.nodes.slice(0, 4).map(n => ({ target: n.target.join(' '), html: n.html.slice(0, 200), why: (n.any[0] ?? n.all[0] ?? n.none[0])?.message?.slice(0, 200) })) } })
      const key = `${name}|${lang}|${vpName}`
      summary[key] = { ...counts, rules: r.violations.length, docLang }
      results.push({ page: name, lang, viewport: vpName, url: full.replace(/#.*/, '#<passport>'), docLang, counts, violations })
      console.log(key.padEnd(24), JSON.stringify(summary[key]))
    }
    await ctx.close()
  }
  await writeFile(path.join(outDir, `${label}.json`), JSON.stringify(results, null, 1))
  await writeFile(path.join(outDir, `${label}-summary.json`), JSON.stringify(summary, null, 1))
  const tot = { critical: 0, serious: 0, moderate: 0, minor: 0 }
  for (const s of Object.values(summary)) for (const k of Object.keys(tot)) tot[k] += s[k]
  console.log('TOTAL (nodes)', JSON.stringify(tot))
} finally { try { await browser?.close() } catch { /* */ } killAll() }
