import { and, count, eq, gte, sql } from 'drizzle-orm'
import type { Executor } from '../client'
import { messages } from '../schema/messages'

// Brevo `sendTest` daily cap (#190, D318): the messages a connection sent through
// `sendTest` (marked `metadata.brevo.test`) since a given instant.

/** Number of `sendTest` messages of the connection created at or after `since`. */
export async function countBrevoTestSends(
  db: Executor,
  connectionId: string,
  since: Date,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(messages)
    .where(
      and(
        eq(messages.connectionId, connectionId),
        gte(messages.createdAt, since),
        sql`${messages.metadata} -> 'brevo' ->> 'test' = 'true'`,
      ),
    )
  return row?.n ?? 0
}
