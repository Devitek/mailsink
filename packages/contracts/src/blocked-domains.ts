import { z } from 'zod'
import { BrevoDomain } from './brevo-manage'
import { IsoDateTime } from './common'

// Capture routes of the workspace blocked domains (#195, D319): the list Brevo
// `/v3/smtp/blockedDomains` manages (D307), exposed like the suppression list so test
// suites, the SDK and the MCP server reach it with the workspace key.

/** A domain name (`example.com`), lowercased, without a trailing dot. */
export const BlockedDomainName = BrevoDomain

export const BlockedDomainView = z.object({
  domain: z.string(),
  createdAt: IsoDateTime,
})

/** `GET /capture/blocked-domains`: every domain of the workspace, oldest first. */
export const ListBlockedDomainsResponse = z.object({ data: z.array(BlockedDomainView) })

/** `POST /capture/blocked-domains`: 201 when added, 200 when already listed. */
export const AddBlockedDomainRequest = z.object({ domain: BlockedDomainName })

/** `DELETE /capture/blocked-domains[?domain=]`: one domain, or the whole list when omitted. */
export const DeleteBlockedDomainsQuery = z.object({ domain: BlockedDomainName.optional() })
export const DeleteBlockedDomainsResponse = z.object({ count: z.number().int().min(0) })

export type BlockedDomainView = z.output<typeof BlockedDomainView>
export type ListBlockedDomainsResponse = z.output<typeof ListBlockedDomainsResponse>
export type AddBlockedDomainRequest = z.output<typeof AddBlockedDomainRequest>
export type DeleteBlockedDomainsQuery = z.output<typeof DeleteBlockedDomainsQuery>
export type DeleteBlockedDomainsResponse = z.output<typeof DeleteBlockedDomainsResponse>
