import {
  ResendWebhookPayload,
  UnifiedWebhookPayload,
  WebhookEndpointInput,
} from '@mailsink/contracts'
import { jobs, listMessageEvents, messages, webhookDeliveries } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, sql } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { sendResendEmail } from '../dialects/resend-ingest'
import { createEventBus } from '../events/bus'
import { triggerMessageEvent } from '../events-api/manual'
import type { IngestTarget } from '../ingestion/normalize'
import { seedTarget } from '../ingestion/testing/fixtures'
import { simulateDelivery } from '../simulation/simulate-delivery'
import { createWebhookEndpoint } from '../webhooks/endpoints'
import { cancelScheduled, sendScheduledNow } from './capture'
import { rescheduleMessage } from './service'

const HOUR = 3_600_000

describeDb('scheduled sends', (ctx) => {
  let target: IngestTarget
  beforeEach(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'resend' }
  })
  const endpoint = (patch: Record<string, unknown>) =>
    createWebhookEndpoint(
      ctx.db,
      target.workspaceId,
      WebhookEndpointInput.parse({ connectionId: null, url: 'https://hooks.example/x', ...patch }),
    )
  const schedule = async (scheduledAt: string) => {
    const { response } = await sendResendEmail({ db: ctx.db, maxMessageBytes: 1 << 20 }, target, {
      from: 'Acme <app@example.com>',
      to: ['jane@example.com'],
      subject: 'Later',
      text: 'Later',
      scheduled_at: scheduledAt,
    })
    return `msg_${(response.body as { id: string }).id}`
  }
  const jobsOf = (id: string) =>
    ctx.db
      .select()
      .from(jobs)
      .where(sql`${jobs.kind} = 'simulate_delivery' and ${jobs.payload}->>'messageId' = ${id}`)

  it('fires email.scheduled at acceptance, Resend and unified formats only', async () => {
    const resend = await endpoint({ payloadFormat: 'resend', events: ['email.scheduled'] })
    const unified = await endpoint({ events: ['email.scheduled'] })
    await expect(endpoint({ payloadFormat: 'brevo', events: ['scheduled'] })).rejects.toThrow()
    const id = await schedule('in 2 hours')
    const rows = await ctx.db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.messageId, id))
    const byEndpoint = new Map(rows.map((r) => [r.endpointId, r]))
    const resendBody = ResendWebhookPayload.parse(JSON.parse(byEndpoint.get(resend.id)?.body ?? ''))
    expect(resendBody.type).toBe('email.scheduled')
    expect(resendBody.data).not.toHaveProperty('message_id')
    const unifiedBody = UnifiedWebhookPayload.parse(
      JSON.parse(byEndpoint.get(unified.id)?.body ?? ''),
    )
    expect(unifiedBody.detail.scheduledAt).toEqual(expect.any(String))
    expect((await listMessageEvents(ctx.db, id)).map((e) => e.type)).toEqual([
      'accepted',
      'scheduled',
    ])
  })

  it('refuses forced events before the due time, then sends now', async () => {
    const id = await schedule('in 1 hour')
    await expect(
      triggerMessageEvent(ctx.db, target.workspaceId, id, { type: 'opened' }),
    ).rejects.toMatchObject({ code: 'conflict' })
    const now = await sendScheduledNow(
      { db: ctx.db, bus: createEventBus() },
      target.workspaceId,
      id,
      'api',
    )
    expect(Date.parse(now.scheduledAt ?? '')).toBeLessThanOrEqual(Date.now())
    const pending = await jobsOf(id)
    expect(pending).toHaveLength(1)
    const run = await simulateDelivery(ctx.db, id)
    expect(run.kind === 'done' && run.events.map((e) => e.type)).toContain('sent')
    await expect(
      sendScheduledNow({ db: ctx.db, bus: createEventBus() }, target.workspaceId, id, 'api'),
    ).rejects.toMatchObject({ code: 'conflict' })
  })

  it('cancels for good: no job left, a stray run writes nothing', async () => {
    const id = await schedule('in 1 hour')
    const canceled = await cancelScheduled(
      { db: ctx.db, bus: createEventBus() },
      target.workspaceId,
      id,
      'api',
    )
    expect(canceled.canceledAt).not.toBeNull()
    expect(await jobsOf(id)).toEqual([])
    const run = await simulateDelivery(ctx.db, id, { now: () => Date.now() + 2 * HOUR })
    expect(run).toMatchObject({ kind: 'done', events: [], nextRunAt: null })
    const [row] = await ctx.db.select().from(messages).where(eq(messages.id, id))
    expect(row).toMatchObject({ status: 'queued' })
    await expect(
      rescheduleMessage(ctx.db, target.workspaceId, id, new Date(), { origin: 'api' }),
    ).rejects.toMatchObject({ code: 'conflict' })
    await expect(
      cancelScheduled({ db: ctx.db, bus: createEventBus() }, 'ws_other', id, 'api'),
    ).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('a reschedule replaces the job and records the new due time', async () => {
    const id = await schedule('in 1 hour')
    const at = new Date(Date.now() + 5 * HOUR)
    const change = await rescheduleMessage(ctx.db, target.workspaceId, id, at, { origin: 'ui' })
    expect(change.event).toMatchObject({
      type: 'scheduled',
      data: { scheduledAt: at.toISOString() },
    })
    expect((await jobsOf(id)).map((j) => j.runAt.toISOString())).toEqual([at.toISOString()])
  })
})
