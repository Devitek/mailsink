import {
  disableWebhookEndpoint,
  type Executor,
  findEndpointFailingSince,
  type WebhookEndpoint,
} from '@mailsink/db'
import { scaleDelay } from './retry'

/**
 * Resend disables an endpoint that keeps failing (retries-and-replays); Resend runs on
 * Svix, which disables it once every attempt failed for 5 days
 * (https://docs.svix.com/retries). Scaled by the accelerated mode like the schedule (D294).
 */
export const RESEND_DISABLE_AFTER_MS = 5 * 86_400_000

/**
 * After a delivery to a Resend-format endpoint failed for good: disables the endpoint when
 * all its attempts failed for at least 5 days. Returns true when it disabled it.
 */
export async function disableFailingEndpoint(
  db: Executor,
  endpoint: Pick<WebhookEndpoint, 'id' | 'payloadFormat' | 'enabled'>,
  now: number,
  scale = 1,
): Promise<boolean> {
  if (endpoint.payloadFormat !== 'resend' || !endpoint.enabled) return false
  const since = await findEndpointFailingSince(db, endpoint.id)
  if (!since || now - since.getTime() < scaleDelay(RESEND_DISABLE_AFTER_MS, scale)) return false
  return disableWebhookEndpoint(db, endpoint.id)
}
