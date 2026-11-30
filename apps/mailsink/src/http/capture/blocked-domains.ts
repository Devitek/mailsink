// Blocked domains API (03-contracts, « Capture », #195, D319): workspace scope auth (D12,
// D41). The list Brevo `/v3/smtp/blockedDomains` manages (D307), reachable with the
// workspace key like the suppression list.
import { AddBlockedDomainRequest, DeleteBlockedDomainsQuery } from '@mailsink/contracts'
import { addBlockedDomainView, listBlockedDomainViews, resetBlockedDomains } from '@mailsink/core'
import { defineApi } from '../handler'

/** GET /capture/blocked-domains: every domain of the workspace, oldest first. */
export const listBlockedDomainsApi = defineApi({
  auth: 'workspace',
  handler: ({ runtime, auth }) => listBlockedDomainViews(runtime.db.db, auth.workspace.id),
})

/** POST /capture/blocked-domains: 201 when added, 200 when the domain was already listed. */
export const addBlockedDomainApi = defineApi({
  auth: 'workspace',
  body: AddBlockedDomainRequest,
  handler: async ({ runtime, auth, body }) => {
    const { created, view } = await addBlockedDomainView(
      runtime.db.db,
      auth.workspace.id,
      body.domain,
    )
    return Response.json(view, { status: created ? 201 : 200 })
  },
})

/** DELETE /capture/blocked-domains[?domain=]: one domain, or the whole list. */
export const deleteBlockedDomainsApi = defineApi({
  auth: 'workspace',
  query: DeleteBlockedDomainsQuery,
  handler: ({ runtime, auth, query }) =>
    resetBlockedDomains(runtime.db.db, auth.workspace.id, query.domain),
})
