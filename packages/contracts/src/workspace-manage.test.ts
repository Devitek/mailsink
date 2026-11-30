import { describe, expect, it } from 'vitest'
import { issueCode } from './common'
import { UpdateConnectionRequest, UpdateWorkspaceRequest } from './workspace-manage'

describe('UpdateWorkspaceRequest', () => {
  it('parses durations and keeps null to clear the rate limit', () => {
    expect(UpdateWorkspaceRequest.parse({ retention: '24h', rateLimit: null })).toEqual({
      retention: 86_400,
      rateLimit: null,
    })
    expect(UpdateWorkspaceRequest.parse({ rateLimit: { limit: 5 } })).toEqual({
      rateLimit: { limit: 5, windowSeconds: 1 },
    })
  })

  it('takes the message quota (null = unbounded) and complete default simulation settings', () => {
    expect(UpdateWorkspaceRequest.parse({ maxMessages: null })).toEqual({ maxMessages: null })
    expect(UpdateWorkspaceRequest.safeParse({ maxMessages: 0 }).success).toBe(false)
    const parsed = UpdateWorkspaceRequest.parse({ simulation: { rates: { hard_bounce: 5 } } })
    expect(parsed.simulation).toEqual({
      rates: { hard_bounce: 5 },
      rules: [],
      latency: { minMs: 0, maxMs: 0 },
      openRate: 0,
      clickRate: 0,
    })
  })

  it('takes an IANA time zone and refuses an unknown one (D290)', () => {
    expect(UpdateWorkspaceRequest.parse({ timezone: ' Europe/Paris ' })).toEqual({
      timezone: 'Europe/Paris',
    })
    expect(UpdateWorkspaceRequest.parse({ timezone: 'UTC' })).toEqual({ timezone: 'UTC' })
    const bad = UpdateWorkspaceRequest.safeParse({ timezone: 'Mars/Olympus' })
    expect(issueCode(bad.error?.issues[0])).toBe('invalid_timezone')
  })

  it('refuses an empty patch and a blank name', () => {
    const empty = UpdateWorkspaceRequest.safeParse({})
    expect(issueCode(empty.error?.issues[0])).toBe('empty_patch')
    expect(UpdateWorkspaceRequest.safeParse({ name: '  ' }).success).toBe(false)
  })
})

describe('UpdateConnectionRequest', () => {
  it('renames or toggles, never nothing', () => {
    expect(UpdateConnectionRequest.parse({ enabled: false })).toEqual({ enabled: false })
    expect(UpdateConnectionRequest.parse({ name: ' Resend ' })).toEqual({ name: 'Resend' })
    expect(UpdateConnectionRequest.safeParse({}).success).toBe(false)
  })

  it('sets or removes the rate limit profile, with its defaults (D331)', () => {
    expect(UpdateConnectionRequest.parse({ rateLimitProfile: {} })).toEqual({
      rateLimitProfile: { tier: 'general', timeScale: 1 },
    })
    expect(UpdateConnectionRequest.parse({ rateLimitProfile: null })).toEqual({
      rateLimitProfile: null,
    })
    const scale = (timeScale: number) =>
      UpdateConnectionRequest.safeParse({ rateLimitProfile: { timeScale } }).success
    expect([scale(0), scale(3600), scale(3601), scale(1.5)]).toEqual([false, true, false, false])
    expect(UpdateConnectionRequest.safeParse({ rateLimitProfile: { tier: 'pro' } }).success).toBe(
      false,
    )
  })
})
