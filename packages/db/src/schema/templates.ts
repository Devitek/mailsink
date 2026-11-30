import type { Address } from '@mailsink/contracts'
import { boolean, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { createdAt } from './columns'
import { workspaces } from './workspaces'

// Brevo `templateId` support.
export const templates = pgTable(
  'templates',
  {
    id: text('id').primaryKey(), // tpl_…
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    externalId: integer('external_id').notNull(), // Brevo numeric id
    name: text('name').notNull(),
    subject: text('subject').notNull(), // may contain {{ params.x }}
    html: text('html'),
    text: text('text'),
    sender: jsonb('sender').$type<Address>(),
    // Brevo template fields (#170): a template created through `/v3/smtp/templates` starts
    // inactive, one created through the Admin API or a seed active (D285).
    isActive: boolean('is_active').notNull().default(true),
    customId: text('custom_id'), // Brevo `customTemplateId`
    replyTo: text('reply_to'),
    tag: text('tag'),
    toField: text('to_field'),
    // Brevo `attachmentUrl` (#190, D316): fetched and attached to every send of the template.
    attachmentUrl: text('attachment_url'),
    testSent: boolean('test_sent').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: createdAt('updated_at'),
  },
  (t) => [
    uniqueIndex('templates_external_uq').on(t.workspaceId, t.externalId),
    uniqueIndex('templates_custom_uq').on(t.workspaceId, t.customId),
  ],
)
