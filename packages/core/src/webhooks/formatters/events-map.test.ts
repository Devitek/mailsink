import { describe, expect, it } from 'vitest'
import {
  canonicalEventsOf,
  canonicalOfEventType,
  dialectNames,
  toCanonical,
  toDialect,
  unsupportedEvents,
} from './events-map'

describe('webhook event mapping', () => {
  it('emits the dialect names of the 03-contracts table', () => {
    expect(toDialect('resend', 'email.soft_bounced')).toBe('email.delivery_delayed')
    expect(toDialect('resend', 'email.hard_bounced')).toBe('email.bounced')
    expect(toDialect('resend', 'email.suppressed')).toBeNull()
    expect(toDialect('brevo', 'email.hard_bounced')).toBe('hard_bounce')
    expect(toDialect('brevo', 'email.complained')).toBe('spam')
    expect(toDialect('brevo', 'email.failed')).toBe('error')
    expect(toDialect('brevo', 'email.invalid')).toBe('invalid_email')
    expect(toDialect('resend', 'email.failed')).toBe('email.failed')
    expect(toDialect('resend', 'email.invalid')).toBe('email.failed')
    expect(toDialect('unified', 'email.failed')).toBe('email.failed')
    expect(toDialect('unified', 'email.invalid')).toBe('email.invalid')
  })

  it('expands dialect subscription names to canonical events (many-to-one)', () => {
    expect(toCanonical('resend', 'email.delivery_delayed')).toEqual([
      'email.deferred',
      'email.soft_bounced',
    ])
    expect(toCanonical('brevo', 'hardBounce')).toEqual(['email.hard_bounced'])
    expect(toCanonical('brevo', 'hard_bounce')).toEqual(['email.hard_bounced'])
    expect(toCanonical('brevo', 'sent')).toEqual(['email.sent'])
    expect(toCanonical('brevo', 'request')).toEqual(['email.sent'])
    expect(toCanonical('brevo', 'email.failed')).toEqual(['email.failed'])
    expect(toCanonical('brevo', 'error')).toEqual(['email.failed'])
    expect(toCanonical('brevo', 'email.invalid')).toEqual(['email.invalid'])
    expect(toCanonical('brevo', 'invalid')).toEqual(['email.invalid'])
    expect(toCanonical('brevo', 'invalid_email')).toEqual(['email.invalid'])
    expect(toCanonical('resend', 'email.failed')).toEqual(['email.failed', 'email.invalid'])
    expect(toCanonical('unified', 'email.invalid')).toEqual(['email.invalid'])
    expect(toCanonical('unified', 'invalid')).toEqual([])
    expect(toCanonical('unified', 'email.bounced')).toEqual([])
    expect(toCanonical('resend', 'nope')).toEqual([])
  })

  it('reports names and unsupported events of a stored subscription', () => {
    const stored = [
      'email.invalid',
      'email.failed',
      'email.deferred',
      'email.soft_bounced',
      'email.sent',
      'email.suppressed',
    ] as const
    expect(dialectNames('resend', stored)).toEqual([
      'email.sent',
      'email.delivery_delayed',
      'email.failed',
    ])
    expect(dialectNames('brevo', stored)).toEqual([
      'request',
      'deferred',
      'softBounce',
      'blocked',
      'error',
      'invalid',
    ])
    expect(dialectNames('unified', stored)).toEqual([
      'email.sent',
      'email.deferred',
      'email.soft_bounced',
      'email.suppressed',
      'email.failed',
      'email.invalid',
    ])
    expect(unsupportedEvents('brevo', stored)).toEqual([])
    expect(unsupportedEvents('resend', stored)).toEqual(['email.suppressed'])
    expect(unsupportedEvents('unified', stored)).toEqual([])
  })

  it('maps message event types to canonical events', () => {
    expect(canonicalOfEventType('hard_bounce')).toBe('email.hard_bounced')
    expect(canonicalOfEventType('clicked')).toBe('email.clicked')
    expect(canonicalOfEventType('failed')).toBe('email.failed')
    expect(canonicalOfEventType('invalid')).toBe('email.invalid')
    expect(canonicalOfEventType('accepted')).toBeNull()
  })

  it('adds the unique event to a first open or proxy open (D291)', () => {
    expect(canonicalEventsOf({ type: 'opened', data: { unique: true } })).toEqual([
      'email.unique_opened',
      'email.opened',
    ])
    expect(canonicalEventsOf({ type: 'opened', data: null })).toEqual(['email.opened'])
    expect(canonicalEventsOf({ type: 'proxy_opened', data: { unique: true } })).toEqual([
      'email.unique_proxy_opened',
      'email.proxy_opened',
    ])
    expect(canonicalEventsOf({ type: 'unsubscribed', data: null })).toEqual(['email.unsubscribed'])
    expect(canonicalEventsOf({ type: 'clicked', data: { unique: true } })).toEqual([
      'email.clicked',
    ])
    expect(canonicalEventsOf({ type: 'accepted', data: null })).toEqual([])
  })

  it('accepts the Brevo engagement subscriptions and payload names', () => {
    expect(toCanonical('brevo', 'uniqueOpened')).toEqual(['email.unique_opened'])
    expect(toCanonical('brevo', 'unique_opened')).toEqual(['email.unique_opened'])
    expect(toCanonical('brevo', 'proxyOpen')).toEqual(['email.proxy_opened'])
    expect(toCanonical('brevo', 'proxy_open')).toEqual(['email.proxy_opened'])
    expect(toCanonical('brevo', 'uniqueProxyOpen')).toEqual(['email.unique_proxy_opened'])
    expect(toCanonical('brevo', 'unsubscribed')).toEqual(['email.unsubscribed'])
    expect(toCanonical('resend', 'email.unsubscribed')).toEqual(['email.unsubscribed'])
    expect(unsupportedEvents('resend', ['email.unique_opened', 'email.unsubscribed'])).toEqual([
      'email.unique_opened',
      'email.unsubscribed',
    ])
  })
})
