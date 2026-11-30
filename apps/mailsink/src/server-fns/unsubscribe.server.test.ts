import { listMessageEvents, listSuppressions } from '@mailsink/db'
import {
  createTestMessage,
  createTestRecipients,
  createTestWorkspace,
  describeDb,
} from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { installTestRuntime } from '../http/test-fixtures'
import { stopRuntime } from '../runtime/boot'
import type { Runtime } from '../runtime/container'
import { confirmUnsubscribe, readUnsubscribePage } from './unsubscribe.server'

describeDb('public unsubscribe page', (ctx) => {
  let runtime: Runtime
  beforeAll(async () => {
    runtime = await installTestRuntime(ctx.handle)
  })
  afterAll(() => stopRuntime())

  async function sent() {
    const workspace = await createTestWorkspace(ctx.db, { name: 'Acme' })
    const message = await createTestMessage(ctx.db, workspace.id, { status: 'delivered' })
    await createTestRecipients(ctx.db, message, [
      { email: 'jo@example.com', status: 'delivered' },
      { email: 'audit@example.com', kind: 'bcc', status: 'delivered' },
    ])
    return { workspace, message }
  }

  it('reads the page, then unsubscribes once and lists the recipients', async () => {
    const { workspace, message } = await sent()
    expect(await readUnsubscribePage(runtime, workspace.slug, message.id)).toEqual({
      workspaceName: 'Acme',
      recipients: ['jo@example.com'],
      unsubscribed: false,
    })
    const done = await confirmUnsubscribe(runtime, workspace.slug, message.id)
    expect(done.unsubscribed).toBe(true)
    await confirmUnsubscribe(runtime, workspace.slug, message.id)
    const events = await listMessageEvents(ctx.db, message.id)
    expect(events.filter((e) => e.type === 'unsubscribed')).toHaveLength(2) // one per recipient
    expect(events.every((e) => e.origin === 'ui')).toBe(true)
    const listed = await listSuppressions(ctx.db, workspace.id, { limit: 10 })
    expect(listed.map((s) => [s.email, s.reason]).sort()).toEqual([
      ['audit@example.com', 'unsubscribed'],
      ['jo@example.com', 'unsubscribed'],
    ])
  })

  it('answers null or 404 when the link matches no message of the workspace', async () => {
    const { workspace, message } = await sent()
    const other = await createTestWorkspace(ctx.db)
    expect(await readUnsubscribePage(runtime, other.slug, message.id)).toBeNull()
    expect(await readUnsubscribePage(runtime, 'nope-nope', message.id)).toBeNull()
    await expect(confirmUnsubscribe(runtime, other.slug, message.id)).rejects.toThrow(/not found/i)
    expect(await readUnsubscribePage(runtime, workspace.slug, message.id)).not.toBeNull()
  })
})
