// Share one in-flight promise per key. React StrictMode (the vite dev server, which `ops\start.ps1` runs) mounts effects twice, which sent two
// identical POSTs to the model-backed interview endpoint. The entry is dropped when the call settles, so a later call is a fresh request.
const pending = new Map<string, Promise<unknown>>()

export function dedupeInflight<T>(key: string, start: () => Promise<T>): Promise<T> {
  const hit = pending.get(key)
  if (hit) return hit as Promise<T>
  const p = start().finally(() => { pending.delete(key) })
  pending.set(key, p)
  return p
}
