// Calls of the drive impact report: real /api/impact/* or, in ?mock=1 mode, the mock handler (rules over the mock cards).
import { ApiError, MOCK } from './api'
import { mockHandler } from './mock'
import { buildCsv, type ImpactReport } from './impactLogic'

const role = () => localStorage.getItem('sewa-role') || 'organiser'

async function call(path: string): Promise<Response> {
  const response = await fetch('/api' + path, { headers: { 'X-Demo-Role': role() } })
  if (!response.ok) {
    let detail: unknown = response.statusText
    try { detail = (await response.clone().json()).detail ?? detail } catch { /* plain text */ }
    throw new ApiError(response.status, typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return response
}
const enc = encodeURIComponent

export const impactApi = {
  get: async (taskId: string, lang: string): Promise<ImpactReport> => MOCK ? await mockHandler('GET', `/impact/${enc(taskId)}?lang=${lang}`, undefined) as ImpactReport : (await call(`/impact/${enc(taskId)}?lang=${lang}`)).json(),
  csv: async (taskId: string, lang: string): Promise<string> => MOCK ? buildCsv(await impactApi.get(taskId, lang)) : (await call(`/impact/${enc(taskId)}/csv?lang=${lang}`)).text(),
}
