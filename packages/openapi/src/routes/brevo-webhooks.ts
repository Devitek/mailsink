import {
  BrevoCreatedWebhook,
  BrevoCreateWebhookRequest,
  BrevoListWebhooksQuery,
  BrevoUpdateWebhookRequest,
  BrevoWebhook,
  BrevoWebhooksResponse,
} from '@mailsink/contracts'
import { z } from 'zod'
import type { RouteSpec } from '../route'

const brevo = { tag: 'Brevo', auth: 'brevo', errorDialect: 'brevo', ingestion: true } as const

const params = z.object({
  webhookId: z.string().meta({ description: 'Numeric id of the webhook.' }),
})

const scope =
  'The webhooks of the account are the `brevo` format endpoints scoped to the calling connection, also listed by the Capture API and the web UI.'

/** Brevo webhook management (#175, D328): transactional email webhooks only. */
export const BREVO_WEBHOOK_ROUTES: RouteSpec[] = [
  {
    ...brevo,
    operationId: 'brevoListWebhooks',
    method: 'get',
    path: '/v3/webhooks',
    summary: 'Brevo: the webhooks of the connection',
    description: `${scope} \`type\` other than \`transactional\` answers an empty list; \`sort\` orders by creation (\`desc\` by default).`,
    query: BrevoListWebhooksQuery,
    success: [{ status: 200, description: 'Every webhook.', schema: BrevoWebhooksResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoCreateWebhook',
    method: 'post',
    path: '/v3/webhooks',
    summary: 'Brevo: create a webhook',
    description:
      'Transactional email webhooks only (`marketing`, `inbound` and `sms` answer 400); 40 webhooks per connection. `auth` is a bearer token, basic credentials go in the `url`; `batched` sends the events as JSON arrays every 5 minutes.',
    body: BrevoCreateWebhookRequest,
    success: [{ status: 201, description: 'Created.', schema: BrevoCreatedWebhook }],
  },
  {
    ...brevo,
    operationId: 'brevoGetWebhook',
    method: 'get',
    path: '/v3/webhooks/{webhookId}',
    summary: 'Brevo: one webhook',
    params,
    success: [{ status: 200, description: 'The webhook.', schema: BrevoWebhook }],
    errors: ['not_found'],
  },
  {
    ...brevo,
    operationId: 'brevoUpdateWebhook',
    method: 'put',
    path: '/v3/webhooks/{webhookId}',
    summary: 'Brevo: update a webhook',
    description: 'The given fields replace the stored ones.',
    params,
    body: BrevoUpdateWebhookRequest,
    success: [{ status: 204, description: 'Updated.' }],
    errors: ['not_found'],
  },
  {
    ...brevo,
    operationId: 'brevoDeleteWebhook',
    method: 'delete',
    path: '/v3/webhooks/{webhookId}',
    summary: 'Brevo: delete a webhook',
    description: 'Stops every notification: its pending deliveries go with it.',
    params,
    success: [{ status: 204, description: 'Deleted.' }],
    errors: ['not_found'],
  },
]
