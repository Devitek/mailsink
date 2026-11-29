import type { TestContactInput, TestContactView } from '@mailsink/contracts'
import {
  createTestContact,
  isDomainError,
  listTestContactViews,
  patchTestContact,
  removeTestContact,
} from '@mailsink/core'
import type { Runtime } from '../runtime/container'
import { touchWorkspace } from './connections.server'
import { fieldIssues } from './webhooks.server'
import type { FieldIssue } from './webhooks-types'

// Test contacts of the settings screen (#171, D287): the core services of the Admin API
// with the UI session, workspace by slug, activity touched (D163).

/** Contacts per page of the settings list (« Load more » reads the next one). */
export const TEST_CONTACT_PAGE_SIZE = 200

/** A JSON value: the attributes, typed so that server functions can serialize them. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/** TestContactView with JSON attributes (they are parsed from a JSON body). */
export type UiTestContact = Omit<TestContactView, 'attributes'> & {
  attributes: { [key: string]: Json }
}

const toUi = (view: TestContactView): UiTestContact => ({
  ...view,
  attributes: view.attributes as { [key: string]: Json },
})

export type TestContactPage = { data: UiTestContact[]; nextCursor: string | null }

export type TestContactSaved =
  | { ok: true; contact: UiTestContact }
  | { ok: false; issues: FieldIssue[] }

async function saving(write: () => Promise<TestContactView>): Promise<TestContactSaved> {
  try {
    return { ok: true, contact: toUi(await write()) }
  } catch (error) {
    if (isDomainError(error) && error.code === 'conflict') {
      return { ok: false, issues: [{ path: 'email', code: 'conflict', message: error.message }] }
    }
    const issues = fieldIssues(error)
    if (issues) return { ok: false, issues }
    throw error
  }
}

export async function listTestContacts(
  runtime: Runtime,
  slug: string,
  cursor?: string,
  limit = TEST_CONTACT_PAGE_SIZE,
): Promise<TestContactPage> {
  const workspaceId = await touchWorkspace(runtime, slug)
  const page = await listTestContactViews(runtime.db.db, workspaceId, { cursor, limit })
  return { data: page.data.map(toUi), nextCursor: page.nextCursor }
}

export async function addTestContact(
  runtime: Runtime,
  slug: string,
  input: TestContactInput,
): Promise<TestContactSaved> {
  const workspaceId = await touchWorkspace(runtime, slug)
  return saving(() => createTestContact(runtime.db.db, workspaceId, input))
}

export async function changeTestContact(
  runtime: Runtime,
  slug: string,
  email: string,
  attributes: Record<string, unknown>,
): Promise<TestContactSaved> {
  const workspaceId = await touchWorkspace(runtime, slug)
  return saving(() => patchTestContact(runtime.db.db, workspaceId, email, attributes))
}

export async function deleteTestContact(
  runtime: Runtime,
  slug: string,
  email: string,
): Promise<void> {
  const workspaceId = await touchWorkspace(runtime, slug)
  await removeTestContact(runtime.db.db, workspaceId, email)
}
