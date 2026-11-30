import { BrevoWebhookPayload, type CanonicalEvent } from '@mailsink/contracts'
import { afterEach, describe, expect, it } from 'vitest'
import { configureWebhookEnvironment } from '../environment'
import { brevoFormatter } from './brevo'
import { BREVO_SENDING_IP, deviceUsed } from './brevo-engagement'
import { resendFormatter } from './resend'
import { ctx, now } from './test-fixture'
import { unifiedFormatter } from './unified'

const sentAt = new Date(now.getTime() - 60_000)

/** A Brevo body of `canonical`, the message sent one minute before the event. */
function brevo(canonical: CanonicalEvent, userAgent?: string) {
  const base = ctx(canonical, 'Europe/Paris')
  const detail = userAgent === undefined ? base.event.detail : { userAgent }
  const body = brevoFormatter.serialize({
    ...base,
    message: { ...base.message, createdAt: sentAt },
    event: { ...base.event, detail: { ...base.event.detail, ...detail } },
  })
  return BrevoWebhookPayload.parse(JSON.parse(body))
}

describe('brevo engagement events (D291, D292)', () => {
  afterEach(() => configureWebhookEnvironment())

  it('names the new events and their subscriptions', () => {
    expect(brevoFormatter.eventName('email.unique_opened')).toBe('unique_opened')
    expect(brevoFormatter.eventName('email.proxy_opened')).toBe('proxy_open')
    expect(brevoFormatter.eventName('email.unique_proxy_opened')).toBe('unique_proxy_open')
    expect(brevoFormatter.eventName('email.unsubscribed')).toBe('unsubscribed')
  })

  it('adds the open fields, mirror_link on the public URL and contact_id 0', () => {
    configureWebhookEnvironment({ publicUrl: 'https://mail.example.com' })
    for (const canonical of [
      'email.opened',
      'email.unique_opened',
      'email.clicked',
      'email.proxy_opened',
      'email.unsubscribed',
    ] as const) {
      expect(brevo(canonical)).toMatchObject({
        sending_ip: BREVO_SENDING_IP,
        user_agent: expect.stringContaining('Mozilla/5.0'),
        device_used: 'DESKTOP',
        contact_id: 0,
        mirror_link: 'https://mail.example.com/w/team?m=msg_00000000-0000-7000-8000-000000000000',
      })
    }
    expect(brevo('email.unique_proxy_opened')).toMatchObject({
      event: 'unique_proxy_open',
      link: '',
      sender_email: 'app@example.com',
    })
  })

  it('writes tag as a JSON string where Brevo documents it (D315)', () => {
    const tagged = (canonical: CanonicalEvent) => {
      const base = ctx(canonical, 'Europe/Paris')
      const tags = [
        { name: 'kind', value: 'welcome' },
        { name: 'flow', value: 'signup' },
      ]
      const body = brevoFormatter.serialize({ ...base, message: { ...base.message, tags } })
      return BrevoWebhookPayload.parse(JSON.parse(body))
    }
    for (const canonical of ['email.unsubscribed', 'email.proxy_opened'] as const) {
      const payload = tagged(canonical)
      expect(payload.tag).toBe('["welcome", "signup"]')
      expect(payload).not.toHaveProperty('tags')
    }
    expect(tagged('email.unique_proxy_opened')).toMatchObject({
      tag: '["welcome", "signup"]',
      tags: ['welcome', 'signup'],
    })
    expect(tagged('email.opened')).toMatchObject({ tag: 'welcome', tags: ['welcome', 'signup'] })
    expect(JSON.parse(tagged('email.unsubscribed').tag ?? '')).toEqual(['welcome', 'signup'])
  })

  it('leaves delivery events without engagement fields', () => {
    const payload = brevo('email.delivered')
    for (const key of ['sending_ip', 'user_agent', 'device_used', 'contact_id', 'mirror_link']) {
      expect(payload).not.toHaveProperty(key)
    }
  })

  it('dates ts_epoch at the send, except for click (event time)', () => {
    expect(brevo('email.opened').ts_epoch).toBe(sentAt.getTime())
    expect(brevo('email.delivered').ts_epoch).toBe(sentAt.getTime())
    expect(brevo('email.clicked').ts_epoch).toBe(now.getTime())
    expect(brevo('email.opened')).toMatchObject({
      ts: Math.floor(now.getTime() / 1000),
      ts_event: Math.floor(now.getTime() / 1000),
      date: '2026-11-23 11:00:00', // Europe/Paris, CET
    })
  })

  it('reads the device from the user agent', () => {
    expect(deviceUsed('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile')).toBe(
      'MOBILE',
    )
    expect(deviceUsed('Mozilla/5.0 (Linux; Android 14) Mobile Safari')).toBe('MOBILE')
    expect(deviceUsed('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('TABLET')
    expect(deviceUsed('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('DESKTOP')
    expect(brevo('email.opened', 'Mozilla/5.0 (iPhone) Mobile').device_used).toBe('MOBILE')
  })

  it('never sends them in the Resend format; unified emits the canonical names', () => {
    for (const canonical of [
      'email.unique_opened',
      'email.proxy_opened',
      'email.unique_proxy_opened',
      'email.unsubscribed',
    ] as const) {
      expect(resendFormatter.eventName(canonical)).toBeNull()
      expect(unifiedFormatter.eventName(canonical)).toBe(canonical)
    }
  })
})
