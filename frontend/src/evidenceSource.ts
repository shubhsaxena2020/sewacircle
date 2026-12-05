import type { ContributionCard } from './types'

const UNDECIDED = ['draft', 'flagged', 'revision_requested']

/** Where the cards a host still has to decide came from: "live" (a model call just now), "saved" (a saved model answer) or null.
 *  Rules-drafted cards (drafted_by "human") have their own note, and host-decided cards keep the label of the draft they came from,
 *  so only undecided AI cards count. "live" wins if a batch somehow holds both, so the page never calls a live answer saved. */
export function draftAiSource(cards: Pick<ContributionCard, 'status' | 'drafted_by' | 'ai_source'>[]): 'live' | 'saved' | null {
  const src = cards.filter((c) => UNDECIDED.includes(c.status) && c.drafted_by === 'ai').map((c) => c.ai_source)
  if (src.includes('live')) return 'live'
  if (src.includes('saved')) return 'saved'
  return null
}
