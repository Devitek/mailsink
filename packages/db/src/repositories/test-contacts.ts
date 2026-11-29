import { and, asc, eq, gt, inArray } from 'drizzle-orm'
import type { Executor } from '../client'
import { testContacts } from '../schema/test-contacts'

// Test contacts of a workspace (#171): one row per lowercased email.

export type TestContact = typeof testContacts.$inferSelect
export type NewTestContact = typeof testContacts.$inferInsert

/** Inserts contacts; a taken `(workspace_id, email)` fails with `test_contacts_email_uq`. */
export async function insertTestContacts(
  db: Executor,
  rows: NewTestContact[],
): Promise<TestContact[]> {
  if (rows.length === 0) return []
  return db.insert(testContacts).values(rows).returning()
}

export async function findTestContact(
  db: Executor,
  workspaceId: string,
  email: string,
): Promise<TestContact | undefined> {
  const [row] = await db
    .select()
    .from(testContacts)
    .where(and(eq(testContacts.workspaceId, workspaceId), eq(testContacts.email, email)))
  return row
}

/** The contacts of the given (lowercased) emails, for template rendering. */
export async function findTestContacts(
  db: Executor,
  workspaceId: string,
  emails: readonly string[],
): Promise<TestContact[]> {
  if (emails.length === 0) return []
  return db
    .select()
    .from(testContacts)
    .where(and(eq(testContacts.workspaceId, workspaceId), inArray(testContacts.email, [...emails])))
}

/** Ascending email, after the cursor (exclusive). */
export async function listTestContacts(
  db: Executor,
  workspaceId: string,
  options: { after?: string; limit: number },
): Promise<TestContact[]> {
  return db
    .select()
    .from(testContacts)
    .where(
      and(
        eq(testContacts.workspaceId, workspaceId),
        options.after === undefined ? undefined : gt(testContacts.email, options.after),
      ),
    )
    .orderBy(asc(testContacts.email))
    .limit(options.limit)
}

export async function updateTestContact(
  db: Executor,
  workspaceId: string,
  email: string,
  attributes: Record<string, unknown>,
  now: Date = new Date(),
): Promise<TestContact | undefined> {
  const [row] = await db
    .update(testContacts)
    .set({ attributes, updatedAt: now })
    .where(and(eq(testContacts.workspaceId, workspaceId), eq(testContacts.email, email)))
    .returning()
  return row
}

/** True when a contact was deleted. */
export async function deleteTestContact(
  db: Executor,
  workspaceId: string,
  email: string,
): Promise<boolean> {
  const rows = await db
    .delete(testContacts)
    .where(and(eq(testContacts.workspaceId, workspaceId), eq(testContacts.email, email)))
    .returning({ id: testContacts.id })
  return rows.length > 0
}
