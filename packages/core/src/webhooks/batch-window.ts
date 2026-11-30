import {
  type Executor,
  joinBatchWindow,
  type NewJob,
  newId,
  type WebhookEndpoint,
} from '@mailsink/db'
import { deliverBatchJob } from './batch-jobs'
import { webhookEnvironment } from './environment'
import { scaleDelay } from './retry'

// Brevo batched webhooks (D327, https://developers.brevo.com/docs/batch-webhooks): « Events
// accumulate in 5-minute windows. After 5 minutes, one batch is sent regardless of how many
// events were processed. Each batch contains up to 500 events by default. »

export const BREVO_BATCH_WINDOW_MS = 5 * 60_000
export const BREVO_BATCH_MAX_EVENTS = 500

/** Whether events to this endpoint wait for a batch instead of going out one by one. */
export const isBatched = (endpoint: Pick<WebhookEndpoint, 'batched' | 'payloadFormat'>) =>
  endpoint.batched && endpoint.payloadFormat === 'brevo'

/** What a delivery joining a window carries, and the job of a window it opened. */
export interface JoinedWindow {
  batchId: string
  until: Date
  job: NewJob | null
}

/**
 * The window a new event of a batched endpoint joins: the open one, or a new one of 5
 * minutes (scaled by the workspace or global retry scale, D313) whose sending job is
 * returned to enqueue in the same transaction.
 */
export async function joinWindow(
  db: Executor,
  endpoint: Pick<WebhookEndpoint, 'id' | 'workspaceId'>,
  workspaceScale: number | null,
  now: number = Date.now(),
): Promise<JoinedWindow | undefined> {
  const scale = workspaceScale ?? webhookEnvironment().retryScale ?? 1
  const until = new Date(now + scaleDelay(BREVO_BATCH_WINDOW_MS, scale))
  const window = await joinBatchWindow(db, endpoint.id, {
    batchId: newId('whb', now),
    now: new Date(now),
    until,
  })
  if (!window) return undefined
  const job = window.opened
    ? deliverBatchJob(
        endpoint.workspaceId,
        { batchId: window.batchId, endpointId: endpoint.id, attemptNo: 1 },
        window.until,
      )
    : null
  return { batchId: window.batchId, until: window.until, job }
}

/** The body a batch sends: a JSON array of the stored event bodies, in their order. */
export const batchBody = (bodies: readonly string[]): string => `[${bodies.join(',')}]`

/** Splits the deliveries of a window into batches of at most 500 events. */
export function chunk<T>(items: readonly T[], size = BREVO_BATCH_MAX_EVENTS): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
