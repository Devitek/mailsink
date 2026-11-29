import { and, asc, desc, eq, gte, inArray, isNotNull, lt, or, type SQL, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { messageEvents } from '../schema/events'
import { messages } from '../schema/messages'

// Events of the messages sent by one connection (#169): the Brevo event log
// (`GET /v3/smtp/statistics/events`) and its daily and period reports.

type EventType = (typeof messageEvents.$inferSelect)['type']

export interface ConnectionEventScope {
  workspaceId: string
  connectionId: string
  /** Inclusive lower and exclusive upper bound on occurred_at. */
  since: Date
  until: Date
  /** Only these stored types (recipient events only: `accepted` never matches). */
  types: readonly EventType[]
  /** Tag values: a message carrying any of them. */
  tags?: readonly string[]
}

export interface ConnectionEventFilter extends ConnectionEventScope {
  email?: string
  providerMessageId?: string
  templateId?: number
  sort: 'asc' | 'desc'
  limit: number
  offset: number
}

export interface ConnectionEventRow {
  id: string
  type: EventType
  email: string
  data: (typeof messageEvents.$inferSelect)['data']
  occurredAt: Date
  providerMessageId: string
  subject: string
  from: { email: string; name?: string | null }
  tags: { name: string; value: string }[]
  templateId: number | null
}

function scopeFilters(f: ConnectionEventScope): SQL[] {
  const where: SQL[] = [
    eq(messageEvents.workspaceId, f.workspaceId),
    eq(messages.connectionId, f.connectionId),
    gte(messageEvents.occurredAt, f.since),
    lt(messageEvents.occurredAt, f.until),
    isNotNull(messageEvents.recipientEmail),
    inArray(messageEvents.type, [...f.types]),
  ]
  if (f.tags?.length) {
    const any = or(
      ...f.tags.map((t) => sql`${messages.tags} @> ${JSON.stringify([{ value: t }])}::jsonb`),
    )
    if (any) where.push(any)
  }
  return where
}

/** One page of the recipient events of the connection's messages. */
export async function listConnectionEvents(
  db: Executor,
  f: ConnectionEventFilter,
): Promise<ConnectionEventRow[]> {
  const where = scopeFilters(f)
  if (f.email !== undefined) where.push(eq(messageEvents.recipientEmail, f.email))
  if (f.providerMessageId !== undefined) {
    where.push(eq(messages.providerMessageId, f.providerMessageId))
  }
  if (f.templateId !== undefined) {
    where.push(sql`(${messages.templateRef} ->> 'templateId')::bigint = ${f.templateId}`)
  }
  const order = f.sort === 'asc' ? asc : desc
  const rows = await db
    .select({
      id: messageEvents.id,
      type: messageEvents.type,
      email: sql<string>`${messageEvents.recipientEmail}`,
      data: messageEvents.data,
      occurredAt: messageEvents.occurredAt,
      providerMessageId: messages.providerMessageId,
      subject: messages.subject,
      from: messages.from,
      tags: messages.tags,
      templateRef: messages.templateRef,
    })
    .from(messageEvents)
    .innerJoin(messages, eq(messages.id, messageEvents.messageId))
    .where(and(...where))
    .orderBy(order(messageEvents.occurredAt), order(messageEvents.id))
    .limit(f.limit)
    .offset(f.offset)
  return rows.map(({ templateRef, ...row }) => ({
    ...row,
    templateId: templateRef?.templateId ?? null,
  }))
}

export interface ConnectionEventFact {
  type: EventType
  messageId: string
  email: string
  occurredAt: Date
}

/** The facts the Brevo reports count: type, copy (message and recipient) and time. */
export async function listConnectionEventFacts(
  db: Executor,
  scope: ConnectionEventScope,
): Promise<ConnectionEventFact[]> {
  return db
    .select({
      type: messageEvents.type,
      messageId: messageEvents.messageId,
      email: sql<string>`${messageEvents.recipientEmail}`,
      occurredAt: messageEvents.occurredAt,
    })
    .from(messageEvents)
    .innerJoin(messages, eq(messages.id, messageEvents.messageId))
    .where(and(...scopeFilters(scope)))
}
