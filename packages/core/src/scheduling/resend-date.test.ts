import { describe, expect, it } from 'vitest'
import { parseIsoDate, resolveResendSchedule } from './resend-date'

const NOW = Date.parse('2026-11-25T10:00:00Z')

describe('parseIsoDate', () => {
  it('reads the forms of the SDK examples', () => {
    expect(parseIsoDate('2026-11-25T11:52:01.858Z')).toBe(Date.parse('2026-11-25T11:52:01.858Z'))
    expect(parseIsoDate('2026-11-25T11:52:01-0700')).toBe(Date.parse('2026-11-25T18:52:01Z'))
    expect(parseIsoDate('2026-11-25T11:52:01.858+02:00')).toBe(
      Date.parse('2026-11-25T09:52:01.858Z'),
    )
    expect(parseIsoDate('2026-11-25T11:52:01.858000')).toBe(Date.parse('2026-11-25T11:52:01.858Z'))
    expect(parseIsoDate('2026-11-25 11:52')).toBe(Date.parse('2026-11-25T11:52:00Z'))
    expect(parseIsoDate('2026-11-26')).toBe(Date.parse('2026-11-26T00:00:00Z'))
  })

  it('refuses impossible dates', () => {
    expect(parseIsoDate('2026-02-30T10:00:00Z')).toBeNull()
    expect(parseIsoDate('2026-11-25T24:00:00Z')).toBeNull()
    expect(parseIsoDate('in 1 min')).toBeNull()
  })
})

describe('resolveResendSchedule', () => {
  it('resolves ISO and natural language dates ahead', () => {
    expect(resolveResendSchedule('in 1 min', NOW)).toEqual({
      ok: true,
      at: new Date(NOW + 60_000),
    })
    expect(resolveResendSchedule('2026-11-26T10:00:00Z', NOW)).toEqual({
      ok: true,
      at: new Date('2026-11-26T10:00:00Z'),
    })
  })

  it('sends a past date at once', () => {
    expect(resolveResendSchedule('2026-11-24T10:00:00Z', NOW)).toEqual({ ok: true, at: null })
  })

  it('refuses beyond 30 days and what does not parse', () => {
    expect(resolveResendSchedule('in 31 days', NOW).ok).toBe(false)
    expect(resolveResendSchedule('in 30 days', NOW).ok).toBe(true)
    const bad = resolveResendSchedule('someday', NOW)
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.message).toContain('`scheduled_at`')
  })
})
