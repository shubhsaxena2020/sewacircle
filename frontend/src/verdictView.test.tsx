import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { tr, type Key } from './i18n'
import { DriveVerdict, ShareVerdict, StoryVerdict } from './verdictView'

const en = (k: Key) => tr('en', k)
const hi = (k: Key) => tr('hi', k)
const UND_EN = 'Could not decide in time'

describe('Story verdict', () => {
  const props = { readyText: 'READY', noText: 'NOT READY', t: en }
  it('shows the undecided wording, neutral class, never NOT READY', () => {
    const html = renderToStaticMarkup(<StoryVerdict {...props} roster={{ ready: null, undecided: true }} />)
    expect(html).toContain(UND_EN)
    expect(html).toContain('verdict undecided')
    expect(html).not.toContain('NOT READY')
  })
  it('uses Hindi wording and the small class for the gap / dropout lines', () => {
    const html = renderToStaticMarkup(<StoryVerdict {...props} t={hi} small roster={{ ready: null, undecided: true }} />)
    expect(html).toContain('समय में तय नहीं हो सका')
    expect(html).toContain('verdict small undecided')
  })
  it('keeps ready true / false / pending output unchanged', () => {
    expect(renderToStaticMarkup(<StoryVerdict {...props} roster={{ ready: true }} />)).toBe('<p class="verdict ok">READY</p>')
    expect(renderToStaticMarkup(<StoryVerdict {...props} roster={{ ready: false }} />)).toBe('<p class="verdict no">NOT READY</p>')
    expect(renderToStaticMarkup(<StoryVerdict {...props} small roster={{ ready: false }} />)).toBe('<p class="verdict small no">NOT READY</p>')
    expect(renderToStaticMarkup(<StoryVerdict {...props} roster={null} />)).toBe('<p class="verdict ">…</p>')
  })
})

describe('Share page verdict', () => {
  it('shows undecided with neutral styling, not NOT READY or Not computed', () => {
    const html = renderToStaticMarkup(<ShareVerdict t={en} summary={{ ready: null, undecided: true, stale: false }} />)
    expect(html).toContain(UND_EN)
    expect(html).toContain('share-verdict undecided')
    expect(html).not.toContain('NOT READY')
    expect(html).not.toContain('Not computed')
  })
  it('keeps ready true / false / null output unchanged', () => {
    const base = '<span>Snapshot is current</span></div>'
    expect(renderToStaticMarkup(<ShareVerdict t={en} summary={{ ready: true }} />)).toBe(`<div class="share-verdict ready">READY${base}`)
    expect(renderToStaticMarkup(<ShareVerdict t={en} summary={{ ready: false }} />)).toBe(`<div class="share-verdict not-ready">NOT READY${base}`)
    expect(renderToStaticMarkup(<ShareVerdict t={en} summary={{ ready: null }} />)).toBe(`<div class="share-verdict not-ready">Not computed${base}`)
  })
})

describe('District drive row verdict', () => {
  it('counts undecided as its own label, not NOT READY or Not computed', () => {
    const html = renderToStaticMarkup(<DriveVerdict t={en} status={{ ready: null, undecided: true, stale: false }} />)
    expect(html).toBe(`<b>${UND_EN}</b>`)
    expect(renderToStaticMarkup(<DriveVerdict t={en} status={{ ready: null, undecided: true, stale: true }} />)).toBe(`<b>${UND_EN} · stale</b>`)
  })
  it('keeps ready true / false / null output unchanged', () => {
    expect(renderToStaticMarkup(<DriveVerdict t={en} status={{ ready: true, stale: false }} />)).toBe('<b>READY</b>')
    expect(renderToStaticMarkup(<DriveVerdict t={en} status={{ ready: false, stale: true }} />)).toBe('<b>NOT READY · stale</b>')
    expect(renderToStaticMarkup(<DriveVerdict t={en} status={{ ready: null, stale: false }} />)).toBe('<b>Not computed</b>')
    expect(renderToStaticMarkup(<DriveVerdict t={en} />)).toBe('<b>Not computed</b>')
  })
})
