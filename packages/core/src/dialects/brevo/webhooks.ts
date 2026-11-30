import type {
  BrevoAuth,
  BrevoCreateWebhookRequest,
  BrevoListWebhooksQuery,
  BrevoUpdateWebhookRequest,
  BrevoWebhook,
  BrevoWebhookAuth,
  BrevoWebhooksResponse,
} from '@mailsink/contracts'
import {
  countBrevoAccountEndpoints,
  type Executor,
  findBrevoAccountEndpoint,
  listBrevoAccountEndpoints,
  type WebhookEndpoint,
} from '@mailsink/db'
import { DomainError } from '../../errors'
import { createWebhookEndpoint, patchWebhookEndpoint, removeWebhookEndpoint } from '../../webhooks'
import type { EndpointWriteOptions } from '../../webhooks/endpoints'
import { brevoWebhookView } from './webhooks-view'

// Brevo `/v3/webhooks` (#175, D328) on Mailsink's webhook endpoints: a Brevo account (a
// `brevo` connection, D275) sees the brevo-format endpoints scoped to it, by their numeric
// id; the UI and the Capture API see the same rows.

export interface BrevoAccount {
  workspaceId: string
  connectionId: string
}

/** « The number of webhooks (marketing + transactional) is limited to 40 » (how-to-use-webhooks). */
export const BREVO_MAX_WEBHOOKS = 40

const notFound = () => new DomainError('not_found', 'Webhook not found')

function brevoError(code: string, message: string, path: string): DomainError {
  return new DomainError('validation_error', message, {
    status: 400,
    details: { in: 'body', issues: [{ path: [path], code: 'custom', message, params: { code } }] },
  })
}

/** `auth` to Mailsink's `brevoAuth`: `bearer` with a token, nothing for an empty object. */
export function toBrevoAuth(auth: BrevoWebhookAuth | undefined): BrevoAuth | undefined {
  if (!auth) return undefined
  const type = auth.type?.trim().toLowerCase()
  if (!type && !auth.token) return { type: 'none' }
  if (type === 'bearer' && auth.token) return { type: 'bearer', token: auth.token }
  throw brevoError(
    'invalid_webhook_auth',
    'auth must be { "type": "bearer", "token": "…" } (basic auth goes in the url)',
    'auth',
  )
}

export async function listBrevoWebhooks(
  db: Executor,
  account: BrevoAccount,
  query: BrevoListWebhooksQuery,
): Promise<BrevoWebhooksResponse> {
  // Mailsink stores transactional webhooks only (D328).
  if (query.type !== 'transactional') return { webhooks: [] }
  const rows = await listBrevoAccountEndpoints(db, account, query.sort)
  return { webhooks: rows.map(brevoWebhookView) }
}

async function findOwn(db: Executor, account: BrevoAccount, id: number) {
  const row = await findBrevoAccountEndpoint(db, account, id)
  if (!row) throw notFound()
  return row
}

export async function getBrevoWebhook(
  db: Executor,
  account: BrevoAccount,
  id: number,
): Promise<BrevoWebhook> {
  return brevoWebhookView(await findOwn(db, account, id))
}

export async function createBrevoWebhook(
  db: Executor,
  account: BrevoAccount,
  body: BrevoCreateWebhookRequest,
  options: EndpointWriteOptions = {},
): Promise<{ id: number }> {
  if ((await countBrevoAccountEndpoints(db, account)) >= BREVO_MAX_WEBHOOKS) {
    throw brevoError(
      'too_many_webhooks',
      `The number of webhooks is limited to ${BREVO_MAX_WEBHOOKS}: delete one first`,
      'url',
    )
  }
  const created = await createWebhookEndpoint(
    db,
    account.workspaceId,
    {
      connectionId: account.connectionId,
      url: body.url,
      payloadFormat: 'brevo',
      events: body.events ?? [],
      description: body.description,
      brevoAuth: toBrevoAuth(body.auth),
      customHeaders: body.headers,
      batched: body.batched,
    },
    options,
  )
  return { id: created.numericId }
}

/** `PUT`: the given fields replace the stored ones; a new `url` without credentials or
 * `auth` drops basic credentials written in the previous URL, as Brevo stores the URL. */
export async function updateBrevoWebhook(
  db: Executor,
  account: BrevoAccount,
  id: number,
  body: BrevoUpdateWebhookRequest,
  options: EndpointWriteOptions = {},
): Promise<void> {
  const row = await findOwn(db, account, id)
  let brevoAuth = toBrevoAuth(body.auth)
  if (brevoAuth === undefined && body.url !== undefined && row.brevoAuth === 'basic') {
    brevoAuth = { type: 'none' }
  }
  await patchWebhookEndpoint(
    db,
    account.workspaceId,
    row.id,
    {
      url: body.url,
      events: body.events,
      description: body.description,
      brevoAuth,
      customHeaders: body.headers,
      batched: body.batched,
    },
    options,
  )
}

export async function deleteBrevoWebhook(
  db: Executor,
  account: BrevoAccount,
  id: number,
): Promise<void> {
  const row: WebhookEndpoint = await findOwn(db, account, id)
  await removeWebhookEndpoint(db, account.workspaceId, row.id)
}
