import * as C from '@mailsink/contracts'
import type { Transport } from '../http'
import type { BlockedDomain, BlockedDomainList, DeleteBlockedDomainsResult } from '../types'

/**
 * `/capture/blocked-domains` (D319): the workspace domains Brevo `/v3/smtp/blockedDomains`
 * manages; a recipient of a listed domain is stored `suppressed`.
 */
export function blockedDomainsApi(t: Transport) {
  const remove = (domain?: string) =>
    t.json<DeleteBlockedDomainsResult>({
      method: 'DELETE',
      path: '/capture/blocked-domains',
      auth: 'workspace',
      query: { domain },
      schema: C.DeleteBlockedDomainsResponse,
    })
  return {
    /** Every domain of the workspace, oldest first. */
    list: () =>
      t.json<BlockedDomainList>({
        method: 'GET',
        path: '/capture/blocked-domains',
        auth: 'workspace',
        schema: C.ListBlockedDomainsResponse,
      }),
    /** Blocks a domain (lowercased); one already listed stays as it was. */
    add: (domain: string) =>
      t.json<BlockedDomain>({
        method: 'POST',
        path: '/capture/blocked-domains',
        auth: 'workspace',
        body: { domain },
        schema: C.BlockedDomainView,
      }),
    /** Unblocks one domain (exact match); `{ count }`. */
    delete: (domain: string) => remove(domain),
    /** Empties the whole list of the workspace; `{ count }`. */
    clear: () => remove(),
  }
}

export type BlockedDomainsApi = ReturnType<typeof blockedDomainsApi>
