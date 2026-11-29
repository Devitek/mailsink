import type {
  BlockedDomainView,
  DeleteBlockedDomainsResponse,
  ListBlockedDomainsResponse,
} from '@mailsink/contracts'
import {
  addBlockedDomain,
  type BlockedDomain,
  deleteAllBlockedDomains,
  deleteBlockedDomain,
  type Executor,
  listBlockedDomains,
} from '@mailsink/db'

// Capture view of the workspace blocked domains (#195, D319): the list Brevo
// `/v3/smtp/blockedDomains` manages (D307), read by ingestion next to the suppression list.

const toView = (row: BlockedDomain): BlockedDomainView => ({
  domain: row.domain,
  createdAt: row.createdAt.toISOString(),
})

/** `GET /capture/blocked-domains`: every domain, oldest first. */
export async function listBlockedDomainViews(
  db: Executor,
  workspaceId: string,
): Promise<ListBlockedDomainsResponse> {
  return { data: (await listBlockedDomains(db, workspaceId)).map(toView) }
}

/** `POST /capture/blocked-domains`: a domain already listed keeps its row (`created: false`). */
export async function addBlockedDomainView(
  db: Executor,
  workspaceId: string,
  domain: string,
): Promise<{ created: boolean; view: BlockedDomainView }> {
  const created = await addBlockedDomain(db, workspaceId, domain)
  const row = (await listBlockedDomains(db, workspaceId)).find((d) => d.domain === domain)
  if (!row) throw new Error('blocked domain not stored')
  return { created, view: toView(row) }
}

/** `DELETE /capture/blocked-domains[?domain=]`: one domain, or the whole list. */
export async function resetBlockedDomains(
  db: Executor,
  workspaceId: string,
  domain?: string,
): Promise<DeleteBlockedDomainsResponse> {
  if (domain === undefined) return { count: await deleteAllBlockedDomains(db, workspaceId) }
  return { count: (await deleteBlockedDomain(db, workspaceId, domain)) ? 1 : 0 }
}
