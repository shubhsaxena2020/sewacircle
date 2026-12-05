import type { Key } from './i18n'
import type { RosterResult } from './types'

type T = (key: Key) => string

/** Story verdict line: undecided (CP-SAT UNKNOWN) is its own neutral state, never NOT READY. */
export function StoryVerdict({ roster, small, readyText, noText, t, pendingText = '…' }: { roster: Pick<RosterResult, 'ready' | 'undecided'> | null; small?: boolean; readyText: string; noText: string; t: T; pendingText?: string }) {
  const cls = !roster ? '' : roster.undecided === true ? 'undecided' : roster.ready ? 'ok' : 'no'
  const text = !roster ? pendingText : roster.undecided === true ? t('verdictUndecided') : roster.ready ? readyText : noText
  return <p className={`verdict ${small ? 'small ' : ''}${cls}`}>{text}</p>
}

/** Public share page badge. `ready === null` without `undecided` still means "Not computed". */
export function ShareVerdict({ summary, t }: { summary: { ready?: unknown; undecided?: unknown; stale?: unknown }; t: T }) {
  const undecided = summary.undecided === true
  return <div className={`share-verdict ${undecided ? 'undecided' : summary.ready ? 'ready' : 'not-ready'}`}>{undecided ? t('verdictUndecided') : summary.ready ? 'READY' : summary.ready === false ? 'NOT READY' : 'Not computed'}<span>{summary.stale ? 'Stale plan · recompute before sharing' : 'Snapshot is current'}</span></div>
}

/** District drive row verdict, shown separately from READY / NOT READY. */
export function DriveVerdict({ status, t }: { status?: { ready: boolean | null; undecided?: boolean; stale: boolean }; t: T }) {
  return <b>{status?.undecided === true ? t('verdictUndecided') : status?.ready == null ? 'Not computed' : status.ready ? 'READY' : 'NOT READY'}{status?.stale ? ' · stale' : ''}</b>
}
