import { SendEmailRequest } from '@mailsink/contracts'
import {
  addBlockedDomain,
  addSuppressions,
  listMessageEvents,
  listRecipients,
  messages,
  newId,
} from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { sendNativeEmail } from '../ingestion/native'
import type { IngestTarget } from '../ingestion/normalize'
import { sampleRequest, seedTarget } from '../ingestion/testing/fixtures'
import { simulateDelivery } from './simulate-delivery'

// D322: a scheduled send checks the suppression list and blocked domains at the due time,
// not at acceptance, as the provider does when it sends.

const HOUR = 3_600_000

describeDb('scheduled sends: suppression at the due time', (ctx) => {
  let target: IngestTarget
  beforeEach(async () => {
    target = await seedTarget(ctx.db)
  })
  const schedule = async (to: string[]) => {
    const due = new Date(Date.now() + HOUR)
    const request = SendEmailRequest.parse(sampleRequest({ to, scheduledAt: due.toISOString() }))
    const { response } = await sendNativeEmail(
      { db: ctx.db, maxMessageBytes: 1 << 20 },
      target,
      request,
    )
    return { id: (response.body as { id: string }).id, due }
  }
  const suppress = (email: string) =>
    addSuppressions(ctx.db, [
      { id: newId('sup'), workspaceId: target.workspaceId, email, reason: 'manual' },
    ])

  it('accepts a listed recipient, then suppresses it when the send goes out', async () => {
    await suppress('listed@example.com')
    const { id, due } = await schedule(['listed@example.com', 'jane@example.com'])
    const accepted = await listRecipients(ctx.db, [id])
    expect(accepted.map((r) => r.status)).toEqual(['queued', 'queued'])

    await addBlockedDomain(ctx.db, target.workspaceId, 'blocked.test')
    await simulateDelivery(ctx.db, id, { now: () => due.getTime() + 1, seed: 1 })
    const byEmail = new Map((await listRecipients(ctx.db, [id])).map((r) => [r.email, r]))
    expect(byEmail.get('listed@example.com')).toMatchObject({
      status: 'suppressed',
      statusReason: 'on the suppression list',
    })
    expect(byEmail.get('jane@example.com')?.status).not.toBe('suppressed')
    const events = await listMessageEvents(ctx.db, id)
    expect(events.filter((e) => e.type === 'suppressed').map((e) => e.recipientEmail)).toEqual([
      'listed@example.com',
    ])
  })

  it('ends suppressed when every recipient is listed at the due time', async () => {
    const { id, due } = await schedule(['a@blocked.test', 'b@example.com'])
    await addBlockedDomain(ctx.db, target.workspaceId, 'blocked.test')
    await suppress('b@example.com')
    const result = await simulateDelivery(ctx.db, id, { now: () => due.getTime() + 1 })
    expect(result).toMatchObject({ kind: 'done', messageStatus: 'suppressed', nextRunAt: null })
    const [row] = await ctx.db.select().from(messages).where(eq(messages.id, id))
    expect(row?.status).toBe('suppressed')
    const reasons = (await listRecipients(ctx.db, [id])).map((r) => r.statusReason)
    expect(reasons.sort()).toEqual(['on the blocked domain list', 'on the suppression list'])
  })

  it('keeps checking immediate sends at acceptance', async () => {
    await suppress('listed@example.com')
    const request = SendEmailRequest.parse(sampleRequest({ to: 'listed@example.com' }))
    const { response } = await sendNativeEmail(
      { db: ctx.db, maxMessageBytes: 1 << 20 },
      target,
      request,
    )
    expect(response.body).toMatchObject({ status: 'suppressed' })
  })
})
