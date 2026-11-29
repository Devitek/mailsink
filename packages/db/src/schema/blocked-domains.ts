import { pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { createdAt } from './columns'
import { workspaces } from './workspaces'

// Blocked domains of a workspace (#172, D307): Brevo `/v3/smtp/blockedDomains`. A recipient
// whose address ends with `@<domain>` is stored `suppressed` at ingestion, like an address of
// the suppression list.
export const blockedDomains = pgTable(
  'blocked_domains',
  {
    id: text('id').primaryKey(), // bdm_…
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    domain: text('domain').notNull(), // lowercased
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('blocked_domains_ws_domain_uq').on(t.workspaceId, t.domain)],
)
