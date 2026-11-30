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

  it('reads the phrases of the Resend guide (D321)', () => {
    expect(iso('the next day at 9am PST')).toBe('2026-11-26T17:00:00.000Z')
    expect(iso('next day at 9am')).toBe('2026-11-26T09:00:00.000Z')
    expect(iso('in 5 minutes')).toBe('2026-11-25T10:05:00.000Z')
    expect(iso('24 hours from now')).toBe('2026-11-26T10:00:00.000Z')
  })

  it('reads dates in words, the next one without a year', () => {
    expect(iso('December 5 at 3pm')).toBe('2026-12-05T15:00:00.000Z')
    expect(iso('Dec. 5th, 3:30 p.m.')).toBe('2026-12-05T15:30:00.000Z')
    expect(iso('5 December at 15:00 CET')).toBe('2026-12-05T14:00:00.000Z')
    expect(iso('the 1st of december')).toBe('2026-12-01T12:00:00.000Z')
    expect(iso('November 20 at 9am')).toBe('2027-11-20T09:00:00.000Z')
    expect(iso('December 5, 2026 at 9am')).toBe('2026-12-05T09:00:00.000Z')
    expect(iso('February 30')).toBeNull()
  })

  it('reads the day and the time in either order, with joining words', () => {
    expect(iso('at 9am tomorrow')).toBe('2026-11-26T09:00:00.000Z')
    expect(iso('3pm on Friday')).toBe('2026-11-27T15:00:00.000Z')
    expect(iso('on Friday at 3pm')).toBe('2026-11-27T15:00:00.000Z')
    expect(iso('this friday 3pm')).toBe('2026-11-27T15:00:00.000Z')
  })

  it('reads compound durations', () => {
    expect(iso('in 1 hour and 30 minutes')).toBe('2026-11-25T11:30:00.000Z')
    expect(iso('in 2 days 3 hours')).toBe('2026-11-27T13:00:00.000Z')
    expect(iso('in one day')).toBe('2026-11-26T10:00:00.000Z')
  })

  it('reads more zones: abbreviations, offsets and IANA names', () => {
    expect(iso('tomorrow at 9am JST')).toBe('2026-11-26T00:00:00.000Z')
    expect(iso('tomorrow at 9am AEDT')).toBe('2026-11-25T22:00:00.000Z')
    expect(iso('tomorrow at 9am IST')).toBe('2026-11-26T03:30:00.000Z')
    expect(iso('tomorrow at 9am UTC+2')).toBe('2026-11-26T07:00:00.000Z')
    expect(iso('tomorrow at 9am GMT-05:30')).toBe('2026-11-26T14:30:00.000Z')
    expect(iso('tomorrow at 9am Europe/Paris')).toBe('2026-11-26T08:00:00.000Z')
  })

  it('answers null outside the grammar', () => {
    for (const phrase of [
      'soon',
      'in 5 fortnights',
      'tomorrow at 25:00',
      'next month',
      'tomorrow morning',
      'in 1 hour and',
      '9am Mars/Olympus',
      'friday friday',
    ]) {
      expect(iso(phrase)).toBeNull()
    }
    expect(iso('13pm')).toBeNull()
  })
})
