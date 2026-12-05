import type { ApiError } from './api'
import { tr, type Lang } from './i18n'

// Codes the backend puts on a 502 from an AI route (backend/app/main.py llm_error_code).
const AI_CODES = ['model_unreachable', 'replay_cache_miss', 'llm_unavailable']

/** True when the error is "the AI model did not answer", by the structured code, never by matching message text. */
export const isAiOffline = (e: unknown): e is ApiError => e instanceof Error && (e as ApiError).status === 502 && AI_CODES.includes((e as ApiError).code ?? '')

/** What the page shows for an AI-offline error: a plain line (no URL, no WinError) and the raw text for a closed "Technical details". */
// "Offline" only when the model really did not answer; a reachable model that returned nothing usable gets its own, true line.
const OFFLINE_CODES = ['model_unreachable', 'replay_cache_miss']

export function aiOfflineView(e: ApiError, lang: Lang): { title: string; text: string; technical: string } {
  const offline = OFFLINE_CODES.includes(e.code ?? '')
  return { title: tr(lang, offline ? 'aiOfflineTitle' : 'aiNoRolesTitle'), text: tr(lang, offline ? 'aiOfflineNoRules' : 'aiNoRoles'), technical: e.technical || e.message }
}

// Flaky-model rehearsal (docs/v8/FLAKY-MODEL.md): a model that accepts the request and never answers left these pages on a spinner for
// minutes (the server waits up to 120 s per attempt, with retries) and fetch() has no timeout of its own. The AI routes now give up here.
export const AI_TIMEOUT_MS = 45000
const AI_ROUTE = /^\/(extract-roles|evidence\/draft|portal\/profile\/(resume|voice\/extract)|portal\/interview\/(questions|score)\/ai)$/
/** Client timeout in ms for this call, or 0 for none (only POSTs to the routes that call the model). */
export const aiTimeoutMs = (method: string, path: string): number => (method === 'POST' && AI_ROUTE.test(path.split('?')[0]) ? AI_TIMEOUT_MS : 0)

/** Run `run` with an AbortSignal that fires after `ms`; on that timeout reject with `onTimeout()` (an ApiError the pages already show as the friendly "AI is offline" line). ms 0 = no timeout. */
export async function withTimeout<T>(ms: number, run: (signal?: AbortSignal) => Promise<T>, onTimeout: () => Error): Promise<T> {
  if (!ms) return run()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), ms)
  try { return await run(ac.signal) } catch (e) { throw ac.signal.aborted ? onTimeout() : e } finally { clearTimeout(timer) }
}

/** The message a page shows for a failed call: the friendly offline line (en/hi) when the model did not answer (incl. the client timeout), else `fallback`. */
// Profile, voice and other non-console pages: a generic line (the console's own box says 'enter roles manually').
export const aiErrorMessage = (e: unknown, lang: Lang, fallback: string): string => (isAiOffline(e) ? tr(lang, 'aiOfflineTryAgain') : fallback)
