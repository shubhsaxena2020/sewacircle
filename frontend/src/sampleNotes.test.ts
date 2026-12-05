import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_HOST_NOTES, SAMPLE_NOTES_CREW, sampleNotesAvailable } from './sampleNotes'

describe('sample host notes', () => {
  it('is exactly the text in ops/demo-inputs.json (the saved-answer cache key)', () => {
    const file = resolve(__dirname, '..', '..', 'ops', 'demo-inputs.json')
    const demo = JSON.parse(readFileSync(file, 'utf8'))
    expect(SAMPLE_HOST_NOTES).toBe(demo.evidence.host_notes)
  })
  it('names every crew member it requires', () => {
    for (const name of SAMPLE_NOTES_CREW) expect(SAMPLE_HOST_NOTES).toContain(name)
  })
  it('is available only when all four stage-crew volunteers are on the crew', () => {
    expect(sampleNotesAvailable([])).toBe(false)
    expect(sampleNotesAvailable(['Heena P.', 'Mohit Z.', 'Divya H.'])).toBe(false)
    expect(sampleNotesAvailable(['Heena P.', 'Mohit Z.', 'Divya H.', 'Someone Else'])).toBe(false)
    expect(sampleNotesAvailable(['Kabir Z.', 'Divya H.', 'Mohit Z.', 'Heena P.'])).toBe(true)
    expect(sampleNotesAvailable([...SAMPLE_NOTES_CREW, 'Extra A.'])).toBe(true)
  })
})
