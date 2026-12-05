// Red-team B9: a demo role switched on one page (e.g. Host on /profile, DEMO-SCRIPT 2d) made other pages fail with a raw
// "the demo role 'host' may not check_schemes" line. The API's 403 text is parsed here so the shell can offer a one-click switch.

export type RoleDenied = { role: string; action: string; suggest: string }

const PATTERN = /the demo role '(\w+)' may not (\w+)/

/** The role that may do ``action`` (backend/app/capabilities.py): the youth's own data is volunteer-only, attendance attestation is host-only. */
export function suggestRole(action: string): string {
  if (action === 'export_own_data' || action === 'erase_own_data') return 'volunteer'
  if (action === 'host_confirm_application') return 'host'
  return 'organiser'
}

/** A 403 from the role check, parsed; anything else is null. */
export function parseRoleDenied(status: number, message: string): RoleDenied | null {
  if (status !== 403) return null
  const m = PATTERN.exec(message)
  return m ? { role: m[1], action: m[2], suggest: suggestRole(m[2]) } : null
}

export const ROLE_DENIED_EVENT = 'sewa-role-denied'

/** Both API clients call this on an error; the app shell listens and shows the switch. */
export function announceRoleDenied(status: number, message: string): void {
  const denied = parseRoleDenied(status, message)
  if (denied) window.dispatchEvent(new CustomEvent(ROLE_DENIED_EVENT, { detail: denied }))
}
