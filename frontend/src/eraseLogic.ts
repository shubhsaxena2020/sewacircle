// Logic behind "Download my data" and "Delete my data" (no DOM, so it is unit-tested). The server is the real gate: it refuses a
// delete that does not carry the word DELETE, and refuses every role but the volunteer (youth-facing) role.
export const CONFIRM_WORD = 'DELETE'
/** The delete button unlocks only when the typed word is exactly DELETE (surrounding spaces ignored, case kept). */
export const isConfirmed = (typed: string) => typed.trim() === CONFIRM_WORD
/** Only the youth-facing (volunteer) role may download or delete; the screen says so instead of letting the server answer 403 first. */
export const mayUseDataRights = (role: string | undefined) => role === 'volunteer'
const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'me'
export const exportFileName = (youthId: string, now: Date = new Date()) => `sevasetu-my-data-${safe(youthId)}-${now.toISOString().slice(0, 10)}.json`
export const exportText = (data: unknown) => JSON.stringify(data, null, 2)

export type Erased = { erased: boolean; removed: Record<string, number>; revoked_passport_ids: string[] }
/** One line for the confirmation screen: how many things went, from the server's receipt (counts only). */
export function receiptTotal(r: Erased): number {
  return Object.values(r.removed).reduce((a, b) => a + b, 0)
}

/** Save text as a file in the browser (an anchor with a blob URL). */
export function saveTextFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
