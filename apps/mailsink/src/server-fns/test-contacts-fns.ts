import { Email, Slug, TestContactInput, TestContactPatch } from '@mailsink/contracts'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import {
  addTestContact,
  changeTestContact,
  deleteTestContact,
  listTestContacts,
} from './test-contacts.server'
import { signedIn } from './workspaces-fns'

// Test contact server functions of the settings screen (#171), session-checked.

const Target = z.object({ slug: Slug, email: Email })

export const listTestContactsFn = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .validator(z.object({ slug: Slug, cursor: z.string().max(320).optional() }))
  .handler(({ context, data }) => listTestContacts(context.runtime, data.slug, data.cursor))

export const createTestContactFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(z.object({ slug: Slug, contact: TestContactInput }))
  .handler(({ context, data }) => addTestContact(context.runtime, data.slug, data.contact))

export const updateTestContactFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(Target.extend({ patch: TestContactPatch }))
  .handler(({ context, data }) =>
    changeTestContact(context.runtime, data.slug, data.email, data.patch.attributes),
  )

export const deleteTestContactFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(Target)
  .handler(({ context, data }) => deleteTestContact(context.runtime, data.slug, data.email))
