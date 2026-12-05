// In-memory mock of /api/portal/* and /api/agent/* (+ the placeholder endpoints). Used when api.ts MOCK is on (?mock=1).
// State is kept in memory and mirrored to sessionStorage so a refresh in demo mode does not lose it. All shapes follow models.py.
import { ApiError } from './api'
import type { AgentAction, AgentActionKind, DigestItem, Fact, FactKind, Mandate, MatchPart, OppMatch, OppType, Opportunity, Org, Passport, Profile, ResearchResult, TailoredResume, VerifiedEntry, VoiceChip } from './portalTypes'
import { EDUCATION_ORDER } from './portalTypes'
import { permissionFor, SIM_BASE_DATE } from './pathwayLogic'
import { mockInterview } from './mockInterview'
import { HOLD_REASON, HOLD_TITLE, scanPosting } from './scamLogic'
import { mockTeamsRoute, resetMockTeams } from './mockTeams'
import type { WhatIfChips, WhatIfResult, WhatIfWay } from './whatifLogic'
import { keepGoodChips, mergeVoiceChips, mockVoiceExtract, normalizeText } from './voiceLogic'
import { mockSchemesCheck } from './mockSchemes'
import { mockGuardianSummary } from './guardianLogic'
import { pseudoLabel } from './impactLogic'

const TODAY = SIM_BASE_DATE
const day = (n: number) => { const [y, m, d] = TODAY.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10) }
const SRC = {
  pm: { name: 'PM Internship Scheme', url: 'https://pminternship.mca.gov.in' }, sidh: { name: 'Skill India Digital Hub', url: 'https://www.skillindiadigital.gov.in' },
  nsdc: { name: 'NSDC programmes', url: 'https://www.nsdcindia.org' }, aicte: { name: 'AICTE internship portal', url: 'https://internship.aicte-india.org' },
  gandhi: { name: 'Gandhi Fellowship', url: 'https://www.gandhifellowship.org' }, upsdm: { name: 'UP Skill Development Mission', url: 'https://upsdm.gov.in' },
}
const org = (id: string, name: string, kind: Org['kind'], district: string | null, src?: { name: string; url: string }, verified = false): Org =>
  ({ id, name, kind, district, verified_by: verified ? `District Youth Office, ${district ?? ''} (demo verification)` : null, sample: true, modelled_on: src ?? null })
const ORGS: Org[] = [
  org('org-dyo-kanpur-dehat', 'District Youth Office Kanpur Dehat (demo)', 'govt', 'Kanpur Dehat', undefined, true),
  org('org-dyo-kanpur-nagar', 'District Youth Office Kanpur Nagar (demo)', 'govt', 'Kanpur Nagar', undefined, true),
  org('org-skill', 'Nagar Skill Academy (sample)', 'institute', 'Kanpur Nagar', SRC.sidh), org('org-tech', 'Brightline Data Works (sample)', 'company', null, SRC.pm),
  org('org-survey', 'Nagar Survey Co (sample)', 'company', 'Kanpur Nagar', SRC.aicte), org('org-web', 'Pixel Pani Studio (sample)', 'company', null, SRC.pm),
  org('org-fellow', 'Gram Nirman Fellowship Trust (sample)', 'ngo', 'Lucknow', SRC.gandhi), org('org-office', 'Seva Office Services (sample)', 'company', null, SRC.nsdc),
  org('org-upsdm', 'Uttar Skill Mission Centre (sample)', 'govt', 'Lucknow', SRC.upsdm),
  org('org-scam-sample', 'Synthetic scam-pattern example (not a real organisation)', 'company', null),
]
const ILLUS = " Figures are illustrative, not the programme's."
const opp = (o: Partial<Opportunity> & Pick<Opportunity, 'id' | 'type' | 'org_id' | 'title'>): Opportunity => ({
  summary: '', district: null, lat: null, lon: null, mode: 'onsite', skills_required: [], skills_nice: [], interests: [], keywords: [], min_age: 16, max_age: null, education_min: 'none',
  domicile_up_required: false, min_verified_hours: 0, pay: null, duration_weeks: null, start_date: null, end_date: null, slot: null, seats: null, seats_taken: 0, deadline: null,
  hazardous: false, sample: true, modelled_on: null, posted_at: `${day(-7)}T09:00:00`, ...o,
})
const free = { kind: 'free' as const, amount_min: 0, amount_max: 0, period: 'total' as const }
const SEED_OPPS: Opportunity[] = [
  opp({ id: 'drive-1', type: 'volunteer_drive', org_id: 'org-dyo-kanpur-dehat', title: 'Water and hygiene camp (mock drive)', summary: 'Saturday morning water and sanitation camp in a village. Teach handwashing, run registration, first-aid desk.', district: 'Kanpur Dehat', slot: 'sat_morning', skills_required: ['hygiene', 'first aid'], interests: ['health'], keywords: ['community', 'hygiene'], min_age: 16, start_date: day(4), end_date: day(4), seats: 8, seats_taken: 3, pay: free }),
  opp({ id: 'drive-2', type: 'volunteer_drive', org_id: 'org-dyo-kanpur-nagar', title: 'Digital literacy sathi drive (mock drive)', summary: 'Sunday morning help-desk teaching UPI safety and basic phone use to adults.', district: 'Kanpur Nagar', slot: 'sun_morning', skills_required: ['communication', 'hindi'], interests: ['education'], keywords: ['community', 'teaching'], min_age: 16, start_date: day(5), end_date: day(5), seats: 6, seats_taken: 1, pay: free }),
  opp({ id: 'ws-1', type: 'workshop', org_id: 'org-skill', title: 'Cyber safety and UPI basics workshop (sample)', summary: 'Two-hour free workshop on safe online payments.' + ILLUS, mode: 'remote', skills_nice: ['communication'], interests: ['education'], keywords: ['upi', 'cyber safety'], min_age: 14, duration_weeks: 1, start_date: day(6), seats: 100, seats_taken: 40, deadline: day(5), pay: free, modelled_on: SRC.sidh }),
  opp({ id: 'prog-1', type: 'program', org_id: 'org-skill', title: 'Data basics with Excel and SQL (sample)', summary: 'Free 8-week evening programme.' + ILLUS, district: 'Kanpur Nagar', mode: 'hybrid', skills_required: ['excel'], skills_nice: ['sql'], interests: ['education'], keywords: ['excel', 'sql', 'data'], min_age: 16, duration_weeks: 8, start_date: day(14), seats: 30, seats_taken: 12, deadline: day(10), pay: free, modelled_on: SRC.nsdc }),
  opp({ id: 'prog-2', type: 'program', org_id: 'org-upsdm', title: 'Retail and customer service certificate (sample)', summary: 'Certificate programme with a course fee.' + ILLUS, district: 'Lucknow', skills_nice: ['communication'], keywords: ['customer service', 'retail'], min_age: 17, education_min: 'class10', duration_weeks: 12, start_date: day(20), seats: 40, seats_taken: 8, deadline: day(15), pay: { kind: 'fee', amount_min: 1500, amount_max: 1500, period: 'total' }, modelled_on: SRC.upsdm }),
  opp({ id: 'int-1', type: 'internship', org_id: 'org-tech', title: 'Remote Python and data intern (sample)', summary: 'Part-time remote internship cleaning data and writing small Python tools.' + ILLUS, mode: 'remote', skills_required: ['python', 'sql'], skills_nice: ['git', 'excel'], interests: ['education'], keywords: ['python', 'sql', 'git', 'excel', 'data analysis'], min_age: 18, education_min: 'ug_student', duration_weeks: 12, start_date: day(16), seats: 5, seats_taken: 1, deadline: day(12), pay: { kind: 'stipend', amount_min: 6000, amount_max: 8000, period: 'month' }, modelled_on: SRC.pm }),
  opp({ id: 'int-2', type: 'internship', org_id: 'org-survey', title: 'Field survey intern, Kanpur (sample)', summary: 'On-site field surveys across city wards.' + ILLUS, district: 'Kanpur Nagar', skills_required: ['communication', 'hindi'], skills_nice: ['excel'], keywords: ['survey', 'communication', 'excel'], min_age: 18, education_min: 'class12', duration_weeks: 8, start_date: day(12), seats: 10, seats_taken: 2, deadline: day(9), pay: { kind: 'stipend', amount_min: 4000, amount_max: 5000, period: 'month' }, modelled_on: SRC.aicte }),
  opp({ id: 'int-3', type: 'internship', org_id: 'org-web', title: 'Web design intern, remote (sample)', summary: 'Build simple static pages for small businesses.' + ILLUS, mode: 'remote', skills_required: ['html', 'css'], skills_nice: ['github'], keywords: ['html', 'css', 'github', 'responsive design'], min_age: 18, education_min: 'class12', duration_weeks: 10, start_date: day(15), seats: 3, seats_taken: 0, deadline: day(11), pay: { kind: 'stipend', amount_min: 7000, amount_max: 7500, period: 'month' }, modelled_on: SRC.pm }),
  opp({ id: 'fel-1', type: 'fellowship', org_id: 'org-fellow', title: 'Community leadership fellowship (sample)', summary: 'Year-long fellowship in a district office. Organiser-set minimum: 12 verified volunteer hours.' + ILLUS, district: 'Lucknow', mode: 'hybrid', skills_required: ['communication'], skills_nice: ['teamwork'], interests: ['education', 'health'], keywords: ['leadership', 'community', 'communication'], min_age: 18, education_min: 'class12', min_verified_hours: 12, duration_weeks: 48, start_date: day(60), seats: 20, seats_taken: 4, deadline: day(30), pay: { kind: 'stipend', amount_min: 20000, amount_max: 24500, period: 'month' }, modelled_on: SRC.gandhi }),
  opp({ id: 'job-1', type: 'job', org_id: 'org-office', title: 'Data entry operator, remote (sample)', summary: 'Full-time remote data entry with Excel.' + ILLUS, mode: 'remote', skills_required: ['excel'], skills_nice: ['communication'], keywords: ['excel', 'data entry', 'typing'], min_age: 18, education_min: 'class12', start_date: day(10), seats: 4, seats_taken: 0, deadline: day(14), pay: { kind: 'salary', amount_min: 11000, amount_max: 13000, period: 'month' }, modelled_on: SRC.nsdc }),
]
// Mock-only: the web intern's tailored resume is "reworded" with an invented claim so the truth gate has something to hold.
const SCAM_NOTE = ' SYNTHETIC EXAMPLE of a scam pattern, written for the SevaSetu scam-shield demo. Not a real posting.'
SEED_OPPS.push(
  opp({ id: 'opp-scam-sample-1', type: 'internship', org_id: 'org-scam-sample', title: 'Work-from-home data entry internship, Rs 60,000/month', summary: 'Earn Rs 60,000 per month typing at home. Rs 499 registration fee to confirm your seat. WhatsApp 90000 00000 only.' + SCAM_NOTE, mode: 'remote', keywords: ['data entry', 'work from home'], min_age: 18, duration_weeks: 12, seats: 50, pay: { kind: 'stipend', amount_min: 60000, amount_max: 60000, period: 'month' } }),
  opp({ id: 'opp-scam-sample-2', type: 'job', org_id: 'org-scam-sample', title: 'Online form filling job, earn Rs 2,000 per day', summary: 'Earn Rs 2000 per day from home, no experience needed. Pay a refundable security deposit of Rs 1,000 today. Offer valid for 24 hours, limited seats. Contact only on WhatsApp 90000 00000.' + SCAM_NOTE, mode: 'remote', keywords: ['form filling'], min_age: 18, seats: 30 }),
)
// Mock-only: the web intern's tailored resume is "reworded" with an invented claim so the truth gate has something to hold.
const MOCK_INFLATE = new Set(['int-3'])

type Store = {
  opps: Opportunity[]; extraOrgs: Org[]; profiles: Record<string, Profile>; records: Record<string, VerifiedEntry[]>; mandates: Record<string, Mandate>
  actions: AgentAction[]; tailored: Record<string, TailoredResume>; applied: string[]; seq: number; released: string[]; consentLog: Record<string, { action: 'granted' | 'revoked'; at: string }[]>; issued: Record<string, string[]>; revoked: Record<string, string>
}
const fresh = (): Store => ({ opps: [], extraOrgs: [], profiles: {}, records: {}, mandates: {}, actions: [], tailored: {}, applied: [], seq: 0, released: [], consentLog: {}, issued: {}, revoked: {} })
const KEY = 'sewa-mock-portal'
let S: Store = (() => { try { const raw = sessionStorage.getItem(KEY); if (raw) return { ...fresh(), ...JSON.parse(raw) } } catch { /* ignore */ } return fresh() })()
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S)) } catch { /* ignore */ } }
const allOpps = () => [...SEED_OPPS, ...S.opps]
/** Scam shield (mirrors backend scamshield.held_signals): flagged and not released. Shared with mock.ts for the /trust routes. */
export const mockScamHeld = () => new Map(allOpps().filter(o => !S.released.includes(o.id)).map(o => [o.id, scanPosting(o)] as const).filter(([, v]) => v.flagged))
export const mockScamRows = () => [...mockScamHeld()].map(([id, v]) => { const o = allOpps().find(x => x.id === id)!; return { opportunity_id: id, title: o.title, summary: o.summary, type: o.type, posted_at: o.posted_at, score: v.score, signals: v.signals, reason: HOLD_REASON.en, synthetic_sample: id.startsWith('opp-scam-sample') } })
export const mockScamRelease = (id: string) => { S.released.push(id); save() }
const openOpps = () => { const h = mockScamHeld(); return allOpps().filter(o => !h.has(o.id)) }
const allOrgs = () => [...ORGS, ...S.extraOrgs]
const orgOf = (o: Opportunity) => allOrgs().find(x => x.id === o.org_id)
const nextId = (p: string) => `${p}-${++S.seq}`

// ---- resume parsing (text only; PDF/DOCX fall back to the built-in sample text because parsing needs the backend) ----
export const SAMPLE_RESUME = `Asha Verma (synthetic sample)
Phone: 98765 43210 | Email: asha.sample@example.com | Kanpur
OBJECTIVE
BCA student looking for a remote internship in software and data.
EDUCATION
BCA (pursuing), ABC College of Computer Studies, Kanpur - 2024 to 2027
- CGPA 8.2 after 3 semesters
Class 12, Sample Inter College, Kanpur Dehat - 2023, 86%
PROJECTS
Library Book Tracker (Python, SQLite) - Jan 2026
- Built a command-line tool in Python and SQLite to track 250 books and due dates.
- Added a report that lists overdue books using SQL queries.
Portfolio Website - Oct 2025
- Designed a 4-page site in HTML and CSS and hosted it on GitHub.
EXPERIENCE
Student Volunteer at Sample Digital Literacy Camp, Kanpur (Mar 2026)
- Taught 15 villagers how to use UPI safely.
SKILLS
Languages: Python, SQL, HTML, CSS
Tools: Git, GitHub, MS Excel
Soft skills: communication, teamwork
CERTIFICATIONS
Python Basics course, Sample Online Academy - 2025
LANGUAGES
Hindi (native), English (fluent)`
const LEXICON = ['python', 'sql', 'sqlite', 'html', 'css', 'git', 'github', 'excel', 'communication', 'teamwork', 'hindi', 'english', 'upi', 'hygiene', 'first aid', 'teaching', 'react', 'leadership']
const skillsIn = (text: string) => LEXICON.filter(k => new RegExp(`(^|[^a-z])${k}([^a-z]|$)`, 'i').test(text))
const SECTION_KIND: Record<string, FactKind> = { EDUCATION: 'education', PROJECTS: 'project', EXPERIENCE: 'experience', SKILLS: 'skill', CERTIFICATIONS: 'certificate', LANGUAGES: 'language' }
const b64text = (b64: string) => { try { const bin = atob(b64); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))) } catch { return '' } }
const hashHex = (s: string) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') }
const label = (id: string) => 'Youth ' + hashHex(id).slice(0, 4).toUpperCase()

function parseResume(text: string): { lines: string[]; facts: Fact[]; skills: string[] } {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.replace(/\b\d{5}\s?\d{5}\b/g, '[phone]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]'))
  const facts: Fact[] = []
  let kind: FactKind | null = null
  let cur: Fact | null = null
  const push = () => { if (cur) facts.push(cur); cur = null }
  lines.forEach((line, i) => {
    const n = i + 1
    if (SECTION_KIND[line]) { push(); kind = SECTION_KIND[line]; return }
    if (/^[A-Z ]{4,}$/.test(line)) { push(); kind = null; return }
    if (!kind) return
    const open = cur as Fact | null
    if (line.startsWith('-') && open) { open.text += ' ' + line.replace(/^-\s*/, ''); open.source_lines.push(n) } else { push(); cur = { id: `F${facts.length + 1}`, kind, text: line, skills: [], numbers: [], orgs: [], dates: [], source_lines: [n], verified: false } }
  })
  push()
  facts.forEach((f, i) => {
    f.id = `F${i + 1}`; f.skills = skillsIn(f.text); f.numbers = f.text.match(/\d+(?:\.\d+)?%?/g) ?? []
    f.dates = f.text.match(/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}|\b20\d\d\b/g) ?? []
    f.orgs = [...f.text.matchAll(/(?:at|,)\s+([A-Z][\w ]+?(?:College|Camp|Academy))/g)].map(m => m[1])
  })
  return { lines, facts, skills: [...new Set(facts.flatMap(f => f.skills))] }
}

// ---- record, match, tailoring ----
const entries = (id: string) => S.records[id] ?? []
let hypHours = 0          // extra verified hours of the what-if projection being computed right now (always reset in a finally)
const hoursOf = (id: string) => Math.round((entries(id).reduce((a, e) => a + e.hours, 0) + hypHours) * 10) / 10
const recordFacts = (id: string): Fact[] => entries(id).map((e, i) => ({ id: `V${i + 1}`, kind: 'verified', text: `${e.role ?? 'Volunteer'} at ${e.title}, ${e.hours} h, confirmed by host`, skills: e.skills.map(s => s.toLowerCase()), numbers: [String(e.hours)], orgs: [], dates: [e.confirmed_at.slice(0, 10)], source_lines: [], verified: true }))
const recordOut = (id: string) => ({ youth_id: id, hours: hoursOf(id), entries: entries(id), facts: recordFacts(id) })
const factsOf = (p: Profile) => [...p.facts, ...recordFacts(p.youth_id)]
const monthly = (o: Opportunity) => !o.pay || o.pay.kind === 'free' || o.pay.kind === 'fee' ? 0 : o.pay.period === 'year' ? Math.round(o.pay.amount_max / 12) : o.pay.amount_max
const isFree = (o: Opportunity) => !o.pay || o.pay.kind === 'free' || o.pay.amount_max === 0

function lockReason(o: Opportunity, p: Profile): string | null {
  if (p.age < o.min_age) return `Needs age ${o.min_age}+, you are ${p.age}`
  if (o.max_age && p.age > o.max_age) return `Age limit is ${o.max_age}`
  if (EDUCATION_ORDER.indexOf(p.education) < EDUCATION_ORDER.indexOf(o.education_min)) return `Needs education: ${o.education_min.replace('_', ' ')}`
  if (o.hazardous && p.age < 18) return 'Not open to under-18s (hazardous)'
  if (o.deadline && o.deadline < TODAY) return 'Deadline has passed'
  if (o.seats != null && o.seats_taken >= o.seats) return 'No seats left'
  const h = hoursOf(p.youth_id)
  if (o.min_verified_hours > h) return `Needs ${o.min_verified_hours} verified hours, you have ${h}`
  return null
}

function computeMatch(o: Opportunity, p: Profile): OppMatch {
  const org = orgOf(o)?.name ?? 'Organisation'
  const why = lockReason(o, p)
  const base = { opportunity_id: o.id, type: o.type, title: o.title, org_name: org }
  if (why) return { ...base, percent: 0, parts: [], reasons: [], improve: null, locked: why }
  const mine = new Set([...p.skills, ...factsOf(p).flatMap(f => f.skills)].map(s => s.toLowerCase()))
  const req = o.skills_required.map(s => s.toLowerCase())
  const got = req.filter(s => mine.has(s)), nice = o.skills_nice.filter(s => mine.has(s.toLowerCase()))
  const drive = o.type === 'volunteer_drive'
  const wSkill = 40, sRatio = req.length ? got.length / req.length : 0.6
  const skills = Math.round(wSkill * Math.min(1, sRatio + (nice.length ? 0.1 : 0)))
  const ratio = o.interests.length ? o.interests.filter(i => p.interests.includes(i)).length / o.interests.length : 0.5
  const here = !!o.district && o.district === p.district
  const parts: MatchPart[] = [{ key: 'skills', score: skills, weight: wSkill }]
  const reasons: string[] = []
  if (req.length) reasons.push(got.length ? `You have ${got.join(', ')} (${got.length} of ${req.length} required skills)` : `None of the ${req.length} required skills yet`)
  if (drive) {
    const slotOk = !!o.slot && p.slots.includes(o.slot)
    parts.push({ key: 'availability', score: slotOk ? 25 : 8, weight: 25 }, { key: 'distance', score: here ? 20 : 8, weight: 20 }, { key: 'interests', score: Math.round(15 * ratio), weight: 15 })
    reasons.push(slotOk ? 'You are free in that time slot' : 'That slot is not in your free times')
    reasons.push(here ? `In your district, ${o.district}` : `Outside your district${o.district ? ` (${o.district})` : ''}`)
  } else {
    const startOk = !o.start_date || o.start_date >= TODAY
    const loc = o.mode === 'remote' ? 15 : here ? 15 : o.mode === 'hybrid' ? 9 : 5
    const hrs = hoursOf(p.youth_id)
    parts.push({ key: 'schedule', score: startOk ? 15 : 6, weight: 15 }, { key: 'location', score: loc, weight: 15 }, { key: 'interests', score: Math.round(10 * ratio), weight: 10 }, { key: 'verified', score: Math.min(20, Math.round(hrs * 1.5)), weight: 20 })
    reasons.push(o.mode === 'remote' ? 'Remote, no travel needed' : here ? `In your district, ${o.district}` : `On-site in ${o.district ?? 'another district'}`)
    reasons.push(hrs > 0 ? `Your ${hrs} verified hours count in your favour` : 'No verified hours yet')
  }
  const percent = Math.min(100, parts.reduce((a, x) => a + x.score, 0))
  const miss = req.filter(s => !mine.has(s))
  const improve = miss.length ? `Add ${miss[0]} to your profile or a project to raise this match` : !drive && hoursOf(p.youth_id) < 12 ? 'Complete more verified volunteer hours to raise this match' : null
  return { ...base, percent, parts, reasons, improve, locked: null }
}

function applyFilters(list: Opportunity[], f: { types?: string[]; district?: string | null; remote_only?: boolean; min_pay?: number; query?: string | null }) {
  const words = (f.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(o => {
    if (f.types?.length && !f.types.includes(o.type)) return false
    if (f.district && o.district !== f.district && o.mode !== 'remote') return false
    if (f.remote_only && o.mode !== 'remote') return false
    if ((f.min_pay ?? 0) > 0 && monthly(o) < (f.min_pay ?? 0)) return false
    const hay = `${o.title} ${o.summary} ${o.keywords.join(' ')} ${orgOf(o)?.name ?? ''}`.toLowerCase()
    return words.every(w => hay.includes(w))
  })
}

function tailor(p: Profile, o: Opportunity): TailoredResume {
  const facts = factsOf(p)
  const text = p.resume_lines.join(' ').toLowerCase()
  const supports = (k: string) => facts.filter(f => f.text.toLowerCase().includes(k) || f.skills.includes(k))
  const hit = o.keywords.filter(k => supports(k).length), missing = o.keywords.filter(k => !supports(k).length)
  const before = o.keywords.length ? o.keywords.filter(k => text.includes(k)).length / o.keywords.length : 0
  const lines: TailoredResume['lines'] = []
  if (hit.length) lines.push({ text: `Relevant skills: ${hit.join(', ')}`, fact_ids: [...new Set(hit.flatMap(k => supports(k).map(f => f.id)))].slice(0, 6), ok: true, problems: [] })
  const score = (f: Fact) => f.skills.filter(s => o.keywords.includes(s)).length
  const ranked = facts.filter(f => f.kind !== 'skill' && f.kind !== 'language').sort((a, b) => score(b) - score(a)).slice(0, 3)
  ranked.forEach((f, i) => {
    const short = f.text.length > 130 ? f.text.slice(0, 127) + '...' : f.text
    if (i === 0 && MOCK_INFLATE.has(o.id)) lines.push({ text: `${short} Led a team of 40 and shipped it with React.`, fact_ids: [f.id], ok: false, problems: ['number "40" is not in the cited facts', 'skill "react" is not in the cited facts'] })
    else lines.push({ text: short, fact_ids: [f.id], ok: true, problems: [] })
  })
  const id = nextId('tr')
  const after = o.keywords.length ? hit.length / o.keywords.length : 0
  const tr: TailoredResume = { id, youth_id: p.youth_id, opportunity_id: o.id, lines, ats_before: Math.min(before, after), ats_after: after, keywords_hit: hit, keywords_missing: missing, gate: lines.some(l => !l.ok) ? 'held' : 'pass', model: 'rules' }
  S.tailored[id] = tr
  return tr
}

// ---- agent ----
const KIND_FOR: Record<OppType, AgentActionKind> = { volunteer_drive: 'opted_in', workshop: 'enrolled', program: 'enrolled', internship: 'applied', fellowship: 'applied', job: 'applied' }
const needsResume = (t: OppType) => t === 'internship' || t === 'job' || t === 'fellowship'
const dateOf = (iso: string) => iso.slice(0, 10)
const DONE: AgentActionKind[] = ['applied', 'enrolled', 'opted_in']

function runAgent(youth_id: string, now: string): AgentAction[] {
  const p = S.profiles[youth_id], m = S.mandates[youth_id]
  if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
  if (!m || !m.active) throw new ApiError(409, 'no active mandate: set one on the agent page first')
  if (new Date(now) >= new Date(m.expires_at)) return []
  const out: AgentAction[] = []
  const mine = () => S.actions.filter(a => a.youth_id === youth_id)
  const used = () => mine().filter(a => !a.withdrawn && DONE.includes(a.kind) && dateOf(a.at) === dateOf(now)).length
  const add = (o: Opportunity, kind: AgentActionKind, reason: string, trId: string | null = null) => {
    const a: AgentAction = { id: nextId('act'), youth_id, at: now, opportunity_id: o.id, kind, reason, tailored_resume_id: trId, application_id: null, withdrawn: false, approved: false, approves: null }
    out.push(a); S.actions.push(a)
  }
  for (const o of openOpps()) {
    if (!m.types.includes(o.type)) continue
    if (mine().some(a => a.opportunity_id === o.id)) continue
    const hay = `${o.title} ${o.keywords.join(' ')} ${o.skills_required.join(' ')}`.toLowerCase()
    if (m.keywords.length && !m.keywords.some(k => hay.includes(k.toLowerCase()))) continue
    const perm = permissionFor(o.type, p.age, isFree(o))
    if (perm === 'hidden') continue
    if (m.exclude_org_ids.includes(o.org_id)) { add(o, 'skipped', 'Skipped: this organisation is on your excluded list'); continue }
    if (!m.remote_ok && o.mode === 'remote') { add(o, 'skipped', 'Skipped: remote roles are switched off in your mandate'); continue }
    if (m.districts.length && o.mode !== 'remote' && !(o.district && m.districts.includes(o.district))) { add(o, 'skipped', `Skipped: ${o.district ?? 'its location'} is outside your chosen districts`); continue }
    if (m.min_pay > 0 && monthly(o) > 0 && monthly(o) < m.min_pay) { add(o, 'skipped', `Skipped: pay Rs ${monthly(o)} a month is below your minimum Rs ${m.min_pay}`); continue }
    const mt = computeMatch(o, p)
    if (mt.locked) { add(o, 'skipped', `Skipped: locked. ${mt.locked}`); continue }
    if (mt.percent < m.min_match) { add(o, 'skipped', `Skipped: match ${mt.percent}% is below your minimum ${m.min_match}%`); continue }
    const recent = mine().filter(a => !a.withdrawn && DONE.includes(a.kind) && allOpps().find(x => x.id === a.opportunity_id)?.org_id === o.org_id && new Date(now).getTime() - new Date(a.at).getTime() < m.per_org_days * 86400000)
    if (perm === 'auto' && recent.length) { add(o, 'skipped', `Skipped: you already acted on this organisation in the last ${m.per_org_days} days`); continue }
    const tr = needsResume(o.type) ? tailor(p, o) : null
    if (perm === 'suggest_only' || perm === 'one_tap') {
      const why = perm === 'suggest_only' ? (p.age < 18 ? 'Under 18: suggested only, you tap to apply' + (p.guardian_consent ? '' : ' (guardian consent needed)') : 'Suggested only') : o.type === 'fellowship' ? 'Fellowship: the agent drafted a resume, you approve with one tap' : 'Has a fee: the agent never commits your money, you approve with one tap'
      if (tr?.gate === 'held') add(o, 'held_by_truth_gate', 'Held: the tailored resume failed the truth gate', tr.id)
      else add(o, 'queued_for_approval', why, tr?.id ?? null)
      continue
    }
    if (tr?.gate === 'held') { add(o, 'held_by_truth_gate', 'Held: a tailored line failed the truth gate (invented number or skill), nothing was sent', tr.id); continue }
    if (used() >= m.max_per_day) { add(o, 'skipped', `Skipped: daily cap of ${m.max_per_day} reached`); continue }
    const verb = { applied: 'Applied', enrolled: 'Enrolled', opted_in: 'Opted in' }[KIND_FOR[o.type] as 'applied' | 'enrolled' | 'opted_in']
    add(o, KIND_FOR[o.type], `${verb} at ${mt.percent}% match within your mandate`, tr?.id ?? null)
  }
  return out
}

function digestOf(youth_id: string, now?: string | null) {
  const acts = S.actions.filter(a => a.youth_id === youth_id)
  const items: DigestItem[] = acts.map(a => { const o = allOpps().find(x => x.id === a.opportunity_id); return { action_id: a.id, at: a.at, kind: a.kind, opportunity_id: a.opportunity_id, title: o?.title ?? a.opportunity_id, type: o?.type ?? null, org: (o && orgOf(o)?.name) || '', reason: a.reason, tailored_resume_id: a.tailored_resume_id, application_id: a.application_id, withdrawn: a.withdrawn, approved: a.approved, approves: a.approves } })
  const counts: Record<string, number> = {}
  acts.filter(a => !a.withdrawn).forEach(a => { counts[a.kind] = (counts[a.kind] ?? 0) + 1 })
  const ref = now ?? (acts.reduce((mx, a) => (a.at > mx ? a.at : mx), '') || null)   // one clock: the given time, else the last simulated run, never the wall clock
  const day = (ref ?? '').slice(0, 10)
  const used = day ? acts.filter(a => !a.withdrawn && !a.approves && DONE.includes(a.kind) && dateOf(a.at) === day).length : 0
  const mnd = S.mandates[youth_id]
  const left = mnd ? Math.max(0, Math.floor((new Date(mnd.expires_at).getTime() - new Date(ref ?? mnd.starts_at).getTime()) / 86400000)) : 0
  return { youth_id, items, counts, ...(mnd ? { caps: { max_per_day: mnd.max_per_day, used_today: used, remaining_today: Math.max(0, mnd.max_per_day - used), per_org_days: mnd.per_org_days }, mandate: { active: mnd.active, expires_at: mnd.expires_at, days_left: left, expires_soon: left <= 3, inactive_reason: null } } : {}) }
}

const stable = (v: unknown): string => Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map(k => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v)
const sign = (id: string, claims: unknown, at: string) => hashHex(`demo-key|${id}|${stable(claims)}|${at}`)

const appOf = (youth_id: string, id: string) => { const o = allOpps().find(x => x.id === id); return { id: 'app-' + id, youth_id, task_id: id, opportunity_id: id, task_title: o?.title ?? id, type: o?.type ?? 'volunteer_drive', status: 'applied', status_label: 'Applied', percent: 0, submitted_by: 'youth', tailored_id: null, passport_id: null, timeline: [] } }

// ---- router ----
type Body = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const delay = <T,>(v: T, ms = 120) => new Promise<T>(r => setTimeout(() => r(v), ms))
export const mockPortalHandler = async (method: string, fullPath: string, body: unknown, role: string): Promise<unknown> => {
  const [path, qs = ''] = fullPath.split('?')
  try { return await route(method, path, new URLSearchParams(qs), (body ?? {}) as Body, role) } finally { if (method !== 'GET') save() }
}


// ---- skill-gap what-if (mirrors backend whatif.py in shape; a simple deterministic projection over computeMatch on a COPY) ----
const WI_STRONG = 60
const WI_ALIAS: Record<string, string> = { excel: 'ms excel', 'ms-excel': 'ms excel', 'first aid': 'first_aid' }
const wiSkill = (s: string) => { const t = s.trim().toLowerCase().replace(/\s+/g, ' '); return WI_ALIAS[t] ?? t }
const WI_NOTE = { en: 'This is a projection from the listings open today, not a promise of selection. Organisers decide who is chosen, and listings, seats and deadlines can change.', hi: 'यह आज खुले अवसरों के आधार पर अनुमान है, चयन का वादा नहीं। चयन संस्था तय करती है, और अवसर, सीटें और अंतिम तिथियाँ बदल सकती हैं।' }
const WI_RULE = { en: 'Opens up = a locked row that becomes open, plus an open row that rises to 60% or more. Scores come from the same match as the Pathway page; only added verified hours can unlock a row.', hi: 'खुलना = बंद पंक्ति का खुल जाना, और खुली पंक्ति का 60% या उससे ऊपर पहुँच जाना। अंक वही हैं जो पाथवे पेज पर दिखते हैं; केवल जोड़े गए सत्यापित घंटे ही बंद पंक्ति खोल सकते हैं।' }
const wiSummary = (ms: OppMatch[]) => {
  const open = ms.filter(m => !m.locked), by_type: Record<string, number> = {}
  open.forEach(m => { by_type[m.type] = (by_type[m.type] ?? 0) + 1 })
  const top = open.map(m => m.percent).sort((a, c) => c - a).slice(0, 10)
  return { open: open.length, by_type, strong: open.filter(m => m.percent >= WI_STRONG).length, avg_top10: top.length ? Math.round(top.reduce((a, x) => a + x, 0) / top.length * 10) / 10 : 0 }
}
function wiRun(p: Profile, skills: string[], hours: number) {
  const held = mockScamHeld(), list = allOpps().filter(o => !held.has(o.id))
  const before = new Map(list.map(o => [o.id, computeMatch(o, p)] as const))
  hypHours = hours
  try {
    const hp: Profile = { ...p, skills: [...p.skills, ...skills] }
    return { list, before, after: new Map(list.map(o => [o.id, computeMatch(o, hp)] as const)) }
  } finally { hypHours = 0 }
}
const wiWays = (list: Opportunity[], before: Map<string, OppMatch>, skill: string | null, lang: 'en' | 'hi'): WhatIfWay[] => {
  const kind = { workshop: lang === 'hi' ? 'कार्यशाला' : 'workshop', program: lang === 'hi' ? 'कौशल कार्यक्रम' : 'programme', volunteer_drive: lang === 'hi' ? 'स्वयंसेवा अभियान' : 'volunteer drive' } as Record<string, string>
  return list.filter(o => (o.type === 'workshop' || o.type === 'program' || o.type === 'volunteer_drive') && isFree(o) && !before.get(o.id)?.locked
    && (skill === null ? o.type === 'volunteer_drive' : [...o.skills_nice, ...o.keywords].some(t => wiSkill(t) === skill) || o.title.toLowerCase().includes(skill)))
    .sort((a, c) => (before.get(c.id)!.percent - before.get(a.id)!.percent) || a.id.localeCompare(c.id)).slice(0, 2)
    .map(o => ({ id: o.id, type: o.type, title: o.title, org_name: orgOf(o)?.name ?? '', percent: before.get(o.id)!.percent, free: true,
      why: skill === null ? (lang === 'hi' ? 'स्वयंसेवा अभियान जिससे सत्यापित घंटे मिलते हैं' : 'Volunteer drive that earns verified hours') : (lang === 'hi' ? `निःशुल्क ${kind[o.type]} जो यह कौशल सिखाता है` : `Free ${kind[o.type]} that builds it`) }))
}
function mockWhatIf(b: Body): WhatIfResult {
  const p = S.profiles[b.youth_id]; if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
  const lang: 'en' | 'hi' = b.lang === 'hi' ? 'hi' : 'en'
  const skills = [...new Set<string>((b.add_skills ?? []).map((x: string) => wiSkill(String(x))).filter(Boolean))].slice(0, 5)
  const hours = Math.max(0, Math.min(24, Number(b.add_verified_hours) || 0))
  const { list, before, after } = wiRun(p, skills, hours)
  const have = new Set([...p.skills, ...factsOf(p).flatMap(f => f.skills)].map(s => s.toLowerCase()))
  const unlocked: WhatIfResult['unlocked'] = [], changed: WhatIfResult['changed'] = []
  let strongNew = 0
  for (const o of list) {
    const bm = before.get(o.id)!, am = after.get(o.id)!
    if (bm.locked && !am.locked) unlocked.push({ id: o.id, type: o.type, title: o.title, org_name: am.org_name, was_locked: bm.locked, percent: am.percent, strong: am.percent >= WI_STRONG })
    else if (!bm.locked && !am.locked && bm.percent !== am.percent) {
      const crosses = bm.percent < WI_STRONG && am.percent >= WI_STRONG
      if (crosses) strongNew++
      changed.push({ id: o.id, type: o.type, title: o.title, org_name: am.org_name, before: bm.percent, after: am.percent, delta: am.percent - bm.percent, crosses_strong: crosses,
        moved: am.parts.flatMap(pt => { const q = bm.parts.find(x => x.key === pt.key); return q && q.score !== pt.score ? [{ key: pt.key, before: q.score, after: pt.score, weight: pt.weight }] : [] }) })
    }
  }
  changed.sort((a, c) => Math.abs(c.delta) - Math.abs(a.delta) || a.title.localeCompare(c.title)); unlocked.sort((a, c) => c.percent - a.percent || a.title.localeCompare(c.title))
  const sb = wiSummary([...before.values()]), sa = wiSummary([...after.values()])
  return { youth_id: b.youth_id, lang, as_of: TODAY, request: { add_skills: skills, add_verified_hours: hours, current_verified_hours: hoursOf(b.youth_id) },
    before: sb, after: sa, delta: { open: sa.open - sb.open, unlocked: unlocked.length, newly_strong: strongNew, opens: unlocked.length + strongNew, avg_top10: Math.round((sa.avg_top10 - sb.avg_top10) * 10) / 10 },
    unlocked, changed: changed.slice(0, 20), changed_total: changed.length,
    suggest: { skills: skills.map(s => ({ skill: s, label: s, already_have: have.has(s), known: true, ways: have.has(s) ? [] : wiWays(list, before, s, lang) })), hours: hours > 0 ? wiWays(list, before, null, lang) : [] },
    rule: WI_RULE[lang], note: WI_NOTE[lang] }
}
function mockWhatIfChips(youth_id: string, lang: 'en' | 'hi'): WhatIfChips {
  const p = S.profiles[youth_id]; if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
  const have = new Set([...p.skills, ...factsOf(p).flatMap(f => f.skills)].map(s => s.toLowerCase()))
  const held = mockScamHeld(), list = allOpps().filter(o => !held.has(o.id))
  const cand = [...new Set(list.flatMap(o => [...o.skills_required, ...o.skills_nice].map(wiSkill)))].filter(s => s && !have.has(s))
  const scored = cand.map(s => {
    const { before, after } = wiRun(p, [s], 0)
    let opens = 0, gain = 0
    for (const [id, bm] of before) { const am = after.get(id)!; if (bm.locked || am.locked) continue; gain += am.percent - bm.percent; if (bm.percent < WI_STRONG && am.percent >= WI_STRONG) opens++ }
    return { s, opens, gain }
  }).filter(x => x.opens || x.gain > 0).sort((a, c) => c.opens - a.opens || c.gain - a.gain || a.s.localeCompare(c.s)).slice(0, 5)
  const h = mockWhatIf({ youth_id, add_skills: [], add_verified_hours: 8, lang })
  const { before } = wiRun(p, [], 0)
  return { youth_id, lang, skills: scored.map(x => ({ kind: 'skill' as const, skill: x.s, label: x.s, opens: x.opens, total_gain: x.gain })),
    hours: { kind: 'hours', add_verified_hours: 8, opens: h.delta.opens, unlocked: h.delta.unlocked, avg_top10: h.delta.avg_top10, reference_hours: 8 }, current: wiSummary([...before.values()]), rule: WI_RULE[lang], note: WI_NOTE[lang] }
}
const wiLookup = (q: string) => { const t = q.trim().toLowerCase(); if (!t) return []
  const all = [...new Set([...LEXICON.map(wiSkill), 'ms excel', 'canva', 'typing', 'computer basics', 'first_aid', ...allOpps().flatMap(o => [...o.skills_required, ...o.skills_nice].map(wiSkill))])]
  return all.filter(s => s.replace(/_/g, ' ').includes(t)).sort((a, c) => Number(c.startsWith(t)) - Number(a.startsWith(t)) || a.length - c.length).slice(0, 8).map(s => ({ skill: s, label: s.replace(/_/g, ' ') })) }

function mockExport(yid: string) {
  const prof = S.profiles[yid] ?? null, rec = entries(yid), acts = S.actions.filter(a => a.youth_id === yid), apps = S.applied.map(id => appOf(yid, id))
  const pass = (S.issued[yid] ?? []).filter(id => !S.revoked[id])
  if (!prof && !rec.length && !acts.length && !apps.length && !S.mandates[yid]) throw new ApiError(404, 'no data is held for this youth_id')
  return delay({ exported_at: new Date().toISOString(), youth_id: yid, about: 'Everything SevaSetu holds about this demo identity (mock mode). Demo identity, not authentication. Synthetic data.', profile: prof,
    consent: { guardian_consent: prof?.guardian_consent ?? null, guardian_log: S.consentLog[yid] ?? [], agent_mandate: S.mandates[yid] ?? null }, verified_record: { hours: hoursOf(yid), entries: rec },
    applications: apps, agent: { actions: acts, tailored_resumes: Object.values(S.tailored).filter(t => t.youth_id === yid) }, passports: pass.map(id => ({ passport_id: id })), teams: [],
    evidence_ledger: { items: [], note: 'The evidence ledger is about the volunteer roster, not portal profiles.' }, model_cache: { items: [], note: 'Saved model answers carry no youth_id.' } })
}
function mockErase(yid: string, confirm: string) {
  if (confirm !== 'DELETE') throw new ApiError(422, 'type DELETE to confirm: deleting cannot be undone')
  const acts = S.actions.filter(a => a.youth_id === yid), pids = S.issued[yid] ?? []
  const removed = { profile: S.profiles[yid] ? 1 : 0, verified_entries: entries(yid).length, applications: S.applied.length, agent_mandates: S.mandates[yid] ? 1 : 0, agent_actions: acts.length,
    consent_log_entries: (S.consentLog[yid] ?? []).length, passports_revoked: pids.length }
  delete S.profiles[yid]; delete S.records[yid]; delete S.mandates[yid]; delete S.consentLog[yid]; delete S.issued[yid]
  S.actions = S.actions.filter(a => a.youth_id !== yid); S.applied = []
  for (const k of Object.keys(S.tailored)) if (S.tailored[k].youth_id === yid) delete S.tailored[k]
  const at = new Date().toISOString(); for (const id of pids) S.revoked[id] = at
  return delay({ erased: true, erased_at: at, removed, revoked_passport_ids: pids })
}
async function route(method: string, path: string, q: URLSearchParams, b: Body, role: string): Promise<unknown> {
  if (path.startsWith('/teams')) return delay(await mockTeamsRoute(method, path, q, b, role, allOpps(), new Set(mockScamHeld().keys())))
  if (path === '/portal/opportunities' && method === 'GET') return delay(applyFilters(openOpps(), { types: q.getAll('type'), district: q.get('district'), remote_only: q.get('remote_only') === 'true', min_pay: Number(q.get('min_pay') ?? 0), query: q.get('q') }))
  if (path.startsWith('/portal/opportunities/') && method === 'GET') { const o = allOpps().find(x => x.id === path.split('/').pop()); if (!o) throw new ApiError(404, 'unknown opportunity'); if (mockScamHeld().has(o.id)) throw new ApiError(404, 'this posting is on hold for review'); return o }
  if (path === '/portal/opportunities' && method === 'POST') {
    if (role !== 'organiser') throw new ApiError(403, `the demo role '${role}' may not post_opportunity (demo role switch, not authentication)`)
    if (!b.title || String(b.title).length < 3) throw new ApiError(422, 'title is too short')
    if (b.max_age != null && b.min_age != null && b.max_age < b.min_age) throw new ApiError(422, 'max_age is below min_age')
    let org_id = b.org_id as string | undefined
    if (!org_id) { if (!b.org_name) throw new ApiError(422, 'give org_id or org_name'); org_id = 'org-posted-' + hashHex(b.org_name).slice(0, 8); if (!allOrgs().some(x => x.id === org_id)) S.extraOrgs.push(org(org_id, b.org_name, b.org_kind ?? 'ngo', b.district ?? null)) }
    const { org_name: _n, org_kind: _k, ...rest } = b
    const o = opp({ ...(rest as Partial<Opportunity>), id: nextId('opp-posted'), org_id, type: b.type, title: b.title, posted_at: new Date().toISOString() })
    S.opps.push(o)
    const v = scanPosting(o)
    return delay({ ...o, held: v.flagged, hold_reason: v.flagged ? HOLD_REASON.en : null, scam_score: v.score, scam_signals: v.signals })
  }
  if (path === '/portal/profile/resume') {
    const text = String(b.filename ?? '').toLowerCase().endsWith('.txt') ? b64text(b.content_base64) : SAMPLE_RESUME
    if (!text.trim()) throw new ApiError(422, 'the resume has no readable text')
    const parsed = parseResume(text), old = S.profiles[b.youth_id]
    S.profiles[b.youth_id] = { youth_id: b.youth_id, label: label(b.youth_id), age: b.age, district: b.district ?? '', lat: null, lon: null, education: b.education ?? 'none', domicile_up: true, skills: parsed.skills,
      interests: b.interests ?? [], slots: b.slots ?? [], target_roles: old?.target_roles ?? [], resume_lines: parsed.lines, facts: parsed.facts, guardian_consent: b.guardian_consent ?? old?.guardian_consent ?? null }   // an omitted value keeps the stored grant, like the backend
    if (old && (old.guardian_consent === true) !== (S.profiles[b.youth_id].guardian_consent === true)) (S.consentLog[b.youth_id] ??= []).push({ action: S.profiles[b.youth_id].guardian_consent === true ? 'granted' : 'revoked', at: new Date().toISOString() })
    return delay(S.profiles[b.youth_id], 350)
  }
  if (path === '/portal/profile/voice/extract') return delay(mockVoiceExtract(String(b.text ?? ''), b.lang === 'hi' ? 'hi' : 'en'), 150)      // writes nothing
  if (path === '/portal/profile/voice/confirm') {
    const old = S.profiles[b.youth_id]; if (!old) throw new ApiError(404, 'no profile yet: upload a resume or save your details first')
    const text = normalizeText(String(b.text ?? '')), chips = (b.chips ?? []) as VoiceChip[], good = keepGoodChips(text, chips)
    if (good.length !== chips.length) throw new ApiError(422, 'some of those words are not in what you said, so nothing was saved', 'span_not_in_text')
    S.profiles[b.youth_id] = mergeVoiceChips(old, good, b.input === 'voice' ? 'voice' : 'typed')
    return delay(S.profiles[b.youth_id])
  }
  if (path === '/portal/profile' && method === 'PUT') {
    const old = S.profiles[b.youth_id]
    if (!old && b.age == null) throw new ApiError(404, 'no profile yet: upload a resume or send an age to create one')
    const base: Profile = old ?? { youth_id: b.youth_id, label: label(b.youth_id), age: b.age, district: '', lat: null, lon: null, education: 'none', domicile_up: true, skills: [], interests: [], slots: [], target_roles: [], resume_lines: [], facts: [], guardian_consent: null }
    const { youth_id: _y, ...upd } = b
    S.profiles[b.youth_id] = { ...base, ...Object.fromEntries(Object.entries(upd).filter(([, v]) => v !== undefined)) } as Profile
    return delay(S.profiles[b.youth_id])
  }
  if (path === '/portal/profile') { const p = S.profiles[q.get('youth_id') ?? '']; if (!p) throw new ApiError(404, 'no profile for this youth_id'); return delay(p) }
  if (path === '/portal/match') {
    const p = S.profiles[b.youth_id]; if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
    const f = b.filters ?? {}
    const held = mockScamHeld(), hi = b.lang === 'hi'
    const list = applyFilters(allOpps(), { types: f.types, district: f.district, remote_only: f.remote_only, min_pay: f.min_pay, query: f.query })
      .map(o => held.has(o.id) ? { opportunity_id: o.id, type: o.type, title: hi ? HOLD_TITLE.hi : HOLD_TITLE.en, org_name: '', percent: 0, parts: [], reasons: [], improve: null, locked: hi ? HOLD_REASON.hi : HOLD_REASON.en } as OppMatch : computeMatch(o, p))
    return delay([...list.filter(x => !x.locked).sort((a, c) => c.percent - a.percent), ...list.filter(x => x.locked)])
  }
  if (path === '/portal/record' && method === 'GET') return delay(recordOut(q.get('youth_id') ?? ''))
  if (path === '/portal/record/confirm') {
    if (role !== 'host') throw new ApiError(403, `the demo role '${role}' may not confirm_record: only a host confirms. This is a demo role switch, not authentication.`)
    const o = allOpps().find(x => x.id === b.opportunity_id); if (!o) throw new ApiError(404, 'unknown opportunity')
    if (!(b.hours > 0) || b.hours > 200) throw new ApiError(422, 'hours must be between 0 and 200')
    S.records[b.youth_id] = [...entries(b.youth_id), { opportunity_id: o.id, title: o.title, role: b.role || null, hours: b.hours, skills: b.skills ?? [], confirmed_by: 'host (demo role)', confirmed_at: new Date().toISOString() }]
    return delay(recordOut(b.youth_id))
  }
  if (path === '/portal/apply' || path === '/youth/apply') {
    const id = (b.opportunity_id ?? b.task_id) as string
    if (mockScamHeld().has(id)) throw new ApiError(409, b.lang === 'hi' ? HOLD_REASON.hi : HOLD_REASON.en, 'on_hold')
    if (S.applied.includes(id)) throw new ApiError(409, 'you already applied to this')
    S.applied.push(id)
    return delay(appOf(b.youth_id, id))
  }
  if (path === '/youth/applications') return delay(S.applied.map(id => appOf(q.get('youth_id') ?? '', id)))
  if (path === '/portal/reset') { S = fresh(); resetMockTeams(); return { ok: true } }
  // ---- download / delete my data (volunteer role only; the guardian routes are for an under-18 only, like the backend)
  const dm = /^\/portal\/(?:guardian\/([^/]+)\/)?(export|erase)$/.exec(path)
  if (dm) {
    const action = dm[2] === 'export' ? 'export_own_data' : 'erase_own_data'
    if (role !== 'volunteer') throw new ApiError(403, `the demo role '${role}' may not ${action}. This is a demo role switch, not authentication.`)
    const yid = decodeURIComponent(dm[1] ?? (dm[2] === 'export' ? q.get('youth_id') ?? '' : b.youth_id ?? ''))
    if (dm[1]) { const gp = S.profiles[yid]; if (!gp) throw new ApiError(404, 'no profile for this youth_id'); if (gp.age >= 18) throw new ApiError(404, 'not applicable: the guardian view exists only for profiles under 18') }
    return dm[2] === 'export' ? mockExport(yid) : mockErase(yid, String(b.confirm ?? ''))
  }
  // ---- guardian view (under-18 only; 404 for 18+, like the backend)
  const gm = /^\/portal\/guardian\/([^/]+?)(?:\/consent\/(grant|revoke))?$/.exec(path)
  if (gm) {
    const yid = decodeURIComponent(gm[1]), p = S.profiles[yid]
    if (!p) throw new ApiError(404, 'no profile for this youth_id')
    if (p.age >= 18) throw new ApiError(404, 'not applicable: the guardian view exists only for profiles under 18')
    if (gm[2]) {
      if (method !== 'POST') throw new ApiError(405, 'Method Not Allowed')
      if ((p.guardian_consent === true) !== (gm[2] === 'grant')) {   // idempotent, like the backend
        p.guardian_consent = gm[2] === 'grant'
        ;(S.consentLog[yid] ??= []).push({ action: gm[2] === 'grant' ? 'granted' : 'revoked', at: new Date().toISOString() })
      }
    }
    return delay(mockGuardianSummary(p, S.actions.filter(a => a.youth_id === yid), allOpps(), id => allOrgs().find(x => x.id === id)?.name ?? id, S.consentLog[yid] ?? [], new Set(mockScamHeld().keys())))
  }
  // ---- agent
  if (path === '/agent/mandate' && method === 'PUT') {
    if (!b.consent_text || !b.consented_at) throw new ApiError(422, 'the mandate needs a consent text and a consent time')
    if (new Date(b.expires_at).getTime() - new Date(b.starts_at).getTime() > 30 * 86400000 + 1000) throw new ApiError(422, 'a mandate lasts at most 30 days')
    S.mandates[b.youth_id] = b as Mandate; return delay(b)
  }
  if (path === '/agent/mandate') { const m = S.mandates[q.get('youth_id') ?? '']; if (!m) throw new ApiError(404, 'no mandate'); return delay(m) }
  if (path === '/agent/research') {
    const p = S.profiles[b.youth_id], m = S.mandates[b.youth_id]
    if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
    const mine = new Set(factsOf(p).flatMap(f => f.skills))
    const wanted = [...new Set(allOpps().filter(o => !m || m.types.includes(o.type)).flatMap(o => o.keywords))]
    const gaps = wanted.filter(k => !mine.has(k) && !factsOf(p).some(f => f.text.toLowerCase().includes(k))).slice(0, 4)
    const roles = p.target_roles.length ? p.target_roles : ['Junior data analyst', 'Web design intern', 'Field survey associate']
    const r: ResearchResult = { summary: `Research on the field and roles only, never on you as a person. For roles such as ${roles.slice(0, 2).join(' and ')}, entry-level postings keep asking for ${gaps.slice(0, 3).join(', ') || 'skills you already have'}.`,
      skill_gaps: gaps.map(g => ({ skill: g, why: `Appears in ${allOpps().filter(o => o.keywords.includes(g)).length} sample opportunities in your pathway`, sources: ['https://www.skillindiadigital.gov.in'] })), roles,
      sources: [{ title: 'Skill India Digital Hub, courses', url: 'https://www.skillindiadigital.gov.in' }, { title: 'PM Internship Scheme', url: 'https://pminternship.mca.gov.in' }], provider: 'offline' }
    return delay(r, 600)
  }
  if (path === '/agent/run') { const actions = runAgent(b.youth_id, b.now); return delay({ actions, digest: digestOf(b.youth_id, b.now) }, 500) }
  if (path === '/agent/digest') return delay(digestOf(q.get('youth_id') ?? '', q.get('now')))
  if (/^\/agent\/actions\/[^/]+\/withdraw$/.test(path)) { const a = S.actions.find(x => x.id === path.split('/')[3]); if (!a) throw new ApiError(404, 'unknown action'); a.withdrawn = true; return delay(a) }
  if (/^\/agent\/actions\/[^/]+\/approve$/.test(path)) {
    const a = S.actions.find(x => x.id === path.split('/')[3]); if (!a) throw new ApiError(404, 'unknown action')
    if (a.kind !== 'queued_for_approval') throw new ApiError(409, 'only queued actions can be approved, this one is ' + a.kind)
    const done = S.actions.find(x => x.approves === a.id); if (done) return delay({ action: done, approved_action_id: a.id })
    const who = S.profiles[b.youth_id]   // same rule as backend approve(): an under-18 needs guardian consent at the moment of the tap
    if (who && who.age < 18 && who.guardian_consent !== true) throw new ApiError(403, 'guardian consent is needed before an under-18 application can be submitted')
    a.approved = true
    const nk = KIND_FOR[allOpps().find(x => x.id === a.opportunity_id)?.type ?? 'internship']
    const n: AgentAction = { ...a, id: nextId('act'), kind: nk, reason: 'approved by you: ' + a.reason, approved: false, approves: a.id, at: b.now ?? a.at, withdrawn: false }
    S.actions.push(n); return delay({ action: n, approved_action_id: a.id })
  }
  if (path === '/agent/undo') {
    const mine = S.actions.filter(a => a.youth_id === b.youth_id && !a.withdrawn)
    const last = mine.reduce((mx, a) => (a.at > mx ? a.at : mx), '')
    const hit = mine.filter(a => a.at === last); hit.forEach(a => { a.withdrawn = true }); return delay({ withdrawn: hit })
  }
  if (path.startsWith('/agent/tailored/')) { const t = S.tailored[path.split('/').pop() ?? '']; if (!t) throw new ApiError(404, 'unknown tailored resume'); return delay(t) }
  if (path === '/agent/passport/issue') {
    const p = S.profiles[b.youth_id]; if (!p) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
    const e = entries(b.youth_id)
    const claims = { label: p.label, hours: hoursOf(b.youth_id), entries: e.map(x => ({ title: x.title, role: x.role, hours: x.hours, skills: x.skills, confirmed_at: x.confirmed_at })) }
    const issued_at = new Date().toISOString(), passport_id = 'SP-' + hashHex(b.youth_id + issued_at).slice(0, 8).toUpperCase()
    const pass: Passport = { passport_id, claims, issued_at, signature: sign(passport_id, claims, issued_at) }
    ;(S.issued[b.youth_id] ??= []).push(passport_id)
    return delay(pass)
  }
  if (path === '/agent/passport/verify') {
    const p = b as Passport | undefined
    if (!p || !p.passport_id || !p.signature || !p.claims) return { valid: false, reason: 'this is not a SevaSetu passport' }
    if (sign(p.passport_id, p.claims, p.issued_at) === p.signature && S.revoked[p.passport_id]) return delay({ valid: false, revoked: true, reason: 'revoked: the holder deleted their data, so this passport is no longer valid' })
    return delay(sign(p.passport_id, p.claims, p.issued_at) === p.signature ? { valid: true, reason: 'signature matches (demo key)' } : { valid: false, reason: 'signature does not match: the passport was changed after it was issued' })
  }
  if (path === '/portal/whatif' && method === 'POST') return delay(mockWhatIf(b), 40)
  if (path === '/portal/whatif/suggestions') return delay(mockWhatIfChips(q.get('youth_id') ?? '', q.get('lang') === 'hi' ? 'hi' : 'en'), 40)
  if (path === '/portal/whatif/skills') return delay(wiLookup(q.get('q') ?? ''), 20)
  if (path === '/portal/schemes/check' && method === 'POST') return mockSchemesCheck(b as never, S.profiles[b.youth_id], role)
  if (path === '/portal/response-stats') return delay({ stats: {}, sample_note: '' })          // mock mode: no organiser history, so no badges
  if (path.startsWith('/portal/interview/') && method === 'POST') return delay(mockInterview(path.replace(/\/ai$/, ''), b, { opp: allOpps().find(o => o.id === b.opportunity_id), held: mockScamHeld().has(b.opportunity_id), profile: S.profiles[b.youth_id], entries: entries(b.youth_id) }), path.endsWith('/score/ai') ? 400 : 60)
  throw new ApiError(404, `mock portal: no handler for ${method} ${path}`)
}

/** Host-confirmed pathway records for one drive, labels only (read by the mock impact report in mock.ts). */
export const mockPathwayEntries = (oppId: string) => Object.entries(S.records).flatMap(([yid, es]) => es.filter(e => e.opportunity_id === oppId)
  .map(e => ({ label: S.profiles[yid]?.label || pseudoLabel('Youth', yid), district: S.profiles[yid]?.district ?? '', role: e.role ?? null, hours: e.hours, skills: e.skills })))
