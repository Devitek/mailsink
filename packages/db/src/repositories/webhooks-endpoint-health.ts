import { and, eq, gt, gte, lt, max, min, type SQL, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { webhookAttempts, webhookDeliveries } from '../schema/webhook-deliveries'
import { webhookEndpoints } from '../schema/webhooks'

const ofEndpoint = (endpointId: string) => eq(webhookDeliveries.endpointId, endpointId)

async function attemptTime(
  db: Executor,
  pick: typeof min | typeof max,
  where: SQL | undefined,
): Promise<Date | null> {
  const [row] = await db
    .select({ at: pick(webhookAttempts.createdAt) })
    .from(webhookAttempts)
    .innerJoin(webhookDeliveries, eq(webhookDeliveries.id, webhookAttempts.deliveryId))
    .where(where)
  return row?.at ? new Date(row.at) : null
}

/**
 * Since when every attempt to the endpoint fails: its first attempt after the last 2xx
 * (Resend auto-disable, D294). Null when it never failed since its last success.
 */
export async function findEndpointFailingSince(
  db: Executor,
  endpointId: string,
): Promise<Date | null> {
  const success = and(
    gte(webhookAttempts.responseStatus, 200),
    lt(webhookAttempts.responseStatus, 300),
  )
  const lastSuccess = await attemptTime(db, max, and(ofEndpoint(endpointId), success))
  return attemptTime(
    db,
    min,
    and(
      ofEndpoint(endpointId),
      lastSuccess ? gt(webhookAttempts.createdAt, lastSuccess) : undefined,
    ),
  )
}

/** Disables an endpoint (any workspace); false when it was already disabled or is gone. */
export async function disableWebhookEndpoint(db: Executor, endpointId: string): Promise<boolean> {
  const rows = await db
    .update(webhookEndpoints)
    .set({ enabled: false, updatedAt: sql`now()` })
    .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.enabled, true)))
    .returning({ id: webhookEndpoints.id })
  return rows.length > 0
}
