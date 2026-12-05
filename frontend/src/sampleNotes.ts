// The prepared stage host notes. One copy lives in ops/demo-inputs.json (evidence.host_notes), which ops/prewarm.py reads to warm the
// saved-answer cache; this constant is the only other copy, and sampleNotes.test.ts fails if the two differ. The text names the four
// stage-crew volunteers, so the button is offered only when all four are on the built crew.
export const SAMPLE_HOST_NOTES =
  'The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5.'

export const SAMPLE_NOTES_CREW = ['Heena P.', 'Mohit Z.', 'Divya H.', 'Kabir Z.'] as const

/** True only when every volunteer the sample notes name is on the current crew (an empty or not-yet-loaded crew gives false). */
export function sampleNotesAvailable(crewNames: readonly string[]): boolean {
  return SAMPLE_NOTES_CREW.every((name) => crewNames.includes(name))
}
