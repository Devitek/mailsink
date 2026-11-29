import { createTestWorkspace, describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { installTestRuntime } from '../http/test-fixtures'
import { stopRuntime } from '../runtime/boot'
import type { Runtime } from '../runtime/container'
import { addBlockedDomain, readBlockedDomains, removeBlockedDomain } from './blocked-domains.server'

describeDb('UI blocked domains', (ctx) => {
  let runtime: Runtime
  beforeAll(async () => {
    runtime = await installTestRuntime(ctx.handle)
  })
  afterAll(() => stopRuntime())

  it('adds, lists and removes the domains of the workspace', async () => {
    const workspace = await createTestWorkspace(ctx.db)
    expect(await readBlockedDomains(runtime, workspace.slug)).toEqual({ domains: [] })
    await addBlockedDomain(runtime, workspace.slug, 'acme.test')
    expect(await addBlockedDomain(runtime, workspace.slug, 'spam.test')).toEqual({
      domains: ['acme.test', 'spam.test'],
    })
    expect(await removeBlockedDomain(runtime, workspace.slug, 'acme.test')).toEqual({
      domains: ['spam.test'],
    })
    await expect(removeBlockedDomain(runtime, workspace.slug, 'acme.test')).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})
