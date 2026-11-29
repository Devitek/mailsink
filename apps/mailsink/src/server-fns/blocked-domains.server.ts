import type { BrevoBlockedDomainsResponse } from '@mailsink/contracts'
import { blockBrevoDomain, listBrevoBlockedDomains, unblockBrevoDomain } from '@mailsink/core'
import type { Runtime } from '../runtime/container'
import { workspaceOfSlug } from './messages.server'

// Blocked domains of the web UI (#172, D307): the workspace list Brevo
// `/v3/smtp/blockedDomains` manages, shown next to the suppression list.

export async function readBlockedDomains(
  runtime: Runtime,
  slug: string,
): Promise<BrevoBlockedDomainsResponse> {
  const { id } = await workspaceOfSlug(runtime, slug)
  return listBrevoBlockedDomains(runtime.db.db, id)
}

/** Adds a domain (already lowercased by the contract); one already listed stays listed. */
export async function addBlockedDomain(runtime: Runtime, slug: string, domain: string) {
  const { id } = await workspaceOfSlug(runtime, slug)
  await blockBrevoDomain(runtime.db.db, id, domain)
  return listBrevoBlockedDomains(runtime.db.db, id)
}

/** Removes a domain; `not_found` when it is not listed. */
export async function removeBlockedDomain(runtime: Runtime, slug: string, domain: string) {
  const { id } = await workspaceOfSlug(runtime, slug)
  await unblockBrevoDomain(runtime.db.db, id, domain)
  return listBrevoBlockedDomains(runtime.db.db, id)
}
