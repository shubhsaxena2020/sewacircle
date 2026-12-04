import { describe, expect, it } from 'vitest'
import { isScamHold, HOLD_REASON, scanPosting, type Scannable } from './scamLogic'

const base: Scannable = { type: 'internship', title: 'Some internship', summary: '', keywords: [], pay: null, duration_weeks: null, education_min: 'none' }
const scan = (o: Partial<Scannable>) => scanPosting({ ...base, ...o })
const codes = (o: Partial<Scannable>) => scan(o).signals.map(s => s.code)

describe('scanPosting', () => {
  it('flags the classic internship scam with all signals', () => {
    const r = scan({ title: 'Work-from-home data entry internship, Rs 60,000/month', summary: 'Earn Rs 60,000 per month. Rs 499 registration fee to confirm. WhatsApp 90000 00000 only.', pay: { kind: 'stipend', amount_min: 60000, amount_max: 60000, period: 'month' } })
    expect(r.flagged).toBe(true)
    expect(codes({ summary: 'Earn Rs 60,000 per month. Rs 499 registration fee to confirm. WhatsApp 90000 00000 only.', pay: { kind: 'stipend', amount_min: 60000, amount_max: 60000, period: 'month' } })).toEqual(expect.arrayContaining(['fee', 'too_good', 'whatsapp_only']))
    expect(r.signals.every(s => s.en && s.hi && s.evidence)).toBe(true)
  })
  it.each(['Pay Rs 500 to confirm your seat', 'Security deposit is required', 'Processing fee: ₹250', 'panjikaran shulk 500 rupaye', 'जमा राशि 500 रुपये'])('fee fires: %s', s => expect(codes({ summary: s })).toContain('fee'))
  it.each(['No registration fee', 'Registration is free', 'Free of cost, no kit charges', 'Fee: nil', 'कोई पंजीकरण शुल्क नहीं', 'We never ask for a refundable deposit'])('negation: %s', s => expect(codes({ summary: s })).not.toContain('fee'))
  it('a negation in another clause does not hide a real fee', () => expect(codes({ summary: 'Training is free but kit charges Rs 499 apply' })).toContain('fee'))
  it('pay.kind fee flags internships but not programmes', () => {
    const fee = { kind: 'fee' as const, amount_min: 1500, amount_max: 1500, period: 'total' as const }
    expect(codes({ pay: fee })).toContain('fee'); expect(codes({ type: 'program', pay: fee })).not.toContain('fee')
  })
  it('thresholds: Rs 6,000 internship fine, Rs 2,000 per day from home not', () => {
    expect(scan({ pay: { kind: 'stipend', amount_min: 6000, amount_max: 6000, period: 'month' } }).flagged).toBe(false)
    expect(codes({ type: 'job', summary: 'Earn Rs 2,000 per day from home' })).toContain('too_good')
  })
  it('whatsapp and urgency', () => {
    expect(codes({ summary: 'Contact only on WhatsApp 98765 43210' })).toContain('whatsapp_only')
    expect(codes({ summary: 'WhatsApp 98765 43210 or email jobs@example.org' })).not.toContain('whatsapp_only')
    expect(codes({ summary: 'Offer valid for 24 hours' })).toContain('urgency_pressure')
  })
  it('a plain free workshop is not flagged', () => expect(scan({ type: 'workshop', summary: 'Two-day workshop. No registration fee. Free of cost.', pay: { kind: 'free', amount_min: 0, amount_max: 0, period: 'total' } }).flagged).toBe(false))
})

describe('isScamHold', () => {
  it('recognises both hold texts only', () => {
    expect(isScamHold(HOLD_REASON.en)).toBe(true); expect(isScamHold(HOLD_REASON.hi)).toBe(true)
    expect(isScamHold('Needs 8 verified hours, you have 0')).toBe(false); expect(isScamHold(null)).toBe(false)
  })
})
