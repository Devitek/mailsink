import {
  ListTestContactsQuery,
  ListTestContactsResponse,
  TestContactInput,
  TestContactParams,
  TestContactPatch,
  TestContactView,
  WorkspaceRef,
} from '@mailsink/contracts'
import { z } from 'zod'
import type { RouteSpec } from '../route'

const Ref = z.object({ id: WorkspaceRef })
const admin = { tag: 'Admin', auth: 'admin' } as const

/** Test contacts of a workspace (03-contracts, « Test contacts »): Admin key only. */
export const TEST_CONTACT_ROUTES: RouteSpec[] = [
  {
    ...admin,
    operationId: 'listTestContacts',
    method: 'get',
    path: '/admin/workspaces/{id}/test-contacts',
    summary: 'List the test contacts of a workspace',
    params: Ref,
    query: ListTestContactsQuery,
    success: [{ status: 200, description: 'One page.', schema: ListTestContactsResponse }],
  },
  {
    ...admin,
    operationId: 'createTestContact',
    method: 'post',
    path: '/admin/workspaces/{id}/test-contacts',
    summary: 'Create a test contact',
    description: 'Its attributes are the `contact.*` variables of the Brevo template language.',
    params: Ref,
    body: TestContactInput,
    success: [{ status: 201, description: 'Created.', schema: TestContactView }],
    errors: ['conflict'],
  },
  {
    ...admin,
    operationId: 'getTestContact',
    method: 'get',
    path: '/admin/workspaces/{id}/test-contacts/{email}',
    summary: 'Test contact detail',
    params: TestContactParams,
    success: [{ status: 200, description: 'The contact.', schema: TestContactView }],
  },
  {
    ...admin,
    operationId: 'updateTestContact',
    method: 'patch',
    path: '/admin/workspaces/{id}/test-contacts/{email}',
    summary: 'Replace the attributes of a test contact',
    params: TestContactParams,
    body: TestContactPatch,
    success: [{ status: 200, description: 'The contact.', schema: TestContactView }],
  },
  {
    ...admin,
    operationId: 'deleteTestContact',
    method: 'delete',
    path: '/admin/workspaces/{id}/test-contacts/{email}',
    summary: 'Delete a test contact',
    params: TestContactParams,
    success: [{ status: 204, description: 'Deleted.' }],
  },
]
