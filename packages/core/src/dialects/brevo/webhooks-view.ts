import type { BrevoWebhook, CanonicalEvent } from '@mailsink/contracts'
import type { WebhookEndpoint } from '@mailsink/db'
import { dialectNames, sortCanonical } from '../../webhooks/formatters/events-map'

/**
 * Basic credentials go back into the URL, where Brevo keeps them (secured-webhooks): the
 * caller holds the account key, and Brevo answers the bearer token in clear too.
 */
function urlWithCredentials(row: WebhookEndpoint): string {
  if (row.brevoAuth !== 'basic' || !row.secret) return row.url
  const at = row.secret.indexOf(':')
  try {
    const url = new URL(row.url)
    url.username = encodeURIComponent(row.secret.slice(0, at))
    url.password = encodeURIComponent(row.secret.slice(at + 1))
    return url.href
  } catch {
    return row.url
  }
}

/** `getWebhook` of create-webhook's object: optional fields omitted when unset (D328). */
export function brevoWebhookView(row: WebhookEndpoint): BrevoWebhook {
  const view: BrevoWebhook = {
    id: row.numericId,
    url: urlWithCredentials(row),
    description: row.description ?? '',
    events: dialectNames('brevo', sortCanonical(row.events as CanonicalEvent[])),
    type: 'transactional',
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.updatedAt.toISOString(),
  }
  if (row.brevoAuth === 'bearer' && row.secret) view.auth = { type: 'bearer', token: row.secret }
  if (row.customHeaders.length > 0) view.headers = row.customHeaders
  if (row.batched) view.batched = true
  return view
}
