import type { ApiError } from './api'
import { tr, type Lang } from './i18n'

// Codes the backend puts on a 502 from an AI route (backend/app/main.py llm_error_code).
const AI_CODES = ['model_unreachable', 'replay_cache_miss', 'llm_unavailable']

/** True when the error is "the AI model did not answer", by the structured code, never by matching message text. */
export const isAiOffline = (e: unknown): e is ApiError => e instanceof Error && (e as ApiError).status === 502 && AI_CODES.includes((e as ApiError).code ?? '')

/** What the page shows for an AI-offline error: a plain line (no URL, no WinError) and the raw text for a closed "Technical details". */
export function aiOfflineView(e: ApiError, lang: Lang): { text: string; technical: string } {
  return { text: tr(lang, 'aiOfflineNoRules'), technical: e.technical || e.message }
}
