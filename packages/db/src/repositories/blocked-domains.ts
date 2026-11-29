import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Executor } from '../client'
import { newId } from '../ids'
import { blockedDomains } from '../schema/blocked-domains'

// Blocked domains of a workspace (#172, D307), read by ingestion next to the suppression list.

export type BlockedDomain = typeof blockedDomains.$inferSelect

/** Every blocked domain of the workspace, oldest first. */
export async function listBlockedDomains(
  db: Executor,
  workspaceId: string,
): Promise<BlockedDomain[]> {
  return db
    .select()
    .from(blockedDomains)
    .where(eq(blockedDomains.workspaceId, workspaceId))
    .orderBy(asc(blockedDomains.id))
}

/** Adds a lowercased domain; one already listed keeps its row. True when it was inserted. */
export async function addBlockedDomain(
  db: Executor,
  workspaceId: string,
  domain: string,
): Promise<boolean> {
  const rows = await db
    .insert(blockedDomains)
    .values({ id: newId('bdm'), workspaceId, domain })
    .onConflictDoNothing({ target: [blockedDomains.workspaceId, blockedDomains.domain] })
    .returning({ id: blockedDomains.id })
  return rows.length > 0
}

/** Removes one domain. True when it was listed. */
export async function deleteBlockedDomain(
  db: Executor,
  workspaceId: string,
  domain: string,
): Promise<boolean> {
  const rows = await db
    .delete(blockedDomains)
    .where(and(eq(blockedDomains.workspaceId, workspaceId), eq(blockedDomains.domain, domain)))
    .returning({ id: blockedDomains.id })
  return rows.length > 0
}

/** Empties the list of the workspace (Capture API, D319); the number of domains removed. */
export async function deleteAllBlockedDomains(db: Executor, workspaceId: string): Promise<number> {
  const rows = await db
    .delete(blockedDomains)
    .where(eq(blockedDomains.workspaceId, workspaceId))
    .returning({ id: blockedDomains.id })
  return rows.length
}

/** The lowercased addresses among `emails` whose domain is blocked in the workspace. */
export async function findBlockedDomainEmails(
  db: Executor,
  workspaceId: string,
  emails: readonly string[],
): Promise<Set<string>> {
  const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1).toLowerCase()
  const domains = [...new Set(emails.map(domainOf).filter(Boolean))]
  if (domains.length === 0) return new Set()
  const rows = await db
    .select({ domain: blockedDomains.domain })
    .from(blockedDomains)
    .where(
      and(eq(blockedDomains.workspaceId, workspaceId), inArray(blockedDomains.domain, domains)),
    )
  const blocked = new Set(rows.map((r) => r.domain))
  return new Set(emails.filter((e) => blocked.has(domainOf(e))))
}
