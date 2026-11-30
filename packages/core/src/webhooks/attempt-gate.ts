import {
  type Database,
  enqueueJobs,
  insertWebhookAttempt,
  newId,
  updateWebhookDelivery,
  type WebhookDelivery,
  type WebhookEndpoint,
} from '@mailsink/db'
import { type DeliverWebhookPayload, deliverWebhookJob } from './jobs'
import { scaleDelay } from './retry'
import type { SendResult } from './send'

// What happens before an attempt is sent (D310, D312): a disabled endpoint stops the
// delivery, a paused Brevo endpoint postpones it.

/** Error of the final attempt that stopped a delivery to a disabled endpoint. */
export const ENDPOINT_DISABLED_ERROR = 'endpoint disabled: nothing sent'

/**
 * Brevo pauses the requests to a server that does not answer for 10 minutes, then resumes
 * (https://developers.brevo.com/docs/retry-mechanism, D312).
 */
export const BREVO_PAUSE_MS = 10 * 60_000

/**
 * Resend (Svix) and Brevo stop the attempts of a disabled or deleted endpoint (« If an
 * endpoint is removed or disabled, delivery attempts to the endpoint will be disabled as
 * well »): a final failed attempt that sent nothing, so the log says why (D310).
 */
export async function stopDisabled(
  db: Database,
  delivery: WebhookDelivery,
  payload: DeliverWebhookPayload,
  now: number,
) {
  return db.transaction(async (tx) => {
    const attempt = await insertWebhookAttempt(tx, {
      id: newId('wha'),
      deliveryId: delivery.id,
      attemptNo: payload.attemptNo,
      requestHeaders: {},
      signedAt: null,
      responseStatus: null,
      responseBody: null,
      durationMs: 0,
      error: ENDPOINT_DISABLED_ERROR,
      createdAt: new Date(now),
    })
    const updated = await updateWebhookDelivery(tx, delivery.id, {
      attemptCount: payload.attemptNo,
      status: 'failed',
      nextAttemptAt: null,
    })
    return { delivery: updated ?? delivery, attempt }
  })
}

/** The pause still running for this endpoint, null when none (D312). */
export function activePause(endpoint: WebhookEndpoint, now: number): Date | null {
  const until = endpoint.pausedUntil
  return until && until.getTime() > now ? until : null
}

/** Moves the attempt to the end of the pause: no attempt counted, the same job later. */
export async function postpone(
  db: Database,
  delivery: WebhookDelivery,
  payload: DeliverWebhookPayload,
  until: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await updateWebhookDelivery(tx, delivery.id, { nextAttemptAt: until })
    await enqueueJobs(tx, [deliverWebhookJob(delivery, { ...payload, runAt: until })])
  })
}

/** End of the pause a Brevo attempt starts: the server gave no answer (no HTTP status). */
export function pauseAfter(
  delivery: Pick<WebhookDelivery, 'payloadFormat'>,
  sent: SendResult,
  refused: boolean,
  now: number,
  scale: number | undefined,
): Date | null {
  if (delivery.payloadFormat !== 'brevo' || refused || sent.status !== null) return null
  return new Date(now + scaleDelay(BREVO_PAUSE_MS, scale))
}
