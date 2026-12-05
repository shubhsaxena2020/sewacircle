// Projector + Hindi audit of the demo stage path against the REAL stack (backend in replay mode, scratch data dir).
// Walks every screen on docs/v8/DEMO-SCRIPT.md (story sections, organiser console, pathway, profile, passport verify, scam shield, guardian, agent digest)
// at 1366x768 and 1024x768, in English and in Hindi (the site's language toggle). For each screen it screenshots, detects horizontal overflow,
// clipped text, Devanagari line-height trouble, and runs axe color-contrast (WCAG AA). Asserts: no horizontal overflow, no AA contrast violation.
// Run from frontend/:  node scripts/e2e-projector.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/projector), API_PORT (8203), WEB_PORT (5403), ONLY (e.g. "1024x768-hi"), AUDIT_ONLY=1, PROJECTOR=1 (turn the header's projector mode on for every screen)
// (report findings but do not fail). If BASE_URL is set, that already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile, readFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8203'
const WEB_PORT = process.env.WEB_PORT ?? '5403'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-projector-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'projector'))
const backendDir = path.resolve('..', 'backend')
const resume = path.resolve(backendDir, 'app', 'portal', 'data', 'sample_resume_class12.txt')
const VIEWPORTS = [[1366, 768], [1024, 768]]
const LANGS = ['en', 'hi']
const auditOnly = process.env.AUDIT_ONLY === '1'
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

// Runs inside the page: horizontal overflow, clipped text and Devanagari line-height.
const domAudit = () => {
  const vw = document.documentElement.clientWidth
  const DEVA = /[\u0900-\u097F]/
  const label = el => {
    const id = el.id ? '#' + el.id : ''
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
    return el.tagName.toLowerCase() + id + cls + ' "' + (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40) + '"'
  }
  const transparent = el => { for (let a = el; a && a !== document.documentElement; a = a.parentElement) if (getComputedStyle(a).opacity === '0') return true; return false }
  const visible = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !transparent(el) }
  const clippedByAncestor = el => { for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') { const r = a.getBoundingClientRect(); if (r.right <= vw + 1) return true } } return false }
  const overflow = [], clipped = [], deva = []
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el)) continue
    const cs = getComputedStyle(el)
    if (cs.position === 'fixed' || el.closest('.skip,.sr-only')) continue
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1 && !clippedByAncestor(el)) overflow.push({ el: label(el), right: Math.round(r.right), left: Math.round(r.left) })
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    const clips = ['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY)
    if (hasText && clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) clipped.push({ el: label(el), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, ellipsis: cs.textOverflow === 'ellipsis' })
    const hasDeva = [...el.childNodes].some(n => n.nodeType === 3 && DEVA.test(n.textContent))
    if (hasDeva) {
      const fs = parseFloat(cs.fontSize), lh = cs.lineHeight === 'normal' ? null : parseFloat(cs.lineHeight)
      const ratio = lh == null ? null : lh / fs
      const fixedBox = clips
      if ((ratio != null && ratio < 1.4) || fixedBox) deva.push({ el: label(el), fs, lh: cs.lineHeight, ratio: ratio == null ? null : Math.round(ratio * 100) / 100, height: Math.round(r.height), clips })
    }
  }
  const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
  return { docOverflow, scrollWidth: document.documentElement.scrollWidth, clientWidth: vw, overflow: overflow.slice(0, 12), nOverflow: overflow.length, clipped: clipped.slice(0, 12), nClipped: clipped.length, deva: deva.slice(0, 12), nDeva: deva.length }
}

const problems = []
const log = []
const results = []
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
  const ADULT = 'e2e-projector-adult', MINOR = 'e2e-projector-minor'
  const body = (await readFile(resume)).toString('base64')
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }

  // Data set-up through the API (once): reset, an adult with 14 host-confirmed hours, a minor with consent and a queued agent digest.
  const api = await (await browser.newContext()).request
  const put = async (method, url, data, role) => { const r = await api[method](base + url, { data, headers: role ? { 'X-Demo-Role': role } : undefined }); expect(r.ok(), `${method} ${url} -> ${r.status()} ${await r.text()}`); return r.json().catch(() => ({})) }
  await put('post', '/api/demo/reset', undefined, 'organiser')
  const upload = (id, age, consent) => put('post', '/api/portal/profile/resume', { youth_id: id, filename: 'cv.txt', content_base64: body, age, district: 'Kanpur Dehat', education: 'class12', interests: ['health', 'education'], slots: ['sat_morning', 'sun_morning', 'sat_afternoon'], guardian_consent: consent })
  await upload(ADULT, 19, false); await upload(MINOR, 17, true)
  const opps = await (await api.get(base + '/api/portal/opportunities')).json()
  const drive = opps.find(o => o.type === 'volunteer_drive') ?? opps[0]
  await put('post', '/api/portal/record/confirm', { youth_id: ADULT, opportunity_id: drive.id, hours: 14, role: 'Hygiene volunteer', skills: ['hygiene'] }, 'host')
  const mand = id => ({ youth_id: id, types: ['workshop', 'volunteer_drive', 'job'], keywords: [], districts: [], remote_ok: true, min_pay: 0, exclude_org_ids: [], max_per_day: 5, per_org_days: 7, min_match: 0, starts_at: '2026-12-08T00:00:00', expires_at: '2027-01-05T00:00:00', active: true, consent_text: 'I agree to this mandate.', consented_at: '2026-12-08T00:00:00' })
  await put('put', '/api/agent/mandate', mand(MINOR)); await put('post', '/api/agent/run', { youth_id: MINOR, now: '2026-12-08T22:00:00' })
  console.log('ok  data set up (adult with 14 h, minor with consent and a queued digest)')

  for (const [w, h] of VIEWPORTS) for (const lang of LANGS) {
    const combo = `${w}x${h}-${lang}`
    if (process.env.ONLY && !combo.includes(process.env.ONLY)) continue
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await page.addInitScript(([id, PROJ]) => { localStorage.setItem('sewa-role', 'organiser'); if (PROJ) localStorage.setItem('sewa-projector', 'true'); if (!localStorage.getItem('sewa-youth-id')) localStorage.setItem('sewa-youth-id', id) }, [ADULT, Boolean(process.env.PROJECTOR)])
    page.on('pageerror', e => problems.push(`${combo} pageerror: ${e.message}`))
    const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2') }
    // language through the site's own toggle
    await go('/')
    if (lang === 'hi') await page.locator('.lang-button').click()
    await page.waitForFunction(l => document.documentElement.lang === l, lang)
    await page.evaluate(() => document.fonts.ready)

    const screen = async (name, { full = false, settle = 600 } = {}) => {
      await page.waitForTimeout(settle); await page.evaluate(() => document.fonts.ready)
      const dom = await page.evaluate(domAudit)
      const ax = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()
      const contrast = ax.violations.flatMap(v => v.nodes.map(n => ({ id: v.id, impact: v.impact, target: n.target.join(' '), data: n.any[0]?.data ? { fg: n.any[0].data.fgColor, bg: n.any[0].data.bgColor, ratio: n.any[0].data.contrastRatio, need: n.any[0].data.expectedContrastRatio, size: n.any[0].data.fontSize } : undefined })))
      // tall pages: the first 1800 px only (a 15000 px PNG is neither readable nor small); the DOM checks above cover the whole page
      const clipH = full ? Math.min(1800, await page.evaluate(() => document.documentElement.scrollHeight)) : 0
      await page.screenshot({ path: path.join(out, `${combo}-${name}.png`), animations: 'disabled', ...(full ? { fullPage: true, clip: { x: 0, y: 0, width: w, height: clipH } } : {}) })
      const r = { combo, screen: name, ...dom, contrast }
      results.push(r)
      const bad = dom.docOverflow || dom.nOverflow || contrast.length
      console.log(`${bad ? 'FAIL' : 'ok  '} ${combo} ${name}: docOverflow=${dom.docOverflow} (${dom.scrollWidth}/${dom.clientWidth}) offenders=${dom.nOverflow} clipped=${dom.nClipped} deva=${dom.nDeva} contrast=${contrast.length}`)
    }
    const at = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.evaluate(s => document.querySelector(s)?.scrollIntoView({ block: 'start' }), sel) }

    // Beat 0/1: the story page
    await go('/')
    await screen('story-hero', { settle: 1800 })
    await at('#brief'); await screen('story-brief', { settle: 1500 })
    await at('#crew'); await page.locator('#crew .btn').first().click(); await page.locator('#crew .meta').waitFor({ timeout: 30000 })
    await screen('story-crew', { settle: 1500 })
    await at('#verdict'); await screen('story-verdict', { settle: 1200 })
    await at('#gap'); await page.locator('#gap .recruit li').first().waitFor({ timeout: 30000 })
    await screen('story-gap', { settle: 1200 })
    await at('#dropout'); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: 30000 })
    await screen('story-dropout', { settle: 1500 })
    await at('#numbers'); await screen('story-numbers', { settle: 2500 })

    // Beat 1b: organiser console
    await go('/console')
    await page.locator('.sample-row button').first().click()
    await screen('console-task')
    await page.locator('.panel-actions .button.primary').first().click()
    await page.locator('.console-nav-item:nth-child(2):not([disabled])').waitFor({ timeout: 30000 })
    await page.locator('.role-card, .roles-grid article, .console-page h2').nth(1).waitFor().catch(() => undefined)
    await screen('console-roles', { full: true, settle: 800 })
    await page.locator('.panel-actions .button.primary').last().click()
    await page.locator('.crew-board').waitFor({ timeout: 30000 })
    await screen('console-crew', { full: true })
    await page.locator('.console-nav-item:nth-child(4)').click()
    await page.locator('textarea').first().waitFor()
    for (const ta of await page.locator('textarea').all()) await ta.fill('8 hours claimed, 5 recorded')
    await page.locator('textarea').first().locator('xpath=ancestor::*[.//button[contains(@class,"primary")]][1]').locator('button.button.primary').first().click()
    await page.locator('.contribution-card').first().waitFor({ timeout: 40000 })
    await screen('console-evidence', { full: true })
    await page.locator('.console-nav-item:nth-child(5)').click()
    await page.locator('.ledger-toolbar .button.primary').click()
    await screen('console-ledger', { full: true })

    // Beat 2: pathway, profile
    await go('/pathway'); await page.locator('.pw-card').first().waitFor({ timeout: 20000 })
    await screen('pathway', { full: true })
    await go('/profile'); await page.getByTestId('record-hours').waitFor({ timeout: 20000 })
    await page.locator('.pf-passport button.btn').first().click()
    await page.getByTestId('passport-qr').waitFor({ timeout: 20000 })
    const verifyHref = await page.getByTestId('verify-link').getAttribute('href')
    await screen('profile-passport', { full: true })

    // Beat 3: scam shield; Beat 4: passport verify page
    await go('/trust'); await page.getByTestId('scam-held').waitFor({ timeout: 20000 })
    await screen('trust-scam', { full: true })
    await go(new URL(verifyHref).pathname); await page.getByTestId('verify-result').waitFor({ timeout: 20000 })
    await screen('passport-verify', { full: true })

    // Under-18 guardian view
    await page.evaluate(id => localStorage.setItem('sewa-youth-id', id), MINOR)
    await go('/guardian'); await page.getByTestId('consent-state').waitFor({ timeout: 20000 })
    await screen('guardian', { full: true })
    await page.evaluate(id => localStorage.setItem('sewa-youth-id', id), ADULT)

    // Beat 5: agent mandate, overnight run, digest, tailored resume
    await go('/agent')
    await page.getByTestId('consent').check()
    await page.locator('.consent-box ~ button.btn').click()
    await page.getByTestId('agent-msg').waitFor({ timeout: 20000 })
    await page.locator('.sim-clock ~ button.btn').click()
    await page.locator('.dg-applied li').first().waitFor({ timeout: 60000 })
    await screen('agent-digest', { full: true })
    const view = page.locator('.dg-applied li').first().locator('button').first()
    if (await view.count()) { await view.click(); await page.getByTestId('tailored-viewer').waitFor({ timeout: 20000 }); await at('[data-testid=tailored-viewer]'); await screen('agent-tailored', { settle: 400 }) }

    // Beat 6: close
    await go('/method'); await screen('method', { full: true })
    await context.close()
  }
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts().at(-1)?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'results.json'), JSON.stringify(results, null, 1)).catch(() => undefined)
const fails = results.filter(r => r.docOverflow || r.nOverflow || r.contrast.length)
for (const f of fails) problems.push(`${f.combo} ${f.screen}: overflow=${f.docOverflow || f.nOverflow} ${JSON.stringify(f.overflow.slice(0, 3))} contrast=${JSON.stringify(f.contrast.slice(0, 4))}`)
const sum = results.reduce((a, r) => ({ clipped: a.clipped + r.nClipped, deva: a.deva + r.nDeva }), { clipped: 0, deva: 0 })
console.log(`\n${results.length} screens audited; clipped-text elements ${sum.clipped}, Devanagari line-height/box findings ${sum.deva} (data only, see results.json)`)
if (problems.length && auditOnly) console.error('\nFINDINGS / ERRORS\n' + problems.join('\n'))
if (problems.length && !auditOnly) { console.error('\nE2E FAILED\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E ${problems.length ? 'AUDIT (not asserting)' : 'PASSED'}: ${results.length} screens. Screenshots: ${out}`)
