import { and, eq, exists, gt, gte, lt, lte, max, min, ne, type SQL, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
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

/** Since when every attempt fails, and when Svix's 5-day clock started (D326). */
export interface EndpointFailureClock {
  /** First attempt after the last 2xx and the last re-enable; null when none failed. */
  failingSince: Date | null
  /** First failure that closes a qualifying pair (see below); null: the clock has not started. */
  clockStart: Date | null
}

/**
 * The failing period of an endpoint (Resend auto-disable, D294, D310) and the start of the
 * 5-day clock, Svix's rule (https://docs.svix.com/retries, D326): « The clock only starts
 * after multiple deliveries failed within a 24 hour span, with at least 12 hours difference
 * between the first and the last failure ». The clock starts at the first failed attempt
 * preceded, within the period, by a failed attempt of another delivery between `maxSpanMs`
 * (24 h) and `minGapMs` (12 h) earlier. Both spans are scaled by the caller (D313).
 */
export async function findEndpointFailureClock(
  db: Executor,
  endpointId: string,
  notBefore: Date | null,
  spans: { minGapMs: number; maxSpanMs: number },
): Promise<EndpointFailureClock> {
  const success = and(
    gte(webhookAttempts.responseStatus, 200),
    lt(webhookAttempts.responseStatus, 300),
  )
  const lastSuccess = await attemptTime(db, max, and(ofEndpoint(endpointId), success))
  const after = [lastSuccess, notBefore].reduce<Date | null>(
    (a, b) => (b && (!a || b > a) ? b : a),
    null,
  )
  const inPeriod = after ? gt(webhookAttempts.createdAt, after) : undefined
  const failingSince = await attemptTime(db, min, and(ofEndpoint(endpointId), inPeriod))
  if (!failingSince) return { failingSince: null, clockStart: null }
  const earlier = alias(webhookAttempts, 'earlier')
  const earlierDelivery = alias(webhookDeliveries, 'earlier_delivery')
  const ms = (n: number) => sql`(${n} * interval '1 millisecond')`
  const pair = db
    .select({ one: sql`1` })
    .from(earlier)
    .innerJoin(earlierDelivery, eq(earlierDelivery.id, earlier.deliveryId))
    .where(
      and(
        eq(earlierDelivery.endpointId, endpointId),
        ne(earlier.deliveryId, webhookAttempts.deliveryId),
        after ? gt(earlier.createdAt, after) : undefined,
        lte(earlier.createdAt, sql`${webhookAttempts.createdAt} - ${ms(spans.minGapMs)}`),
        gte(earlier.createdAt, sql`${webhookAttempts.createdAt} - ${ms(spans.maxSpanMs)}`),
      ),
    )
  const clockStart = await attemptTime(db, min, and(ofEndpoint(endpointId), inPeriod, exists(pair)))
  return { failingSince, clockStart }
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
