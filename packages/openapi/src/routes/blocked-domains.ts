import {
  AddBlockedDomainRequest,
  BlockedDomainView,
  DeleteBlockedDomainsQuery,
  DeleteBlockedDomainsResponse,
  ListBlockedDomainsResponse,
} from '@mailsink/contracts'
import type { RouteSpec } from '../route'

// Workspace blocked domains (#195, D319): the list of Brevo `/v3/smtp/blockedDomains` (D307)
// on the Capture API, next to the suppression list.

const settings = { tag: 'Capture: settings', auth: 'workspace' } as const

export const BLOCKED_DOMAIN_ROUTES: RouteSpec[] = [
  {
    ...settings,
    operationId: 'listBlockedDomains',
    method: 'get',
    path: '/capture/blocked-domains',
    summary: 'Blocked domains',
    description:
      'Every domain of the workspace, oldest first. A recipient of a listed domain is stored `suppressed` on every ingestion channel.',
    success: [{ status: 200, description: 'The list.', schema: ListBlockedDomainsResponse }],
  },
  {
    ...settings,
    operationId: 'addBlockedDomain',
    method: 'post',
    path: '/capture/blocked-domains',
    summary: 'Block a domain',
    description: 'The domain is lowercased, without a trailing dot; subdomains are not included.',
    body: AddBlockedDomainRequest,
    success: [
      { status: 201, description: 'Added.', schema: BlockedDomainView },
      { status: 200, description: 'Already listed.', schema: BlockedDomainView },
    ],
  },
  {
    ...settings,
    operationId: 'deleteBlockedDomains',
    method: 'delete',
    path: '/capture/blocked-domains',
    summary: 'Unblock one domain, or the whole list',
    query: DeleteBlockedDomainsQuery,
    success: [{ status: 200, description: 'Removed.', schema: DeleteBlockedDomainsResponse }],
  },
]
