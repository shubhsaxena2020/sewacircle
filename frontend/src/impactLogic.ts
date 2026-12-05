// Drive impact report: the payload of GET /api/impact/{id}, the mock-mode twin of backend/app/impact.py, and the CSV.
// RULES ONLY: every figure is a count or sum over host-confirmed records. A field the data does not hold is omitted, never estimated.
import type { ContributionCard, TaskSpec, Volunteer } from './types'

export type ImpactRow = { label: string; source: 'crew_card' | 'pathway'; role: string; hours: number; first_time: boolean | null; home_district: string; skills_built: string[] }
export type ImpactRole = { role_id: string; role: string; priority: 'must' | 'should'; required: number; confirmed: number; filled: number; skills: { id: string; label: string }[] }
export type ImpactSkill = { id: string; label: string; contributions: number }
export type OmittedField = 'date' | 'people_reached' | 'standby' | 'skills_built' | 'first_time'
export type ImpactReport = {
  task_id: string
  drive: { title: string; slot: string; district: string; block: string }
  lang: 'en' | 'hi'
  metrics: {
    volunteers: { total: number; crew_cards: number; pathway: number }
    hours_confirmed: { total: number; crew_cards: number; pathway: number }
    roles: { required: number; filled: number; must_required: number; must_filled: number; rows: ImpactRole[] }
    skills_used: ImpactSkill[]
    skills_built?: ImpactSkill[]
    first_time?: { count: number; of: number; basis: string }
    standby?: { ready: boolean; computed_at: string | null; stale: boolean }
    home_districts: { district: string; count: number }[]
    confirmed_over_attendance: number
  }
  rows: ImpactRow[]
  excluded_not_confirmed: { total: number; by_status: Record<string, number> }
  omitted: { field: OmittedField; reason: string }[]
  footer: string
  computed_by: 'rules'
  synthetic: boolean
}
export type PathwayEntry = { label: string; district: string; role: string | null; hours: number; skills: string[] }

export const FOOTER = { en: 'Computed from host-confirmed records, no AI. All data synthetic.', hi: 'होस्ट द्वारा पुष्ट रिकॉर्ड से गणना, कोई AI नहीं। सारा डेटा काल्पनिक है।' }
export const CSV_COLUMNS = ['drive_id', 'drive', 'volunteer_label', 'source', 'role', 'confirmed_hours', 'first_time', 'home_district', 'skills_built'] as const
const CONFIRMED = ['confirmed', 'corrected']
const round1 = (n: number) => Math.round(n * 10) / 10
const sum = (rows: ImpactRow[]) => round1(rows.reduce((a, r) => a + r.hours, 0))
const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => { m[x] = (m[x] ?? 0) + 1; return m }, {})
/** A short stable label, never a name (the same idea as the backend's "Volunteer 3F2A"). */
export function pseudoLabel(prefix: string, id: string): string {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return `${prefix} ${h.toString(16).toUpperCase().padStart(8, '0').slice(0, 4)}`
}

/** Mock-mode twin of backend impact.build_report (same rules, same omissions). Skill labels come from the supplied map. */
export function buildMockImpact(task: TaskSpec, cards: ContributionCard[], volunteers: Volunteer[], pathway: PathwayEntry[],
  skillLabels: Record<string, string>, lang: 'en' | 'hi' = 'en', standby?: { ready: boolean; computed_at: string | null; stale: boolean }): ImpactReport {
  const vols = new Map(volunteers.map(v => [v.id, v]))
  const mine = cards.filter(c => c.task_id === task.id)
  const confirmed = mine.filter(c => CONFIRMED.includes(c.status))
  const rows: ImpactRow[] = [
    ...confirmed.map((c): ImpactRow => { const v = vols.get(c.volunteer_id); return { label: pseudoLabel('Volunteer', c.volunteer_id), source: 'crew_card', role: c.role, hours: round1(c.claimed_hours), first_time: v ? v.past_drives === 0 : null, home_district: v?.district ?? '', skills_built: [] } }),
    ...pathway.map((e): ImpactRow => ({ label: e.label, source: 'pathway', role: e.role ?? '', hours: round1(e.hours), first_time: null, home_district: e.district, skills_built: [...e.skills] })),
  ]
  const crew = rows.filter(r => r.source === 'crew_card'), path = rows.filter(r => r.source === 'pathway')
  const byRole = count(rows.map(r => r.role.trim().toLowerCase()))
  const roleRows: ImpactRole[] = task.roles.map(r => { const n = byRole[r.role.trim().toLowerCase()] ?? 0; return { role_id: r.id, role: r.role, priority: r.priority, required: r.count, confirmed: n, filled: Math.min(n, r.count), skills: r.required_skills.map(s => ({ id: s, label: skillLabels[s] ?? s })) } })
  const must = roleRows.filter(r => r.priority === 'must')
  const used: Record<string, number> = {}
  roleRows.forEach(r => { if (r.confirmed) r.skills.forEach(s => { used[s.id] = (used[s.id] ?? 0) + r.confirmed }) })
  const skillList = (m: Record<string, number>): ImpactSkill[] => Object.keys(m).sort().map(id => ({ id, label: skillLabels[id] ?? id, contributions: m[id] }))
  const built = count(path.flatMap(r => r.skills_built))
  const known = crew.filter(r => r.first_time !== null)
  const omitted: OmittedField[] = ['date', 'people_reached']
  const districts = count(rows.map(r => r.home_district).filter(Boolean))
  const metrics: ImpactReport['metrics'] = {
    volunteers: { total: rows.length, crew_cards: crew.length, pathway: path.length },
    hours_confirmed: { total: sum(rows), crew_cards: sum(crew), pathway: sum(path) },
    roles: { required: roleRows.reduce((a, r) => a + r.required, 0), filled: roleRows.reduce((a, r) => a + r.filled, 0), must_required: must.reduce((a, r) => a + r.required, 0), must_filled: must.reduce((a, r) => a + r.filled, 0), rows: roleRows },
    skills_used: skillList(used),
    home_districts: Object.keys(districts).sort().map(district => ({ district, count: districts[district] })),
    confirmed_over_attendance: confirmed.filter(c => c.recorded_hours != null && c.claimed_hours > c.recorded_hours).length,
  }
  if (known.length) metrics.first_time = { count: known.filter(r => r.first_time).length, of: known.length, basis: 'crew_card' }; else omitted.push('first_time')
  if (standby) metrics.standby = standby; else omitted.push('standby')
  if (Object.keys(built).length) metrics.skills_built = skillList(built); else omitted.push('skills_built')
  const pending = count(mine.filter(c => !CONFIRMED.includes(c.status)).map(c => c.status))
  return { task_id: task.id, drive: { title: task.title, slot: task.slot, district: task.district, block: task.block }, lang, metrics, rows,
    excluded_not_confirmed: { total: Object.values(pending).reduce((a, b) => a + b, 0), by_status: pending }, omitted: omitted.map(field => ({ field, reason: OMIT_REASONS[field] })),
    footer: FOOTER[lang], computed_by: 'rules', synthetic: true }
}
const OMIT_REASONS: Record<OmittedField, string> = {
  date: 'Drives are stored with a weekly slot, not a calendar date.',
  people_reached: 'No stored record has a people-reached field, so it is not shown and never estimated.',
  standby: 'No roster was computed for this drive in this session, and standby picks are not stored with the cards.',
  skills_built: 'No host-confirmed record for this drive lists skills built.',
  first_time: 'No confirmed crew volunteer was found in the volunteer pool, so first-time status is unknown.',
}

const cell = (s: string) => /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
/** One row per host-confirmed volunteer-role contribution, labels only (the same columns as the server's CSV). */
export function buildCsv(r: ImpactReport): string {
  const lines = [CSV_COLUMNS.join(',')]
  for (const x of r.rows) lines.push([r.task_id, r.drive.title, x.label, x.source, x.role, x.hours.toFixed(1), x.first_time === null ? '' : x.first_time ? 'yes' : 'no', x.home_district, x.skills_built.join(';')].map(cell).join(','))
  lines.push(cell('# ' + r.footer))
  return lines.join('\n') + '\n'
}

/** Download text as a file in the browser. */
export function saveText(text: string, filename: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
