// Organiser response score: pure display logic (no React, no network), unit-tested in responseLogic.test.ts.
// The numbers and the tier come from the backend (backend/app/portal/responsiveness.py); this file only words them, in English and Hindi.
import { formatIstDate } from './pathwayLogic'

export type RespTier = 'green' | 'amber' | 'red' | 'new'
export type OrgResponse = {
  org_id: string; n: number; n_sample: number; n_live: number; basis: 'sample history' | 'live' | 'sample history + live'; tier: RespTier
  median_first_hours: number | null; median_decision_hours: number | null; within_48h_share: number | null; answered_share: number | null
  waiting: number; nudge: number; sample_note: string | null
}
export type ExpectedReply =
  | { state: 'none' | 'answered' }
  | { state: 'expected' | 'overdue'; expected_by: string; days: number; median_hours: number; n: number; basis: string }
type Lang = 'en' | 'hi'

export const pct = (share: number | null) => Math.round((share ?? 0) * 100)
/** "about N days" for a median in hours: rounded up to a whole day, at least 1. */
export const daysOf = (hours: number | null) => Math.max(1, Math.ceil((hours ?? 0) / 24))

export type Badge = { tier: RespTier; text: string; tooltip: string }

export function badgeFor(s: OrgResponse | undefined | null, lang: Lang): Badge | null {
  if (!s) return null
  const hi = lang === 'hi'
  let text: string
  if (s.tier === 'new') text = hi ? 'नया आयोजक, अभी जवाब का इतिहास नहीं' : 'New organiser, no reply history yet'
  else if (s.tier === 'green') text = hi ? `2 दिन के भीतर जवाब · ${pct(s.within_48h_share)}%` : `Replies within 2 days · ${pct(s.within_48h_share)}%`
  else if (s.tier === 'amber') { const d = daysOf(s.median_first_hours); text = hi ? `आमतौर पर लगभग ${d} दिन में जवाब` : `Usually replies in about ${d} ${d === 1 ? 'day' : 'days'}` }
  else text = hi ? `अक्सर जवाब नहीं देते · 2 दिन में ${pct(s.within_48h_share)}% को जवाब` : `Often doesn't reply · ${pct(s.within_48h_share)}% answered in 2 days`
  return { tier: s.tier, text, tooltip: tooltipFor(s, hi) }
}

function tooltipFor(s: OrgResponse, hi: boolean): string {
  if (s.tier === 'new') return hi ? `अब तक ${s.n} आवेदन (5 से कम): अंदाज़े की जगह कोई संख्या नहीं दिखाते।` : `Only ${s.n} applications so far (fewer than 5): we show no number rather than a guess.`
  if (s.n_sample > 0) {
    const live = s.n_live > 0 ? (hi ? ` और इस डेमो के ${s.n_live} असली आवेदन` : ` plus ${s.n_live} live in this demo`) : ''
    return hi ? `${s.n} आवेदनों पर आधारित: ${s.n_sample} नमूना इतिहास (डेमो के लिए गढ़ा गया नमूना डेटा)${live}।` : `Based on ${s.n} applications: ${s.n_sample} sample history (invented sample data for the demo)${live}.`
  }
  return hi ? `इस डेमो के ${s.n} असली आवेदनों पर आधारित।` : `Based on ${s.n} live applications in this demo.`
}

/** The organiser's own nudge: how many applicants wait, and what keeps (or earns) a green badge. null when nobody waits. */
export function organiserNudge(s: OrgResponse | undefined | null, lang: Lang): string | null {
  if (!s || s.waiting <= 0) return null
  const w = s.waiting, hi = lang === 'hi'
  if (s.tier === 'green') return hi ? `अपना बैज हरा रखने के लिए ${w} प्रतीक्षारत आवेदकों को जवाब दें` : `Reply to ${w} waiting applicant${w === 1 ? '' : 's'} to keep your badge green`
  return hi ? `अपना बैज सुधारने के लिए ${w} प्रतीक्षारत आवेदकों को जवाब दें` : `Reply to ${w} waiting applicant${w === 1 ? '' : 's'} to improve your badge`
}

export type ExpectedLine = { kind: 'expected' | 'overdue' | 'none'; text: string; action?: string }

/** The youth's timeline line. `status` is the application status: only applied/seen show one; null once the organiser has replied. */
export function expectedLine(er: ExpectedReply | undefined | null, status: string, lang: Lang): ExpectedLine | null {
  if (!er || !['applied', 'seen'].includes(status)) return null
  const hi = lang === 'hi'
  if (er.state === 'expected') return { kind: 'expected', text: hi ? `जवाब की अपेक्षित तिथि ${formatIstDate(er.expected_by, 'hi')} (इस आयोजक के पिछले इतिहास के आधार पर)` : `Expected reply by ${formatIstDate(er.expected_by)} (based on this organiser's history)` }
  if (er.state === 'overdue') return { kind: 'overdue', text: hi ? 'देरी: इस आयोजक ने अभी तक जवाब नहीं दिया' : "Overdue: this organiser hasn't replied yet", action: hi ? 'मिलते-जुलते अवसर देखें' : 'Explore similar opportunities' }
  if (er.state === 'none') return { kind: 'none', text: hi ? 'अभी जवाब का इतिहास नहीं' : 'No reply history yet' }
  return null
}
