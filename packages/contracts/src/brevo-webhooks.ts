import { z } from 'zod'
import { issue } from './common'
import { CustomHeader } from './webhook'

// Brevo webhook management API of a `brevo` connection (#175, D328), checked against
// developers.brevo.com on 30/11/2026 (get-webhooks, get-webhook, create-webhook,
// update-webhook, delete-webhook, how-to-use-webhooks, secured-webhooks, batch-webhooks)
// and `@getbrevo/brevo` 6.2 (`webhooks` client). Mailsink emulates transactional email
// webhooks only: `marketing` and `inbound` types and the `sms` channel are refused.

export const BrevoWebhookType = z.enum(['transactional', 'marketing', 'inbound'])

/** Transactional subscription names, plus the Mailsink extensions of D280 and D293. */
export const BrevoWebhookEvent = z.enum([
  'sent',
  'request',
  'delivered',
  'hardBounce',
  'softBounce',
  'blocked',
  'spam',
  'invalid',
  'deferred',
  'click',
  'opened',
  'uniqueOpened',
  'unsubscribed',
  'error',
  'proxyOpen',
  'uniqueProxyOpen',
])

/** `auth`: Brevo documents `{ type: 'bearer', token }`; basic auth goes in the URL. */
export const BrevoWebhookAuth = z.object({
  type: z.string().max(50).optional(),
  token: z.string().max(500).optional(),
})

const Url = z.url({ protocol: /^https?$/ }).max(2000)
const Events = z.array(BrevoWebhookEvent).min(1).max(50)
const Headers = z.array(CustomHeader).max(10)

const transactionalOnly = issue(
  'unsupported_webhook_type',
  'Mailsink only emulates transactional webhooks',
  ['type'],
)
const emailOnly = issue('unsupported_webhook_channel', 'Mailsink only emulates the email channel', [
  'channel',
])

export const BrevoCreateWebhookRequest = z
  .object({
    url: Url,
    description: z.string().max(200).optional(),
    events: Events.optional(),
    type: BrevoWebhookType.default('transactional'),
    channel: z.enum(['email', 'sms']).default('email'),
    auth: BrevoWebhookAuth.optional(),
    headers: Headers.optional(),
    batched: z.boolean().optional(),
    domain: z.string().max(253).optional(), // inbound only, refused with that type
  })
  .refine((b) => b.type === 'transactional', transactionalOnly)
  .refine((b) => b.channel === 'email', emailOnly)
  .refine(
    (b) => b.events !== undefined,
    issue('events_required', 'events is required for transactional webhooks', ['events']),
  )

export const BrevoUpdateWebhookRequest = z.object({
  url: Url.optional(),
  description: z.string().max(200).optional(),
  events: Events.optional(),
  auth: BrevoWebhookAuth.optional(),
  headers: Headers.optional(),
  batched: z.boolean().optional(),
  domain: z.string().max(253).optional(), // inbound only: ignored
})

export const BrevoWebhookParams = z.object({
  webhookId: z
    .string()
    .regex(/^\d{1,15}$/, 'webhookId must be a positive integer')
    .transform(Number),
})

export const BrevoListWebhooksQuery = z.object({
  type: BrevoWebhookType.default('transactional'),
  sort: z.enum(['asc', 'desc']).default('desc'),
})

/** `getWebhook`: dates in UTC with milliseconds; optional fields omitted when unset. */
export const BrevoWebhook = z.object({
  id: z.number().int(),
  url: z.string(),
  description: z.string(),
  events: z.array(z.string()),
  type: BrevoWebhookType,
  createdAt: z.string(),
  modifiedAt: z.string(),
  auth: z.object({ type: z.string(), token: z.string() }).optional(),
  headers: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
  batched: z.boolean().optional(),
})

export const BrevoWebhooksResponse = z.object({ webhooks: z.array(BrevoWebhook) })
export const BrevoCreatedWebhook = z.object({ id: z.number().int() })

export type BrevoWebhookAuth = z.output<typeof BrevoWebhookAuth>
export type BrevoCreateWebhookRequest = z.output<typeof BrevoCreateWebhookRequest>
export type BrevoUpdateWebhookRequest = z.output<typeof BrevoUpdateWebhookRequest>
export type BrevoListWebhooksQuery = z.output<typeof BrevoListWebhooksQuery>
export type BrevoWebhook = z.output<typeof BrevoWebhook>
export type BrevoWebhooksResponse = z.output<typeof BrevoWebhooksResponse>
