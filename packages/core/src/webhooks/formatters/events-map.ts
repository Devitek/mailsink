import { CanonicalEvent, type EventType, type PayloadFormat } from '@mailsink/contracts'
import type { WebhookEventDetail } from './types'

// Canonical <-> dialect event names (03-contracts, « Event mapping », D22). Stored form is
// always canonical; dialect names only live at the edges (API, UI, emitted payload).

type Row = { resend: string | null; brevo: string | null; brevoSubscription: string | null }

const MAP: Record<CanonicalEvent, Row> = {
  'email.sent': { resend: 'email.sent', brevo: 'request', brevoSubscription: 'request' },
  'email.delivered': {
    resend: 'email.delivered',
    brevo: 'delivered',
    brevoSubscription: 'delivered',
  },
  'email.deferred': {
    resend: 'email.delivery_delayed',
    brevo: 'deferred',
    brevoSubscription: 'deferred',
  },
  'email.soft_bounced': {
    resend: 'email.delivery_delayed',
    brevo: 'soft_bounce',
    brevoSubscription: 'softBounce',
  },
  'email.hard_bounced': {
    resend: 'email.bounced',
    brevo: 'hard_bounce',
    brevoSubscription: 'hardBounce',
  },
  'email.complained': { resend: 'email.complained', brevo: 'spam', brevoSubscription: 'spam' },
  'email.opened': { resend: 'email.opened', brevo: 'opened', brevoSubscription: 'opened' },
  'email.clicked': { resend: 'email.clicked', brevo: 'click', brevoSubscription: 'click' },
  'email.suppressed': { resend: null, brevo: 'blocked', brevoSubscription: 'blocked' },
  // Brevo `error` has no subscription name in Brevo's webhook API: Mailsink accepts `error`
  // (D280). Resend has no invalid-address event: `email.failed` covers it (D277).
  'email.failed': { resend: 'email.failed', brevo: 'error', brevoSubscription: 'error' },
  'email.invalid': {
    resend: 'email.failed',
    brevo: 'invalid_email',
    brevoSubscription: 'invalid',
  },
  // Brevo engagement (D291). `uniqueOpened` is a documented subscription; the proxy events
  // have none in Brevo's webhook API, Mailsink accepts `proxyOpen` and `uniqueProxyOpen`.
  // Resend has no equivalent: never sent in that format.
  'email.unique_opened': {
    resend: null,
    brevo: 'unique_opened',
    brevoSubscription: 'uniqueOpened',
  },
  'email.proxy_opened': { resend: null, brevo: 'proxy_open', brevoSubscription: 'proxyOpen' },
  'email.unique_proxy_opened': {
    resend: null,
    brevo: 'unique_proxy_open',
    brevoSubscription: 'uniqueProxyOpen',
  },
  'email.unsubscribed': {
    resend: null,
    brevo: 'unsubscribed',
    brevoSubscription: 'unsubscribed',
  },
  // Resend `email.scheduled` (#163, D302); Brevo documents no scheduling webhook.
  'email.scheduled': { resend: 'email.scheduled', brevo: null, brevoSubscription: null },
}

const CANONICAL = CanonicalEvent.options

/** Brevo names accepted on top of the subscription names (alias `sent`, payload names). */
const BREVO_ALIASES: Record<string, CanonicalEvent> = {
  sent: 'email.sent',
  soft_bounce: 'email.soft_bounced',
  hard_bounce: 'email.hard_bounced',
  invalid_email: 'email.invalid',
  unique_opened: 'email.unique_opened',
  proxy_open: 'email.proxy_opened',
  unique_proxy_open: 'email.unique_proxy_opened',
}

/** Emitted name of `canonical` in `format`, or null when the format has no equivalent. */
export function toDialect(format: PayloadFormat, canonical: CanonicalEvent): string | null {
  return format === 'unified' ? canonical : MAP[canonical][format]
}

/** Name shown and accepted for a subscription (Brevo subscription names differ). */
export function subscriptionName(format: PayloadFormat, canonical: CanonicalEvent): string | null {
  return format === 'brevo' ? MAP[canonical].brevoSubscription : toDialect(format, canonical)
}

/**
 * Canonical events a subscription name stands for (many-to-one on purpose: Resend
 * `email.delivery_delayed` is deferred + soft bounced, `email.failed` is failed + invalid).
 * A dialect name of the format wins; canonical names are accepted otherwise; an unknown
 * name gives an empty list.
 */
export function toCanonical(format: PayloadFormat, name: string): CanonicalEvent[] {
  const canonical = (CANONICAL as readonly string[]).includes(name) ? [name as CanonicalEvent] : []
  if (format === 'unified') return canonical
  if (format === 'brevo' && BREVO_ALIASES[name]) return [BREVO_ALIASES[name]]
  const dialect = CANONICAL.filter((c) => subscriptionName(format, c) === name)
  return dialect.length > 0 ? dialect : canonical
}

/** Deduplicated canonical events, in the order of the contract enum. */
export function sortCanonical(events: Iterable<CanonicalEvent>): CanonicalEvent[] {
  const set = new Set(events)
  return CANONICAL.filter((c) => set.has(c))
}

/** Subscription names of the stored events in `format`, deduplicated (view `events`). */
export function dialectNames(format: PayloadFormat, events: readonly CanonicalEvent[]): string[] {
  const names = sortCanonical(events).map((c) => subscriptionName(format, c))
  return [...new Set(names.filter((n): n is string => n !== null))]
}

/** Stored events `format` cannot emit (kept, never sent, D22). */
export function unsupportedEvents(
  format: PayloadFormat,
  events: readonly CanonicalEvent[],
): CanonicalEvent[] {
  return sortCanonical(events).filter((c) => toDialect(format, c) === null)
}

const FROM_EVENT_TYPE: Partial<Record<EventType, CanonicalEvent>> = {
  sent: 'email.sent',
  delivered: 'email.delivered',
  deferred: 'email.deferred',
  soft_bounce: 'email.soft_bounced',
  hard_bounce: 'email.hard_bounced',
  complained: 'email.complained',
  failed: 'email.failed',
  invalid: 'email.invalid',
  suppressed: 'email.suppressed',
  opened: 'email.opened',
  clicked: 'email.clicked',
  proxy_opened: 'email.proxy_opened',
  unsubscribed: 'email.unsubscribed',
  scheduled: 'email.scheduled',
}

/** Extra event of a recipient's first open or proxy open (D291). */
const UNIQUE_OF: Partial<Record<EventType, CanonicalEvent>> = {
  opened: 'email.unique_opened',
  proxy_opened: 'email.unique_proxy_opened',
}

/** Canonical webhook event of a `message_events` type (`accepted` has none). */
export function canonicalOfEventType(type: EventType): CanonicalEvent | null {
  return FROM_EVENT_TYPE[type] ?? null
}

/**
 * Canonical webhook events of a stored event: its own, preceded by `email.unique_opened`
 * (or `email.unique_proxy_opened`) when it is the recipient's first open (D291).
 */
export function canonicalEventsOf(event: {
  type: EventType
  data: Pick<WebhookEventDetail, 'unique'> | null
}): CanonicalEvent[] {
  const own = canonicalOfEventType(event.type)
  if (!own) return []
  const unique = event.data?.unique ? UNIQUE_OF[event.type] : undefined
  return unique ? [unique, own] : [own]
}
