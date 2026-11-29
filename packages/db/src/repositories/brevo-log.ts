import { and, asc, count, eq, gte, inArray, lt, type SQL } from 'drizzle-orm'
import type { Executor } from '../client'
import { attachments } from '../schema/attachments'
import { messageEvents } from '../schema/events'
import { messageRecipients, messages } from '../schema/messages'

// One copy (message and recipient) of a connection and the deletion of its log entries
// (#169, #172): Brevo `GET /v3/smtp/emails/{uuid}` and `DELETE /v3/smtp/log/{identifier}`.

type EventType = (typeof messageEvents.$inferSelect)['type']

export interface ConnectionCopyContent {
  email: string
  subject: string
  html: string | null
  text: string | null
  templateId: number | null
  createdAt: Date
  attachmentCount: number
  /** Events of the message for this recipient, and the message level ones, oldest first. */
  events: { type: EventType; occurredAt: Date; unique: boolean }[]
}

/** The copy of recipient row `recipientId` when its message was sent by the connection. */
export async function findConnectionCopy(
  db: Executor,
  scope: { workspaceId: string; connectionId: string },
  recipientId: string,
): Promise<ConnectionCopyContent | null> {
  const [copy] = await db
    .select({
      messageId: messages.id,
      email: messageRecipients.email,
      subject: messages.subject,
      html: messages.html,
      text: messages.text,
      templateRef: messages.templateRef,
      createdAt: messages.createdAt,
    })
    .from(messageRecipients)
    .innerJoin(messages, eq(messages.id, messageRecipients.messageId))
    .where(
      and(
        eq(messageRecipients.id, recipientId),
        eq(messages.workspaceId, scope.workspaceId),
        eq(messages.connectionId, scope.connectionId),
      ),
    )
  if (!copy) return null
  const [[files], events] = await Promise.all([
    db.select({ n: count() }).from(attachments).where(eq(attachments.messageId, copy.messageId)),
    db
      .select({
        type: messageEvents.type,
        occurredAt: messageEvents.occurredAt,
        recipientEmail: messageEvents.recipientEmail,
        data: messageEvents.data,
      })
      .from(messageEvents)
      .where(eq(messageEvents.messageId, copy.messageId))
      .orderBy(asc(messageEvents.occurredAt), asc(messageEvents.id)),
  ])
  const { messageId: _, templateRef, ...rest } = copy
  return {
    ...rest,
    templateId: templateRef?.templateId ?? null,
    attachmentCount: files?.n ?? 0,
    events: events
      .filter((e) => e.recipientEmail === null || e.recipientEmail === copy.email)
      .map((e) => ({ type: e.type, occurredAt: e.occurredAt, unique: e.data?.unique === true })),
  }
}

export interface ConnectionLogFilter {
  workspaceId: string
  connectionId: string
  /** One of the two: the message id (`<…@…>`) or a recipient address (lowercased). */
  providerMessageId?: string
  email?: string
  /** Inclusive lower and exclusive upper bound on the message created_at. */
  since?: Date
  until?: Date
}

/**
 * Deletes the connection's messages matching the filter (recipients, attachments and events
 * cascade; blobs are collected by retention). Returns the number of deleted messages.
 */
export async function deleteConnectionLogs(db: Executor, f: ConnectionLogFilter): Promise<number> {
  const where: SQL[] = [
    eq(messages.workspaceId, f.workspaceId),
    eq(messages.connectionId, f.connectionId),
  ]
  if (f.since) where.push(gte(messages.createdAt, f.since))
  if (f.until) where.push(lt(messages.createdAt, f.until))
  if (f.providerMessageId !== undefined) {
    where.push(eq(messages.providerMessageId, f.providerMessageId))
  }
  if (f.email !== undefined) {
    const sentTo = db
      .select({ id: messageRecipients.messageId })
      .from(messageRecipients)
      .where(
        and(eq(messageRecipients.workspaceId, f.workspaceId), eq(messageRecipients.email, f.email)),
      )
    where.push(inArray(messages.id, sentTo))
  }
  const rows = await db
    .delete(messages)
    .where(and(...where))
    .returning({ id: messages.id })
  return rows.length
}
