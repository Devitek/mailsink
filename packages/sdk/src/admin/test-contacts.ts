import * as C from '@mailsink/contracts'
import { seg, type Transport } from '../http'
import type { QueryValue } from '../query'
import type {
  ListTestContactsParams,
  TestContact,
  TestContactInput,
  TestContactPage,
  TestContactPatch,
} from '../types'

/**
 * Test contacts of a workspace (Admin key): their attributes are the `contact.*` variables
 * of the Brevo template language, and they form the test list of Brevo `sendTest`.
 */
export function testContactsApi(t: Transport) {
  const path = (ref: string, email?: string) =>
    `/admin/workspaces/${seg(ref)}/test-contacts${email === undefined ? '' : `/${seg(email)}`}`
  return {
    list: (ref: string, params: ListTestContactsParams = {}) =>
      t.json<TestContactPage>({
        method: 'GET',
        path: path(ref),
        auth: 'admin',
        query: params as Record<string, QueryValue>,
        schema: C.ListTestContactsResponse,
      }),
    create: (ref: string, input: TestContactInput) =>
      t.json<TestContact>({
        method: 'POST',
        path: path(ref),
        auth: 'admin',
        body: input,
        schema: C.TestContactView,
      }),
    get: (ref: string, email: string) =>
      t.json<TestContact>({
        method: 'GET',
        path: path(ref, email),
        auth: 'admin',
        schema: C.TestContactView,
      }),
    /** Replaces the attributes. */
    update: (ref: string, email: string, patch: TestContactPatch) =>
      t.json<TestContact>({
        method: 'PATCH',
        path: path(ref, email),
        auth: 'admin',
        body: patch,
        schema: C.TestContactView,
      }),
    delete: (ref: string, email: string) =>
      t.json<void>({ method: 'DELETE', path: path(ref, email), auth: 'admin' }),
  }
}

export type TestContactsApi = ReturnType<typeof testContactsApi>
