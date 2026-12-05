// Timed LIVE dry run of the stage demo path: REAL backend (uvicorn) + REAL vite + REAL model through the provider chain. No ?mock=1.
// Run from frontend/:
//   BASE_URL=http://localhost:5299 RUN_LABEL=live node ../docs/v8/dryrun/live.mjs
// The backend decides live vs warm (SEWA_LLM_MODE=live or record); this script only labels the run and writes timings-<label>.json.
// Every step is timed with performance.now(); a failing step is recorded and the run continues so one break does not hide the rest.
// Steps that call the model are tagged ai:true; the label the UI shows for them is read from the page, never typed in here.
import path from 'node:path'
import { createRequire } from 'node:module'
// Resolve playwright from the frontend/ working directory (this script lives outside frontend/).
const { chromium } = createRequire(path.resolve('package.json'))('@playwright/test')
import { mkdir, writeFile } from 'node:fs/promises'

const base = process.env.BASE_URL ?? 'http://localhost:5299'
const runLabel = process.env.RUN_LABEL ?? 'live'
const outDir = path.resolve(process.env.OUT_DIR ?? path.join('..', 'docs', 'v8', 'dryrun'))
const shots = path.join(outDir, runLabel === 'live' ? 'shots-live' : `shots-${runLabel}`)
const fixture = path.resolve('scripts', 'fixtures', 'sample-resume.txt')
await mkdir(shots, { recursive: true })

const gpu = process.env.DRY_GPU !== '0'
const browser = await chromium.launch(gpu ? { headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] } : { headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
await page.addInitScript(() => { if (!localStorage.getItem('sewa-role')) localStorage.setItem('sewa-role', 'organiser'); localStorage.setItem('sewa-youth-id', 'dry-youth') })
const problems = []
page.on('pageerror', e => problems.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console.error: ' + m.text()) })
page.on('response', r => { if (r.status() >= 400 && !/\/@fs\/.*\.(woff2?|ttf)$/.test(r.url())) problems.push('HTTP ' + r.status() + ' ' + r.url()) })

// Time every /api call (request start to response finish) so the table can say how much of a step is the backend.
const apiCalls = []
const started = new Map()
page.on('request', r => { if (r.url().includes('/api/')) started.set(r, performance.now()) })
page.on('requestfinished', r => { const t0 = started.get(r); if (t0 !== undefined) apiCalls.push({ method: r.method(), url: new URL(r.url()).pathname, ms: Math.round(performance.now() - t0), step: rows.length + 1 }) })

const rows = []
let beat = ''
const step = async (name, fn, { ai = false, note } = {}) => {
  const t0 = performance.now()
  let ok = true, error = null, label = null
  try { label = (await fn()) ?? null } catch (e) { ok = false; error = String(e.message ?? e).split('\n')[0].slice(0, 300) }
  const ms = Math.round(performance.now() - t0)
  rows.push({ n: rows.length + 1, beat, step: name, ms, ok, error, ai, label, note: note ?? null })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${String(ms).padStart(6)} ms  [${beat}] ${ai ? '(AI) ' : ''}${name}${label ? '  => ' + label : ''}${error ? '  -> ' + error : ''}`)
}
const shot = n => page.screenshot({ path: path.join(shots, n + '.png'), animations: 'disabled' }).catch(() => undefined)
const go = async p => { await page.goto(`${base}${p}`, { waitUntil: 'load' }); await page.waitForSelector('main h1, main h2', { timeout: 20000 }) }
const setRole = async role => { await page.selectOption('select[aria-label^="Demo role"]', role) }
const text = async loc => ((await loc.first().innerText()).replace(/\s+/g, ' ').trim())
const T = 20000, TAI = 150000   // a model call has a 120 s timeout inside the backend, so wait longer than that for the AI steps
const hdr = { 'X-Demo-Role': 'organiser' }

// ---- Setup (NOT timed, not part of the stage path): clean state, then 8 synthetic youth applied to one workshop so team-up has applicants.
await context.request.post(`${base}/api/demo/reset`, { headers: hdr })
const skills = ['documentation_reporting', 'event_coordination', 'photography_video', 'graphic_design', 'teaching_literacy', 'first_aid']
for (let i = 1; i <= 8; i++) {
  const yid = `team-y-${String(i).padStart(3, '0')}`
  await context.request.put(`${base}/api/portal/profile`, { headers: hdr, data: { youth_id: yid, age: 19 + (i % 4), district: i % 2 ? 'Lucknow' : 'Kanpur Dehat', skills: [skills[i % 6], skills[(i + 2) % 6]] } })
  await context.request.post(`${base}/api/portal/apply`, { headers: { 'X-Demo-Role': 'volunteer' }, data: { youth_id: yid, opportunity_id: 'opp-ws-digital' } })
}

// ---- Beat 1: V0 core leads (Story page)
beat = '1 V0 story'
await step('open / (Story)', async () => { await go('/'); await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: T }) })
await step('click "Plan the crew" -> crew shown', async () => { await page.getByRole('button', { name: 'Plan the crew' }).click(); await page.locator('#crew .meta').waitFor({ timeout: T }) })
await step('verdict section visible (READY)', async () => { await page.locator('#verdict').scrollIntoViewIfNeeded(); await page.locator('#verdict').waitFor({ timeout: T }); await shot('b1-verdict') })
await step('gap section: NOT READY + recruit request (real backend)', async () => {
  await page.locator('#gap').scrollIntoViewIfNeeded(); await page.locator('#gap .recruit li').first().waitFor({ timeout: T }); await shot('b1-gap')
})
await step('click drop a volunteer -> result', async () => { await page.locator('#dropout').scrollIntoViewIfNeeded(); await page.locator('#dropout .btn').click(); await page.locator('#dropout .drop-result').waitFor({ timeout: T }); await shot('b1-dropout') })

// ---- Beat 1b: Console, roles, crew, evidence card, ledger verify
beat = '1b V0 console'
await step('open /console', async () => { await go('/console') })
await step('Hindi sample -> Extract roles -> draft shown', async () => {
  await page.getByRole('button', { name: 'Hindi sample' }).click()
  await page.getByRole('button', { name: 'Extract roles' }).click()
  await page.getByRole('heading', { name: 'Review the AI draft' }).waitFor({ timeout: TAI }); await shot('b1b-roles')
  return await text(page.locator('.info-strip'))
}, { ai: true })
await step('Build crew -> crew board', async () => { await page.getByRole('button', { name: 'Build crew', exact: true }).click(); await page.locator('.crew-board').waitFor({ timeout: T }); await shot('b1b-crew') })
await step('Evidence tab -> Draft contribution cards', async () => {
  const nav = page.getByRole('navigation', { name: 'Organiser console' })
  await nav.getByRole('button', { name: /Evidence/ }).click()
  await page.getByLabel('Host notes').fill('The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5.')
  for (const f of await page.locator('.attendance-row input[type="number"]').all()) await f.fill('5')
  await page.getByRole('button', { name: 'Draft contribution cards' }).click(); await page.locator('.contribution-card').first().waitFor({ timeout: TAI }); await shot('b1b-evidence')
  return await text(page.locator('.contribution-card .card-top'))
}, { ai: true })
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

// ---- Beat 2: pathway (profile, resume, voice profile, locked fellowship, interview, host confirm, unlock)
beat = '2 pathway'
await step('open /profile, fill age and interests', async () => {
  await go('/profile')
  await page.locator('label.field', { hasText: 'Age' }).locator('input').fill('19')
  for (const n of ['Education', 'Health']) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Sat morning' }).click()
})
await step('upload resume -> facts (rule parser)', async () => {
  await page.getByTestId('resume-file').setInputFiles(fixture)
  await page.getByRole('button', { name: 'Upload and read resume' }).click()
  await page.getByTestId('facts').locator('li').first().waitFor({ timeout: TAI }); await shot('b2-facts')
}, { note: 'resume parse is rules-only unless SEWA_PORTAL_LLM=1 (not set here); no model call on this step' })
beat = 'W2 voice profile'
await step('Hinglish "Read my words" -> chips', async () => {
  await page.getByTestId('voice-panel').scrollIntoViewIfNeeded()
  await page.getByTestId('voice-text').fill('Main 19 saal ki hoon, Kanpur Dehat se. Maine do saal tak gaon ke bachchon ko padhaya aur main Excel aur Canva chala leti hoon. Mujhe health camp mein volunteer karna accha lagta hai.')
  await page.getByTestId('voice-extract').click()
  await page.getByTestId('voice-result').waitFor({ timeout: TAI }); await shot('w2-voice')
  const src = await page.getByTestId('voice-result').getAttribute('data-source')
  return `data-source=${src}; ` + await text(page.getByTestId('voice-note')) + `; chips=${await page.getByTestId('voice-chip').count()}`
}, { ai: true })
await step('voice: Confirm chips -> added to profile', async () => { await page.getByTestId('voice-confirm').click(); await page.getByTestId('voice-added').waitFor({ timeout: T }) })
beat = '2 pathway'
await step('open /pathway: 6 types, locked fellowship', async () => {
  await go('/pathway'); await page.locator('.pw-card').first().waitFor({ timeout: T })
  await page.locator('.pw-card[data-type="fellowship"][data-locked="true"]').first().waitFor({ timeout: T }); await shot('b2-pathway')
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
beat = 'W2 mock interview'
await step('Practise interview -> questions shown', async () => {
  await page.locator('.pw-card[data-locked="false"]').filter({ has: page.getByTestId('practise-btn') }).first().getByTestId('practise-btn').click()
  await page.getByTestId('mi-q').first().waitFor({ timeout: TAI }); await shot('w2-interview-q')
  return await text(page.getByTestId('mi-basis'))
}, { ai: true })
await step('type an answer -> Score it -> feedback', async () => {
  await page.getByTestId('mi-answer').first().fill('I helped run a small health awareness camp in my village in March. I handed out leaflets, kept the attendance sheet and explained hand washing to about 40 people in Hindi. It taught me to stay calm and to check the numbers twice.')
  await page.getByTestId('mi-score').first().click()
  await page.getByTestId('mi-result').first().waitFor({ timeout: TAI }); await shot('w2-interview-score')
  const c = await page.getByTestId('mi-comment').count()
  return `score=${await page.getByTestId('mi-score-value').first().innerText()}; model comment shown=${c > 0}${c > 0 ? ': ' + await text(page.getByTestId('mi-comment')) : ''}`
}, { ai: true })
await step('close interview panel', async () => { await page.getByTestId('mi-close').click() })
beat = '2 pathway'
await step('host confirms 14 h (role switch + form)', async () => {
  await setRole('host'); await go('/profile')
  const sel = page.locator('.pf-host label', { hasText: 'Drive or opportunity' }).locator('select')
  await sel.selectOption({ index: 1 })
  await page.locator('.pf-host label', { hasText: 'Hours' }).locator('input').fill('14')
  await page.locator('.pf-host label', { hasText: 'Role performed' }).locator('input').fill('Hygiene volunteer')
  await page.locator('.pf-host label', { hasText: 'Skills shown' }).locator('input').fill('hygiene, communication')
  await page.getByRole('button', { name: 'Confirm hours' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid=record-hours]')?.textContent === '14', null, { timeout: T })
})
await step('/pathway: fellowship unlocked', async () => {
  await setRole('organiser'); await go('/pathway')
  await page.locator('.pw-card[data-type="fellowship"][data-locked="false"]').first().waitFor({ timeout: T }); await shot('b2-unlocked')
})
beat = 'W2 schemes'
await step('open /schemes -> verdict groups', async () => { await go('/schemes'); await page.getByTestId('schemes-disclaimer').waitFor({ timeout: T }); await page.locator('.sc-layout').waitFor({ timeout: T }); await shot('w2-schemes') })
await step('schemes: answer one question -> re-check', async () => {
  await page.locator('.sc-ask button.pick').first().click()
  await page.waitForFunction(() => document.querySelector('.sc-layout')?.getAttribute('data-busy') === 'false', null, { timeout: T })
})

// ---- Beat 3: scam shield (post, then Trust page)
beat = '3 scam shield'
await step('/post: post the scam self-test posting -> held', async () => {
  await go('/post')
  await page.getByTestId('post-type').selectOption('job')
  await page.getByLabel('Title', { exact: true }).fill('Sample: Back-office helper (pre-stage AI check)')
  await page.getByLabel('Organisation name').fill('Selftest Desk (sample)')
  await page.locator('label.field', { hasText: /^Mode/ }).locator('select').selectOption('remote')
  await page.getByLabel('Summary').fill('Simple data work. Before your first assignment the coordinator asks every new joiner to cover the laptop lease by UPI; the lease amount is returned with your first month's pay.')
  await page.getByLabel('Pay type').selectOption('salary')
  await page.getByLabel('Pay from (Rs)').fill('15000'); await page.getByLabel('Pay up to (Rs)').fill('15000')
  await page.getByLabel('Minimum age').fill('18')
  const resp = page.waitForResponse(r => r.url().endsWith('/api/portal/opportunities') && r.request().method() === 'POST', { timeout: TAI })
  const t0 = performance.now()
  await page.getByRole('button', { name: 'Post it' }).click()
  const r = await resp; const j = await r.json()
  await Promise.race([page.getByTestId('post-held').waitFor({ timeout: TAI }), page.getByTestId('posted').waitFor({ timeout: TAI })])
  await shot('b3-post')
  return `POST answered in ${Math.round(performance.now() - t0)} ms; response scam_check="${j.scam_check}", held=${j.held}, ai model=${j.ai_review?.model ?? 'none'}`
}, { ai: true, note: 'the form fill is part of this step\'s time only up to the click; see api_calls for the POST duration' })
await step('open /trust: held posting + check badge', async () => {
  await go('/trust'); await page.getByTestId('scam-held').locator('li').first().waitFor({ timeout: T }); await shot('b3-trust')
  const badges = await page.getByTestId('scam-check').allInnerTexts()
  if (badges.length === 0) throw new Error('no scam-check badge on the Trust page')
  return badges.map(b => b.replace(/\s+/g, ' ').trim()).join(' | ')
})

// ---- Beat 4: Seva Passport QR
beat = '4 passport'
let href = null
await step('/profile: Issue my passport -> QR', async () => {
  await go('/profile'); await page.getByRole('button', { name: 'Issue my passport' }).click(); await page.getByTestId('passport-qr').waitFor({ timeout: T })
  const ok = await page.getByTestId('passport-qr').evaluate(img => img.complete && img.naturalWidth > 0); if (!ok) throw new Error('QR did not render')
  href = await page.getByTestId('verify-link').getAttribute('href'); await page.getByTestId('passport-card').scrollIntoViewIfNeeded(); await shot('b4-passport')
})
await step('open verify link -> Valid', async () => {
  const u = new URL(href, base)
  await page.goto(u.toString(), { waitUntil: 'load' })
  await page.getByTestId('verify-result').filter({ hasText: 'Valid' }).waitFor({ timeout: T }); await shot('b4-verify')
})

// ---- W2 team-up (organiser, /applicants)
beat = 'W2 team-up'
await step('open /applicants (Teams panel)', async () => { await go('/applicants'); await page.getByTestId('teams-panel').waitFor({ timeout: T }) })
await step('pick workshop with 8 applicants -> Form teams -> team cards', async () => {
  await page.getByTestId('teams-select').selectOption('opp-ws-digital')
  await page.getByTestId('teams-size').selectOption('4')
  await page.getByTestId('teams-form').click()
  await page.getByTestId('team-card').first().waitFor({ timeout: TAI }); await page.getByTestId('teams-panel').scrollIntoViewIfNeeded(); await shot('w2-teams')
  return `${await page.getByTestId('team-card').count()} team cards, ${await page.getByTestId('team-member').count()} members`
})
await step('Confirm teams', async () => { await page.getByTestId('teams-confirm').click(); await page.getByTestId('teams-confirmed').waitFor({ timeout: T }) })

// ---- Beat 5: agent overnight digest, truth gate
beat = '5 agent + truth gate'
await step('open /agent, tick consent, save mandate', async () => {
  await go('/agent'); await page.getByTestId('consent').check(); await page.getByRole('button', { name: 'Save mandate' }).click(); await page.getByText('Mandate saved').waitFor({ timeout: T })
})
await step('Research my field', async () => { await page.getByRole('button', { name: 'Research my field' }).click(); await page.getByTestId('provider').waitFor({ timeout: TAI }); return await text(page.getByTestId('provider')) })
await step('Run overnight -> digest (tailoring)', async () => {
  await page.getByRole('button', { name: 'Run overnight' }).click(); await page.locator('.dg-applied').first().waitFor({ timeout: TAI }); await page.locator('.ag-digest').scrollIntoViewIfNeeded(); await shot('b5-digest')
}, { note: 'tailoring in the agent run is the rules path (agent.py calls tailor() without use_llm), so no model call here' })
await step('held (fabricated) resume: red line + HELD badge', async () => {
  if (await page.locator('.dg-held_by_truth_gate').count() === 0) throw new Error('no truth-gate-held item in this real-backend digest: the rules tailoring never fabricates, so the red-line contrast is only reachable in mock mode')
  await page.locator('.dg-held_by_truth_gate').getByRole('button', { name: 'View tailored resume' }).first().click({ timeout: 5000 })
  await page.locator('.ag-lines li.line-bad').first().waitFor({ timeout: T }); await page.getByTestId('tailored-viewer').scrollIntoViewIfNeeded(); await shot('b5-held')
})
await step('applied resume: PASS + fact chip hover', async () => {
  const v = page.getByTestId('tailored-viewer'); if (await v.count()) await v.getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'View tailored resume' }).click()
  await page.getByTestId('gate-badge').waitFor({ timeout: T }); await page.locator('.fact-chip').first().hover()
  return await text(page.getByTestId('gate-badge'))
})
await step('withdraw one application', async () => {
  const v = page.getByTestId('tailored-viewer'); if (await v.count()) await v.getByRole('button', { name: 'Close' }).click()
  await page.locator('.dg-applied li').first().getByRole('button', { name: 'Withdraw' }).click(); await page.locator('.dg-withdrawn').first().waitFor({ timeout: T })
})

await browser.close()
const slow = rows.filter(r => r.ms > 5000), failed = rows.filter(r => !r.ok)
const result = { base, run: runLabel, gpu, mode: 'real backend + real vite (no ?mock=1)', viewport: '1440x900 headless chromium', total_ms: rows.reduce((a, r) => a + r.ms, 0), steps: rows, over_5s: slow.map(r => ({ step: r.step, ms: r.ms })), failed: failed.map(r => ({ step: r.step, error: r.error })), api_calls_over_500ms: apiCalls.filter(c => c.ms > 500), page_problems: problems }
await writeFile(path.join(outDir, `timings-${runLabel}.json`), JSON.stringify(result, null, 2))
console.log(`\n${rows.length} steps, ${slow.length} over 5 s, ${failed.length} failed, ${problems.length} page problems, total ${result.total_ms} ms`)
