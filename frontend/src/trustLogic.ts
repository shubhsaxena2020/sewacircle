// Pure helpers for the trust strip, verified badge, report form and strength meter (borrows B3 and B5). No React here, so vitest can test them.
import type { TrustDrive, YouthProfile } from './api'

export const REPORT_CATEGORIES = ['asks_money', 'fake_organiser', 'unsafe', 'other'] as const
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]
export const NOTE_MAX = 500

export type BadgeKind = 'verified' | 'unverified' | 'held' | 'unknown'
export function badgeKind(info: TrustDrive | undefined): BadgeKind {
  if (!info) return 'unknown'
  if (info.held) return 'held'
  return info.verified_by ? 'verified' : 'unverified'
}

/** True when the capability menu of the current demo role lists the action. */
export const canDo = (actions: string[] | undefined, action: string) => (actions ?? []).includes(action)

/** Mirror of backend/app/strength.py weights, used only by the offline ?mock=1 mode. */
export const STRENGTH_WEIGHTS = { skills: 35, interests: 20, slots: 25, location: 20 } as const
export function strengthScore(p: Pick<YouthProfile, 'skills' | 'interests' | 'available_slots' | 'district'>): number {
  return Math.round(STRENGTH_WEIGHTS.skills * Math.min(new Set(p.skills).size, 3) / 3)
    + (p.interests.length ? STRENGTH_WEIGHTS.interests : 0)
    + Math.round(STRENGTH_WEIGHTS.slots * Math.min(new Set(p.available_slots).size, 2) / 2)
    + (p.district.trim() ? STRENGTH_WEIGHTS.location : 0)
}

/** Stable key for debouncing: changes only when something the backend reads changes. */
export const profileKey = (p: YouthProfile, lang: string) =>
  JSON.stringify([lang, p.age, p.lat, p.lon, p.district, [...p.skills].sort(), [...p.interests].sort(), [...p.available_slots].sort()])

export type SuggestionKind = 'slot' | 'interest' | 'skill'
/** The profile after the user clicks a suggestion (adds the value once). */
export function withSuggestion(p: YouthProfile, kind: SuggestionKind, value: string): YouthProfile {
  const field = kind === 'slot' ? 'available_slots' : kind === 'interest' ? 'interests' : 'skills'
  return p[field].includes(value) ? p : { ...p, [field]: [...p[field], value] }
}
