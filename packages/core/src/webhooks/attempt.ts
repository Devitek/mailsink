import {
  type Database,
  enqueueJobs,
  findDeliveryWithEndpoint,
  findWebhookAttempt,
  insertWebhookAttempt,
  newId,
  pauseWebhookEndpoint,
  updateWebhookDelivery,
  type WebhookAttempt,
  type WebhookDelivery,
  type WebhookEndpoint,
} from '@mailsink/db'
import type { Random } from '../simulation/rng'
import { activePause, pauseAfter, postpone, stopDisabled } from './attempt-gate'
import { disableFailingEndpoint } from './auto-disable'
import { batchBody, isBatched } from './batch-window'
import { endpointSecrets } from './context'
import { formatters } from './formatters'
import { type DeliverWebhookPayload, deliverWebhookJob } from './jobs'
import { RETRY_POLICIES, scaleDelay } from './retry'
import { type FetchLike, isSuccess, type SendResult, sendWebhook } from './send'
import { guardRequest, type UrlGuard } from './url-guard'

export interface AttemptOptions {
  fetch?: FetchLike
  now?: () => number
  /** Jitter source of the retry delay. */
  random?: Random
  timeoutMs?: number
  /** Overrides the attempts of the format's schedule (tests). */
  maxAttempts?: number
  /**
   * Accelerated mode (D294): every retry delay is multiplied by it; default 1. The
   * workspace's own scale wins when set (D313).
   */
  retryScale?: number
  /** false: a failed attempt is final (test send). */
  retry?: boolean
  /** Refuses private destinations before sending; a refusal is final (D150, D155). */
  urlGuard?: UrlGuard
}

export interface AttemptOutcome {
  delivery: WebhookDelivery
  endpoint: WebhookEndpoint
  attempt: WebhookAttempt
  /** True when this attempt made the endpoint disabled (Resend auto-disable, D310). */
  disabledEndpoint?: boolean
}

/** Id the receiver sees (svix-id, X-Mailsink-Delivery-Id): a replay keeps the original's. */
export const signingId = (d: Pick<WebhookDelivery, 'id' | 'replayOf'>) => d.replayOf ?? d.id

/**
 * One attempt (D24, step 3): signs the stored body with this attempt's timestamp (or, for
 * an `exact` replay, reuses the copied headers), POSTs it, stores the exact headers sent,
 * then marks the delivery succeeded, failed, or retrying with its next job, on the schedule
 * of its format (D294). A Resend endpoint failing for 5 days is disabled; a disabled
 * endpoint stops the delivery and a paused Brevo endpoint postpones it (D310, D312), test
 * sends (`retry: false`) aside. Returns null when the attempt was already made (job
 * replayed), postponed, or the delivery is gone.
 */
export async function runAttempt(
  db: Database,
  payload: DeliverWebhookPayload,
  options: AttemptOptions = {},
): Promise<AttemptOutcome | null> {
  const found = await findDeliveryWithEndpoint(db, payload.deliveryId)
  if (!found) return null
  const { delivery, endpoint } = found
  if (delivery.status === 'succeeded' || delivery.status === 'failed') return null
  if (delivery.attemptCount >= payload.attemptNo) return null

  const now = (options.now ?? Date.now)()
  const scale = found.retryScale ?? options.retryScale
  const gated = options.retry !== false
  if (gated && !endpoint.enabled) {
    return { ...(await stopDisabled(db, delivery, payload, now)), endpoint }
  }
  const pause = gated ? activePause(endpoint, now) : null
  if (pause) {
    await postpone(db, delivery, payload, pause)
    return null
  }
  // A batched Brevo endpoint receives arrays only (D327): a replay or a test send is one.
  const body = isBatched(endpoint) ? batchBody([delivery.body]) : delivery.body
  let headers: Record<string, string>
  let signedAt: number | null = Math.floor(now / 1000)
  let signError: string | null = null
  const copied = payload.exactAttemptId
    ? await findWebhookAttempt(db, payload.exactAttemptId)
    : undefined
  if (copied) {
    headers = copied.requestHeaders
    signedAt = copied.signedAt
  } else {
    try {
      headers = formatters[delivery.payloadFormat].sign({
        deliveryId: signingId(delivery),
        body,
        endpoint: endpointSecrets(endpoint),
        timestamp: signedAt,
        canonical: delivery.canonicalEvent,
      })
    } catch (error) {
      headers = {}
      signError = error instanceof Error ? error.message : String(error)
    }
  }
  const guarded = signError ? null : await guardRequest(options.urlGuard, endpoint.url)
  const refused = guarded?.refused ?? null
  const failure = signError ?? refused
  const sent: SendResult = failure
    ? { status: null, body: null, durationMs: 0, error: failure }
    : await sendWebhook(endpoint.url, headers, body, {
        ...options,
        fetch: options.fetch ?? guarded?.fetch,
      })

  const policy = RETRY_POLICIES[delivery.payloadFormat]
  const maxAttempts = options.retry === false ? 1 : (options.maxAttempts ?? policy.maxAttempts)
  const ok = isSuccess(sent.status)
  const final = ok || refused !== null || payload.attemptNo >= maxAttempts || !policy.retries(sent)
  const delay = policy.delayMs(payload.attemptNo, options.random)
  const nextAt = final ? null : new Date(now + scaleDelay(delay, scale))
  const pauseUntil = gated ? pauseAfter(delivery, sent, failure !== null, now, scale) : null
  return db.transaction(async (tx) => {
    const attempt = await insertWebhookAttempt(tx, {
      id: newId('wha'),
      deliveryId: delivery.id,
      attemptNo: payload.attemptNo,
      requestHeaders: headers,
      signedAt,
      responseStatus: sent.status,
      responseBody: sent.body,
      durationMs: sent.durationMs,
      error: sent.error,
      createdAt: new Date(now),
    })
    const updated = await updateWebhookDelivery(tx, delivery.id, {
      attemptCount: payload.attemptNo,
      lastStatusCode: sent.status,
      status: ok ? 'succeeded' : final ? 'failed' : 'retrying',
      nextAttemptAt: nextAt,
    })
    if (pauseUntil) await pauseWebhookEndpoint(tx, endpoint.id, pauseUntil)
    if (nextAt) {
      await enqueueJobs(tx, [
        deliverWebhookJob(delivery, {
          ...payload,
          attemptNo: payload.attemptNo + 1,
          runAt: nextAt,
        }),
      ])
    }
    const disabled =
      !ok && final && gated ? await disableFailingEndpoint(tx, endpoint, now, scale) : undefined
    return {
      delivery: updated ?? delivery,
      endpoint: disabled ?? endpoint,
      attempt,
      ...(disabled ? { disabledEndpoint: true } : {}),
    }
  })
}
