import {
  BrevoEmailStatusQuery,
  BrevoSendRequest,
  type BrevoSendRequestInput,
} from '@mailsink/contracts'
import { jobs, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, sql } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { createEventBus } from '../../events/bus'
import type { IngestTarget } from '../../ingestion/normalize'
import { seedTarget } from '../../ingestion/testing/fixtures'
import { simulateDelivery } from '../../simulation/simulate-delivery'
import { deleteBrevoScheduled, getBrevoEmailStatus } from './scheduled'
import { sendBrevoEmail } from './send'

const HOUR = 3_600_000
const base: BrevoSendRequestInput = {
  sender: { email: 'app@example.com' },
  subject: 'Later',
  htmlContent: '<p>Later</p>',
}

describeDb('Brevo scheduled sends', (ctx) => {
  let target: IngestTarget & { connectionId: string }
  beforeEach(async () => {
    const seeded = await seedTarget(ctx.db)
    target = { ...seeded, connectionId: seeded.connectionId ?? '', source: 'brevo' }
  })
  const scope = () => ({ workspaceId: target.workspaceId, connectionId: target.connectionId })
  const live = () => ({ db: ctx.db, bus: createEventBus() })
  const send = async (input: Partial<BrevoSendRequestInput>) =>
    (
      await sendBrevoEmail(
        { db: ctx.db, maxMessageBytes: 1 << 20 },
        target,
        BrevoSendRequest.parse({ ...base, ...input }),
      )
    ).response
  const status = (identifier: string, query: Record<string, unknown> = {}) =>
    getBrevoEmailStatus(ctx.db, scope(), identifier, BrevoEmailStatusQuery.parse(query))
  const at = (ms: number) => new Date(Date.now() + ms).toISOString()

  it('answers 202 with a generated batchId and holds the versions until due', async () => {
    const response = await send({
      scheduledAt: at(HOUR),
      messageVersions: [{ to: [{ email: 'a@example.com' }] }, { to: [{ email: 'b@example.com' }] }],
    })
    expect(response.status).toBe(202)
    const body = response.body as { messageIds: string[]; batchId: string }
    expect(body.messageIds).toHaveLength(2)
    expect(body.batchId).toMatch(/^[0-9a-f-]{36}$/)
    const rows = await ctx.db
      .select()
      .from(messages)
      .where(sql`${messages.metadata}->'brevo'->>'batchId' = ${body.batchId}`)
    expect(rows.map((r) => r.scheduledAt?.getTime())).toEqual([
      rows[0]?.scheduledAt?.getTime(),
      rows[0]?.scheduledAt?.getTime(),
    ])

    const batch = await status(body.batchId)
    expect(batch).toEqual({
      batches: [
        {
          createdAt: expect.stringMatching(/\.\d{9}Z$/),
          scheduledAt: expect.stringMatching(/\.\d{9}Z$/),
          status: 'queued',
        },
      ],
      count: 1,
    })
    const one = await status(body.messageIds[0] ?? '')
    expect(one).toMatchObject({ status: 'queued' })
    expect(await status(body.batchId, { status: 'processed' })).toEqual({ batches: [], count: 0 })

    const [row] = rows
    if (!row) throw new Error('no message')
    const due = (row.scheduledAt?.getTime() ?? 0) + 1
    await simulateDelivery(ctx.db, row.id, { now: () => due })
    const later = await getBrevoEmailStatus(ctx.db, scope(), body.messageIds[0] ?? '', {
      ...BrevoEmailStatusQuery.parse({}),
    })
    expect(later).toMatchObject({ status: expect.stringMatching(/inProgress|processed/) })
  })

  it('keeps a given batchId, answers 201 for a past date, refuses beyond 72 hours', async () => {
    const batchId = '275d3289-d5cb-4768-9460-a990054b6c81'
    const given = await send({ to: [{ email: 'a@example.com' }], scheduledAt: at(HOUR), batchId })
    expect(given).toMatchObject({ status: 202, body: { batchId } })
    expect((given.body as { messageId: string }).messageId).toMatch(/^<msg_/)
    const past = await send({ to: [{ email: 'a@example.com' }], scheduledAt: at(-HOUR) })
    expect(past.status).toBe(201)
    await expect(
      send({ to: [{ email: 'a@example.com' }], scheduledAt: at(73 * HOUR) }),
    ).rejects.toMatchObject({ code: 'validation_error', status: 400 })
  })

  it('deletes a scheduled message or batch: canceled, kept, then gone for Brevo', async () => {
    const response = await send({ to: [{ email: 'a@example.com' }], scheduledAt: at(HOUR) })
    const { messageId, batchId } = response.body as { messageId: string; batchId: string }
    await deleteBrevoScheduled(live(), scope(), batchId)
    const [row] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, messageId))
    expect(row?.canceledAt).toBeInstanceOf(Date)
    const pending = await ctx.db
      .select()
      .from(jobs)
      .where(sql`${jobs.payload}->>'messageId' = ${row?.id ?? ''}`)
    expect(pending).toEqual([])
    await expect(status(messageId)).rejects.toMatchObject({ code: 'not_found' })
    await expect(deleteBrevoScheduled(live(), scope(), messageId)).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('refuses to delete what was already processed, and old start dates', async () => {
    const response = await send({ to: [{ email: 'a@example.com' }], scheduledAt: at(HOUR) })
    const { messageId } = response.body as { messageId: string }
    const [row] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, messageId))
    await simulateDelivery(ctx.db, row?.id ?? '', { now: () => Date.now() + 2 * HOUR })
    await expect(deleteBrevoScheduled(live(), scope(), messageId)).rejects.toMatchObject({
      code: 'validation_error',
    })
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10)
    await expect(
      status('275d3289-d5cb-4768-9460-a990054b6c81', { startDate: old, endDate: old }),
    ).rejects.toMatchObject({ code: 'validation_error' })
  })
})
