import { describe, expect, it } from 'vitest'
import { parseRoleDenied, suggestRole } from './roleDenied'

const msg = (role: string, action: string) => `the demo role '${role}' may not ${action}. This is a demo role switch, not authentication.`

describe('parseRoleDenied (red-team B9)', () => {
  it('reads the role and action from the API 403 and suggests the organiser for schemes', () => {
    expect(parseRoleDenied(403, msg('host', 'check_schemes'))).toEqual({ role: 'host', action: 'check_schemes', suggest: 'organiser' })
  })
  it('suggests the volunteer for the youth\'s own data and the host for attendance', () => {
    expect(parseRoleDenied(403, msg('organiser', 'erase_own_data'))?.suggest).toBe('volunteer')
    expect(suggestRole('export_own_data')).toBe('volunteer')
    expect(suggestRole('host_confirm_application')).toBe('host')
  })
  it('ignores other errors', () => {
    expect(parseRoleDenied(409, msg('host', 'check_schemes'))).toBeNull()
    expect(parseRoleDenied(403, 'operator token required')).toBeNull()
  })
})
