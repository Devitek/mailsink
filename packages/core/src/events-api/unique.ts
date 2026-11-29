import { type Executor, findEngagedRecipients, type MessageEventRow } from '@mailsink/db'

const OPEN_TYPES = ['opened', 'proxy_opened'] as const

/**
 * Flags `data.unique` on each recipient's first `opened` and first `proxy_opened` of the
 * message (Brevo `unique_opened`, `unique_proxy_open`, D291): no earlier event of that type
 * is stored and none comes before it in `rows`. Call it before inserting `rows`, inside the
 * transaction that locks the message. Returns new rows; the others are left as they are.
 */
export async function markUniqueOpens(
  db: Executor,
  messageId: string,
  rows: readonly MessageEventRow[],
): Promise<MessageEventRow[]> {
  const seen = new Map<string, Set<string>>()
  for (const type of OPEN_TYPES) {
    if (rows.some((r) => r.type === type)) {
      seen.set(type, await findEngagedRecipients(db, messageId, type))
    }
  }
  return rows.map((row) => {
    const already = seen.get(row.type)
    if (!already || !row.recipientEmail || already.has(row.recipientEmail)) return row
    already.add(row.recipientEmail)
    return { ...row, data: { ...row.data, unique: true } }
  })
}
