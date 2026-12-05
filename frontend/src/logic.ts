import type { RecruitRequest, RosterResult } from './types'
export const rosterReady = (roster: RosterResult) => roster.ready === true
export function recruitRequestText(request: RecruitRequest) {
  return `${request.needed} ${request.role}; ${request.skills.join(', ')}; ${request.slot}; ${request.area}; within ${request.max_travel_km} km. ${request.reason}`
}

/** Longest task brief the console sends to the model; the API refuses more with a 422 (keep in step with backend MAX_BRIEF_CHARS). */
export const MAX_BRIEF_CHARS = 2000
export type BriefState = 'empty' | 'ok' | 'too_long'
export const briefState = (brief: string): BriefState => (!brief.trim() ? 'empty' : brief.length > MAX_BRIEF_CHARS ? 'too_long' : 'ok')
