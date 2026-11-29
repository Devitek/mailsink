import {
  ListTestContactsQuery,
  TestContactInput,
  TestContactParams,
  TestContactPatch,
  WorkspaceRef,
} from '@mailsink/contracts'
import {
  createTestContact,
  getTestContactView,
  listTestContactViews,
  patchTestContact as patchTestContactService,
  removeTestContact,
} from '@mailsink/core'
import { z } from 'zod'
import { defineApi } from '../handler'

// Test contacts of a workspace (#171, D287), Admin key only. `:id` is an id or a slug,
// `:email` the contact address (URL-encoded, any case).

const WorkspaceParams = z.object({ id: WorkspaceRef })

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** TestContactParams with the email path segment percent-decoded. */
const ContactParams = TestContactParams.extend({
  email: z.string().transform(decoded).pipe(TestContactParams.shape.email),
})

/** `GET /admin/workspaces/:id/test-contacts?cursor=&limit=`: ascending email. */
export const listTestContacts = defineApi({
  auth: 'admin',
  params: WorkspaceParams,
  query: ListTestContactsQuery,
  handler: ({ runtime, params, query }) => listTestContactViews(runtime.db.db, params.id, query),
})

/** `POST /admin/workspaces/:id/test-contacts`: 201, 409 when the email exists. */
export const postTestContact = defineApi({
  auth: 'admin',
  params: WorkspaceParams,
  body: TestContactInput,
  handler: async ({ runtime, params, body }) =>
    Response.json(await createTestContact(runtime.db.db, params.id, body), { status: 201 }),
})

/** `GET /admin/workspaces/:id/test-contacts/:email`. */
export const getTestContact = defineApi({
  auth: 'admin',
  params: ContactParams,
  handler: ({ runtime, params }) => getTestContactView(runtime.db.db, params.id, params.email),
})

/** `PATCH /admin/workspaces/:id/test-contacts/:email`: replaces the attributes. */
export const patchTestContact = defineApi({
  auth: 'admin',
  params: ContactParams,
  body: TestContactPatch,
  handler: ({ runtime, params, body }) =>
    patchTestContactService(runtime.db.db, params.id, params.email, body.attributes),
})

/** `DELETE /admin/workspaces/:id/test-contacts/:email`: 204. */
export const deleteTestContact = defineApi({
  auth: 'admin',
  params: ContactParams,
  handler: async ({ runtime, params }) => {
    await removeTestContact(runtime.db.db, params.id, params.email)
    return new Response(null, { status: 204 })
  },
})
