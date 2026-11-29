import type { BrevoStatisticsEvent, EventType } from '@mailsink/contracts'

// Brevo names of the stored event types (#169, D306): the event log of
// `GET /v3/smtp/statistics/events` (get-email-event-report) and the events of one copy
// (`GET /v3/smtp/emails/{uuid}`, get-transac-email-content). `accepted` is Mailsink's own
// and has no Brevo name.

export const STATISTICS_NAME: Partial<Record<EventType, BrevoStatisticsEvent>> = {
  sent: 'requests',
  delivered: 'delivered',
  deferred: 'deferred',
  soft_bounce: 'softBounces',
  hard_bounce: 'hardBounces',
  complained: 'spam',
  failed: 'error',
  invalid: 'invalid',
  suppressed: 'blocked',
  opened: 'opened',
  clicked: 'clicks',
  proxy_opened: 'loadedByProxy',
  unsubscribed: 'unsubscribed',
}

/** Stored types of the event log, every one with a Brevo name. */
export const STATISTICS_TYPES = Object.keys(STATISTICS_NAME) as EventType[]

/** Stored types an `event` filter stands for (`bounces`: hard and soft). */
export function typesOfStatisticsEvent(event: BrevoStatisticsEvent | undefined): EventType[] {
  if (event === undefined) return STATISTICS_TYPES
  if (event === 'bounces') return ['hard_bounce', 'soft_bounce']
  return STATISTICS_TYPES.filter((t) => STATISTICS_NAME[t] === event)
}

/**
 * Names of the events of one copy: Brevo's example reads `sent`, `delivered`, `opened`; the
 * others take the webhook event names (transactional-webhooks), to verify live (#107).
 */
export const CONTENT_EVENT_NAME: Partial<Record<EventType, string>> = {
  sent: 'sent',
  delivered: 'delivered',
  deferred: 'deferred',
  soft_bounce: 'soft_bounce',
  hard_bounce: 'hard_bounce',
  complained: 'spam',
  failed: 'error',
  invalid: 'invalid_email',
  suppressed: 'blocked',
  opened: 'opened',
  clicked: 'click',
  proxy_opened: 'proxy_open',
  unsubscribed: 'unsubscribed',
}
