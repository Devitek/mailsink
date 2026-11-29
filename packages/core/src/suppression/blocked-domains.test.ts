import { createTestWorkspace, describeDb } from '@mailsink/db/testing'
import { beforeEach, expect, it } from 'vitest'
import {
  addBlockedDomainView,
  listBlockedDomainViews,
  resetBlockedDomains,
} from './blocked-domains'

describeDb('blocked domains service', (ctx) => {
  let workspaceId = ''
  let otherId = ''

  beforeEach(async () => {
    workspaceId = (await createTestWorkspace(ctx.db)).id
    otherId = (await createTestWorkspace(ctx.db)).id
  })

  it('adds once, lists oldest first and stays scoped to the workspace', async () => {
    const first = await addBlockedDomainView(ctx.db, workspaceId, 'acme.test')
    expect(first).toMatchObject({ created: true, view: { domain: 'acme.test' } })
    expect(Date.parse(first.view.createdAt)).not.toBeNaN()
    await addBlockedDomainView(ctx.db, workspaceId, 'example.com')
    const again = await addBlockedDomainView(ctx.db, workspaceId, 'acme.test')
    expect(again).toMatchObject({ created: false, view: first.view })
    await addBlockedDomainView(ctx.db, otherId, 'other.test')

    const list = await listBlockedDomainViews(ctx.db, workspaceId)
    expect(list.data.map((d) => d.domain)).toEqual(['acme.test', 'example.com'])
  })

  it('removes one domain or the whole list', async () => {
    await addBlockedDomainView(ctx.db, workspaceId, 'acme.test')
    await addBlockedDomainView(ctx.db, workspaceId, 'example.com')
    await addBlockedDomainView(ctx.db, otherId, 'acme.test')
    expect(await resetBlockedDomains(ctx.db, workspaceId, 'nope.test')).toEqual({ count: 0 })
    expect(await resetBlockedDomains(ctx.db, workspaceId, 'acme.test')).toEqual({ count: 1 })
    expect(await resetBlockedDomains(ctx.db, workspaceId)).toEqual({ count: 1 })
    expect((await listBlockedDomainViews(ctx.db, workspaceId)).data).toEqual([])
    expect((await listBlockedDomainViews(ctx.db, otherId)).data).toHaveLength(1)
  })
})
