// FIXTURES ONLY (?mock=1): in-memory apply loop mirroring backend/app/applications.py (same statuses, same 409/422/403 rules).
import type { Application } from './api'
import type { TimelineEvent } from './applyLogic'
import type { TaskSpec } from './types'

const TRANSITIONS: Record<string, string[]> = {
  applied: ['seen', 'withdrawn'], seen: ['in_crew', 'standby', 'not_needed', 'withdrawn'], in_crew: ['confirmed', 'withdrawn'], standby: ['confirmed', 'withdrawn'],
  not_needed: ['withdrawn'], confirmed: ['attended', 'withdrawn'], attended: ['host_confirmed'], host_confirmed: [], withdrawn: [],
}
const ALLOWED: Record<string, string[]> = { read_applicants: ['organiser', 'host'], decide_applicant: ['organiser'], mark_attended: ['organiser', 'host'], host_confirm_application: ['host'] }
let apps: Application[] = []
const fail = (status: number, message: string, code?: string): never => { throw Object.assign(new Error(message), { status, code }) }
const role = () => localStorage.getItem('sewa-role') || 'organiser'
const gate = (action: string) => { if (!ALLOWED[action].includes(role())) fail(403, `the demo role '${role()}' may not ${action}. This is a demo role switch, not authentication.`) }
const move = (a: Application, to: string, by: string, note = '') => {
  if (!TRANSITIONS[a.status].includes(to)) fail(409, `cannot move an application from '${a.status}' to '${to}'`)
  a.status = to; a.timeline = [...a.timeline, { status: to, at: new Date().toISOString(), by_role: by, note } as TimelineEvent]
}
const find = (id: string) => apps.find(a => a.id === id) ?? fail(404, `no application '${id}'`)
const label = (id: string) => 'Youth ' + [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).slice(-4).toUpperCase()

export function mockApplyHandler(method: string, path: string, b: Record<string, any>, task: TaskSpec): unknown { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (path === '/demo/reset' && method === 'POST') { apps = []; return { ok: true } }
  if (path === '/youth/recommend') {
    const parts = { skills: 28, availability: 25, distance: 14, interests: 0 }
    return { matches: [{ task_id: task.id, title: task.title, district: task.district, block: task.block, slot: task.slot, distance_km: 6.2, percent: 67, parts, best_role: 'Hygiene educator', host_check_needed: false,
      reasons: ['MOCK: your skill fits the role', `You are free on ${task.slot}`, '6 km away (travel limit 15 km)'], improve: null }], excluded: [], weights: { skills: 40, availability: 25, distance: 20, interests: 15 }, synthetic: true }
  }
  if (path === '/youth/apply') {
    const profile = b.profile, mine = apps.filter(a => a.youth_id === b.youth_id)
    if (mine.some(a => a.task_id === task.id && a.status !== 'withdrawn')) fail(409, 'you have already applied to this drive')
    const active = mine.filter(a => !['withdrawn', 'not_needed'].includes(a.status))
    const clash = active.find(a => a.slot === task.slot)
    if (clash) fail(409, `You already applied to '${clash.task_title}' for ${task.slot}. Withdraw that application first to apply here.`, 'slot_conflict')
    if (active.length >= 3) fail(409, 'You can have at most 3 active applications at once. Withdraw one before applying again.', 'too_many_active')
    const rec = mockApplyHandler('POST', '/youth/recommend', {}, task) as { matches: Application['match'][] }
    const a: Application = { id: `app-${String(apps.length + 1).padStart(4, '0')}`, youth_id: b.youth_id, youth_label: label(b.youth_id), task_id: task.id, task_title: task.title, slot: task.slot, district: task.district,
      profile, match: rec.matches[0], status: 'applied', reason: '', timeline: [{ status: 'applied', at: new Date().toISOString(), by_role: 'youth', note: '' }], synthetic: true }
    apps = [...apps, a]; return a
  }
  if (path.startsWith('/youth/applications') && method === 'GET') return apps.filter(a => a.youth_id === new URLSearchParams(path.split('?')[1]).get('youth_id'))
  let m = path.match(/^\/youth\/applications\/([\w-]+)\/(withdraw|confirm)$/)
  if (m) { const a = find(m[1]); if (a.youth_id !== b.youth_id) fail(403, 'this application belongs to another demo identity'); move(a, m[2] === 'withdraw' ? 'withdrawn' : 'confirmed', 'youth'); return a }
  m = path.match(/^\/drive\/([\w-]+)\/applicants$/)
  if (m) {
    gate('read_applicants')
    const list = apps.filter(a => a.task_id === m![1])
    if (role() === 'organiser') list.filter(a => a.status === 'applied').forEach(a => move(a, 'seen', 'organiser'))
    const age = (n: number) => n < 18 ? '16-17' : n < 25 ? '18-24' : '25+'
    return { task_id: task.id, task_title: task.title, slot: task.slot, weights: { skills: 40, availability: 25, distance: 20, interests: 15 }, synthetic: true, note: 'MOCK: pseudonymous, synthetic.',
      applicants: [...list].sort((x, y) => y.match!.percent - x.match!.percent).map(a => ({ id: a.id, label: a.youth_label, age_band: age(a.profile!.age), district: a.profile!.district, skills: a.profile!.skills, percent: a.match!.percent, parts: a.match!.parts,
        reasons: a.match!.reasons, best_role: a.match!.best_role, host_check_needed: a.match!.host_check_needed, status: a.status, reason: a.reason, timeline: a.timeline })) }
  }
  m = path.match(/^\/applications\/([\w-]+)\/(decide|attended|host_confirm)$/)
  if (m) {
    const a = find(m[1])
    if (m[2] === 'decide') { gate('decide_applicant'); const reason = String(b.reason ?? '').trim(); if (b.decision === 'not_needed' && !reason) fail(422, 'a reason is required when an applicant is not needed this time'); move(a, b.decision, role(), reason); a.reason = reason }
    else if (m[2] === 'attended') { gate('mark_attended'); move(a, 'attended', role()) }
    else { gate('host_confirm_application'); move(a, 'host_confirmed', role()) }
    return a
  }
  return undefined
}
