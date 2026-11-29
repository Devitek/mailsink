import type {
  BrevoBlockedDomainsResponse,
  BrevoDeleteHardbouncesRequest,
  BrevoDeleteLogQuery,
  BrevoLogIdentifier,
} from '@mailsink/contracts'
import {
  addBlockedDomain,
  deleteBlockedDomain,
  deleteConnectionLogs,
  deleteHardBounces,
  type Executor,
  listBlockedDomains,
} from '@mailsink/db'
import { DomainError } from '../../errors'
import { zonedDayRange } from './days'

// Brevo management routes (#172, D307 to D309): blocked domains of the workspace (scoped
// like the blocked contacts, D276), hard bounce removal from the suppression list, and the
// deletion of a connection's transactional logs. Days are those of the workspace timezone.

/** `GET /v3/smtp/blockedDomains`: every blocked domain, oldest first. */
export async function listBrevoBlockedDomains(
  db: Executor,
  workspaceId: string,
): Promise<BrevoBlockedDomainsResponse> {
  return { domains: (await listBlockedDomains(db, workspaceId)).map((d) => d.domain) }
}

/** `POST /v3/smtp/blockedDomains`: a domain already listed stays listed (no error). */
export async function blockBrevoDomain(
  db: Executor,
  workspaceId: string,
  domain: string,
): Promise<void> {
  await addBlockedDomain(db, workspaceId, domain)
}

/** `DELETE /v3/smtp/blockedDomains/{domain}`: 404 when the domain is not listed. */
export async function unblockBrevoDomain(
  db: Executor,
  workspaceId: string,
  domain: string,
): Promise<void> {
  if (!(await deleteBlockedDomain(db, workspaceId, domain))) {
    throw new DomainError('not_found', `Domain ${domain} not found`)
  }
}

/** `[since, until)` of optional first and last days (open ends stay open). */
function openRange(from: string | undefined, to: string | undefined, timeZone: string) {
  return {
    since: from ? zonedDayRange(from, from, timeZone).since : undefined,
    until: to ? zonedDayRange(to, to, timeZone).until : undefined,
  }
}

/** `POST /v3/smtp/deleteHardbounces`: the number of hard bounces removed from the list. */
export async function deleteBrevoHardbounces(
  db: Executor,
  workspaceId: string,
  body: BrevoDeleteHardbouncesRequest,
  { timeZone = 'UTC' }: { timeZone?: string } = {},
): Promise<number> {
  return deleteHardBounces(db, {
    workspaceId,
    email: body.contactEmail,
    ...openRange(body.startDate, body.endDate, timeZone),
  })
}

/**
 * `DELETE /v3/smtp/log/{identifier}`: deletes the connection's messages with that message id,
 * or sent to that address, created within the optional days; 404 when none matched.
 */
export async function deleteBrevoLog(
  db: Executor,
  scope: { workspaceId: string; connectionId: string },
  identifier: BrevoLogIdentifier,
  query: BrevoDeleteLogQuery,
  { timeZone = 'UTC' }: { timeZone?: string } = {},
): Promise<number> {
  const deleted = await deleteConnectionLogs(db, {
    ...scope,
    providerMessageId: 'messageId' in identifier ? identifier.messageId : undefined,
    email: 'email' in identifier ? identifier.email : undefined,
    ...openRange(query.from_date, query.to_date, timeZone),
  })
  if (deleted === 0) throw new DomainError('not_found', 'Message ID not found')
  return deleted
}
