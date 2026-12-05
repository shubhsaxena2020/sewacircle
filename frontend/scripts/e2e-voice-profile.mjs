// E2E of the "Tell us about yourself" voice / Hinglish profile builder against the REAL stack (no mock): reset, upload the sample resume, type a Hinglish
// utterance (nothing is sent yet), Read my words -> chips that each quote their span, nothing saved, remove one chip, Confirm -> the profile shows the kept facts
// (marked self-reported) and not the removed one, Hindi labels; then the microphone variants with a stub window.SpeechRecognition (fills the box, error and
// unsupported browsers keep the typed box working).
// Same pattern as e2e-whatif.mjs: starts uvicorn (SEWA_LLM_MODE=replay: the first utterance replays the committed model answer from backend/data/llm_cache, i.e. the stage path with the span gate and rules top-up; words with no cached answer fall back to the rules reader) and vite itself at BelowNormal and kills them by PID.
// Run from frontend/:  node scripts/e2e-voice-profile.mjs
// Env: SEWA_PYTHON, E2E_STATE, SCREENSHOT_DIR (default ../docs/screens/voice), API_PORT (8066), WEB_PORT (5201). If BASE_URL is set, that
// already-running stack is used and no servers are started.
import { chromium } from '@playwright/test'
import { spawn, execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync, openSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API_PORT = process.env.API_PORT ?? '8066'
const WEB_PORT = process.env.WEB_PORT ?? '5201'
const external = Boolean(process.env.BASE_URL)
const base = process.env.BASE_URL ?? `http://localhost:${WEB_PORT}`
const repoPy = path.resolve('..', '.venv', 'Scripts', 'python.exe')
const python = process.env.SEWA_PYTHON ?? (existsSync(repoPy) ? repoPy : 'C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe')
const state = process.env.E2E_STATE ?? path.join(os.tmpdir(), 'sewa-e2e-voice-state')
const out = path.resolve(process.env.SCREENSHOT_DIR ?? path.join('..', 'docs', 'screens', 'voice'))
const backendDir = path.resolve('..', 'backend')
const resume = path.resolve(backendDir, 'app', 'portal', 'data', 'sample_resume_class12.txt')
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

const UTTERANCE = 'maine 2 saal tuition padhaya, Excel aata hai, Kanpur mein rehta hoon'
const HINDI = 'मैंने 2 साल ट्यूशन पढ़ाया, मुझे एक्सेल और टैली आता है, मैं लखनऊ में रहता हूँ'
const problems = []
const log = []
let browser
try {
  if (!external) {
    launch(python, ['-m', 'uvicorn', 'app.main:app', '--port', API_PORT], { cwd: backendDir, env: { ...process.env, SEWA_LLM_MODE: 'replay', SEWA_DATA_DIR: state } }, 'uvicorn.log')
    launch(process.execPath, ['node_modules/vite/bin/vite.js', '--port', WEB_PORT, '--strictPort'], { cwd: process.cwd(), env: { ...process.env, SEWA_API_PORT: API_PORT } }, 'vite.log')
    await waitUp(`http://127.0.0.1:${API_PORT}/api/health`)
  }
  await waitUp(base + '/api/health'); await waitUp(base + '/')

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
  const YOUTH = 'e2e-voice-youth'
  await context.addInitScript(id => { localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', id) }, YOUTH)
  const voiceReqs = []
  const watch = pg => {
    pg.on('pageerror', e => problems.push('pageerror: ' + e.message))
    pg.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
    pg.on('request', r => { if (r.url().includes('/profile/voice/')) voiceReqs.push(r.method() + ' ' + new URL(r.url()).pathname.split('/').pop()) })
    pg.on('response', r => {
      const s = r.status(), u = r.url()
      if (s < 400 || /\.(woff2?|ttf)(\?|$)/.test(u)) return
      if (s === 404 && /\/api\/(portal\/profile|agent\/mandate)\?/.test(u)) return
      problems.push(`HTTP ${s} ${u}`)
    })
  }
  const page = await context.newPage()
  watch(page)
  const step = name => { log.push(name); console.log('ok  ' + name) }
  const expect = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg) }
  const shot = (pg, name) => pg.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
  const go = async (pg, p) => { await pg.goto(`${base}${p}`, { waitUntil: 'load' }); await pg.waitForSelector('main h1') }
  const profileApi = async () => (await (await page.request.get(base + '/api/portal/profile?youth_id=' + YOUTH)).json())
  const panel = pg => pg.getByTestId('voice-panel')
  const chips = pg => panel(pg).getByTestId('voice-chip')
  const values = async pg => (await chips(pg).evaluateAll(els => els.map(e => e.getAttribute('data-kind') + ':' + e.getAttribute('data-value'))))

  // 1. reset
  await go(page, '/')
  expect((await page.request.post(base + '/api/demo/reset', { headers: { 'X-Demo-Role': 'organiser' } })).ok(), 'demo reset')
  step('1 demo reset')

  // 2. a profile to confirm into: the sample resume
  await go(page, '/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  await page.locator('label.field', { hasText: 'District' }).locator('input').fill('Lucknow')
  await page.locator('label.field', { hasText: 'Education' }).locator('select').selectOption('class12')
  await page.getByTestId('resume-file').setInputFiles(resume)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor()
  const before = await profileApi()
  expect(!before.skills.includes('ms excel') && !before.facts.some(f => f.source), 'sample resume has no voice facts and no excel yet')
  step('2 sample resume uploaded (' + before.facts.length + ' facts)')

  // 3. type the utterance: the box is visible, the Read button is the only way anything is sent
  expect(await panel(page).getByRole('heading', { name: 'Tell us about yourself' }).isVisible(), 'panel heading')
  await panel(page).getByTestId('voice-text').fill(UTTERANCE)
  await page.waitForTimeout(400)
  expect(voiceReqs.length === 0, 'typing sends nothing: ' + voiceReqs)
  await panel(page).scrollIntoViewIfNeeded()
  await shot(page, '01-typed'); step('3 typed a Hinglish utterance, no voice request yet')

  // 4. Read my words -> chips, each with its span, every span literally in the box; nothing saved
  await panel(page).getByTestId('voice-extract').click()
  await chips(page).first().waitFor()
  expect(voiceReqs.join() === 'POST extract', 'exactly one extract call: ' + voiceReqs)
  const got = await values(page)
  for (const w of ['experience:Tutoring', 'skill:tutoring', 'skill:ms excel', 'location:Kanpur Nagar']) expect(got.includes(w), `chip ${w} in ${got}`)
  const spans = await panel(page).getByTestId('voice-span').allInnerTexts()
  expect(spans.length === got.length && spans.every(s => UTTERANCE.includes(s)), 'every chip shows a span that is literally in the words: ' + JSON.stringify(spans))
  expect(spans.includes('maine 2 saal tuition padhaya') && spans.includes('Kanpur mein rehta hoon'), 'spans: ' + JSON.stringify(spans))
  const note1 = await panel(page).getByTestId('voice-note').innerText()   // replay mode: the answer is a saved one, so the note must say so, never "Read by the AI model"
  expect(/AI model answer \(saved earlier\), checked by simple rules/.test(note1) && !/Read by the AI model/.test(note1), 'the note says it is a saved answer: ' + note1)
  expect(await panel(page).getByTestId('voice-note').getAttribute('data-ai-source') === 'saved' && await panel(page).getByTestId('voice-saved-tag').count() === 1, 'saved tag and data-ai-source=saved')
  const afterRead = await profileApi()
  expect(JSON.stringify(afterRead) === JSON.stringify(before), 'reading the words saved nothing')
  await panel(page).scrollIntoViewIfNeeded()
  await shot(page, '02-chips-with-spans'); step('4 chips with spans: ' + got.join(' | '))

  expect(await panel(page).getByTestId('voice-unused').count() === 0, 'the saved sentence is fully read, so there is no "Not used" line')

  // 4b. (5 Dec red-team B4) a Hinglish sentence the rules read only in part: nurse and Lucknow are kept, and the one word nobody could use is SHOWN, not dropped.
  // A second page (not watched for the one-extract-call check above); reading saves nothing. Replay mode, cache miss -> the rules reader.
  const page2 = await context.newPage()
  await go(page2, '/profile')
  await panel(page2).getByTestId('voice-text').fill('mujhe gaadi chalana aata hai aur main nurse hoon, Lucknow me, pilot bhi')
  await panel(page2).getByTestId('voice-extract').click()
  await chips(page2).first().waitFor()
  const got2 = await values(page2)
  for (const w of ['skill:driving', 'skill:nursing basics', 'location:Lucknow']) expect(got2.includes(w), `chip ${w} in ${got2}`)
  expect(await panel(page2).getByTestId('voice-note').getAttribute('data-ai-source') === 'rules', 'rules reader (no model)')
  const unused = (await panel(page2).getByTestId('voice-unused').innerText()).trim()
  expect(unused === 'Not used: pilot', 'the Not used line names the unread word: ' + unused)
  await panel(page2).scrollIntoViewIfNeeded()
  await shot(page2, '02b-not-used'); await page2.close(); step('4b rules read nurse + Lucknow; "' + unused + '" shown')

  // 5. remove the Excel chip
  await panel(page).locator('[data-testid="voice-chip"][data-value="ms excel"]').getByTestId('voice-chip-remove').click()
  expect(!(await values(page)).includes('skill:ms excel') && (await values(page)).length === got.length - 1, 'one chip fewer, the Excel chip gone')
  await shot(page, '03-excel-removed'); step('5 removed the Excel chip')

  // 6. Confirm -> the profile shows the kept facts, marked self-reported, and not the removed one
  await panel(page).getByTestId('voice-confirm').click()
  await panel(page).getByTestId('voice-added').waitFor()
  expect(voiceReqs.join() === 'POST extract,POST confirm', 'extract then confirm: ' + voiceReqs)
  const facts = page.getByTestId('facts')
  await facts.locator('li', { hasText: 'Tutoring (2 saal)' }).waitFor()
  expect(await facts.locator('li', { hasText: 'self-reported' }).count() >= 2, 'new facts carry the self-reported badge')
  expect(await facts.locator('li', { hasText: /excel/i }).count() === 0, 'no Excel fact')
  const after = await profileApi()
  const mine = after.facts.filter(f => f.source)
  expect(mine.length >= 2 && mine.every(f => f.source === 'typed' && f.verified === false && f.source_lines.length === 0 && f.quote), 'stored facts are typed, unverified and quote the words: ' + JSON.stringify(mine))
  expect(mine.some(f => f.quote === 'maine 2 saal tuition padhaya') && !after.skills.includes('ms excel') && after.skills.includes('tutoring'), 'kept chips saved, removed one not: ' + after.skills)
  expect(after.district === 'Kanpur Nagar' && await page.locator('label.field', { hasText: 'District' }).locator('input').inputValue() === 'Kanpur Nagar', 'district moved to Kanpur Nagar')
  expect(after.facts.length === before.facts.length + mine.length && (await panel(page).getByTestId('voice-text').inputValue()) === '', 'panel cleared after confirm')
  await facts.locator('li', { hasText: 'Tutoring (2 saal)' }).locator('button').click()
  expect(/2 saal tuition padhaya/.test(await page.getByTestId('fact-quote').innerText()), 'selecting the fact shows the words it came from')
  await page.getByTestId('facts').scrollIntoViewIfNeeded()
  await shot(page, '04-confirmed-facts'); step('6 confirm saved ' + mine.length + ' self-reported facts, not the Excel chip; district Kanpur Nagar')

  // 7. Hindi: panel labels, then a Devanagari utterance read to chips with Hindi kind labels (not confirmed)
  await page.locator('.lang-button').click()
  await panel(page).getByRole('heading', { name: 'अपने बारे में बताइए' }).waitFor()
  expect(await panel(page).getByTestId('voice-extract').innerText() === 'मेरे शब्द पढ़ें', 'Hindi read button')
  expect(/आपके शब्द/.test(await panel(page).locator('label.field span').first().innerText()), 'Hindi textarea label')
  expect(await panel(page).getByTestId('voice-text').getAttribute('placeholder') === 'यहाँ लिखें, या "बोलिए" दबाकर बोलें', 'Hindi placeholder')
  await panel(page).getByTestId('voice-text').fill(HINDI)
  await panel(page).getByTestId('voice-extract').click()
  await chips(page).first().waitFor()
  const hv = await values(page)
  for (const w of ['experience:Tutoring', 'skill:ms excel', 'skill:tally', 'location:Lucknow']) expect(hv.includes(w), `Hindi chip ${w} in ${hv}`)
  expect((await chips(page).first().innerText()).includes('अनुभव') || (await panel(page).innerText()).includes('कौशल'), 'chip kind labels are Hindi')
  const note2 = await panel(page).getByTestId('voice-note').innerText()
  expect(/AI मॉडल का पहले सहेजा गया उत्तर/.test(note2) && !/AI मॉडल ने पढ़ा/.test(note2), 'Hindi note says saved earlier: ' + note2)
  expect(await panel(page).getByTestId('voice-confirm').innerText() === 'पुष्टि करें और प्रोफ़ाइल में जोड़ें', 'Hindi confirm button')
  await panel(page).scrollIntoViewIfNeeded()
  await shot(page, '05-hindi'); step('7 Hindi labels and a Devanagari utterance: ' + hv.join(' | '))
  await page.locator('.lang-button').click()
  await panel(page).getByRole('heading', { name: 'Tell us about yourself' }).waitFor()

  // 8. the microphone, faked: a stub SpeechRecognition that "hears" a fixed sentence fills the box; reading still waits for the button
  const stub = mode => {
    class Rec {
      constructor() { this.onresult = null; this.onerror = null; this.onend = null; window.__rec = this }
      start() {
        window.__recLang = this.lang
        setTimeout(() => {
          if (window.__mode === 'denied') this.onerror?.({ error: 'not-allowed' })
          else this.onresult?.({ results: [{ isFinal: true, 0: { transcript: 'maine 2 saal tuition padhaya' } }, { isFinal: false, 0: { transcript: 'Excel aata hai' } }] })
          this.onend?.()
        }, 50)
      }
      stop() { this.onend?.() } abort() {}
    }
    window.__mode = mode
    if (mode === 'none') { delete window.SpeechRecognition; delete window.webkitSpeechRecognition } else { window.SpeechRecognition = Rec; window.webkitSpeechRecognition = Rec }
  }
  const micPage = async (mode, url = '/profile') => {
    const pg = await context.newPage(); watch(pg)
    await pg.addInitScript(stub, mode)
    await go(pg, url); await panel(pg).waitFor()
    return pg
  }
  voiceReqs.length = 0
  const mic = await micPage('works')
  await panel(mic).getByTestId('voice-lang-hi-IN').click()
  await panel(mic).getByTestId('voice-mic').click()
  await mic.waitForFunction(() => document.querySelector('[data-testid="voice-text"]')?.value.includes('Excel aata hai'))
  expect(await panel(mic).getByTestId('voice-text').inputValue() === 'maine 2 saal tuition padhaya Excel aata hai', 'the box was filled with what was heard: ' + await panel(mic).getByTestId('voice-text').inputValue())
  expect(await mic.evaluate(() => window.__recLang) === 'hi-IN', 'the recogniser used the chosen speech language')
  expect(voiceReqs.length === 0, 'speaking sends nothing: ' + voiceReqs)
  await panel(mic).getByTestId('voice-text').fill((await panel(mic).getByTestId('voice-text').inputValue()) + ', Kanpur mein rehta hoon')   // typing still edits it
  await panel(mic).getByTestId('voice-extract').click()
  await chips(mic).first().waitFor()
  expect(voiceReqs.join() === 'POST extract' && (await values(mic)).includes('location:Kanpur Nagar') && (await values(mic)).includes('skill:ms excel'), 'then Read my words reads it: ' + await values(mic))
  await panel(mic).scrollIntoViewIfNeeded()
  await shot(mic, '06-mic-stub-fills-box'); step('8 stub microphone filled the box, nothing sent until Read my words')
  await mic.close()

  // 9. mic denied and mic unsupported: a message, and the typed box still reads
  for (const [mode, re, name] of [['denied', /microphone is blocked/i, '07-mic-denied'], ['none', /cannot listen to speech/i, '08-mic-unsupported']]) {
    const pg = await micPage(mode)
    if (mode === 'denied') await panel(pg).getByTestId('voice-mic').click()
    else expect(await panel(pg).getByTestId('voice-mic').count() === 0, 'no mic button when unsupported')
    await panel(pg).getByTestId('voice-mic-msg').waitFor()
    expect(re.test(await panel(pg).getByTestId('voice-mic-msg').innerText()), mode + ' message: ' + await panel(pg).getByTestId('voice-mic-msg').innerText())
    await panel(pg).getByTestId('voice-text').fill(UTTERANCE)
    await panel(pg).getByTestId('voice-extract').click()
    await chips(pg).first().waitFor()
    expect((await values(pg)).includes('skill:ms excel'), mode + ': typing still works')
    await panel(pg).scrollIntoViewIfNeeded()
    await shot(pg, name); await pg.close()
  }
  step('9 mic denied and mic unsupported: message shown, typed box still reads')
} catch (e) {
  problems.push(String(e.stack ?? e))
  try { const pg = browser?.contexts()[0]?.pages()[0]; await pg?.screenshot({ path: path.join(out, 'e2e-failure.png') }) } catch { /* ignore */ }
} finally {
  await browser?.close().catch(() => undefined)
  killAll()
}
await writeFile(path.join(out, 'RESULT.txt'), log.map(l => 'ok  ' + l).join('\n') + (problems.length ? '\nFAILED\n' + problems.join('\n') : '\nPASSED') + '\n').catch(() => undefined)
if (problems.length) { console.error('\nE2E FAILED (' + log.length + ' steps passed)\n' + problems.join('\n')); process.exit(1) }
console.log(`\nE2E PASSED: ${log.length} steps, no console errors or unexpected HTTP errors. Screenshots: ${out}`)
