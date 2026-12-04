// Mock mode (?mock=1) for POST /api/portal/schemes/check: the same rules as the backend (evaluateAll), over the same data file, loaded on first use.
import { ApiError } from './api'
import type { Profile } from './portalTypes'
import { evaluateAll, type Declared, type Lang, type SchemeCheck, type SchemeData } from './schemesLogic'

export async function mockSchemesCheck(b: { youth_id: string; lang?: Lang; declared?: Declared }, profile: Profile | undefined, role: string): Promise<SchemeCheck> {
  if (role !== 'organiser') throw new ApiError(403, `the demo role '${role}' may not check_schemes (demo role switch, not authentication)`)
  if (!profile) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
  const data = (await import('../../backend/app/portal/data/schemes.json')).default as unknown as SchemeData
  return evaluateAll(data, profile, b.declared ?? {}, b.lang === 'hi' ? 'hi' : 'en')
}
