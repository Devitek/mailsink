import { z } from 'zod'
import { Email, IsoDateTime, issue, Page, PageLimit } from './common'
import { prefixedId, WorkspaceRef } from './ids'

// Test contacts of a workspace (#171, D287, owner decision 24/11 on #159): the `contact.*`
// attributes of the Brevo template language for a recipient, and the test list of Brevo
// `sendTest`. `contact.EMAIL` is always the contact's address.

export const TestContactId = prefixedId('ctc')

/** Attribute names usable as `{{ contact.NAME }}`: letters, digits and `_`. */
const ATTRIBUTE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/
const MAX_ATTRIBUTES_BYTES = 100_000

export const TestContactAttributes = z
  .record(
    z.string().regex(ATTRIBUTE_NAME, 'Attribute names use letters, digits and "_"'),
    z.unknown(), // any JSON value (the body is JSON)
  )
  .refine(
    (a) => !Object.hasOwn(a, 'EMAIL'),
    issue('reserved_attribute', 'EMAIL is the contact address, it is not an attribute'),
  )
  .refine(
    (a) => JSON.stringify(a).length <= MAX_ATTRIBUTES_BYTES,
    issue('attributes_too_large', `Attributes take at most ${MAX_ATTRIBUTES_BYTES} bytes of JSON`),
  )

/** `POST /admin/workspaces/:id/test-contacts` and the `testContacts` seed of a workspace. */
export const TestContactInput = z.object({
  email: Email,
  attributes: TestContactAttributes.default({}),
})

/** `PATCH /admin/workspaces/:id/test-contacts/:email`: the attributes, replaced. */
export const TestContactPatch = z.object({ attributes: TestContactAttributes })

export const TestContactView = z.object({
  id: TestContactId,
  email: z.string(),
  attributes: z.record(z.string(), z.unknown()),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
})

export const TestContactParams = z.object({ id: WorkspaceRef, email: Email })

/** Ascending email; `nextCursor` is the email of the last row. */
export const ListTestContactsQuery = z.object({
  cursor: z.string().max(320).optional(),
  limit: PageLimit,
})
export const ListTestContactsResponse = Page(TestContactView)

/** At most this many contacts in the `testContacts` seed of `POST /admin/workspaces`. */
export const MAX_SEEDED_TEST_CONTACTS = 500
export const TestContactSeed = z
  .array(TestContactInput)
  .max(MAX_SEEDED_TEST_CONTACTS)
  .refine(
    (list) => new Set(list.map((c) => c.email)).size === list.length,
    issue('duplicate_test_contact', 'Each test contact email appears once'),
  )

export type TestContactInput = z.output<typeof TestContactInput>
export type TestContactInputRaw = z.input<typeof TestContactInput>
export type TestContactPatch = z.output<typeof TestContactPatch>
export type TestContactView = z.output<typeof TestContactView>
export type ListTestContactsQuery = z.output<typeof ListTestContactsQuery>
export type ListTestContactsResponse = z.output<typeof ListTestContactsResponse>
