import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { webhookAttempts, webhookDeliveries } from '../schema/webhook-deliveries'
import { webhookEndpoints } from '../schema/webhooks'
import { workspaces } from '../schema/workspaces'
import type { WebhookEndpoint } from './webhooks'
import type { NewWebhookAttempt, NewWebhookDelivery, WebhookDelivery } from './webhooks-deliveries'

// Brevo batched webhooks (D327): the open window of an endpoint and the deliveries of a batch.

/** The window events of `endpointId` join now: the open one, or a new one (`opened`). */
export interface BatchWindow {
  batchId: string
  until: Date
  opened: boolean
}

/**
 * Joins the open window of the endpoint, or opens `candidate` until `until` when there is
 * none or it is over. One statement: the row lock orders concurrent fan-outs, so two of
 * them never open two windows.
 */
export async function joinBatchWindow(
  db: Executor,
  endpointId: string,
  candidate: { batchId: string; now: Date; until: Date },
): Promise<BatchWindow | undefined> {
  const open = sql`${webhookEndpoints.openBatchUntil} > ${candidate.now.toISOString()}::timestamptz`
  const [row] = await db
    .update(webhookEndpoints)
    .set({
      openBatchId: sql`case when ${open} then ${webhookEndpoints.openBatchId} else ${candidate.batchId} end`,
      openBatchUntil: sql`case when ${open} then ${webhookEndpoints.openBatchUntil} else ${candidate.until.toISOString()}::timestamptz end`,
    })
    .where(eq(webhookEndpoints.id, endpointId))
    .returning({ batchId: webhookEndpoints.openBatchId, until: webhookEndpoints.openBatchUntil })
  if (!row?.batchId || !row.until) return undefined
  return {
    batchId: row.batchId,
    until: new Date(row.until),
    opened: row.batchId === candidate.batchId,
  }
}

/** Deliveries of a batch in the order their events happened. */
export async function listBatchDeliveries(
  db: Executor,
  batchId: string,
): Promise<WebhookDelivery[]> {
  return db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.batchId, batchId))
    .orderBy(asc(webhookDeliveries.createdAt), asc(webhookDeliveries.id))
}

/** The endpoint of a batch and the retry scale of its workspace (D313). */
export async function findBatchEndpoint(
  db: Executor,
  endpointId: string,
): Promise<{ endpoint: WebhookEndpoint; retryScale: number | null } | undefined> {
  const [row] = await db
    .select({ endpoint: webhookEndpoints, retryScale: workspaces.webhookRetryScale })
    .from(webhookEndpoints)
    .innerJoin(workspaces, eq(workspaces.id, webhookEndpoints.workspaceId))
    .where(eq(webhookEndpoints.id, endpointId))
  return row
}

/** Moves deliveries to another batch (a window above 500 events is split). */
export async function moveToBatch(db: Executor, ids: string[], batchId: string): Promise<void> {
  if (ids.length === 0) return
  await db.update(webhookDeliveries).set({ batchId }).where(inArray(webhookDeliveries.id, ids))
}

/** Same state for every delivery of a batch (one request answers for all of them). */
export async function updateBatchDeliveries(
  db: Executor,
  batchId: string,
  set: Partial<Omit<NewWebhookDelivery, 'id'>>,
): Promise<WebhookDelivery[]> {
  return db
    .update(webhookDeliveries)
    .set(set)
    .where(eq(webhookDeliveries.batchId, batchId))
    .returning()
}

/** One attempt row per delivery of the batch, sharing the request and its answer. */
export async function insertBatchAttempts(db: Executor, rows: NewWebhookAttempt[]): Promise<void> {
  if (rows.length > 0) await db.insert(webhookAttempts).values(rows)
}

/** Closes the window of the endpoint if it is still `batchId` (it is being sent). */
export async function closeBatchWindow(
  db: Executor,
  endpointId: string,
  batchId: string,
): Promise<void> {
  await db
    .update(webhookEndpoints)
    .set({ openBatchId: null, openBatchUntil: null })
    .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.openBatchId, batchId)))
}
