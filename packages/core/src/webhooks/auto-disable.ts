import {
  disableWebhookEndpoint,
  type Executor,
  findEndpointFailureClock,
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
 * Svix starts that clock only « after multiple deliveries failed within a 24 hour span,
 * with at least 12 hours difference between the first and the last failure » (D326).
 */
export const SVIX_CLOCK_MIN_GAP_MS = 12 * 3_600_000
export const SVIX_CLOCK_MAX_SPAN_MS = 24 * 3_600_000

/**
 * After a delivery to a Resend-format endpoint failed for good: disables the endpoint when
 * every attempt since its last success and its last re-enable failed and Svix's clock
 * started at least 5 days ago, storing the reason `failing` and the start of the failing
 * period (D310, D326). Returns the disabled endpoint, undefined when it stays enabled.
 */
export async function disableFailingEndpoint(
  db: Executor,
  endpoint: Pick<WebhookEndpoint, 'id' | 'payloadFormat' | 'enabled' | 'reenabledAt'>,
  now: number,
  scale = 1,
): Promise<WebhookEndpoint | undefined> {
  if (endpoint.payloadFormat !== 'resend' || !endpoint.enabled) return undefined
  const clock = await findEndpointFailureClock(db, endpoint.id, endpoint.reenabledAt, {
    minGapMs: scaleDelay(SVIX_CLOCK_MIN_GAP_MS, scale),
    maxSpanMs: scaleDelay(SVIX_CLOCK_MAX_SPAN_MS, scale),
  })
  const { failingSince, clockStart } = clock
  if (!failingSince || !clockStart) return undefined
  if (now - clockStart.getTime() < scaleDelay(RESEND_DISABLE_AFTER_MS, scale)) return undefined
  return disableWebhookEndpoint(db, endpoint.id, { at: new Date(now), failingSince })
}
