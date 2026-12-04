import { describe, expect, it } from 'vitest'
import { buildView, metricLines, mockForm, modeLabel, renderReason, skillLabel, swapChoices, teamCount, teamStats, type PMember } from './teamsLogic'

const T = ['documentation_reporting', 'event_coordination', 'photography_video']
const SK = ['documentation_reporting', 'event_coordination', 'photography_video', 'graphic_design', 'first_aid', 'teaching_literacy']
const pool = (n: number, exp = 4): PMember[] => Array.from({ length: n }, (_, i) => ({ app_id: `app-${String(i + 1).padStart(4, '0')}`, label: `Y${i + 1}`, district: ['Kanpur Dehat', 'Lucknow'][i % 2], skills: [SK[i % 6], SK[(i * 2 + 1) % 6]], hours: i < exp ? 10 + i : 0 }))

describe('team count and sizes', () => {
  it('rounds n / target and keeps every team within one member of the others', () => {
    expect(teamCount(14, 4)).toBe(4); expect(teamCount(5, 4)).toBe(1); expect(teamCount(0, 4)).toBe(0)
    const teams = mockForm(pool(14), T, 'colocate', 4)
    expect(teams.map(t => t.length).sort()).toEqual([3, 3, 4, 4])
    expect(new Set(teams.flat().map(m => m.app_id)).size).toBe(14)
  })
})
describe('first-timer mix', () => {
  it('gives every team an experienced member when there are enough, and spreads them', () => {
    const teams = mockForm(pool(12, 3), T, 'colocate', 4)
    expect(teams.every(t => t.some(m => m.hours >= 8))).toBe(true)
    expect(teamStats(teams, T).teams_without_experienced).toBe(0)
    expect(teams.map(t => t.filter(m => m.hours >= 8).length)).toEqual([1, 1, 1])
  })
  it('is deterministic', () => { expect(JSON.stringify(mockForm(pool(20), T, 'mix', 4))).toBe(JSON.stringify(mockForm(pool(20), T, 'mix', 4))) })
})
describe('locks', () => {
  it('moves a locked member to the wanted team by swapping, keeping sizes', () => {
    const base = mockForm(pool(12), T, 'colocate', 4)
    const who = base[0][base[0].length - 1].app_id
    const locked = mockForm(pool(12), T, 'colocate', 4, { [who]: 2 })
    expect(locked[2].some(m => m.app_id === who)).toBe(true)
    expect(locked.map(t => t.length)).toEqual(base.map(t => t.length))
  })
})
describe('explanations', () => {
  const view = buildView({ id: 'o', title: 'T', type: 'workshop', mode: 'onsite' }, mockForm(pool(12), T, 'colocate', 4), T, 4, {}, [], false, {})
  it('every member has an English and a Hindi line built from the same reasons', () => {
    for (const m of view.teams.flatMap(t => t.members)) {
      expect(m.explain.en.startsWith(m.label + ':')).toBe(true); expect(m.explain.hi).toMatch(/[ऀ-ॿ]/); expect(m.reasons.length).toBeGreaterThanOrEqual(3)
    }
  })
  it('a first-timer names the experienced teammate and their real hours', () => {
    const team = view.teams[0], mentor = team.members.find(m => !m.first_timer)!, ft = team.members.find(m => m.first_timer)!
    expect(ft.explain.en).toContain(`paired with ${mentor.label} who has ${mentor.hours} verified hours`)
  })
  it('renders the templates', () => {
    expect(renderReason({ code: 'first_timer_paired', params: { hours: 0, mentor: 'Ravi', mentor_hours: 24 } }, 'en')).toBe('first-timer paired with Ravi who has 24 verified hours')
    expect(renderReason({ code: 'same_district', params: { district: 'Kanpur', count: 1 } }, 'en')).toBe('same district (Kanpur) as 1 teammate')
    expect(renderReason({ code: 'minor_consent', params: {} }, 'hi')).toBe('18 से कम उम्र, अभिभावक की सहमति दर्ज है')
    expect(renderReason({ code: 'covers', params: { skills: ['a_b', 'c'], only_here: ['c'] } }, 'en')).toBe('covers a b and c (c only they have)')
  })
})
describe('district rule', () => {
  it('colocate groups districts, mix spreads them', () => {
    const ms: PMember[] = Array.from({ length: 8 }, (_, i) => ({ app_id: `a${i}`, label: `L${i}`, district: i < 4 ? 'A' : 'B', skills: ['x'], hours: 0 }))
    expect(teamStats(mockForm(ms, [], 'mix', 4), []).districts_per_team_avg).toBeGreaterThan(teamStats(mockForm(ms, [], 'colocate', 4), []).districts_per_team_avg)
    expect(teamStats(mockForm(ms, [], 'colocate', 4), []).teams_single_district).toBe(2)
  })
})
describe('display helpers', () => {
  const v = buildView({ id: 'o', title: 'T', type: 'workshop', mode: 'remote' }, mockForm(pool(8), T, 'mix', 4), T, 4, {}, [], false, {})
  it('metric lines are labelled in both languages', () => {
    expect(metricLines(v.metrics, 'en').find(l => l.key === 'coverage')?.label).toBe('Skill coverage per team')
    expect(metricLines(v.metrics, 'hi').find(l => l.key === 'coverage')?.label).toMatch(/[ऀ-ॿ]/)
    expect(metricLines(v.metrics, 'en').find(l => l.key === 'sizes')?.value).toBe('4')
  })
  it('swap choices exclude the member own team', () => {
    const id = v.teams[0].members[0].app_id, ch = swapChoices(v, id)
    expect(ch.length).toBe(4); expect(ch.every(c => c.team !== 1)).toBe(true)
  })
})
describe('Hindi labels for skills and modes', () => {
  it('names taxonomy and portal skills in Hindi, English with spaces otherwise, unknown ids unchanged', () => {
    expect(skillLabel('first_aid', 'hi')).toBe('प्राथमिक उपचार'); expect(skillLabel('communication', 'hi')).toBe('संवाद कौशल')
    expect(skillLabel('first_aid', 'en')).toBe('first aid'); expect(skillLabel('some_new_skill', 'hi')).toBe('some new skill')
  })
  it('names the opportunity mode in Hindi', () => {
    expect(['onsite', 'remote', 'hybrid'].map(m => modeLabel(m, 'hi'))).toEqual(['आमने-सामने', 'ऑनलाइन', 'हाइब्रिड']); expect(modeLabel('onsite', 'en')).toBe('onsite'); expect(modeLabel('odd', 'hi')).toBe('odd')
  })
  it('renders a covered skill in Hindi through the mock label table', () => {
    const v = buildView({ id: 'o', title: 'T', type: 'workshop', mode: 'onsite' }, mockForm(pool(8), T, 'colocate', 4), T, 4, {}, [], false, Object.fromEntries(T.map(s => [s, { en: skillLabel(s, 'en'), hi: skillLabel(s, 'hi') }])))
    expect(v.teams[0].members.map(m => m.explain.hi).join(' ')).not.toMatch(/documentation|event coordination|photography/)
  })
})
describe('locks keep an experienced member in every team', () => {
  it('moving a first-timer into a team does not eject that team\'s only experienced member', () => {
    const base = mockForm(pool(12, 3), T, 'colocate', 4)
    const who = base[0].find(m => m.hours < 8)!.app_id
    const locked = mockForm(pool(12, 3), T, 'colocate', 4, { [who]: 2 })
    expect(locked[2].some(m => m.app_id === who)).toBe(true)
    expect(teamStats(locked, T).teams_without_experienced).toBe(0)
    expect(locked.map(t => t.length).sort()).toEqual(base.map(t => t.length).sort())
  })
})
