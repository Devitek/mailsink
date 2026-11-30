import type { RateLimitProfile } from '@mailsink/contracts'
import { describe, expect, it } from 'vitest'
import { brevoRouteLimit } from './brevo-profile'

const general: RateLimitProfile = { tier: 'general', timeScale: 1 }
const limit = (method: string, path: string, profile = general) =>
  brevoRouteLimit(method, path, profile)

describe('brevoRouteLimit (docs/api-limits, D331)', () => {
  it('gives the send and blockedContacts row 1000 RPS', () => {
    expect(limit('POST', '/v3/smtp/email')).toEqual({
      bucket: 'brevo:send',
      settings: { limit: 1000, windowSeconds: 1 },
    })
    expect(limit('GET', '/v3/smtp/blockedContacts')?.bucket).toBe('brevo:send')
  })

  it('gives GET /v3/smtp/emails 2 RPS', () => {
    expect(limit('GET', '/v3/smtp/emails')?.settings).toEqual({ limit: 2, windowSeconds: 1 })
  })

  it('gives every other /v3/smtp route 300 RPH, one shared bucket', () => {
    for (const [method, path] of [
      ['GET', '/v3/smtp/emails/abc'],
      ['DELETE', '/v3/smtp/blockedContacts/jane%40example.com'],
      ['GET', '/v3/smtp/templates/3'],
      ['DELETE', '/v3/smtp/email/<id@example.com>'],
    ] as const) {
      expect(limit(method, path)).toEqual({
        bucket: 'brevo:smtp',
        settings: { limit: 300, windowSeconds: 3600 },
      })
    }
  })

  it('gives contacts 10 RPS and any other route (webhooks) 100 RPH', () => {
    expect(limit('GET', '/v3/contacts/jane@example.com')?.settings.limit).toBe(10)
    expect(limit('GET', '/v3/webhooks')).toEqual({
      bucket: 'brevo:other',
      settings: { limit: 100, windowSeconds: 3600 },
    })
    expect(limit('DELETE', '/v3/webhooks/12')?.bucket).toBe('brevo:other')
  })

  it('follows the tier', () => {
    const advanced = { tier: 'advanced', timeScale: 1 } as const
    const extended = { tier: 'extended', timeScale: 1 } as const
    expect(limit('POST', '/v3/smtp/email', advanced)?.settings.limit).toBe(2000)
    expect(limit('GET', '/v3/smtp/emails', extended)?.settings).toEqual({
      limit: 18_000,
      windowSeconds: 3600,
    })
    expect(limit('GET', '/v3/webhooks', extended)?.settings.limit).toBe(600)
  })

  it('divides the window by timeScale, never the count', () => {
    const fast = { tier: 'general', timeScale: 3600 } as const
    expect(limit('GET', '/v3/smtp/templates', fast)?.settings).toEqual({
      limit: 300,
      windowSeconds: 1,
    })
  })

  it('ignores a route outside /v3 (native /v1 keeps the custom limit)', () => {
    expect(limit('POST', '/v1/emails')).toBeNull()
    expect(limit('GET', '/v3')).toBeNull()
  })

  it('matches below a path prefix and ignores a trailing slash', () => {
    expect(limit('GET', '/mailsink/v3/smtp/emails/')?.bucket).toBe('brevo:list')
  })
})
