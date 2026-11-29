import { and, eq } from 'drizzle-orm'
import type { Executor } from '../client'
import { messageEvents } from '../schema/events'

/**
 * Recipients of `messageId` that already have an event of `type` (`opened`,
 * `proxy_opened`): the next one is not their first (Brevo `unique_*`, D291).
 */
export async function findEngagedRecipients(
  db: Executor,
  messageId: string,
  type: 'opened' | 'proxy_opened',
): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ email: messageEvents.recipientEmail })
    .from(messageEvents)
    .where(and(eq(messageEvents.messageId, messageId), eq(messageEvents.type, type)))
  return new Set(rows.flatMap((r) => (r.email ? [r.email] : [])))
}
