// Pure team-up logic: types, bilingual strings, metric lines and the mock-mode former. No React, no network: unit-tested in teamsLogic.test.ts.
// The REAL teams come from the CP-SAT solver (backend/app/portal/teams.py); in ?mock=1 mode mockTeams.ts uses mockForm below (a greedy former with the
// same rules and the same explanation templates), so the screens look the same. Explanations are templated from structured reasons, never written by a model.
import type { Lang } from './i18n'

export type Reason = { code: string; params: Record<string, any> } // eslint-disable-line @typescript-eslint/no-explicit-any
export type TMember = { app_id: string; label: string; district: string; skills: string[]; hours: number; first_timer: boolean; locked: boolean; reasons: Reason[]; explain: { en: string; hi: string } }
export type TTeam = { index: number; members: TMember[]; covered: string[]; uncovered: string[]; districts: string[] }
export type TMetrics = { team_count: number; size_min: number; size_max: number; size_variance: number; coverage_avg: number; teams_full_coverage: number; teams_without_experienced: number; districts_per_team_avg: number; teams_single_district: number; distinct_skills_avg: number; status: string; solve_ms: number }
export type Excluded = { app_id: string; label: string; code: string; reason: { en: string; hi: string } }
export type TeamsView = {
  opportunity_id: string; title: string; type: string; mode: string; rule: 'colocate' | 'mix' | 'ignore'; rule_text: { en: string; hi: string }; target_size: number; seed: number
  targets: string[]; target_labels: Record<string, { en: string; hi: string }>; experienced_hours: number; teams: TTeam[]; metrics: TMetrics; excluded: Excluded[]; notes: string[]
  confirmed: boolean; locks: Record<string, number>; synthetic: boolean
}
export type TeamOpp = { id: string; title: string; type: string; mode: string; district: string | null; applicants: number; formed: boolean; confirmed: boolean }
export type TeamCard = { opportunity_id: string; title: string; type: string; mates: { label: string; skills: string[]; first_timer: boolean }[]; me: { label: string; skills: string[] }; why: { en: string; hi: string }; rule_text: { en: string; hi: string }; synthetic: boolean }

export const EXPERIENCED_HOURS = 8
export const TEAM_SIZES = [3, 4, 5, 6]
export const DISTRICT_RULE: Record<string, TeamsView['rule']> = { onsite: 'colocate', remote: 'mix', hybrid: 'ignore' }
export const RULE_TEXT = {
  colocate: { en: 'In-person work: teammates from the same district are preferred.', hi: 'आमने-सामने का काम: एक ही ज़िले के साथी प्राथमिकता से एक टीम में रखे जाते हैं।' },
  mix: { en: 'Remote work: teammates from different districts are preferred, so teams are mixed.', hi: 'ऑनलाइन काम: अलग-अलग ज़िलों के साथी प्राथमिकता से एक टीम में रखे जाते हैं, यानी टीमें मिली-जुली होती हैं।' },
  ignore: { en: 'Hybrid work: district is not used to form teams.', hi: 'हाइब्रिड काम: टीम बनाने में ज़िले का उपयोग नहीं होता।' },
}

/** Strings shared by the organiser panel and the youth card. */
export const TL = {
  en: {
    title: 'Team up', kicker: 'Organiser · balanced teams', sub: 'Form balanced teams from the youth who applied: each team covers the required skills, mixes first-timers with experienced members, and follows the district rule below. Every pick is explained. You can lock or swap people and re-solve, then confirm.',
    pick: 'Opportunity', size: 'Team size', form: 'Form teams', resolve: 'Re-solve', confirm: 'Confirm teams', confirmed: 'Teams confirmed. Youth now see "Your team".', applicants: 'applicants', none: 'Nobody has applied yet, so there is nothing to team up.',
    team: 'Team', covers: 'Covers', missing: 'Not covered', lock: 'Lock', unlock: 'Unlock', locked: 'locked', swap: 'Swap with', swapNone: 'Swap with…', firstTimer: 'first-timer', experienced: 'experienced', hours: 'verified hours',
    metrics: 'Balance', excluded: 'Not teamed', rule: 'District rule', held: 'This posting is on hold, so no teams are formed for it.', busy: 'Working…', notFormed: 'No teams formed yet.',
    m: { teams: 'Teams', sizes: 'Team size', coverage: 'Skill coverage per team', noexp: 'Teams with no experienced member', districts: 'Districts per team', variance: 'Size variance', solver: 'Solver' },
    yourTitle: 'Your team', yourSub: 'The organiser confirmed this team. You see teammates\' labels, skills and experience only: no contact details are shared here.', whyHead: 'Why you were grouped', mates: 'Teammates', you: 'You', synthetic: 'Synthetic data. Demo identity, not a login.',
  },
  hi: {
    title: 'टीम बनाएँ', kicker: 'आयोजक · संतुलित टीमें', sub: 'आवेदन करने वाले युवाओं से संतुलित टीमें बनाएँ: हर टीम में ज़रूरी कौशल हों, पहली बार वाले और अनुभवी साथ हों, और नीचे का ज़िला-नियम लागू हो। हर चयन का कारण दिखता है। आप लोगों को लॉक या अदला-बदली कर के फिर हल कर सकते हैं, फिर पुष्टि करें।',
    pick: 'अवसर', size: 'टीम का आकार', form: 'टीमें बनाएँ', resolve: 'फिर से हल करें', confirm: 'टीमों की पुष्टि करें', confirmed: 'टीमों की पुष्टि हो गई। युवा अब "आपकी टीम" देखेंगे।', applicants: 'आवेदक', none: 'अभी किसी ने आवेदन नहीं किया, इसलिए टीम बनाने को कुछ नहीं।',
    team: 'टीम', covers: 'शामिल कौशल', missing: 'छूटे कौशल', lock: 'लॉक करें', unlock: 'लॉक हटाएँ', locked: 'लॉक', swap: 'अदला-बदली', swapNone: 'किसके साथ अदला-बदली…', firstTimer: 'पहली बार', experienced: 'अनुभवी', hours: 'सत्यापित घंटे',
    metrics: 'संतुलन', excluded: 'टीम में नहीं', rule: 'ज़िला-नियम', held: 'यह पोस्टिंग रोक पर है, इसलिए इसके लिए टीमें नहीं बनतीं।', busy: 'हो रहा है…', notFormed: 'अभी टीमें नहीं बनीं।',
    m: { teams: 'टीमें', sizes: 'टीम का आकार', coverage: 'प्रति टीम कौशल कवरेज', noexp: 'बिना अनुभवी सदस्य वाली टीमें', districts: 'प्रति टीम ज़िले', variance: 'आकार का अंतर', solver: 'सॉल्वर' },
    yourTitle: 'आपकी टीम', yourSub: 'आयोजक ने यह टीम पुष्ट कर दी है। यहाँ साथियों का लेबल, कौशल और अनुभव ही दिखता है: कोई संपर्क जानकारी साझा नहीं होती।', whyHead: 'आपको इस टीम में क्यों रखा गया', mates: 'साथी', you: 'आप', synthetic: 'सिंथेटिक डेटा। डेमो पहचान, लॉगिन नहीं।',
  },
}

const humanSkill = (s: string) => s.replace(/_/g, ' ')
/** Hindi names for the skill ids team members carry (taxonomy labels of backend/app/i18n.py, plus the common portal skills); anything else keeps its English name. */
const SKILL_HI: Record<string, string> = {
  first_aid: 'प्राथमिक उपचार', health_education: 'स्वास्थ्य शिक्षा और जागरूकता', hygiene_promotion: 'स्वच्छता और साफ़-सफ़ाई का प्रचार', logistics_supplies: 'सामान, व्यवस्था और साइट सेटअप', driving_transport: 'गाड़ी चलाना / परिवहन',
  hindi_fluent: 'धाराप्रवाह हिंदी', english_fluent: 'धाराप्रवाह अंग्रेज़ी', community_mobilisation: 'समुदाय जुटाना / घर-घर संपर्क', team_leadership: 'टीम का नेतृत्व', event_coordination: 'कार्यक्रम का समन्वय',
  documentation_reporting: 'दस्तावेज़, उपस्थिति और रिपोर्टिंग', photography_video: 'फ़ोटोग्राफ़ी / वीडियो', graphic_design: 'पोस्टर और ग्राफ़िक डिज़ाइन', teaching_literacy: 'पढ़ाना / साक्षरता सहायता', counselling_support: 'परामर्श और मनोसामाजिक सहायता',
  sports_coaching: 'खेल प्रशिक्षण', tech_digital_support: 'डिजिटल और तकनीकी सहायता', food_distribution: 'खाना बनाना और भोजन वितरण', tree_plantation: 'पौधारोपण / कृषि', disaster_response: 'आपदा प्रतिक्रिया और बचाव की बुनियादी जानकारी', fundraising_outreach: 'धन जुटाना और साझेदार संपर्क',
  communication: 'संवाद कौशल', hindi: 'हिंदी', english: 'अंग्रेज़ी', excel: 'एक्सेल', 'ms excel': 'एमएस एक्सेल', python: 'पायथन', sql: 'एसक्यूएल', html: 'एचटीएमएल', css: 'सीएसएस', hygiene: 'स्वच्छता', 'first aid': 'प्राथमिक उपचार', canva: 'कैनवा',
}
/** A skill id as a person-readable label in the chosen language. */
export const skillLabel = (s: string, lang: Lang) => lang === 'hi' ? SKILL_HI[s] ?? humanSkill(s) : humanSkill(s)
const MODE_HI: Record<string, string> = { onsite: 'आमने-सामने', remote: 'ऑनलाइन', hybrid: 'हाइब्रिड' }
/** The opportunity mode (onsite / remote / hybrid) as a label in the chosen language. */
export const modeLabel = (mode: string, lang: Lang) => lang === 'hi' ? MODE_HI[mode] ?? mode : mode
const listJoin = (items: string[], lang: Lang) => items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + (lang === 'hi' ? ' और ' : ' and ') + items[items.length - 1]
const g = (n: number) => String(Math.round(n * 100) / 100)

/** One structured reason in one language (same templates as backend teams.render_reason). */
export function renderReason(r: Reason, lang: Lang, skillLabel: (s: string) => string = humanSkill): string {
  const p = r.params, hi = lang === 'hi'
  const sk = (xs: string[]) => listJoin(xs.map(skillLabel), lang)
  switch (r.code) {
    case 'covers': { const solo = p.only_here.length ? ` (${sk(p.only_here)} ${hi ? 'सिर्फ़ इन्हीं के पास' : 'only they have'})` : ''; return hi ? `${sk(p.skills)} में सक्षम${solo}` : `covers ${sk(p.skills)}${solo}` }
    case 'adds': return hi ? `टीम में ${sk(p.skills)} जोड़ते हैं` : `adds ${sk(p.skills)} to the team`
    case 'no_skills': return hi ? 'कोई कौशल दर्ज नहीं; टीम का आकार संतुलित करते हैं' : 'no skills listed; fills a seat to keep team sizes even'
    case 'experienced': return hi ? `अनुभवी (${g(p.hours)} सत्यापित घंटे); टीम में ${p.first_timers} नए सदस्य` : `experienced (${g(p.hours)} verified hours), the team has ${p.first_timers} first-timer${p.first_timers !== 1 ? 's' : ''}`
    case 'first_timer_paired': return hi ? `पहली बार, ${p.mentor} के साथ जोड़ा गया जिनके ${g(p.mentor_hours)} सत्यापित घंटे हैं` : `first-timer paired with ${p.mentor} who has ${g(p.mentor_hours)} verified hours`
    case 'first_timer_alone': return hi ? 'पहली बार; इस समूह में कोई अनुभवी साथी उपलब्ध नहीं था' : 'first-timer; no experienced teammate was available in this pool'
    case 'same_district': return hi ? `उसी ज़िले (${p.district}) के ${p.count} साथी` : `same district (${p.district}) as ${p.count} teammate${p.count !== 1 ? 's' : ''}`
    case 'other_district': return hi ? `ज़िला ${p.district}; साथियों के ज़िले से अलग (इस समूह में सबसे अच्छा विकल्प)` : `district ${p.district}, different from the teammates (best fit available in this pool)`
    case 'mixed_district': return hi ? `ऑनलाइन टीम में ज़िला ${p.district} जोड़ते हैं (${p.districts} ज़िले)` : `brings ${p.district} to a remote team spanning ${p.districts} district${p.districts !== 1 ? 's' : ''}`
    case 'minor_consent': return hi ? '18 से कम उम्र, अभिभावक की सहमति दर्ज है' : 'under 18, guardian consent on file'
    default: return r.code
  }
}

export type PMember = { app_id: string; label: string; district: string; skills: string[]; hours: number; minor?: boolean; consent?: boolean | null }
const isExp = (m: { hours: number }) => m.hours >= EXPERIENCED_HOURS
export const teamCount = (n: number, size: number) => n ? Math.max(1, Math.floor(n / size + 0.5)) : 0

export function reasonsFor(m: PMember, team: PMember[], targets: string[], rule: TeamsView['rule']): Reason[] {
  const out: Reason[] = []
  const others = team.filter(o => o !== m)
  const have = new Set(others.flatMap(o => o.skills))
  const mine = targets.filter(s => m.skills.includes(s)).sort()
  if (mine.length) out.push({ code: 'covers', params: { skills: mine, only_here: mine.filter(s => !have.has(s)) } })
  else if (m.skills.length) { const extra = [...m.skills].sort(); const fresh = extra.filter(s => !have.has(s)); out.push({ code: 'adds', params: { skills: (fresh.length ? fresh : extra).slice(0, 2) } }) }
  else out.push({ code: 'no_skills', params: {} })
  const mentors = others.filter(isExp).sort((a, b) => b.hours - a.hours || a.app_id.localeCompare(b.app_id))
  if (isExp(m)) out.push({ code: 'experienced', params: { hours: m.hours, first_timers: others.filter(o => !isExp(o)).length } })
  else if (mentors.length) out.push({ code: 'first_timer_paired', params: { hours: m.hours, mentor: mentors[0].label, mentor_hours: mentors[0].hours } })
  else out.push({ code: 'first_timer_alone', params: { hours: m.hours } })
  if (rule === 'colocate') { const same = others.filter(o => o.district === m.district).length; out.push({ code: same ? 'same_district' : 'other_district', params: { district: m.district, count: same } }) }
  else if (rule === 'mix') out.push({ code: 'mixed_district', params: { district: m.district, districts: new Set(team.map(o => o.district)).size } })
  if (m.minor) out.push({ code: 'minor_consent', params: {} })
  return out
}

export function teamStats(teams: PMember[][], targets: string[]): Omit<TMetrics, 'status' | 'solve_ms'> {
  const sizes = teams.map(t => t.length), n = teams.length
  const mean = n ? sizes.reduce((a, b) => a + b, 0) / n : 0
  const cov = teams.map(t => { const have = new Set(t.flatMap(m => m.skills)); return targets.length ? targets.filter(s => have.has(s)).length / targets.length : 1 })
  const dcount = teams.map(t => new Set(t.map(m => m.district)).size)
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return {
    team_count: n, size_min: n ? Math.min(...sizes) : 0, size_max: n ? Math.max(...sizes) : 0, size_variance: n ? r3(sizes.reduce((a, s) => a + (s - mean) ** 2, 0) / n) : 0,
    coverage_avg: n ? r3(cov.reduce((a, b) => a + b, 0) / n) : 0, teams_full_coverage: cov.filter(c => c >= 1).length, teams_without_experienced: teams.filter(t => !t.some(isExp)).length,
    districts_per_team_avg: n ? r3(dcount.reduce((a, b) => a + b, 0) / n) : 0, teams_single_district: dcount.filter(c => c === 1).length,
    distinct_skills_avg: n ? r3(teams.reduce((a, t) => a + new Set(t.flatMap(m => m.skills)).size, 0) / n) : 0,
  }
}

/** Mock-mode former: experienced members dealt round-robin, then each other member to the open team with the best immediate gain; then locks are honoured by swapping. */
export function mockForm(members: PMember[], targets: string[], rule: TeamsView['rule'], size: number, locks: Record<string, number> = {}): PMember[][] {
  const ms = [...members].sort((a, b) => a.app_id.localeCompare(b.app_id)), n = ms.length, k = teamCount(n, size)
  if (!n) return []
  const cap = Array.from({ length: k }, (_, t) => Math.floor(n / k) + (t < n % k ? 1 : 0))
  const teams: PMember[][] = Array.from({ length: k }, () => [])
  ms.filter(isExp).forEach((m, j) => teams[j % k].push(m))
  const rest = ms.filter(m => !isExp(m)).sort((a, b) => a.skills.length - b.skills.length || a.app_id.localeCompare(b.app_id))
  for (const m of rest) {
    let best = -1, bestScore = -1
    for (let t = 0; t < k; t++) {
      if (teams[t].length >= cap[t]) continue
      const have = new Set(teams[t].flatMap(o => o.skills))
      let score = 100 * m.skills.filter(s => targets.includes(s) && !have.has(s)).length + 8 * m.skills.filter(s => !have.has(s)).length
      const same = teams[t].some(o => o.district === m.district)
      if (rule === 'colocate' && same) score += 12
      if (rule === 'mix' && !same) score += 12
      if (score > bestScore) { best = t; bestScore = score }
    }
    teams[best].push(m)
  }
  for (const [id, t] of Object.entries(locks)) {                       // honour a lock: swap with an unlocked member of the wanted team
    if (t < 0 || t >= k) continue
    const from = teams.findIndex(tm => tm.some(m => m.app_id === id))
    if (from < 0 || from === t) continue
    const mine = teams[from].find(m => m.app_id === id)!
    const free = teams[t].filter(m => locks[m.app_id] === undefined)
    const keepsExp = (o: PMember) => (isExp(o) || teams[from].some(x => x !== mine && isExp(x))) && (isExp(mine) || teams[t].some(x => x !== o && isExp(x)))      // both teams still have an experienced member after the swap
    const other = free.find(keepsExp) ?? free[0]
    if (!other) continue
    teams[from] = teams[from].map(m => m === mine ? other : m); teams[t] = teams[t].map(m => m === other ? mine : m)
  }
  return teams.map(tm => [...tm].sort((a, b) => b.hours - a.hours || a.app_id.localeCompare(b.app_id)))
}

/** Build the same view the server returns from a formed assignment. */
export function buildView(opp: { id: string; title: string; type: string; mode: string }, teams: PMember[][], targets: string[], size: number, locks: Record<string, number>, excluded: Excluded[], confirmed: boolean, labels: Record<string, { en: string; hi: string }>): TeamsView {
  const rule = DISTRICT_RULE[opp.mode] ?? 'ignore'
  const teamsOut: TTeam[] = teams.map((tm, i) => {
    const have = new Set(tm.flatMap(m => m.skills))
    return {
      index: i + 1, covered: targets.filter(s => have.has(s)), uncovered: targets.filter(s => !have.has(s)), districts: [...new Set(tm.map(m => m.district).filter(Boolean))].sort(),
      members: tm.map(m => { const rs = reasonsFor(m, tm, targets, rule); const f = (l: Lang) => `${m.label}: ` + rs.map(r => renderReason(r, l, s => labels[s]?.[l] ?? skillLabel(s, l))).join(', '); return { app_id: m.app_id, label: m.label, district: m.district, skills: m.skills, hours: m.hours, first_timer: !isExp(m), locked: locks[m.app_id] !== undefined, reasons: rs, explain: { en: f('en'), hi: f('hi') } } }),
    }
  })
  return { opportunity_id: opp.id, title: opp.title, type: opp.type, mode: opp.mode, rule, rule_text: RULE_TEXT[rule], target_size: size, seed: 7, targets, target_labels: labels, experienced_hours: EXPERIENCED_HOURS, teams: teamsOut,
    metrics: { ...teamStats(teams, targets), status: 'MOCK', solve_ms: 0 }, excluded, notes: [], confirmed, locks, synthetic: true }
}

export type MetricLine = { key: string; label: string; value: string }
/** The balance strip: one labelled value per metric, in the chosen language. */
export function metricLines(m: TMetrics, lang: Lang): MetricLine[] {
  const t = TL[lang].m
  return [
    { key: 'teams', label: t.teams, value: String(m.team_count) },
    { key: 'sizes', label: t.sizes, value: m.size_min === m.size_max ? String(m.size_min) : `${m.size_min}–${m.size_max}` },
    { key: 'coverage', label: t.coverage, value: `${Math.round(m.coverage_avg * 100)}%` },
    { key: 'noexp', label: t.noexp, value: String(m.teams_without_experienced) },
    { key: 'districts', label: t.districts, value: String(Math.round(m.districts_per_team_avg * 10) / 10) },
    { key: 'variance', label: t.variance, value: String(m.size_variance) },
    { key: 'solver', label: t.solver, value: `${m.status}${m.solve_ms ? ` · ${Math.round(m.solve_ms)} ms` : ''}` },
  ]
}

/** Other members a given member may be swapped with (everyone in a different team), as {app_id, label, team}. */
export function swapChoices(view: TeamsView, appId: string): { app_id: string; label: string; team: number }[] {
  const mine = view.teams.find(t => t.members.some(m => m.app_id === appId))?.index
  return view.teams.filter(t => t.index !== mine).flatMap(t => t.members.map(m => ({ app_id: m.app_id, label: m.label, team: t.index })))
}

export const skillName = (view: TeamsView, s: string, lang: Lang) => view.target_labels[s]?.[lang] ?? skillLabel(s, lang)
