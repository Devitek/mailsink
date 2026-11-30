import { WebhookEndpointInput } from '@mailsink/contracts'
import { findWebhookEndpoint, jobs, webhookDeliveries } from '@mailsink/db'
import {
  createTestConnection,
  createTestMessage,
  createTestRecipients,
  createTestWorkspace,
  describeDb,
} from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { triggerMessageEvent } from '../events-api/manual'
import { type AttemptOptions, runAttempt } from './attempt'
import { RESEND_DISABLE_AFTER_MS } from './auto-disable'
import { createWebhookEndpoint } from './endpoints'
import type { FetchLike } from './send'

const HOUR = 3_600_000

const answer =
  (...statuses: (number | Error)[]): FetchLike =>
  async () => {
    const next = statuses.length > 1 ? statuses.shift() : statuses[0]
    if (next instanceof Error) throw next
    return new Response('ok', { status: next ?? 200 })
  }

describeDb('webhook retry schedules per format (D294)', (ctx) => {
  let ws = ''
  let con = ''
  let clock = Date.parse('2026-11-23T10:00:00Z')

  beforeEach(async () => {
    await ctx.db.delete(jobs)
    ws = (await createTestWorkspace(ctx.db)).id
    con = (await createTestConnection(ctx.db, ws)).id
  })

  const endpoint = (payloadFormat: 'brevo' | 'resend' | 'unified') =>
    createWebhookEndpoint(
      ctx.db,
      ws,
      WebhookEndpointInput.parse({
        connectionId: null,
        url: 'https://hooks.example.com/in',
        payloadFormat,
        events: [payloadFormat === 'brevo' ? 'opened' : 'email.opened'],
      }),
    )

  /** The delivery of a fresh `opened` event to `endpointId` (the first endpoint when unset). */
  async function openedDelivery(endpointId?: string) {
    const msg = await createTestMessage(ctx.db, ws, { connectionId: con })
    await createTestRecipients(ctx.db, msg, [{ email: 'jane@example.com' }])
    const { deliveries } = await triggerMessageEvent(ctx.db, ws, msg.id, { type: 'opened' })
    const own = deliveries.find(
      (d) =>
        d.delivery.canonicalEvent === 'email.opened' &&
        (endpointId === undefined || d.delivery.endpointId === endpointId),
    )
    if (!own) throw new Error('no delivery')
    return own.delivery.id
  }

  /** Runs attempts 1..n of a delivery, each at the time its predecessor scheduled. */
  async function attempts(deliveryId: string, n: number, options: AttemptOptions) {
    const nextAts: (number | null)[] = []
    for (let attemptNo = 1; attemptNo <= n; attemptNo++) {
      const outcome = await runAttempt(
        ctx.db,
        { deliveryId, attemptNo },
        {
          now: () => clock,
          ...options,
        },
      )
      if (!outcome) break
      const next = outcome.delivery.nextAttemptAt?.getTime() ?? null
      nextAts.push(next === null ? null : next - clock)
      if (next === null) break
      clock = next
    }
    const [row] = await ctx.db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.id, deliveryId))
    return { delays: nextAts, row }
  }

  it('discards a Brevo webhook on a 5xx or a 4xx other than 429', async () => {
    await endpoint('brevo')
    const five = await attempts(await openedDelivery(), 5, { fetch: answer(500) })
    expect(five.delays).toEqual([null])
    expect(five.row).toMatchObject({ status: 'failed', attemptCount: 1 })
    const four = await attempts(await openedDelivery(), 5, { fetch: answer(404) })
    expect(four.row).toMatchObject({ status: 'failed', attemptCount: 1 })
  })

  it('retries Brevo on 429 and network errors: 10 min, 1 h, 2 h, 8 h, then gives up', async () => {
    await endpoint('brevo')
    const id = await openedDelivery()
    const result = await attempts(id, 6, {
      fetch: answer(429, new Error('ECONNREFUSED'), 429, 429, 429),
    })
    expect(result.delays).toEqual([600_000, 3_600_000, 7_200_000, 28_800_000, null])
    expect(result.row).toMatchObject({ status: 'failed', attemptCount: 5 })
  })

  it('follows the Resend schedule and its 8 attempts', async () => {
    await endpoint('resend')
    const result = await attempts(await openedDelivery(), 9, { fetch: answer(500) })
    expect(result.delays).toEqual([
      5_000,
      300_000,
      1_800_000,
      7_200_000,
      18_000_000,
      36_000_000,
      36_000_000,
      null,
    ])
    expect(result.row).toMatchObject({ status: 'failed', attemptCount: 8 })
  })

  it('scales every delay in accelerated mode', async () => {
    await endpoint('brevo')
    const result = await attempts(await openedDelivery(), 2, {
      fetch: answer(429, 200),
      retryScale: 0.001,
    })
    expect(result.delays).toEqual([600, null])
    expect(result.row).toMatchObject({ status: 'succeeded', attemptCount: 2 })
  })

  it('disables a Resend endpoint whose attempts all failed for 5 days (Svix clock)', async () => {
    const resend = await endpoint('resend')
    const unified = await endpoint('unified')
    const once: AttemptOptions = { fetch: answer(500), maxAttempts: 1 }
    const fail = async (at: number) => {
      clock = at
      await attempts(await openedDelivery(resend.id), 1, once)
      await attempts(await openedDelivery(unified.id), 1, once)
    }
    const start = clock
    // Two failures 12 h apart start the clock (D326).
    await fail(start)
    await fail(start + 12 * HOUR)
    await fail(start + 12 * HOUR + RESEND_DISABLE_AFTER_MS - 1)
    expect((await findWebhookEndpoint(ctx.db, ws, resend.id))?.enabled).toBe(true)

    // A success resets the failing period, and the clock with it.
    clock += 1
    await attempts(await openedDelivery(resend.id), 1, { fetch: answer(200) })
    await fail(clock + RESEND_DISABLE_AFTER_MS)
    expect((await findWebhookEndpoint(ctx.db, ws, resend.id))?.enabled).toBe(true)

    const restart = clock
    await fail(restart + 12 * HOUR)
    await fail(restart + 12 * HOUR + RESEND_DISABLE_AFTER_MS)
    expect((await findWebhookEndpoint(ctx.db, ws, resend.id))?.enabled).toBe(false)
    // Only Resend endpoints are disabled.
    expect((await findWebhookEndpoint(ctx.db, ws, unified.id))?.enabled).toBe(true)
  })
})
