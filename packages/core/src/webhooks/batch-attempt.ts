import {
  closeBatchWindow,
  type Database,
  enqueueJobs,
  findBatchEndpoint,
  insertBatchAttempts,
  listBatchDeliveries,
  moveToBatch,
  newId,
  pauseWebhookEndpoint,
  updateBatchDeliveries,
  type WebhookDelivery,
  type WebhookEndpoint,
} from '@mailsink/db'
import type { AttemptOptions } from './attempt'
import { activePause, ENDPOINT_DISABLED_ERROR, pauseAfter } from './attempt-gate'
import { type DeliverBatchPayload, deliverBatchJob } from './batch-jobs'
import { batchBody, chunk } from './batch-window'
import { endpointSecrets } from './context'
import { formatters } from './formatters'
import { RETRY_POLICIES, scaleDelay } from './retry'
import { isSuccess, type SendResult, sendWebhook } from './send'
import { guardRequest } from './url-guard'

export interface BatchAttemptOptions extends AttemptOptions {
  /** Events per batch (default 500; tests). */
  batchSize?: number
}

export interface BatchOutcome {
  endpoint: WebhookEndpoint
  deliveries: WebhookDelivery[]
  durationMs: number
}

const done = (d: WebhookDelivery) => d.status === 'succeeded' || d.status === 'failed'

/**
 * One attempt of a Brevo batch (D327). The first closes the endpoint's window (waiting for
 * the fan-outs still joining it), splits it into batches of 500 events (one job each), and
 * every attempt POSTs the JSON array of its events once, recording one attempt per delivery.
 * Retries, the stop rule and the pause of an unresponsive server are those of a single
 * Brevo delivery (D294, D312); a disabled endpoint receives nothing (D310).
 */
export async function runBatchAttempt(
  db: Database,
  payload: DeliverBatchPayload,
  options: BatchAttemptOptions = {},
): Promise<BatchOutcome | null> {
  const found = await findBatchEndpoint(db, payload.endpointId)
  if (!found) return null
  const { endpoint } = found
  const scale = found.retryScale ?? options.retryScale
  if (payload.attemptNo === 1) await closeBatchWindow(db, endpoint.id, payload.batchId)
  let members = await listBatchDeliveries(db, payload.batchId)
  if (payload.attemptNo === 1 && members.length > 0)
    members = await split(db, payload, members, options.batchSize)
  if (members.length === 0 || members.every(done)) return null
  if (members.some((d) => d.attemptCount >= payload.attemptNo)) return null

  const now = (options.now ?? Date.now)()
  const pause = endpoint.enabled ? activePause(endpoint, now) : null
  if (pause) {
    await db.transaction(async (tx) => {
      await updateBatchDeliveries(tx, payload.batchId, { nextAttemptAt: pause })
      await enqueueJobs(tx, [deliverBatchJob(endpoint.workspaceId, payload, pause)])
    })
    return null
  }
  const body = batchBody(members.map((d) => d.body))
  const signedAt = Math.floor(now / 1000)
  const headers = endpoint.enabled
    ? formatters.brevo.sign({
        deliveryId: payload.batchId,
        body,
        endpoint: endpointSecrets(endpoint),
        timestamp: signedAt,
        canonical: members[0]?.canonicalEvent ?? 'email.sent',
      })
    : {}
  const guarded = endpoint.enabled ? await guardRequest(options.urlGuard, endpoint.url) : null
  const refused = endpoint.enabled ? (guarded?.refused ?? null) : ENDPOINT_DISABLED_ERROR
  const sent: SendResult = refused
    ? { status: null, body: null, durationMs: 0, error: refused }
    : await sendWebhook(endpoint.url, headers, body, {
        ...options,
        fetch: options.fetch ?? guarded?.fetch,
      })

  const policy = RETRY_POLICIES.brevo
  const maxAttempts = options.maxAttempts ?? policy.maxAttempts
  const ok = isSuccess(sent.status)
  const final = ok || refused !== null || payload.attemptNo >= maxAttempts || !policy.retries(sent)
  const nextAt = final ? null : new Date(now + scaleDelay(policy.delayMs(payload.attemptNo), scale))
  const pauseUntil = pauseAfter({ payloadFormat: 'brevo' }, sent, refused !== null, now, scale)
  const deliveries = await db.transaction(async (tx) => {
    await insertBatchAttempts(
      tx,
      members.map((d) => ({
        id: newId('wha'),
        deliveryId: d.id,
        attemptNo: payload.attemptNo,
        requestHeaders: headers,
        signedAt: endpoint.enabled ? signedAt : null,
        responseStatus: sent.status,
        responseBody: sent.body,
        durationMs: sent.durationMs,
        error: sent.error,
        createdAt: new Date(now),
      })),
    )
    const updated = await updateBatchDeliveries(tx, payload.batchId, {
      attemptCount: payload.attemptNo,
      lastStatusCode: sent.status,
      status: ok ? 'succeeded' : final ? 'failed' : 'retrying',
      nextAttemptAt: nextAt,
    })
    if (pauseUntil) await pauseWebhookEndpoint(tx, endpoint.id, pauseUntil)
    if (nextAt) {
      await enqueueJobs(tx, [
        deliverBatchJob(
          endpoint.workspaceId,
          { ...payload, attemptNo: payload.attemptNo + 1 },
          nextAt,
        ),
      ])
    }
    return updated
  })
  return { endpoint, deliveries, durationMs: sent.durationMs }
}

/**
 * « If more than 500 events accumulate, multiple batches are sent at the end of the
 * 5-minute window »: the first 500 stay in this batch, each next 500 get their own batch
 * and job, due now.
 */
async function split(
  db: Database,
  payload: DeliverBatchPayload,
  members: WebhookDelivery[],
  size?: number,
): Promise<WebhookDelivery[]> {
  const [first = [], ...rest] = chunk(members, size)
  if (rest.length === 0) return first
  const workspaceId = first[0]?.workspaceId ?? ''
  await db.transaction(async (tx) => {
    for (const part of rest) {
      const batchId = newId('whb')
      await moveToBatch(
        tx,
        part.map((d) => d.id),
        batchId,
      )
      await enqueueJobs(tx, [
        deliverBatchJob(workspaceId, { batchId, endpointId: payload.endpointId, attemptNo: 1 }),
      ])
    }
  })
  return first
}
