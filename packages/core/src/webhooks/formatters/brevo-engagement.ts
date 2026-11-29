import type { BrevoWebhookPayload } from '@mailsink/contracts'
import type { WebhookContext } from './types'

// Fields Brevo adds to opens, clicks and unsubscriptions (transactional-webhooks, D292):
// https://developers.brevo.com/docs/transactional-webhooks

type BrevoEvent = BrevoWebhookPayload['event']

/** Events carrying `user_agent`, `device_used`, `sending_ip`, `contact_id`, `mirror_link`. */
export const ENGAGEMENT_EVENTS: ReadonlySet<BrevoEvent> = new Set([
  'opened',
  'unique_opened',
  'click',
  'proxy_open',
  'unique_proxy_open',
  'unsubscribed',
])

/** Mailsink sends nothing: a documentation address (RFC 5737) stands for the relay IP. */
export const BREVO_SENDING_IP = '192.0.2.1'

/** User agent of an engagement event recorded without one. */
export const BREVO_DEFAULT_USER_AGENT = 'Mozilla/5.0'

const DEFAULT_PUBLIC_URL = 'http://localhost:3000'

/** Brevo `device_used` from the user agent: TABLET, MOBILE, else DESKTOP. */
export function deviceUsed(userAgent: string): 'DESKTOP' | 'MOBILE' | 'TABLET' {
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return 'TABLET'
  if (/mobi|iphone|ipod|android|windows phone/i.test(userAgent)) return 'MOBILE'
  return 'DESKTOP'
}

/** Link to the message in the Mailsink UI (Brevo links its own log preview). */
export function mirrorLink(ctx: Pick<WebhookContext, 'environment' | 'workspace' | 'message'>) {
  const base = ctx.environment?.publicUrl ?? DEFAULT_PUBLIC_URL
  return `${base}/w/${ctx.workspace.slug}?m=${encodeURIComponent(ctx.message.id)}`
}

/** Engagement fields of `name`, or nothing for a delivery event. */
export function engagementFields(
  name: BrevoEvent,
  ctx: Pick<WebhookContext, 'environment' | 'workspace' | 'message' | 'event'>,
): Partial<BrevoWebhookPayload> {
  if (!ENGAGEMENT_EVENTS.has(name)) return {}
  const userAgent = ctx.event.detail.userAgent || BREVO_DEFAULT_USER_AGENT
  const fields: Partial<BrevoWebhookPayload> = {
    sending_ip: BREVO_SENDING_IP,
    user_agent: userAgent,
    device_used: deviceUsed(userAgent),
    contact_id: 0,
    mirror_link: mirrorLink(ctx),
  }
  // Documented on unique_proxy_open only (an empty `link` and the sender address).
  if (name === 'unique_proxy_open') {
    fields.link = ''
    fields.sender_email = ctx.message.from.email
  }
  return fields
}

/**
 * `ts_epoch`: milliseconds of the message send for every event but `click`, which carries
 * the click time (transactional-webhooks, D292).
 */
export function tsEpoch(name: BrevoEvent, ctx: Pick<WebhookContext, 'message' | 'event'>) {
  return name === 'click' ? ctx.event.occurredAt.getTime() : ctx.message.createdAt.getTime()
}
