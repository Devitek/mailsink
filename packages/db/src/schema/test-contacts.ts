import { jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { createdAt } from './columns'
import { workspaces } from './workspaces'

// Test contacts of a workspace (#171, D287): the `contact.*` attributes the Brevo template
// language reads for a recipient, and the test list of Brevo `sendTest`.
export const testContacts = pgTable(
  'test_contacts',
  {
    id: text('id').primaryKey(), // ctc_…
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: text('email').notNull(), // lowercased
    attributes: jsonb('attributes').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: createdAt('updated_at'),
  },
  (t) => [uniqueIndex('test_contacts_email_uq').on(t.workspaceId, t.email)],
)
