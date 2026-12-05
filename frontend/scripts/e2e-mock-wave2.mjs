// E2E of the wave-2 features in OFFLINE MOCK MODE (?mock=1): scheme checker, mock interview, team-up (organiser + youth card) and the voice/Hinglish
// profile builder, each driven through its happy path in English and in Hindi, with NO backend. Only vite is started (BelowNormal, killed by PID).
// Asserts: no page errors, no console errors, no request to /api/ (mock mode must never hit the backend), and no stray English UI strings on the
// Hindi panels. Screenshots go to ../docs/screens/mock-wave2/.
// Run from frontend/:  node scripts/e2e-mock-wave2.mjs
// Env: WEB_PORT (5297), SCREENSHOT_DIR. If BASE_URL is set, that already-running vite is used and none is started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const WEB_PORT = process.env.WEB_PORT ?? '5297'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'mock-wave2'))
const resume = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
await mkdir(out, { recursive: true })

const pids = []
const killAll = () => { for (const pid of pids.splice(0)) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }) } catch { /* already gone */ } } }
process.on('SIGINT', () => { killAll(); process.exit(130) })
const waitUp = async (url, ms = 60000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await new Promise(r => setTimeout(r, 500)) }
  throw new Error('server did not come up: ' + url)
}

const YOUTH = 'e2e-mock-youth'
const UTTERANCE = 'maine 2 saal tuition padhaya, Excel aata hai, Kanpur mein rehta hoon'
const HINDI = 'मैंने 2 साल ट्यूशन पढ़ाया, मुझे एक्सेल और टैली आता है, मैं लखनऊ में रहता हूँ'
const WEAK = 'i want it'
const BETTER = 'I want to join this workshop because I finish class 12 next year and want my first job. Last month I tried to write my resume alone and got stuck, so I want to learn how to practise interview answers and improve my communication. After the workshop I will apply for 3 jobs.'
const BETTER_HI = 'मैंने पिछले साल गाँव के शिविर में 120 परिवारों की सूची बनाई थी। जब कागज़ की सूची में समस्या आई तो मैंने एक्सेल शीट बनाई, इसलिए हम 2 दिन में पूरा कर पाए और मैंने बहुत कुछ सीखा।'
// English words that are legitimately shown on a Hindi screen: product and scheme brand names (SevaSetu, MY Bharat), the "English" language autonym, the pseudonymous labels ("Youth M01", "You (demo)"), and data values (chip values, district names).
const ALLOW = /^(SevaSetu|Seva|Setu|Bharat|English|Youth|You|demo|ms|excel|tally|tutoring|python|canva|typing|Kanpur|Lucknow|Dehat|Nagar|Varanasi|Gorakhpur)$/i

const problems = []
const apiCalls = []
const log = []
let browser
try {
  if (!external) {
    const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), windowsHide: true, stdio: 'ignore' })
    pids.push(child.pid)
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
  }
  await waitUp(base + '/')

  browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  await context.addInitScript(id => { if (!localStorage.getItem('sewa-role')) { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id); localStorage.setItem('sewa-lang', 'en') } }, YOUTH)
  const page = await context.newPage()
  page.on('pageerror', e => problems.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
  page.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/')) apiCalls.push(r.method() + ' ' + r.url()) })
  page.on('response', r => { const s = r.status(), u = r.url(); if (s >= 400 && !/\.(woff2?|ttf)(\?|$)/.test(u) && !/favicon/.test(u)) problems.push(`HTTP ${s} ${u}`) })

  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = name => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async p => { await page.goto(`${base}${p}${p.includes('?') ? '&' : '?'}mock=1`, { waitUntil: 'load' }); await page.waitForSelector('main h1') }
  const lang = async to => { // toggle only if needed
    const cur = await page.evaluate(() => document.documentElement.lang)
    if (cur !== to) await page.locator('.lang-button').click()
    await page.waitForFunction(l => document.documentElement.lang === l, to)
  }
  // Hindi panels must not show stray English words. `allow` = extra literal strings (data values) removed before the check.
  const stray = async (name, loc, allow = []) => {
    // <q> (a posting's own words), <option> (opportunity titles) and <textarea> (what the person typed) are data, not UI strings
    let txt = await loc.evaluate(el => { const c = el.cloneNode(true); c.querySelectorAll('q, option, textarea').forEach(n => n.remove()); return [...c.querySelectorAll('*')].length ? c.textContent.replace(/\S+\.(?:gov\.in|in|org|com)\S*/g, ' ').replace(/([a-zऀ-ॿ.,:)])([A-Z])/g, '$1 $2') : c.textContent })
    for (const a of allow) txt = txt.split(a).join(' ')
    txt = txt.replace(/[a-z]{2}-IN/g, ' ').replace(/\S+\.(?:gov\.in|in|org|com)\S*/g, ' ').replace(/"[^"\n]*"|“[^”\n]*”/g, ' ')        // official URLs and quoted data (a posting's own words) are not UI strings
    const bad = [...new Set((txt.match(/[A-Za-z][A-Za-z_]{2,}/g) ?? []).filter(w => !ALLOW.test(w) && !/^[A-Z]{2,}$/.test(w)))]
    if (bad.length) problems.push(`stray English on Hindi ${name}: ${bad.join(', ')}`)
    else console.log('    no stray English: ' + name)
  }
  const noApi = label => expect(apiCalls.length === 0, `${label}: no /api/ call in mock mode, got ${apiCalls.slice(0, 3)}`)

  // 1. a profile to work with: the Profile page (fill details, upload the sample resume); the mock parses it in the browser
  await go('/profile')
  noApi('profile page')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  await page.locator('label.field', { hasText: 'District' }).locator('input').fill('Kanpur Dehat')
  await page.locator('label.field', { hasText: 'Education' }).locator('select').selectOption('class12')
  await page.getByTestId('resume-file').setInputFiles(resume)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor()
  step('1 mock profile created from the sample resume')

  // 2. SCHEMES, English: groups, disclaimer, answer the bank-account question, counts move
  await go('/schemes')
  await page.getByTestId('schemes-disclaimer').waitFor()
  const settled = () => page.waitForFunction(() => document.querySelector('.sc-layout')?.getAttribute('data-busy') === 'false')
  await settled()
  const count = v => page.getByTestId('count-' + v).innerText().then(Number)
  const [e0, n0, x0] = [await count('eligible'), await count('need_info'), await count('not_eligible')]
  expect(e0 + n0 + x0 >= 8 && n0 >= 1, `schemes grouped: ${e0}/${n0}/${x0}`)
  expect(await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"]').count() === 2, 'bank-account question offered')
  await shot('01-schemes-en')
  await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"][data-value="yes"]').click()
  await settled()
  expect(await count('need_info') === n0 - 1 && await count('eligible') === e0 + 1, 'answering bank account yes moved one scheme need-info -> eligible')
  await shot('02-schemes-answered-en')
  step(`2 schemes (en): ${e0}/${n0}/${x0}, bank account yes moved one scheme to eligible`)

  // 3. SCHEMES, Hindi: same answer state stays; labels are Hindi; answer "no" and clear
  await lang('hi')
  await page.getByRole('heading', { name: /कौन-सी सरकारी योजनाएँ/ }).waitFor()
  await page.waitForFunction(() => /आधिकारिक/.test(document.querySelector('[data-testid="schemes-disclaimer"]')?.textContent ?? ''))
  await settled()
  await stray('schemes', page.locator('main'), [])
  await page.getByTestId('schemes-ask').locator('button[data-field="bank_account"][data-value="no"]').click()
  await settled()
  expect(await count('not_eligible') === x0 + 1, 'Hindi: answering no moved one scheme to not eligible')
  await shot('03-schemes-hi')
  await page.getByTestId('schemes-clear').click(); await settled()
  expect(await count('need_info') === n0, 'clear restores need-info')
  step('3 schemes (hi): Hindi labels, no stray English, answer no then clear')
  await lang('en')
  noApi('schemes')

  // 4. INTERVIEW, English: Pathway card -> questions -> weak answer -> practise again -> better answer
  await go('/pathway')
  const card = page.locator('.pw-card[data-opp="ws-1"]')
  await card.waitFor()
  await card.getByTestId('practise-btn').click()
  const panel = page.getByTestId('mi-panel')
  await panel.waitFor(); await page.getByTestId('mi-q').first().waitFor()
  const nq = await page.getByTestId('mi-q').count()
  expect(nq >= 3, 'questions shown: ' + nq)
  const scoreQ = async (qid, answer) => {
    const item = page.locator(`[data-testid="mi-q"][data-qid="${qid}"]`)
    await item.getByTestId('mi-answer').fill(answer)
    await item.getByTestId('mi-score').click()
    await item.getByTestId('mi-result').waitFor()
    // phase 1 (rules score) is shown; explicitly wait for phase 2 (the AI-tip follow-up, a 400 ms mock round trip) to settle too
    await page.waitForFunction(id => !document.querySelector(`[data-qid="${id}"] [data-testid="mi-score"]`)?.hasAttribute('disabled') && document.querySelector(`[data-qid="${id}"] [data-testid="mi-result"]`)?.getAttribute('data-ai-state') !== 'pending', qid)
    return Number(await item.getByTestId('mi-result').getAttribute('data-score'))
  }
  const weak = await scoreQ('q-motivation', WEAK)
  await panel.scrollIntoViewIfNeeded(); await shot('04-interview-weak-en')
  await page.getByTestId('mi-again').click()
  await page.waitForFunction(() => document.querySelector('[data-testid="mi-panel"]')?.getAttribute('data-attempt') === '2')
  const better = await scoreQ('q-motivation', BETTER)
  expect(better > weak + 20, `better answer scores higher: ${weak} -> ${better}`)
  expect(await page.getByTestId('mi-delta').count() === 1, 'delta against attempt 1 shown')
  await panel.scrollIntoViewIfNeeded(); await shot('05-interview-better-en')
  step(`4 interview (en): ${nq} questions, weak ${weak} -> better ${better}`)

  // 5. INTERVIEW, Hindi: the panel switches, the stored results stay, a Hindi answer scores
  await lang('hi')
  await panel.getByRole('heading', { name: /इंटरव्यू का अभ्यास/ }).waitFor()
  await stray('interview', panel, [await panel.getByRole('heading').first().innerText()])
  const hiScore = await scoreQ('q-logistics', BETTER_HI)
  await panel.scrollIntoViewIfNeeded(); await shot('06-interview-hi')
  await stray('interview (scored)', panel, [await panel.getByRole('heading').first().innerText()])
  step(`5 interview (hi): Hindi panel, a Hindi answer scored ${hiScore}`)
  await lang('en')

  // 5b. direct link /pathway?practise= opens the panel, and the agent digest link too
  await go('/pathway?practise=int-1')
  await page.getByTestId('mi-panel').waitFor(); await page.getByTestId('mi-q').first().waitFor()
  expect(await page.getByTestId('mi-panel').getAttribute('data-opp') === 'int-1', '?practise=int-1 opened that internship')
  await go('/agent')
  await page.locator('label.field', { hasText: 'Minimum match' }).locator('input').fill('0')
  await page.getByTestId('expiry-days').fill('30')
  await page.getByTestId('consent').check()
  await page.getByRole('button', { name: 'Save mandate' }).click()
  await page.getByText('Mandate saved').waitFor()
  await page.getByRole('button', { name: 'Run overnight' }).click()
  await page.locator('.dg-applied').waitFor()
  const link = page.locator('.dg-applied').getByTestId('digest-practise').first()
  expect(await link.count() === 1, 'digest has a practise link')
  await link.click()
  await page.waitForURL(/\/pathway\?practise=/)
  await page.getByTestId('mi-panel').waitFor(); await page.getByTestId('mi-q').first().waitFor()
  step('5b ?practise= link and the agent digest link both open the interview panel')
  noApi('interview')

  // 6. TEAMS, English: organiser forms, locks, swaps, confirms
  await go('/applicants')
  const tp = page.getByTestId('teams-panel')
  await tp.waitFor()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="teams-select"] option').length > 0)
  const oppId = await page.getByTestId('teams-select').inputValue()
  const oppTitle = (await page.getByTestId('teams-select').locator('option:checked').innerText()).replace(/\s*\(\d+ applicants\)\s*$/, '')
  await page.getByTestId('teams-form').click()
  await page.getByTestId('teams-metrics').waitFor()
  const members = tp.locator('[data-testid="team-member"]')
  const nTeams = await tp.locator('[data-testid="team-card"]').count()
  expect(nTeams >= 2 && await members.count() === 12, `teams formed: ${nTeams} teams, ${await members.count()} members`)
  const metrics = (await page.getByTestId('teams-metrics').innerText()).replace(/\n/g, ' ')
  expect(/teams with no experienced member\s*0/i.test(metrics), 'every team has an experienced member: ' + metrics)
  expect(/not teamed until consent/i.test(await page.getByTestId('teams-excluded').innerText()), 'the minor is listed as not teamed')
  await tp.scrollIntoViewIfNeeded(); await shot('07-teams-formed-en')
  const teamOf = async id => Number(await tp.locator(`[data-testid="team-member"][data-app="${id}"]`).locator('xpath=ancestor::article').getAttribute('data-team'))
  const settledT = () => page.waitForFunction(() => !document.querySelector('[data-testid="teams-form"]')?.hasAttribute('disabled'))
  const a = await members.first().getAttribute('data-app'), ta = await teamOf(a)
  await tp.locator(`[data-app="${a}"]`).getByTestId('lock-btn').click()
  await tp.locator(`[data-app="${a}"][data-locked="true"]`).waitFor(); await settledT()
  expect(await teamOf(a) === ta, 'locked member stays in its team')
  const b = await tp.locator(`[data-testid="team-card"]:not([data-team="${ta}"]) [data-testid="team-member"]`).first().getAttribute('data-app'), tb = await teamOf(b)
  await tp.locator(`[data-app="${a}"]`).getByTestId('swap-select').selectOption(b)
  await settledT()
  expect(await teamOf(a) === tb && await teamOf(b) === ta, `swap exchanged teams ${ta}<->${tb}`)
  const metrics2 = (await page.getByTestId('teams-metrics').innerText()).replace(/\n/g, ' ')
  expect(/teams with no experienced member\s*0/i.test(metrics2), 'still an experienced member in every team after the swap: ' + metrics2)
  await page.getByTestId('teams-confirm').click()
  await page.getByTestId('teams-confirmed').waitFor()
  await tp.scrollIntoViewIfNeeded(); await shot('08-teams-confirmed-en')
  step(`6 teams (en): ${nTeams} teams formed, locked, swapped (${ta}<->${tb}), confirmed`)

  // 7. TEAMS, Hindi organiser view
  await lang('hi')
  await page.getByRole('heading', { name: 'टीम बनाएँ' }).waitFor()
  const titleWords = [oppTitle]
  await stray('teams panel', tp, titleWords)
  await tp.scrollIntoViewIfNeeded(); await shot('09-teams-hi')
  await tp.locator(`[data-app="${a}"]`).getByTestId('lock-btn').click()
  await settledT()
  await stray('teams panel (after unlock)', tp, titleWords)
  await page.getByTestId('teams-confirm').click()                                   // a re-solve un-confirms (same as the real server), so confirm again, in Hindi
  await page.getByTestId('teams-confirmed').waitFor()
  await stray('teams panel (confirmed)', tp, titleWords)
  step('7 teams (hi): organiser panel in Hindi, unlock, re-confirm, no stray English')
  await lang('en')

  // 8. TEAMS, youth: SPA navigation (the mock team store is in memory) to Find projects -> "Your team"
  await page.getByRole('navigation').getByRole('link', { name: 'Find projects' }).click()
  const yt = page.getByTestId('your-team')
  await yt.waitFor()
  const mates = await yt.getByTestId('mate').count()
  expect(mates >= 2, 'teammates shown: ' + mates)
  expect(!/@|phone|email|app-m\d/i.test(await yt.innerText()), 'no contact data or ids on the youth card')
  await yt.scrollIntoViewIfNeeded(); await shot('10-your-team-en')
  const enSkills = (await yt.getByTestId('mate').locator('small').allInnerTexts()).join(' | ')
  await lang('hi')
  await page.getByRole('heading', { name: 'आपकी टीम' }).waitFor()
  const hiSkills = (await yt.getByTestId('mate').locator('small').allInnerTexts()).join(' | ')
  expect(/[ऀ-ॿ]/.test(hiSkills), 'Hindi mates skills are in Hindi: ' + hiSkills)
  await stray('your team', yt, [oppTitle])
  await stray('site nav and header', page.locator('header.site-header'))
  await stray('site footer', page.locator('footer.site-footer'))
  expect(/[ऀ-ॿ]/.test(await page.locator('footer.site-footer').innerText()), 'the footer is in Hindi')
  expect(await page.getByRole('navigation').getByRole('link', { name: 'परियोजनाएँ खोजें' }).count() === 1, 'the nav link is in Hindi')
  await yt.scrollIntoViewIfNeeded(); await shot('11-your-team-hi')
  step(`8 teams (youth): "Your team" with ${mates} teammates; skills en [${enSkills}] hi [${hiSkills}]`)
  await lang('en')
  // the mock /meta serves the skill labels, so Find projects offers skill chips
  const skillChips = page.locator('fieldset.chips', { has: page.locator('legend', { hasText: 'Skills you have' }) }).locator('button.pick')
  await skillChips.first().waitFor()
  const nChips = await skillChips.count()
  expect(nChips >= 20, 'Find projects shows skill chips in mock mode: ' + nChips)
  // a full page load (go() reloads the app) keeps the formed and confirmed teams: the mock team store persists
  await go('/youth')
  await yt.waitFor()
  expect(await yt.getByTestId('mate').count() === mates, 'teams survive a reload: still ' + mates + ' teammates')
  await go('/applicants')
  await page.getByTestId('teams-confirmed').waitFor()
  step('8b nav/footer in Hindi, ' + nChips + ' skill chips, teams survive a reload (youth card and confirmed organiser panel)')
  noApi('teams')

  // 9. VOICE, English: type, read, remove a chip, confirm
  await go('/profile')
  const vp = page.getByTestId('voice-panel')
  await vp.waitFor()
  const chips = vp.getByTestId('voice-chip')
  const vals = () => chips.evaluateAll(els => els.map(e => e.getAttribute('data-kind') + ':' + e.getAttribute('data-value')))
  await vp.getByTestId('voice-text').fill(UTTERANCE)
  await vp.getByTestId('voice-extract').click()
  await chips.first().waitFor()
  const got = await vals()
  for (const w of ['experience:tuition', 'skill:ms excel']) expect(got.some(x => x.toLowerCase().startsWith(w)), `chip ${w} in ${got}`)
  await vp.scrollIntoViewIfNeeded(); await shot('12-voice-chips-en')
  await vp.locator('[data-testid="voice-chip"][data-value="ms excel"]').getByTestId('voice-chip-remove').click()
  expect((await vals()).length === got.length - 1, 'one chip removed')
  await vp.getByTestId('voice-confirm').click()
  await vp.getByTestId('voice-added').waitFor()
  const facts = page.getByTestId('facts')
  await page.waitForFunction(() => /self-reported/.test(document.querySelector('[data-testid="facts"]')?.textContent ?? ''))
  expect(await facts.locator('li', { hasText: 'self-reported' }).count() >= 2 && await facts.locator('li', { hasText: 'self-reported' }).filter({ hasText: /excel/i }).count() === 0, 'self-reported facts saved, but not the removed Excel chip')
  await shot('13-voice-confirmed-en')
  step('9 voice (en): typed, read, removed the Excel chip, confirmed: facts show self-reported')

  // 10. VOICE, Hindi: labels, a Devanagari utterance, remove, confirm
  await lang('hi')
  await vp.getByRole('heading', { name: 'अपने बारे में बताइए' }).waitFor()
  await vp.getByTestId('voice-text').fill(HINDI)
  await vp.getByTestId('voice-extract').click()
  await chips.first().waitFor()
  const hv = await vals()
  expect(hv.length >= 2, 'Hindi utterance read to chips: ' + hv)
  await stray('voice panel', vp, [HINDI])
  await vp.scrollIntoViewIfNeeded(); await shot('14-voice-chips-hi')
  await chips.first().getByTestId('voice-chip-remove').click()
  await vp.getByTestId('voice-confirm').click()
  await vp.getByTestId('voice-added').waitFor()
  await stray('voice panel (after confirm)', vp, [HINDI])
  await shot('15-voice-confirmed-hi')
  step('10 voice (hi): Devanagari utterance read, one chip removed, confirmed: ' + hv.join(' | '))
  await lang('en')
  noApi('voice')
  expect(apiCalls.length === 0, 'no /api/ call at any point')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts()[0]?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
if (apiCalls.length) problems.push('/api/ calls made in mock mode: ' + apiCalls.join('; '))
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors, page errors or /api/ calls. Screenshots: ${out}`)
