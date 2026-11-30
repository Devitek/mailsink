import { describe, expect, it } from 'vitest'
import { timeZoneOptions, timezoneSchema } from './timezone-form'

describe('timezoneSchema', () => {
  const schema = timezoneSchema('invalid')

  it('accepts IANA zones and UTC', () => {
    expect(schema.safeParse({ timezone: 'Europe/Paris' }).success).toBe(true)
    expect(schema.safeParse({ timezone: ' UTC ' }).success).toBe(true)
    expect(schema.safeParse({ timezone: 'America/New_York' }).success).toBe(true)
  })

  it('refuses an unknown or empty zone with the given message', () => {
    const result = schema.safeParse({ timezone: 'Mars/Olympus' })
    expect(result.error?.issues[0]?.message).toBe('invalid')
    expect(schema.safeParse({ timezone: '' }).success).toBe(false)
  })
})

describe('timeZoneOptions', () => {
  it('lists the IANA zones once, sorted, with UTC and the stored zone', () => {
    const options = timeZoneOptions('Europe/Kiev')
    expect(options).toContain('Europe/Paris')
    expect(options).toContain('UTC')
    expect(options).toContain('Europe/Kiev')
    expect(new Set(options).size).toBe(options.length)
    expect([...options].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(options)
  })
})
