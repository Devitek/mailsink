import { describe, expect, it } from 'vitest'
import { parseNaturalDate } from './natural-date'

// Wednesday 2026-11-25 10:00:00 UTC (11:00 in Paris, 05:00 in New York).
const NOW = Date.parse('2026-11-25T10:00:00Z')
const iso = (phrase: string) => {
  const at = parseNaturalDate(phrase, NOW)
  return at === null ? null : new Date(at).toISOString()
}

describe('parseNaturalDate', () => {
  it('reads relative durations', () => {
    expect(iso('in 1 min')).toBe('2026-11-25T10:01:00.000Z')
    expect(iso('In 5 minutes')).toBe('2026-11-25T10:05:00.000Z')
    expect(iso('in an hour')).toBe('2026-11-25T11:00:00.000Z')
    expect(iso('in 2 hrs')).toBe('2026-11-25T12:00:00.000Z')
    expect(iso('in 30 seconds')).toBe('2026-11-25T10:00:30.000Z')
    expect(iso('in 3 days')).toBe('2026-11-28T10:00:00.000Z')
    expect(iso('in 1 week')).toBe('2026-12-02T10:00:00.000Z')
    expect(iso('now')).toBe('2026-11-25T10:00:00.000Z')
  })

  it('reads days and times, UTC by default', () => {
    expect(iso('tomorrow at 9am')).toBe('2026-11-26T09:00:00.000Z')
    expect(iso('tomorrow 9:30 pm')).toBe('2026-11-26T21:30:00.000Z')
    expect(iso('today at 15:00')).toBe('2026-11-25T15:00:00.000Z')
    expect(iso('tomorrow')).toBe('2026-11-26T12:00:00.000Z')
    expect(iso('at noon')).toBe('2026-11-25T12:00:00.000Z')
    expect(iso('9am')).toBe('2026-11-26T09:00:00.000Z') // past today: tomorrow
  })

  it('reads weekdays, the coming one', () => {
    expect(iso('Friday at 3pm')).toBe('2026-11-27T15:00:00.000Z')
    expect(iso('wednesday at 11am')).toBe('2026-11-25T11:00:00.000Z')
    expect(iso('wednesday at 9am')).toBe('2026-12-02T09:00:00.000Z')
    expect(iso('next wednesday at 11am')).toBe('2026-12-02T11:00:00.000Z')
    expect(iso('mon 8am')).toBe('2026-11-30T08:00:00.000Z')
  })

  it('reads zone abbreviations, daylight saving included', () => {
    expect(iso('Friday at 3pm ET')).toBe('2026-11-27T20:00:00.000Z')
    expect(iso('tomorrow at 9am PST')).toBe('2026-11-26T17:00:00.000Z')
    expect(iso('tomorrow at 9am CET')).toBe('2026-11-26T08:00:00.000Z')
    expect(parseNaturalDate('tomorrow at 9am CEST', Date.parse('2026-07-01T10:00:00Z'))).toBe(
      Date.parse('2026-07-02T07:00:00Z'),
    )
  })

  it('answers null outside the subset', () => {
    for (const phrase of ['soon', 'in 5 fortnights', 'tomorrow at 25:00', 'the next day at 9am']) {
      expect(iso(phrase)).toBeNull()
    }
    expect(iso('13pm')).toBeNull()
  })
})
