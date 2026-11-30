import { describe, expect, it } from 'vitest'
import { type RequestLimitInput, requestRateLimit } from './request-limit'

const profile = { tier: 'general', timeScale: 1 } as const
const base: RequestLimitInput = {
  connection: { id: 'con_1', kind: 'brevo', rateLimitProfile: profile },
  rateLimit: { limit: 5, windowSeconds: 1 },
  rateLimitFrom: 'connection',
  method: 'GET',
  pathname: '/v3/smtp/emails',
}

describe('requestRateLimit (D331)', () => {
  it('applies the Brevo row of the route, one bucket per connection and row', () => {
    expect(requestRateLimit(base)).toEqual({
      key: 'con_1:brevo:list',
      settings: { limit: 2, windowSeconds: 1 },
    })
  })

  it('lets an override limit win over the profile', () => {
    for (const rateLimitFrom of ['connection_override', 'workspace_override'] as const) {
      expect(requestRateLimit({ ...base, rateLimitFrom })).toEqual({
        key: 'con_1',
        settings: { limit: 5, windowSeconds: 1 },
      })
    }
  })

  it('keeps the custom limit (or none) without a profile', () => {
    const connection = { ...base.connection, rateLimitProfile: null }
    expect(requestRateLimit({ ...base, connection }).key).toBe('con_1')
    expect(
      requestRateLimit({ ...base, connection, rateLimit: null, rateLimitFrom: 'default' }),
    ).toEqual({ key: 'con_1', settings: null })
  })

  it('keeps the custom limit on a route or kind the profile does not cover', () => {
    expect(requestRateLimit({ ...base, pathname: '/v1/emails' }).key).toBe('con_1')
    const resend = { ...base.connection, kind: 'resend' as const }
    expect(requestRateLimit({ ...base, connection: resend, pathname: '/emails' }).key).toBe('con_1')
  })
})
