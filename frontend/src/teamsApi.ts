// Calls of the team-up feature: real /api/teams/* or, in ?mock=1 mode, mockTeams.ts through mockPortal's router.
import { ApiError, MOCK } from './api'
import { mockPortalHandler } from './mockPortal'
import type { TeamCard, TeamOpp, TeamsView } from './teamsLogic'

const role = () => localStorage.getItem('sewa-role') || 'organiser'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (MOCK) return mockPortalHandler(method, path, body, role()) as Promise<T>
  const response = await fetch('/api' + path, { method, headers: { 'X-Demo-Role': role(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!response.ok) {
    let detail: unknown = response.statusText
    try { detail = (await response.json()).detail ?? detail } catch { /* plain text */ }
    const obj = detail !== null && typeof detail === 'object' && !Array.isArray(detail) ? detail as { code?: string; message?: string } : null
    throw new ApiError(response.status, obj?.message ?? (typeof detail === 'string' ? detail : JSON.stringify(detail)), obj?.code)
  }
  return response.json() as Promise<T>
}
const enc = encodeURIComponent

export const teamsApi = {
  opportunities: () => call<{ opportunities: TeamOpp[] }>('GET', '/teams/opportunities'),
  get: (id: string) => call<TeamsView>('GET', `/teams/${enc(id)}`),
  form: (id: string, team_size: number) => call<TeamsView>('POST', `/teams/${enc(id)}/form`, { team_size }),
  lock: (id: string, app_id: string, team: number | null) => call<TeamsView>('POST', `/teams/${enc(id)}/lock`, { app_id, team }),
  swap: (id: string, a: string, b: string) => call<TeamsView>('POST', `/teams/${enc(id)}/swap`, { a, b }),
  confirm: (id: string) => call<TeamsView>('POST', `/teams/${enc(id)}/confirm`),
  my: (youthId: string) => call<{ teams: TeamCard[] }>('GET', `/teams/my?youth_id=${enc(youthId)}`),
}
