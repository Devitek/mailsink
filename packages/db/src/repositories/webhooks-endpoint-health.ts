import { and, eq, gt, gte, lt, max, min, type SQL, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { webhookAttempts, webhookDeliveries } from '../schema/webhook-deliveries'
import { webhookEndpoints } from '../schema/webhooks'
import type { WebhookEndpoint } from './webhooks'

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
 * (Resend auto-disable, D294) and after `notBefore` (the last re-enable, D310). Null when
 * it never failed since.
 */
export async function findEndpointFailingSince(
  db: Executor,
  endpointId: string,
  notBefore: Date | null = null,
): Promise<Date | null> {
  const success = and(
    gte(webhookAttempts.responseStatus, 200),
    lt(webhookAttempts.responseStatus, 300),
  )
  const lastSuccess = await attemptTime(db, max, and(ofEndpoint(endpointId), success))
  const after = [lastSuccess, notBefore].reduce<Date | null>(
    (a, b) => (b && (!a || b > a) ? b : a),
    null,
  )
  return attemptTime(
    db,
    min,
    and(ofEndpoint(endpointId), after ? gt(webhookAttempts.createdAt, after) : undefined),
  )
}

/**
 * Disables a failing endpoint (any workspace) with its reason and failing period (D310);
 * undefined when it was already disabled or is gone.
 */
export async function disableWebhookEndpoint(
  db: Executor,
  endpointId: string,
  state: { at: Date; failingSince: Date },
): Promise<WebhookEndpoint | undefined> {
  const [row] = await db
    .update(webhookEndpoints)
    .set({
      enabled: false,
      disabledAt: state.at,
      disabledReason: 'failing',
      failingSince: state.failingSince,
      pausedUntil: null,
      updatedAt: sql`now()`,
    })
    .where(and(eq(webhookEndpoints.id, endpointId), eq(webhookEndpoints.enabled, true)))
    .returning()
  return row
}

/** Brevo pause of an unresponsive server (D312): no attempt to the endpoint before `until`. */
export async function pauseWebhookEndpoint(
  db: Executor,
  endpointId: string,
  until: Date,
): Promise<void> {
  await db
    .update(webhookEndpoints)
    .set({ pausedUntil: until })
    .where(eq(webhookEndpoints.id, endpointId))
}
