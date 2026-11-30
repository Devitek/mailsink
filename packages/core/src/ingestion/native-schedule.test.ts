import { SendEmailRequest } from '@mailsink/contracts'
import { jobs, messageEvents, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, sql } from 'drizzle-orm'
import { beforeAll, expect, it } from 'vitest'
import { sendNativeBatch, sendNativeEmail } from './native'
import type { IngestTarget } from './normalize'
import { sampleRequest, seedTarget } from './testing/fixtures'

// Native scheduled sends (D321): `scheduledAt` holds the send like the Resend and Brevo
// dialects (D301): `accepted` then `scheduled`, status `queued`, job at the due time.

describeDb('native ingestion: scheduledAt', (ctx) => {
  let target: IngestTarget
  beforeAll(async () => {
    target = await seedTarget(ctx.db)
  })
  const deps = () => ({ db: ctx.db, maxMessageBytes: 64 * 1024 })
  const inOneHour = () => new Date(Date.now() + 3_600_000)

  const jobRunAt = async (messageId: string) => {
    const rows = await ctx.db
      .select({ runAt: jobs.runAt })
      .from(jobs)
      .where(sql`${jobs.payload}->>'messageId' = ${messageId}`)
    return rows.map((r) => r.runAt.getTime())
  }

  it('holds a single send until scheduledAt', async () => {
    const due = inOneHour()
    const request = SendEmailRequest.parse(sampleRequest({ scheduledAt: due.toISOString() }))
    const { response } = await sendNativeEmail(deps(), target, request)
    const { id, status } = response.body as { id: string; status: string }
    expect(status).toBe('queued')
    const [row] = await ctx.db.select().from(messages).where(eq(messages.id, id))
    expect(row?.scheduledAt?.getTime()).toBe(due.getTime())
    const events = await ctx.db
      .select({ type: messageEvents.type })
      .from(messageEvents)
      .where(eq(messageEvents.messageId, id))
    expect(events.map((e) => e.type)).toEqual(['accepted', 'scheduled'])
    expect(await jobRunAt(id)).toEqual([due.getTime()])
  })

  it('schedules each batch item on its own, a past date sends at once', async () => {
    const due = inOneHour()
    const items = [
      sampleRequest({ subject: 'later', scheduledAt: due.toISOString() }),
      sampleRequest({ subject: 'past', scheduledAt: '2020-01-01T00:00:00Z' }),
      sampleRequest({
        subject: 'far',
        scheduledAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
      }),
    ]
    const { response } = await sendNativeBatch(deps(), target, items)
    expect(response.status).toBe(207)
    const { data } = response.body as { data: { ok: boolean; id?: string; error?: unknown }[] }
    expect(data[2]).toMatchObject({ ok: false, error: { code: 'validation_error' } })
    const [later] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.id, String(data[0]?.id)))
    const [past] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.id, String(data[1]?.id)))
    expect(later?.scheduledAt?.getTime()).toBe(due.getTime())
    expect(past?.scheduledAt).toBeNull()
  })
})
