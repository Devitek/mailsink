import { and, asc, count, desc, eq } from 'drizzle-orm'
import type { Executor } from '../client'
import { webhookEndpoints } from '../schema/webhooks'
import type { WebhookEndpoint } from './webhooks'

// The webhooks a Brevo account sees through `/v3/webhooks` (D328): the brevo-format
// endpoints scoped to its connection.

const ofAccount = (workspaceId: string, connectionId: string) =>
  and(
    eq(webhookEndpoints.workspaceId, workspaceId),
    eq(webhookEndpoints.connectionId, connectionId),
    eq(webhookEndpoints.payloadFormat, 'brevo'),
  )

export async function listBrevoAccountEndpoints(
  db: Executor,
  account: { workspaceId: string; connectionId: string },
  sort: 'asc' | 'desc',
): Promise<WebhookEndpoint[]> {
  const order = sort === 'asc' ? asc : desc
  return db
    .select()
    .from(webhookEndpoints)
    .where(ofAccount(account.workspaceId, account.connectionId))
    .orderBy(order(webhookEndpoints.createdAt), order(webhookEndpoints.numericId))
}

export async function findBrevoAccountEndpoint(
  db: Executor,
  account: { workspaceId: string; connectionId: string },
  numericId: number,
): Promise<WebhookEndpoint | undefined> {
  const [row] = await db
    .select()
    .from(webhookEndpoints)
    .where(
      and(
        ofAccount(account.workspaceId, account.connectionId),
        eq(webhookEndpoints.numericId, numericId),
      ),
    )
  return row
}

export async function countBrevoAccountEndpoints(
  db: Executor,
  account: { workspaceId: string; connectionId: string },
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(webhookEndpoints)
    .where(ofAccount(account.workspaceId, account.connectionId))
  return row?.n ?? 0
}
