// E2E of the judge's phone path, real stack (no mock) plus the ?mock=1 backup. A synthetic volunteer gets host-confirmed hours, the laptop (desktop
// viewport) issues a Seva Passport through the UI, the QR is checked against the verify link, then the verify URL is opened by LAN IP in fresh
// phone-emulated contexts (Pixel 7 and iPhone 13): Valid, pseudonym + hours only (no seeded name/phone/email/age/district), no horizontal scroll,
// readable text, tap targets, Hindi, tampered links, and the no-backend ?mock=1 backup. Screenshots go to submission/phone-path/ (git-ignored).
// Same pattern as e2e-erase-export.mjs: starts uvicorn + vite itself at BelowNormal and kills them by PID. Take the shared lock directory first.
// Run from frontend/:  node scripts/e2e-phone-path.mjs
// Env: SEWA_PYTHON, API_PORT (8281), WEB_PORT (5481; PUBLIC_BASE_URL uses this port, not 5173, so a running stage stack is never touched),
//      SHOT_DIR (default ../submission/phone-path), LAN_IP (override the detected address).
// A real phone camera scan of the QR is NOT covered: it stays a human check (docs/v8/RUN_SHEET.md).
import { chromium, devices } from '@playwright/test'
import QR from 'qrcode'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8281'
const WEB_PORT = process.env.WEB_PORT ?? '5481'
if (['8010', '5173', '8097'].includes(API_PORT) || ['8010', '5173', '8097'].includes(WEB_PORT)) { console.error('refusing to use a stage/reserved port'); process.exit(2) }
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = path.join(os.tmpdir(), 'sewa-e2e-phone-state')
const out = path.resolve(process.env.SHOT_DIR ?? path.join('..', 'submission', 'phone-path'))
const backendDir = path.resolve('..', 'backend')
await mkdir(out, { recursive: true })
await rm(state, { recursive: true, force: true }); await mkdir(state, { recursive: true })

// LAN IPv4 the way ops/start.ps1 does: Up adapter with a default gateway, virtual adapters skipped, Wi-Fi preferred.
function lanIPv4() {
  if (process.env.LAN_IP) return process.env.LAN_IP
  try {
    const ps = `$v='vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|TAP-|Tailscale|ZeroTier|Docker|Host-Only|Npcap';` +
      `$c=@(Get-NetIPConfiguration|?{$_.IPv4DefaultGateway -and $_.IPv4Address -and $_.NetAdapter.Status -eq 'Up' -and ($_.InterfaceAlias -notmatch $v) -and ($_.InterfaceDescription -notmatch $v) -and ($_.IPv4Address[0].IPAddress -notlike '169.254.*')});` +
      `if(-not $c){return};$w=@($c|?{$_.NetAdapter.PhysicalMediaType -match '802\\.11|Native 802' -or $_.InterfaceAlias -match 'Wi-?Fi|Wireless|WLAN'});` +
      `$p=if($w){$w[0]}else{$c|Sort-Object{$_.IPv4DefaultGateway.NextHop}|Select-Object -First 1};$p.IPv4Address[0].IPAddress`
    const ip = execSync(`powershell -NoProfile -Command "${ps.replace(/"/g, '\\"')}"`, { encoding: 'utf8' }).trim()
    return /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip : null
  } catch { return null }
}
const ip = lanIPv4()
const mode = ip ? 'LAN' : 'localhost fallback'
const host = ip ?? 'localhost'
console.log(ip ? `LAN mode: phone URL base http://${ip}:${WEB_PORT}` : 'NO LAN IPv4 found: falling back to localhost (this is NOT a LAN test)')
const base = `http://${host}:${WEB_PORT}`          // what the "phone" opens
const laptop = `http://localhost:${WEB_PORT}`      // what the laptop opens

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

// Synthetic person. None of these strings may appear on the judge's phone.
const YOUTH = 'e2e-phone-youth', AGE = 41, DISTRICT = 'Kanpur Dehat'
const NAME_PARTS = ['Ravi', 'Verma'], PHONE = '9876543210', EMAIL = 'ravi.verma.demo@example.com'
const RESUME = [`${NAME_PARTS.join(' ')}`, `Phone: ${PHONE}   Email: ${EMAIL}`, 'Class 12 pass, Kanpur Dehat. Age 41.', 'Volunteered at a school reading drive and taught basic maths to children on Saturdays.', 'Skills: teaching, teamwork, first aid.'].join('\n')
const LEAKS = [...NAME_PARTS, PHONE, EMAIL, 'example.com']

const problems = [], log = []
let browser
const step = name => { log.push(name); console.log('ok  ' + name) }
const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
const soft = (cond, msg) => { if (!cond) { problems.push(msg); console.log('FAIL ' + msg) } }   // collected, run continues so one run lists everything

try {
  launch(python, ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_API_PORT: API_PORT, SEWA_DATA_DIR: state, SEWA_LLM_MODE: 'replay', PUBLIC_BASE_URL: base } }, 'uvicorn.log')
  launch(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
  await waitUp(`http://127.0.0.1:${API_PORT}/api/health`); await waitUp(laptop + '/api/health'); await waitUp(base + '/api/health')
  const cfg = await (await fetch(base + '/api/config/public')).json()
  expect(cfg.public_base_url === base, `backend serves PUBLIC_BASE_URL ${cfg.public_base_url}`)
  step(`0 stack up, mode ${mode}, public base ${cfg.public_base_url}`)

  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })

  // 1. seed (API: resume upload and host confirmation are covered by other e2e scripts), then issue the passport through the UI on the laptop
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await desk.newPage()
  await desk.addInitScript(id => { localStorage.setItem('sewa-role', 'volunteer'); localStorage.setItem('sewa-lang', 'en'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
  const up = await page.request.post(laptop + '/api/portal/profile/resume', { data: { youth_id: YOUTH, filename: 'cv.txt', content_base64: Buffer.from(RESUME).toString('base64'), age: AGE, district: DISTRICT, education: 'class12', interests: ['education'], slots: ['sat_morning'], guardian_consent: null } })
  expect(up.ok(), 'resume upload ' + up.status())
  const opps = await (await page.request.get(laptop + '/api/portal/opportunities')).json()
  const drive = opps.find(o => o.type === 'volunteer_drive')
  const conf = await page.request.post(laptop + '/api/portal/record/confirm', { headers: { 'X-Demo-Role': 'host' }, data: { youth_id: YOUTH, opportunity_id: drive.id, hours: 6, role: 'Helper', skills: ['teamwork'] } })
  expect(conf.ok(), 'host confirm ' + await conf.text())
  await page.goto(laptop + '/profile', { waitUntil: 'load' }); await page.waitForSelector('main h1')
  const label = (await page.getByTestId('label').innerText()).trim()
  await page.getByRole('button', { name: 'Issue my passport' }).click()
  await page.getByTestId('passport-card').waitFor()
  const passportId = (await page.getByTestId('passport-id').innerText()).trim()
  const verifyUrl = await page.getByTestId('verify-link').getAttribute('href')
  expect(verifyUrl === `${base}/passport/${passportId}`, `verify link carries the LAN base and the id: ${verifyUrl}`)
  await page.getByTestId('passport-card').screenshot({ path: path.join(out, '00-laptop-passport-card.png') })
  step(`1 passport ${passportId} issued on the laptop, pseudonym "${label}", link ${verifyUrl}`)

  // 2. the QR image encodes the same URL. No QR decoder is installed, so rebuild the expected module matrix and compare it with the pixels.
  const want = QR.create(verifyUrl, { errorCorrectionLevel: 'L' }).modules
  const bad = await page.getByTestId('passport-qr').evaluate(async (img, m) => {
    await img.decode()
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const px = g.getImageData(0, 0, c.width, c.height).data
    const dark = (x, y) => px[(y * c.width + x) * 4] < 128
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (dark(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    const mod = (x1 - x0 + 1) / m.size
    let wrong = 0
    for (let r = 0; r < m.size; r++) for (let q = 0; q < m.size; q++) if (dark(Math.floor(x0 + (q + .5) * mod), Math.floor(y0 + (r + .5) * mod)) !== !!m.data[r * m.size + q]) wrong++
    return { wrong, size: m.size }
  }, { size: want.size, data: Array.from(want.data) })
  expect(bad.wrong === 0, `QR pixels match the matrix of the verify link (${bad.wrong} of ${bad.size ** 2} modules differ)`)
  step(`2 QR image encodes the verify link (${bad.size}x${bad.size} modules, 0 differ); a camera scan remains a human check`)
  await desk.close()

  // helpers for the phone
  const shotN = { n: 0 }
  const checkPhoneLayout = async (p, tag, { keyText }) => {
    const r = await p.evaluate(() => {
      const se = document.scrollingElement
      const tooSmall = []
      for (const sel of ['[data-testid=verify-result]', '.pv-claims dt', '.pv-claims dd', '.page-intro h1', '.page-intro p']) {
        for (const el of document.querySelectorAll(sel)) { const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12) tooSmall.push(`${sel} ${fs}px "${(el.textContent || '').slice(0, 24)}"`) }
      }
      const small = []
      for (const el of document.querySelectorAll('button, a[href], select, input, [role=button]')) {
        const b = el.getBoundingClientRect(), cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none' || b.width === 0 || b.height === 0) continue
        if (b.height < 40 || (el.matches('button,select,input') && b.width < 40)) small.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}" ${Math.round(b.width)}x${Math.round(b.height)}`)
      }
      return { sw: se.scrollWidth, iw: innerWidth, tooSmall, small }
    })
    soft(r.sw <= r.iw, `${tag}: no horizontal scroll (scrollWidth ${r.sw} > innerWidth ${r.iw})`)
    soft(r.tooSmall.length === 0, `${tag}: key text >= 12px (${r.tooSmall.join('; ')})`)
    soft(r.small.length === 0, `${tag}: tap targets >= 40px (${r.small.join('; ')})`)
    void keyText
  }
  const leakCheck = async (p, tag) => {
    const text = await p.locator('body').innerText()
    const hit = LEAKS.filter(s => text.toLowerCase().includes(s.toLowerCase()))
    soft(hit.length === 0, `${tag}: no name/phone/email on screen (found: ${hit.join(', ')})`)
    const stripped = text.replace(/\d{1,2}[\s/.-]\w+[\s/.-]\d{2,4}[^\n]*/g, '').replace(/\bSP-[A-Z0-9]+\b/g, '')
    soft(!/\b41\b/.test(stripped) && !new RegExp(DISTRICT, 'i').test(text), `${tag}: no age or district on screen`)
    return text
  }
  const bodyHtmlLeak = async (p, tag) => {
    const html = await p.content()
    const hit = LEAKS.filter(s => html.includes(s))
    soft(hit.length === 0, `${tag}: no seeded personal data in the page HTML (found: ${hit.join(', ')})`)
  }
  const waitState = (p, st) => p.waitForFunction(s => document.querySelector('[data-testid=verify-result]')?.getAttribute('data-state') === s, st, { timeout: 20000 })
  const sanitize = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  // 3-4. phone contexts: valid, privacy, layout, Hindi, tamper
  for (const devName of ['Pixel 7', 'iPhone 13']) {
    const dev = sanitize(devName)
    const ctx = await browser.newContext({ ...devices[devName] })
    const ph = await ctx.newPage()
    const errors = []
    ph.on('pageerror', e => errors.push('pageerror: ' + e.message))
    ph.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console.error: ' + m.text()) })
    await ph.goto(verifyUrl, { waitUntil: 'load' })
    await waitState(ph, 'valid')
    const verdict = (await ph.getByTestId('verify-result').innerText()).trim()
    expect(/^Valid/.test(verdict), `${devName}: verdict says Valid: "${verdict}"`)
    const text = await leakCheck(ph, devName)
    await bodyHtmlLeak(ph, devName)
    expect(text.includes(label), `${devName}: pseudonym "${label}" shown`)
    expect(/Verified hours\s*\n?\s*6\b/i.test(text), `${devName}: confirmed hours (6) shown`)
    await checkPhoneLayout(ph, `${devName} valid`, {})
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-${dev}-valid-en.png`), animations: 'disabled' })
    await ph.screenshot({ path: path.join(out, `${shotN.n}b-${dev}-valid-en-full.png`), fullPage: true, animations: 'disabled' })
    step(`3 ${devName}: Valid via LAN, pseudonym + 6 verified hours only, layout checked`)

    // Hindi: the header's language button
    const lb = ph.locator('.lang-button')
    expect(await lb.isVisible(), `${devName}: language switch visible on the phone`)
    await lb.click()
    await ph.waitForFunction(() => document.documentElement.lang === 'hi')
    await waitState(ph, 'valid')
    const hv = (await ph.getByTestId('verify-result').innerText()).trim()
    expect(hv.startsWith('मान्य'), `${devName}: Hindi verdict: "${hv}"`)
    const hindi = await leakCheck(ph, `${devName} hi`)
    expect(hindi.includes(label), `${devName} hi: pseudonym shown`)
    await checkPhoneLayout(ph, `${devName} valid hi`, {})
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-${dev}-valid-hi.png`), animations: 'disabled' })
    step(`4 ${devName}: Hindi verify page ("${hv.slice(0, 12)}"), same checks`)
    await ph.evaluate(() => localStorage.setItem('sewa-lang', 'en'))

    // tamper: unknown id, mangled id, and a payload whose hours were edited (signature no longer matches)
    await ph.goto(verifyUrl.replace(/SP-(.)/, (m, c) => 'SP-' + (c === 'A' ? 'B' : 'A')), { waitUntil: 'load' })
    await waitState(ph, 'invalid')
    let t = (await ph.getByTestId('verify-result').innerText()).trim()
    expect(/^Not valid/.test(t) && !/^Valid/.test(t), `${devName}: mangled id is not valid: "${t}"`)
    await checkPhoneLayout(ph, `${devName} tampered id`, {})
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-${dev}-tampered-id.png`), animations: 'disabled' })
    const raw = await (await fetch(`${base}/api/passport/${passportId}`)).json()
    raw.claims.hours = 999
    const hash = Buffer.from(JSON.stringify(raw)).toString('base64url')
    await ph.goto(`${base}/passport/${passportId}#${hash}`, { waitUntil: 'load' })
    await waitState(ph, 'invalid')
    t = (await ph.getByTestId('verify-result').innerText()).trim()
    expect(/^Not valid/.test(t), `${devName}: edited hours are not valid: "${t}"`)
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-${dev}-tampered-hours.png`), animations: 'disabled' })
    // a junk hash is ignored and the id is looked up on the server: it must resolve (valid for a real id), never crash or hang
    await ph.goto(`${base}/passport/${passportId}#not-a-passport`, { waitUntil: 'load' })
    await ph.waitForFunction(() => ['valid', 'invalid'].includes(document.querySelector('[data-testid=verify-result]')?.getAttribute('data-state')), null, { timeout: 20000 })
    soft(errors.length === 0, `${devName}: no page errors or console errors (${errors.join(' | ')})`)
    await ctx.close()
    step(`5 ${devName}: tampered id and edited hours show "Not valid", a junk hash still resolves, no crash`)
  }

  // 6. backup path: ?mock=1 on the phone viewport, no backend involved. Supports: the story (chapters) and the passport page with a hash payload.
  {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] })
    const ph = await ctx.newPage()
    const apiCalls = []
    ph.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && new URL(base).host === u.host) apiCalls.push(u.pathname) })
    const errors = []
    ph.on('pageerror', e => errors.push(e.message))
    await ph.goto(`${base}/?mock=1`, { waitUntil: 'load' })
    await ph.locator('[data-chapter]').first().waitFor({ timeout: 20000 })
    soft(await ph.locator('text=/MOCK/').count() > 0, 'mock backup: a MOCK banner is shown')
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-pixel-7-mock-story.png`), animations: 'disabled' })
    // mock passport: issue on the phone itself (profile -> issue) is mock-only; here just check the verify page renders its hash payload without a server
    const mockPassport = { passport_id: 'SP-MOCKDEMO01', claims: { label: 'Volunteer-MOCK', hours: 6 }, issued_at: '2026-12-01T10:00:00+00:00', signature: 'x' }
    await ph.goto(`${base}/passport/SP-MOCKDEMO01?mock=1#${Buffer.from(JSON.stringify(mockPassport)).toString('base64url')}`, { waitUntil: 'load' })
    await ph.getByTestId('verify-result').waitFor({ timeout: 20000 })
    await ph.waitForFunction(() => document.querySelector('[data-testid=verify-result]')?.getAttribute('data-state') !== 'checking', null, { timeout: 20000 })
    const mv = await ph.getByTestId('verify-result').getAttribute('data-state')
    soft(['valid', 'invalid'].includes(mv), `mock backup: verify page resolves without a server (state ${mv})`)
    await ph.screenshot({ path: path.join(out, `${++shotN.n}-pixel-7-mock-verify.png`), animations: 'disabled' })
    soft(apiCalls.length === 0, `mock backup: no /api calls to the backend (${apiCalls.join(', ')})`)
    soft(errors.length === 0, `mock backup: no page errors (${errors.join(' | ')})`)
    await checkPhoneLayout(ph, 'mock verify', {})
    await ctx.close()
    step(`6 ?mock=1 on the phone: story loads with a MOCK banner, verify page resolves ("${mv}"), no backend calls`)
  }
} catch (e) {
  problems.push(String(e.message ?? e))
  console.log('FAIL ' + (e.message ?? e))
} finally {
  if (browser) await browser.close().catch(() => undefined)
  killAll()
}
console.log(`\n${problems.length ? 'FAILED' : 'PASSED'}: ${log.length} step(s) completed, ${problems.length} problem(s), mode ${mode}`)
for (const p of problems) console.log('  - ' + p)
console.log('screenshots:', out)
process.exit(problems.length ? 1 : 0)
