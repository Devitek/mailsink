import { WebhookEndpointInput } from '@mailsink/contracts'
import { findWebhookEndpoint, jobs } from '@mailsink/db'
import {
  createTestConnection,
  createTestMessage,
  createTestRecipients,
  createTestWorkspace,
  describeDb,
} from '@mailsink/db/testing'
import { beforeEach, expect, it } from 'vitest'
import { triggerMessageEvent } from '../events-api/manual'
import { type AttemptOptions, runAttempt } from './attempt'
import { RESEND_DISABLE_AFTER_MS } from './auto-disable'
import { createWebhookEndpoint } from './endpoints'
import type { FetchLike } from './send'

// Svix's clock of the Resend auto-disable (D326, https://docs.svix.com/retries): « The
// clock only starts after multiple deliveries failed within a 24 hour span, with at least
// 12 hours difference between the first and the last failure. »

const HOUR = 3_600_000
const DAYS_5 = RESEND_DISABLE_AFTER_MS
const fail: FetchLike = async () => new Response('down', { status: 500 })

describeDb('Resend auto-disable: Svix clock (D326)', (ctx) => {
  let ws = ''
  let con = ''
  let endpointId = ''
  let clock = Date.parse('2026-11-23T10:00:00Z')

  beforeEach(async () => {
    await ctx.db.delete(jobs)
    ws = (await createTestWorkspace(ctx.db)).id
    con = (await createTestConnection(ctx.db, ws)).id
    const created = await createWebhookEndpoint(
      ctx.db,
      ws,
      WebhookEndpointInput.parse({
        connectionId: null,
        url: 'https://hooks.example.com/in',
        payloadFormat: 'resend',
        events: ['email.opened'],
      }),
    )
    endpointId = created.id
  })

  async function delivery() {
    const msg = await createTestMessage(ctx.db, ws, { connectionId: con })
    await createTestRecipients(ctx.db, msg, [{ email: 'jane@example.com' }])
    const { deliveries } = await triggerMessageEvent(ctx.db, ws, msg.id, { type: 'opened' })
    const own = deliveries.find((d) => d.delivery.canonicalEvent === 'email.opened')
    if (!own) throw new Error('no delivery')
    return own.delivery.id
  }
  const attempt = (deliveryId: string, attemptNo: number, options: AttemptOptions = {}) =>
    runAttempt(ctx.db, { deliveryId, attemptNo }, { now: () => clock, fetch: fail, ...options })
  /** A new delivery that fails for good at `at` (one attempt). */
  const failsAt = async (at: number, options: AttemptOptions = {}) => {
    clock = at
    return attempt(await delivery(), 1, { maxAttempts: 1, ...options })
  }
  const enabled = async () => (await findWebhookEndpoint(ctx.db, ws, endpointId))?.enabled

  it('does not start the clock for failures less than 12 hours apart', async () => {
    const start = clock
    await failsAt(start)
    await failsAt(start + 11 * HOUR)
    await failsAt(start + 11 * HOUR + DAYS_5)
    expect(await enabled()).toBe(true)
  })

  it('does not start the clock for failures more than 24 hours apart', async () => {
    const start = clock
    await failsAt(start)
    await failsAt(start + 25 * HOUR)
    await failsAt(start + 25 * HOUR + DAYS_5)
    expect(await enabled()).toBe(true)
  })

  it('needs several deliveries: one delivery retried over 12 hours does not count', async () => {
    const start = clock
    const id = await delivery()
    await attempt(id, 1)
    clock = start + 13 * HOUR
    await attempt(id, 2, { maxAttempts: 2 })
    clock = start + 13 * HOUR + DAYS_5
    await attempt(await delivery(), 1, { maxAttempts: 1 })
    expect(await enabled()).toBe(true)
  })

  it('starts the clock at the second failure and disables 5 days after it', async () => {
    const start = clock
    await failsAt(start)
    await failsAt(start + 12 * HOUR)
    expect((await failsAt(start + 12 * HOUR + DAYS_5 - 1))?.disabledEndpoint).toBeUndefined()
    const last = await failsAt(start + 12 * HOUR + DAYS_5)
    expect(last?.disabledEndpoint).toBe(true)
    const row = await findWebhookEndpoint(ctx.db, ws, endpointId)
    expect(row?.failingSince?.getTime()).toBe(start) // the failing period, not the clock
  })

  it('scales the spans and the 5 days in accelerated mode', async () => {
    const scaled = { retryScale: 0.001 }
    const start = clock
    await failsAt(start, scaled)
    await failsAt(start + 12 * HOUR * 0.001, scaled)
    const last = await failsAt(start + (12 * HOUR + DAYS_5) * 0.001, scaled)
    expect(last?.disabledEndpoint).toBe(true)
  })
})
