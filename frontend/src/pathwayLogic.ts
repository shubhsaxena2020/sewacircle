import type { AgentActionKind, MatchFilters, OppType, Passport } from './portalTypes'

// ---- per-type agent permissions (docs/AGENT-PORTAL-PLAN.md section 3) ----
export type Permission = 'auto' | 'one_tap' | 'suggest_only' | 'hidden'
export type PermissionRow = { type: OppType; adult: Permission; adultNote: string; minor: Permission; minorNote: string }
export const PERMISSION_TABLE: PermissionRow[] = [
  { type: 'volunteer_drive', adult: 'auto', adultNote: 'opts in; the organiser still decides', minor: 'suggest_only', minorNote: 'one tap plus guardian consent' },
  { type: 'workshop', adult: 'auto', adultNote: 'enrols (free, short)', minor: 'suggest_only', minorNote: 'you tap to enrol' },
  { type: 'program', adult: 'auto', adultNote: 'enrols if free; one tap if it has a fee', minor: 'suggest_only', minorNote: 'you tap to enrol' },
  { type: 'internship', adult: 'auto', adultNote: 'applies within your caps', minor: 'suggest_only', minorNote: 'you tap to apply' },
  { type: 'fellowship', adult: 'one_tap', adultNote: 'drafts; you approve', minor: 'suggest_only', minorNote: 'you tap to apply' },
  { type: 'job', adult: 'auto', adultNote: 'applies within caps (max 5 a day, 1 per organisation per 7 days)', minor: 'suggest_only', minorNote: 'hidden under 14; 14-17 only non-hazardous' },
]
export function permissionFor(type: OppType, age: number, isFree = true): Permission {
  if (type === 'job' && age < 14) return 'hidden'
  if (age < 18) return 'suggest_only'
  if (type === 'program' && !isFree) return 'one_tap'
  const row = PERMISSION_TABLE.find(r => r.type === type)
  return row ? row.adult : 'one_tap'
}

// ---- simulated clock: "send now" is 06:00 the next simulated morning ----
export const SIM_BASE_DATE = '2026-12-08'
export function simNow(counter: number, base = SIM_BASE_DATE): string {
  const [y, m, d] = base.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d + Math.max(0, counter) + 1))
  return `${day.toISOString().slice(0, 10)}T06:00:00+05:30`
}
/** "Simulated night of 8 Dec 2026" for the agent's simulated clock at `counter` (the night before simNow(counter)). */
export const simNightDate = (counter: number, base = SIM_BASE_DATE) => {
  const [y, m, d] = base.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + Math.max(0, counter))).toISOString()
}
export const stepClock = (counter: number) => Math.max(0, counter) + 1

// ---- passport as a URL ----
export function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach(b => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function b64urlDecode(text: string): string {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const bin = atob(padded)
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))
}
/** `raw` is the passport JSON text exactly as the server issued it (see portalApi.issuePassport). */
/** A passport can be issued, and its signature verified, before any host has confirmed hours; it must then say so instead of reading as plain "Valid". */
export const hasConfirmedHours = (claims: { hours?: number | null; entries?: unknown[] } | null | undefined) => (Number(claims?.hours) || 0) > 0 && (claims?.entries?.length ?? 1) > 0
export const passportUrl = (origin: string, passportId: string, raw: string) => `${origin}/passport/${passportId}#${b64urlEncode(raw)}`
/** Base URL a phone can reach: the server's PUBLIC_BASE_URL when set, else the page's own origin. */
export const publicBase = (configured: string | null | undefined, origin: string) => (configured?.trim() || origin).replace(/\/+$/, '')
/** The verify link the QR carries: only the passport id (a full passport in the URL would make a QR of version 16 and up). */
export const passportIdUrl = (configured: string | null | undefined, origin: string, passportId: string) => `${publicBase(configured, origin)}/passport/${encodeURIComponent(passportId)}`
/** Returns the raw JSON text and the parsed passport, or null when the hash is not a passport. */
export function parsePassportHash(hash: string): { passport: Passport; raw: string } | null {
  try {
    const raw = b64urlDecode(hash.replace(/^#/, ''))
    const obj = JSON.parse(raw)
    if (obj && typeof obj.passport_id === 'string' && typeof obj.signature === 'string' && obj.claims && typeof obj.claims === 'object') return { passport: obj as Passport, raw }
  } catch { /* not a passport */ }
  return null
}

// ---- filters ----
export type PathwayFilters = { types: OppType[]; district: string; remoteOnly: boolean; minPay: number; q: string }
export const emptyFilters: PathwayFilters = { types: [], district: '', remoteOnly: false, minPay: 0, q: '' }
export function buildOppQuery(f: PathwayFilters): string {
  const p = new URLSearchParams()
  f.types.forEach(t => p.append('type', t))
  if (f.district) p.set('district', f.district)
  if (f.remoteOnly) p.set('remote_only', 'true')
  if (f.minPay > 0) p.set('min_pay', String(Math.round(f.minPay)))
  if (f.q.trim()) p.set('q', f.q.trim())
  return p.toString()
}
export const toMatchFilters = (f: PathwayFilters): MatchFilters => ({ types: f.types, district: f.district || null, remote_only: f.remoteOnly, min_pay: f.minPay > 0 ? Math.round(f.minPay) : 0, query: f.q.trim() || null })

// ---- ATS bar ----
export function atsBar(before: number, after: number) {
  const c = (v: number) => Math.max(0, Math.min(100, Math.round((Number.isFinite(v) ? v : 0) * 100)))
  const b = c(before), a = c(after)
  return { before: b, after: a, delta: a - b }
}

// ---- locked reason ("Needs 12 verified hours, you have 4") ----
export function parseLocked(reason: string | null | undefined): { need: number; have: number; remaining: number } | null {
  const m = /needs\s+([\d.]+)\s+verified hours?,\s*you have\s+([\d.]+)/i.exec(reason ?? '')
  if (!m) return null
  const need = Number(m[1]), have = Number(m[2])
  return { need, have, remaining: Math.max(0, Math.round((need - have) * 10) / 10) }
}

// ---- digest grouping ----
export const DIGEST_ORDER: AgentActionKind[] = ['applied', 'enrolled', 'opted_in', 'queued_for_approval', 'held_by_truth_gate', 'skipped']
export function groupByKind<T extends { kind: AgentActionKind }>(items: T[]): { kind: AgentActionKind; items: T[] }[] {
  return DIGEST_ORDER.map(kind => ({ kind, items: items.filter(i => i.kind === kind) })).filter(g => g.items.length > 0)
}

// ---- mandate expiry (max 30 days) ----
export const MAX_MANDATE_DAYS = 30
export const clampDays = (d: number) => Math.max(1, Math.min(MAX_MANDATE_DAYS, Math.round(Number.isFinite(d) ? d : 1)))
export function expiryFrom(startIso: string, days: number): string {
  const t = new Date(startIso).getTime() + clampDays(days) * 86400000
  return new Date(t).toISOString()
}

// ---- real-world times are shown in India time (IST), whatever the browser's own zone ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Hindi month names from the browser's own Intl data (hi-IN), e.g. दिसंबर
const HI_MONTH = new Intl.DateTimeFormat('hi-IN', { month: 'long', timeZone: 'UTC' })
const MONTHS_HI = MONTHS.map((_, m) => HI_MONTH.format(Date.UTC(2026, m, 15)))
const IST_PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function istParts(iso: string, lang: 'en' | 'hi' = 'en') {
  // A timestamp without a zone is a server UTC value from an older build; treat it as UTC, never as the viewer's local time.
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : iso + 'Z')
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(IST_PARTS.formatToParts(d).map(x => [x.type, x.value])) as Record<string, string>
  return { day: Number(p.day), month: (lang === 'hi' ? MONTHS_HI : MONTHS)[Number(p.month) - 1], year: p.year, hour: p.hour, minute: p.minute }
}
/** "5 Dec 2026, 02:30 IST" ("5 दिसंबर 2026, 02:30 IST" in Hindi) */
export function formatIst(iso: string, lang: 'en' | 'hi' = 'en'): string {
  const p = istParts(iso, lang)
  return p ? `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} IST` : iso
}
/** "5 Dec 2026" (the IST calendar day; "5 दिसंबर 2026" in Hindi) */
export function formatIstDate(iso: string, lang: 'en' | 'hi' = 'en'): string {
  const p = istParts(iso, lang)
  return p ? `${p.day} ${p.month} ${p.year}` : iso
}
