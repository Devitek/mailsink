import type {
  ListTestContactsQuery,
  ListTestContactsResponse,
  TestContactInput,
  TestContactView,
} from '@mailsink/contracts'
import {
  type Database,
  deleteTestContact,
  type Executor,
  findTestContact,
  findTestContacts,
  insertTestContacts,
  listTestContacts,
  newId,
  type TestContact,
  updateTestContact,
} from '@mailsink/db'
import { DomainError } from '../errors'
import { resolveWorkspaceId } from '../templates/service'
import { uniqueViolation } from '../templates/views'

// Test contacts of a workspace (#171, D287): Admin API `/admin/workspaces/:id/test-contacts`,
// the `testContacts` seed of a new workspace and the `contact.*` attributes of the Brevo
// template language.

export function toTestContactView(row: TestContact): TestContactView {
  return {
    id: row.id,
    email: row.email,
    attributes: row.attributes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const contactNotFound = (email: string) =>
  new DomainError('not_found', `Test contact ${email} not found`)
const contactTaken = (email?: string) =>
  new DomainError(
    'conflict',
    email ? `Test contact ${email} already exists` : 'A test contact email is already used',
  )

/** Inserts contacts (seed or creation); a taken email is 409 `conflict`. */
export async function insertTestContactInputs(
  tx: Executor,
  workspaceId: string,
  inputs: readonly TestContactInput[],
  now: Date = new Date(),
): Promise<TestContactView[]> {
  if (inputs.length === 0) return []
  const rows = inputs.map((input) => ({
    id: newId('ctc', now.getTime()),
    workspaceId,
    email: input.email,
    attributes: input.attributes,
    createdAt: now,
    updatedAt: now,
  }))
  try {
    return (await insertTestContacts(tx, rows)).map(toTestContactView)
  } catch (error) {
    if (uniqueViolation(error) === 'test_contacts_email_uq') throw contactTaken()
    throw error
  }
}

export async function createTestContact(
  db: Database,
  workspaceRef: string,
  input: TestContactInput,
): Promise<TestContactView> {
  const workspaceId = await resolveWorkspaceId(db, workspaceRef)
  if (await findTestContact(db, workspaceId, input.email)) throw contactTaken(input.email)
  const [view] = await db.transaction((tx) => insertTestContactInputs(tx, workspaceId, [input]))
  if (!view) throw new Error('test contact not inserted')
  return view
}

export async function listTestContactViews(
  db: Executor,
  workspaceRef: string,
  query: ListTestContactsQuery,
): Promise<ListTestContactsResponse> {
  const workspaceId = await resolveWorkspaceId(db, workspaceRef)
  const rows = await listTestContacts(db, workspaceId, {
    after: query.cursor?.toLowerCase(),
    limit: query.limit + 1,
  })
  const page = rows.slice(0, query.limit)
  const last = page.at(-1)
  return {
    data: page.map(toTestContactView),
    nextCursor: rows.length > query.limit && last ? last.email : null,
  }
}

export async function getTestContactView(
  db: Executor,
  workspaceRef: string,
  email: string,
): Promise<TestContactView> {
  const workspaceId = await resolveWorkspaceId(db, workspaceRef)
  const row = await findTestContact(db, workspaceId, email)
  if (!row) throw contactNotFound(email)
  return toTestContactView(row)
}

/** Replaces the attributes of a contact. */
export async function patchTestContact(
  db: Executor,
  workspaceRef: string,
  email: string,
  attributes: Record<string, unknown>,
): Promise<TestContactView> {
  const workspaceId = await resolveWorkspaceId(db, workspaceRef)
  const row = await updateTestContact(db, workspaceId, email, attributes)
  if (!row) throw contactNotFound(email)
  return toTestContactView(row)
}

export async function removeTestContact(
  db: Executor,
  workspaceRef: string,
  email: string,
): Promise<void> {
  const workspaceId = await resolveWorkspaceId(db, workspaceRef)
  if (!(await deleteTestContact(db, workspaceId, email))) throw contactNotFound(email)
}

/**
 * `contact` objects of the Brevo template language for the given addresses: the stored
 * attributes plus `EMAIL`; an address that is not a test contact gets `EMAIL` only.
 */
export async function contactsFor(
  db: Executor,
  workspaceId: string,
  emails: readonly string[],
): Promise<Map<string, Record<string, unknown>>> {
  const wanted = [...new Set(emails.map((e) => e.toLowerCase()))]
  const rows = await findTestContacts(db, workspaceId, wanted)
  const byEmail = new Map(rows.map((r) => [r.email, r.attributes]))
  return new Map(wanted.map((email) => [email, { ...byEmail.get(email), EMAIL: email }]))
}
