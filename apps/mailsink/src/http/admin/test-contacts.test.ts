import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../runtime/boot'
import { provisionBrevo } from '../dialects/brevo/testing'
import { ADMIN_KEY, installTestRuntime, request } from '../test-fixtures'
import { deleteTestContact, getTestContact, postTestContact } from './test-contacts'
import { postWorkspace } from './workspaces'

describeDb('Admin test contacts routes (#171)', (ctx) => {
  let workspaceId: string
  const call = (
    route: typeof postTestContact,
    path: string,
    params: Record<string, string>,
    init: { method?: string; body?: unknown } = {},
  ) =>
    route({
      request: request(`/admin/workspaces/${params.id}/test-contacts${path}`, {
        method: init.method ?? 'GET',
        bearer: ADMIN_KEY,
        headers: { 'content-type': 'application/json' },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
      params,
    })

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await provisionBrevo({
      testContacts: [{ email: 'Seed@Acme.test', attributes: { FIRSTNAME: 'Seed' } }],
    })
    workspaceId = seed.workspaceId
  })
  afterAll(() => stopRuntime())

  it('reads a seeded contact by its percent-encoded address, any case', async () => {
    const res = await call(getTestContact, '/SEED%40acme.test', {
      id: workspaceId,
      email: 'SEED%40acme.test',
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      email: 'seed@acme.test',
      attributes: { FIRSTNAME: 'Seed' },
    })
  })

  it('creates (201), conflicts (409), validates (422) and deletes (204, then 404)', async () => {
    const body = { email: 'jane@acme.test', attributes: { VIP: true } }
    const params = { id: workspaceId }
    expect((await call(postTestContact, '', params, { method: 'POST', body })).status).toBe(201)
    expect((await call(postTestContact, '', params, { method: 'POST', body })).status).toBe(409)
    const invalid = await call(postTestContact, '', params, {
      method: 'POST',
      body: { email: 'x@acme.test', attributes: { EMAIL: 'x' } },
    })
    expect(invalid.status).toBe(422)
    const one = { id: workspaceId, email: 'jane@acme.test' }
    expect(
      (await call(deleteTestContact, '/jane@acme.test', one, { method: 'DELETE' })).status,
    ).toBe(204)
    expect(
      (await call(deleteTestContact, '/jane@acme.test', one, { method: 'DELETE' })).status,
    ).toBe(404)
  })

  it('refuses a seed with a duplicate address', async () => {
    const res = await postWorkspace({
      request: request('/admin/workspaces', {
        method: 'POST',
        bearer: ADMIN_KEY,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Dup',
          testContacts: [{ email: 'a@acme.test' }, { email: 'A@acme.test' }],
        }),
      }),
    })
    expect(res.status).toBe(422)
  })
})
