import { describe, expect, it } from 'vitest'
import { exportFileName, exportText, isConfirmed, mayUseDataRights, receiptTotal } from './eraseLogic'

describe('erase logic', () => {
  it('unlocks delete only for the exact word DELETE', () => {
    expect([isConfirmed('DELETE'), isConfirmed('  DELETE '), isConfirmed('delete'), isConfirmed('DELET'), isConfirmed(''), isConfirmed('DELETE me')]).toEqual([true, true, false, false, false, false])
  })
  it('only the volunteer role may use the buttons', () => {
    expect(['volunteer', 'organiser', 'host', 'viewer', undefined].map(mayUseDataRights)).toEqual([true, false, false, false, false])
  })
  it('names the file with a safe id and the date', () => {
    expect(exportFileName('youth-ab12', new Date('2026-12-08T10:00:00Z'))).toBe('sevasetu-my-data-youth-ab12-2026-12-08.json')
    expect(exportFileName('a/b c\\..', new Date('2026-12-08T10:00:00Z'))).toBe('sevasetu-my-data-a-b-c-2026-12-08.json')
  })
  it('exports readable JSON that round-trips', () => {
    const d = { youth_id: 'y', profile: { age: 17 }, applications: [] }
    expect(JSON.parse(exportText(d))).toEqual(d)
    expect(exportText(d)).toContain('\n  "profile"')
  })
  it('totals the receipt counts', () => {
    expect(receiptTotal({ erased: true, removed: { profile: 1, applications: 3, agent_actions: 0 }, revoked_passport_ids: [] })).toBe(4)
  })
})
