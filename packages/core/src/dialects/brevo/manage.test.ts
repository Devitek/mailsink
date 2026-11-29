import {
  BrevoDeleteHardbouncesRequest,
  BrevoDeleteLogParams,
  BrevoDeleteLogQuery,
  BrevoSendRequest,
  type BrevoSendRequestInput,
} from '@mailsink/contracts'
import { messageRecipients, messages, suppressions } from '@mailsink/db'
import { createTestConnection, createTestSuppression, describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, it } from 'vitest'
import type { IngestTarget } from '../../ingestion/normalize'
import { seedTarget } from '../../ingestion/testing/fixtures'
import { getBrevoEmailContent } from './content'
import {
  blockBrevoDomain,
  deleteBrevoHardbounces,
  deleteBrevoLog,
  listBrevoBlockedDomains,
  unblockBrevoDomain,
} from './manage'
import { sendBrevoEmail } from './send'

describeDb('Brevo dialect: content and management routes', (ctx) => {
  let target: IngestTarget
  let other: IngestTarget
  const scope = () => ({ workspaceId: target.workspaceId, connectionId: target.connectionId ?? '' })
  const send = async (on: IngestTarget, input: Partial<BrevoSendRequestInput> = {}) => {
    const { response } = await sendBrevoEmail(
      { db: ctx.db, maxMessageBytes: 1 << 20 },
      on,
      BrevoSendRequest.parse({
        sender: { email: 'shop@acme.test' },
        to: [{ email: 'jane@acme.test' }],
        subject: 'Order',
        htmlContent: '<p>Hello</p>',
        ...input,
      }),
    )
    return (response.body as { messageId: string }).messageId
  }
  const uuidsOf = async (providerMessageId: string) =>
    (
      await ctx.db
        .select({ id: messageRecipients.id, email: messageRecipients.email })
        .from(messageRecipients)
        .innerJoin(messages, eq(messages.id, messageRecipients.messageId))
        .where(eq(messages.providerMessageId, providerMessageId))
        .orderBy(messageRecipients.id)
    ).map((r) => ({ email: r.email, uuid: r.id.replace(/^rcp_/, '') }))

  beforeAll(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'brevo' }
    const con = await createTestConnection(ctx.db, target.workspaceId, {
      kind: 'brevo',
      name: 'B2',
    })
    other = { ...target, connectionId: con.id }
  })

  it('reads one copy with its events, body and attachment count', async () => {
    await blockBrevoDomain(ctx.db, target.workspaceId, 'blocked.test')
    const id = await send(target, {
      to: [{ email: 'jane@acme.test' }, { email: 'ann@blocked.test' }],
      attachment: [{ name: 'a.txt', content: Buffer.from('a').toString('base64') }],
    })
    const [jane, ann] = await uuidsOf(id)
    const content = await getBrevoEmailContent(ctx.db, scope(), jane?.uuid ?? '')
    expect(content).toEqual({
      email: 'jane@acme.test',
      subject: 'Order',
      date: expect.stringMatching(/Z$/),
      events: [],
      body: '<p>Hello</p>',
      attachmentCount: 1,
    })
    const blocked = await getBrevoEmailContent(ctx.db, scope(), ann?.uuid ?? '')
    expect(blocked.events.map((e) => e.name)).toEqual(['blocked'])
    await expect(
      getBrevoEmailContent(
        ctx.db,
        { ...scope(), connectionId: other.connectionId ?? '' },
        jane?.uuid ?? '',
      ),
    ).rejects.toMatchObject({ code: 'not_found' })
    await expect(getBrevoEmailContent(ctx.db, scope(), 'nope')).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('lists, adds and removes blocked domains of the workspace', async () => {
    await blockBrevoDomain(ctx.db, target.workspaceId, 'blocked.test')
    await blockBrevoDomain(ctx.db, target.workspaceId, 'spam.test')
    expect(await listBrevoBlockedDomains(ctx.db, target.workspaceId)).toEqual({
      domains: ['blocked.test', 'spam.test'],
    })
    await unblockBrevoDomain(ctx.db, target.workspaceId, 'spam.test')
    await expect(unblockBrevoDomain(ctx.db, target.workspaceId, 'spam.test')).rejects.toMatchObject(
      {
        code: 'not_found',
      },
    )
    expect((await listBrevoBlockedDomains(ctx.db, target.workspaceId)).domains).toEqual([
      'blocked.test',
    ])
  })

  it('deletes hard bounces only, by address and day', async () => {
    const ws = target.workspaceId
    const old = await createTestSuppression(ctx.db, ws, 'old@acme.test')
    await ctx.db
      .update(suppressions)
      .set({ createdAt: new Date('2026-01-10T12:00:00Z') })
      .where(eq(suppressions.id, old.id))
    await createTestSuppression(ctx.db, ws, 'new@acme.test')
    await createTestSuppression(ctx.db, ws, 'spam@acme.test', 'complained')
    const del = (b: Record<string, unknown>) =>
      deleteBrevoHardbounces(ctx.db, ws, BrevoDeleteHardbouncesRequest.parse(b))
    expect(await del({ startDate: '2026-01-11', endDate: '2026-01-31' })).toBe(0)
    expect(await del({ endDate: '2026-01-10' })).toBe(1)
    expect(await del({ contactEmail: 'spam@acme.test' })).toBe(0)
    expect(await del({})).toBe(1)
    const left = await ctx.db.select().from(suppressions).where(eq(suppressions.workspaceId, ws))
    expect(left.map((s) => s.email)).toEqual(['spam@acme.test'])
  })

  it('deletes the logs of the connection by message id or address', async () => {
    const first = await send(target, { to: [{ email: 'log@acme.test' }] })
    const second = await send(target, {
      to: [{ email: 'log@acme.test' }, { email: 'x@acme.test' }],
    })
    const elsewhere = await send(other, { to: [{ email: 'log@acme.test' }] })
    const del = (identifier: string, q: Record<string, unknown> = {}) =>
      deleteBrevoLog(
        ctx.db,
        scope(),
        BrevoDeleteLogParams.parse({ identifier }).identifier,
        BrevoDeleteLogQuery.parse(q),
      )
    expect(await del(first)).toBe(1)
    await expect(del(first)).rejects.toMatchObject({ code: 'not_found' })
    await expect(del('log@acme.test', { to_date: '2026-01-01' })).rejects.toMatchObject({
      code: 'not_found',
    })
    expect(await del('LOG@acme.test')).toBe(1)
    const kept = await ctx.db.select({ id: messages.providerMessageId }).from(messages)
    expect(kept.map((m) => m.id)).toContain(elsewhere)
    expect(kept.map((m) => m.id)).not.toContain(second)
  })
})
