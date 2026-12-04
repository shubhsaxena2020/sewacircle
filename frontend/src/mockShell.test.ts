import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copy, tr } from './i18n'

const NAV = ['navStory', 'navYouth', 'navApplicants', 'navConsole', 'navVolunteer', 'navDistricts', 'navMethod', 'navPathway', 'navProfile', 'navSchemes', 'navAgent', 'navPost', 'navReports'] as const
const SHELL = [...NAV, 'mainNav', 'pathwayGroup', 'logoTag', 'roleSimulation', 'roleNote', 'roleOrganiser', 'roleHost', 'roleVolunteer', 'roleViewer', 'standardMode', 'projectorButton', 'skip', 'synthetic', 'unaffiliated'] as const

describe('site shell copy', () => {
  it('keeps the English nav labels the real-backend e2e scripts click by name', () => {
    expect(NAV.map(k => tr('en', k))).toEqual(['Story', 'Find projects', 'Applicants', 'Console', 'Volunteer', 'Districts', 'Method', 'Pathway', 'My profile', 'Schemes', 'My agent', 'Post', 'Reports'])
    expect(`${tr('en', 'synthetic')} · ${tr('en', 'unaffiliated')}`).toBe('Synthetic data · Not affiliated with MY Bharat or any government body.')
  })
  it('has a Devanagari Hindi label for every nav, header and footer string', () => {
    for (const k of SHELL) { const [en, hi] = copy[k]; expect(hi, k).toMatch(/[ऀ-ॿ]/); expect(hi, k).not.toBe(en) }
    expect(tr('hi', 'logoTag')).not.toMatch(/[A-Za-z]/)
  })
})

describe('mock /meta', () => {
  beforeEach(() => { vi.stubGlobal('location', { search: '?mock=1', pathname: '/' }); vi.stubGlobal('localStorage', { getItem: () => null }); vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }) })
  afterEach(() => { vi.unstubAllGlobals() })
  it('serves the backend skill map, not an empty one', async () => {
    const { mockHandler } = await import('./mock')
    const meta = await mockHandler('GET', '/meta', undefined) as { skills: Record<string, string> }
    expect(Object.keys(meta.skills).length).toBe(24)
    expect(meta.skills.first_aid).toBe('First aid / basic medical support')
    expect(Object.values(meta.skills).every(v => v.length > 0)).toBe(true)
  })
})

describe('mock team store persistence', () => {
  const mem = new Map<string, string>()
  const opp = { id: 'opp-t', title: 'Test drive', type: 'volunteer_drive', mode: 'onsite', district: 'Kanpur Dehat', skills_required: ['first_aid', 'documentation_reporting'], skills_nice: [] } as never
  beforeEach(() => {
    mem.clear(); vi.resetModules()
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) } })
    vi.stubGlobal('localStorage', { getItem: () => null }); vi.stubGlobal('location', { search: '?mock=1', pathname: '/' })
  })
  afterEach(() => { vi.unstubAllGlobals() })
  const call = async (m: typeof import('./mockTeams'), method: string, path: string, b: Record<string, unknown> = {}) => m.mockTeamsRoute(method, path, new URLSearchParams(), b, 'organiser', [opp], new Set()) as Promise<{ confirmed: boolean; teams: unknown[] }>

  it('keeps formed and confirmed teams across a module reload, and reset clears them', async () => {
    const a = await import('./mockTeams')
    const formed = await call(a, 'POST', '/teams/opp-t/form', { team_size: 4 })
    await call(a, 'POST', '/teams/opp-t/confirm')
    expect(mem.has('sewa-mock-teams')).toBe(true)
    vi.resetModules()                                      // a page reload: the module-level store is rebuilt from storage
    const b = await import('./mockTeams')
    const again = await call(b, 'GET', '/teams/opp-t')
    expect(again.confirmed).toBe(true)
    expect(again.teams).toEqual(formed.teams)
    b.resetMockTeams()
    expect(mem.has('sewa-mock-teams')).toBe(false)
    await expect(call(b, 'GET', '/teams/opp-t')).rejects.toThrow(/no teams formed/)
  })
})
