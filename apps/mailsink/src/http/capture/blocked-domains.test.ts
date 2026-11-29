import { messageRecipients } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../runtime/boot'
import { postEmail } from '../native/emails'
import { installTestRuntime, request, seedWorkspace } from '../test-fixtures'
import {
  addBlockedDomainApi,
  deleteBlockedDomainsApi,
  listBlockedDomainsApi,
} from './blocked-domains'

describeDb('Blocked domains API over HTTP', (ctx) => {
  let a: Awaited<ReturnType<typeof seedWorkspace>>
  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    a = await seedWorkspace(ctx.db)
  })
  afterAll(() => stopRuntime())

  const post = (path: string, body: unknown, bearer: string) =>
    request(path, {
      method: 'POST',
      bearer,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const add = (domain: string) =>
    addBlockedDomainApi({
      request: post('/capture/blocked-domains', { domain }, a.workspaceKey),
    })
  const list = async () =>
    (
      await listBlockedDomainsApi({
        request: request('/capture/blocked-domains', { bearer: a.workspaceKey }),
      })
    ).json()
  const remove = (query = '') =>
    deleteBlockedDomainsApi({
      request: request(`/capture/blocked-domains${query}`, {
        method: 'DELETE',
        bearer: a.workspaceKey,
      }),
    })

  it('adds a lowercased domain (201, then 200) and suppresses the next send to it', async () => {
    const first = await add('Acme.TEST.')
    expect(first.status).toBe(201)
    const view = await first.json()
    expect(view).toMatchObject({ domain: 'acme.test' })
    const again = await add('acme.test')
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual(view)
    expect(await list()).toEqual({ data: [view] })

    const res = await postEmail({
      request: post(
        '/v1/emails',
        { from: 'app@example.com', to: 'jane@acme.test', subject: 'Hi', text: 'x' },
        a.connectionKey,
      ),
    })
    const { id } = await res.json()
    const [rcpt] = await ctx.db
      .select()
      .from(messageRecipients)
      .where(eq(messageRecipients.messageId, id))
    expect(rcpt?.status).toBe('suppressed')
  })

  it('validates the domain and removes one domain or the whole list', async () => {
    expect((await add('not a domain')).status).toBe(422)
    expect((await remove('?domain=bad_domain')).status).toBe(422)
    await add('example.com')
    expect(await (await remove('?domain=nope.test')).json()).toEqual({ count: 0 })
    expect(await (await remove('?domain=EXAMPLE.com')).json()).toEqual({ count: 1 })
    expect(await (await remove()).json()).toEqual({ count: 1 })
    expect(await list()).toEqual({ data: [] })
  })

  it('needs a key', async () => {
    const res = await listBlockedDomainsApi({ request: request('/capture/blocked-domains') })
    expect(res.status).toBe(401)
  })
})
