import { and, asc, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { jobs } from '../schema/jobs'
import { messages } from '../schema/messages'
import type { DeliveryStatusValue } from './messages-read'

// Scheduled sends (#163, D301): due time and cancellation of a message, its pending
// simulation job, and the Brevo lookups by `messageId` or `batchId`.

/** Moves the due time and/or sets the final cancellation. */
export async function setMessageSchedule(
  db: Executor,
  messageId: string,
  patch: { scheduledAt?: Date; canceledAt?: Date },
): Promise<void> {
  await db.update(messages).set(patch).where(eq(messages.id, messageId))
}

/**
 * Deletes the `simulate_delivery` jobs of a message that no worker holds (a held one runs,
 * finds the message canceled or not due, and writes nothing). Number deleted.
 */
export async function deletePendingSimulationJobs(
  db: Executor,
  messageId: string,
): Promise<number> {
  const rows = await db
    .delete(jobs)
    .where(
      and(
        eq(jobs.kind, 'simulate_delivery'),
        sql`${jobs.payload}->>'messageId' = ${messageId}`,
        sql`(${jobs.lockedUntil} is null or ${jobs.lockedUntil} < now())`,
      ),
    )
    .returning({ id: jobs.id })
  return rows.length
}

export interface ScheduledMessageRow {
  id: string
  status: DeliveryStatusValue
  createdAt: Date
  scheduledAt: Date | null
  canceledAt: Date | null
}

export interface ScheduledLookup {
  workspaceId: string
  connectionId: string
  /** `<msg_…@mailsink>` of one message, or the `batchId` stored in `metadata.brevo`. */
  messageId?: string
  batchId?: string
  /** `created_at` window, `[since, until)`. */
  since?: Date
  until?: Date
  sort?: 'asc' | 'desc'
}

/**
 * The query of `listScheduledMessages`, unexecuted (the index test explains it): served by
 * the partial `messages_brevo_batch_idx` (D325).
 */
export function scheduledMessagesQuery(db: Executor, lookup: ScheduledLookup) {
  const filters: (SQL | undefined)[] = [
    eq(messages.workspaceId, lookup.workspaceId),
    eq(messages.connectionId, lookup.connectionId),
    sql`${messages.scheduledAt} is not null`,
    lookup.messageId ? eq(messages.providerMessageId, lookup.messageId) : undefined,
    lookup.batchId ? sql`${messages.metadata}->'brevo'->>'batchId' = ${lookup.batchId}` : undefined,
    lookup.since ? gte(messages.createdAt, lookup.since) : undefined,
    lookup.until ? lt(messages.createdAt, lookup.until) : undefined,
  ]
  const order = lookup.sort === 'asc' ? asc : desc
  return db
    .select({
      id: messages.id,
      status: messages.status,
      createdAt: messages.createdAt,
      scheduledAt: messages.scheduledAt,
      canceledAt: messages.canceledAt,
    })
    .from(messages)
    .where(and(...filters))
    .orderBy(order(messages.createdAt), order(messages.id))
}

/** Messages of a connection with a due time, by Brevo `messageId` or `batchId`. */
export async function listScheduledMessages(
  db: Executor,
  lookup: ScheduledLookup,
): Promise<ScheduledMessageRow[]> {
  return scheduledMessagesQuery(db, lookup)
}
