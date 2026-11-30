import { WebhookEndpointInput, WebhookEndpointPatch } from '@mailsink/contracts'
import {
  findWebhookEndpoint,
  jobs,
  listWebhookAttempts,
  webhookDeliveries,
  workspaces,
} from '@mailsink/db'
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
import { BREVO_PAUSE_MS, ENDPOINT_DISABLED_ERROR } from './attempt-gate'
import { RESEND_DISABLE_AFTER_MS } from './auto-disable'
import { replayWebhookDelivery } from './deliveries'
import { createWebhookEndpoint, patchWebhookEndpoint, removeWebhookEndpoint } from './endpoints'
import { sendTestWebhook } from './sample-send'
import type { FetchLike } from './send'

type Format = 'brevo' | 'resend' | 'unified'

describeDb('attempts of disabled and paused endpoints (D310, D312, D313)', (ctx) => {
  let ws = ''
  let con = ''
  let clock = Date.parse('2026-11-23T10:00:00Z')
  let calls = 0
  const answer =
    (...statuses: (number | Error)[]): FetchLike =>
    async () => {
      calls++
      const next = statuses.length > 1 ? statuses.shift() : statuses[0]
      if (next instanceof Error) throw next
      return new Response('ok', { status: next ?? 200 })
    }

  beforeEach(async () => {
    await ctx.db.delete(jobs)
    calls = 0
    ws = (await createTestWorkspace(ctx.db)).id
    con = (await createTestConnection(ctx.db, ws)).id
  })

  const endpoint = (payloadFormat: Format) =>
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
  const patch = (id: string, body: unknown) =>
    patchWebhookEndpoint(ctx.db, ws, id, WebhookEndpointPatch.parse(body))

  async function openedDelivery() {
    const msg = await createTestMessage(ctx.db, ws, { connectionId: con })
    await createTestRecipients(ctx.db, msg, [{ email: 'jane@example.com' }])
    const { deliveries } = await triggerMessageEvent(ctx.db, ws, msg.id, { type: 'opened' })
    const own = deliveries.find((d) => d.delivery.canonicalEvent === 'email.opened')
    if (!own) throw new Error('no delivery')
    return own.delivery.id
  }
  const attempt = (deliveryId: string, attemptNo: number, options: AttemptOptions = {}) =>
    runAttempt(ctx.db, { deliveryId, attemptNo }, { now: () => clock, ...options })
  const deliveryRow = async (id: string) =>
    (await ctx.db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, id)))[0]

  it.each<Format>(['resend', 'brevo', 'unified'])(
    'stops the remaining attempts once a %s endpoint is disabled by hand',
    async (format) => {
      const own = await endpoint(format)
      const id = await openedDelivery()
      await attempt(id, 1, { fetch: answer(429) })
      expect((await deliveryRow(id))?.status).toBe('retrying')
      const disabled = await patch(own.id, { enabled: false })
      expect(disabled).toMatchObject({ enabled: false, disabledReason: 'manual' })
      expect(disabled.disabledAt).not.toBeNull()

      const jobsBefore = (await ctx.db.select().from(jobs)).length
      const stopped = await attempt(id, 2, { fetch: answer(200) })
      expect(calls).toBe(1) // the first attempt only: nothing sent once disabled
      expect(stopped?.attempt).toMatchObject({ error: ENDPOINT_DISABLED_ERROR, durationMs: 0 })
      expect(await deliveryRow(id)).toMatchObject({
        status: 'failed',
        attemptCount: 2,
        nextAttemptAt: null,
      })
      expect(await ctx.db.select().from(jobs)).toHaveLength(jobsBefore) // no next attempt
    },
  )

  it('refuses to replay a delivery to a disabled endpoint (409)', async () => {
    const own = await endpoint('resend')
    const id = await openedDelivery()
    await attempt(id, 1, { fetch: answer(200) })
    await patch(own.id, { enabled: false })
    await expect(replayWebhookDelivery(ctx.db, ws, id, { mode: 'resign' })).rejects.toMatchObject({
      code: 'conflict',
    })
  })

  it('stops a deleted endpoint: its deliveries are gone with it', async () => {
    const own = await endpoint('brevo')
    const id = await openedDelivery()
    await removeWebhookEndpoint(ctx.db, ws, own.id)
    expect(await attempt(id, 1, { fetch: answer(200) })).toBeNull()
    expect(calls).toBe(0)
  })

  it('stores why a failing Resend endpoint was disabled and stops its other deliveries', async () => {
    const own = await endpoint('resend')
    const once: AttemptOptions = { fetch: answer(500), maxAttempts: 1 }
    const start = clock
    const pending = await openedDelivery()
    await attempt(await openedDelivery(), 1, once)
    clock = start + 12 * 3_600_000 // a second failure 12 h later starts Svix's clock (D326)
    await attempt(await openedDelivery(), 1, once)
    clock += RESEND_DISABLE_AFTER_MS
    const last = await attempt(await openedDelivery(), 1, once)
    expect(last?.disabledEndpoint).toBe(true)
    const row = await findWebhookEndpoint(ctx.db, ws, own.id)
    expect(row).toMatchObject({ enabled: false, disabledReason: 'failing' })
    expect(row?.failingSince?.getTime()).toBe(start)
    expect(row?.disabledAt?.getTime()).toBe(clock)

    await attempt(pending, 1, { fetch: answer(200) })
    expect((await deliveryRow(pending))?.status).toBe('failed')

    // Re-enabled: reason cleared, and the failures before it no longer count.
    const back = await patch(own.id, { enabled: true })
    expect(back).toMatchObject({ disabledReason: null, failingSince: null, disabledAt: null })
    clock += 1000
    const again = await attempt(await openedDelivery(), 1, once)
    expect(again?.disabledEndpoint).toBeUndefined()
    expect((await findWebhookEndpoint(ctx.db, ws, own.id))?.enabled).toBe(true)
  })

  it('pauses a Brevo endpoint that does not answer for 10 minutes', async () => {
    const own = await endpoint('brevo')
    const first = await openedDelivery()
    const second = await openedDelivery()
    await attempt(first, 1, { fetch: answer(new Error('ECONNREFUSED')) })
    const paused = await findWebhookEndpoint(ctx.db, ws, own.id)
    expect(paused?.pausedUntil?.getTime()).toBe(clock + BREVO_PAUSE_MS)

    // Another delivery during the pause: no attempt, the same job at the end of the pause.
    await ctx.db.delete(jobs)
    expect(await attempt(second, 1, { fetch: answer(200) })).toBeNull()
    expect(calls).toBe(1)
    expect((await listWebhookAttempts(ctx.db, second)).length).toBe(0)
    const [job] = await ctx.db.select().from(jobs)
    expect(job?.runAt.getTime()).toBe(clock + BREVO_PAUSE_MS)
    expect((await deliveryRow(second))?.nextAttemptAt?.getTime()).toBe(clock + BREVO_PAUSE_MS)

    clock += BREVO_PAUSE_MS
    expect((await attempt(second, 1, { fetch: answer(200) }))?.delivery.status).toBe('succeeded')
  })

  it('pauses only on a missing answer, and never the other formats', async () => {
    const brevo = await endpoint('brevo')
    await attempt(await openedDelivery(), 1, { fetch: answer(429) })
    expect((await findWebhookEndpoint(ctx.db, ws, brevo.id))?.pausedUntil).toBeNull()
    await patch(brevo.id, { enabled: false })
    const resend = await endpoint('resend')
    await attempt(await openedDelivery(), 1, { fetch: answer(new Error('ECONNREFUSED')) })
    expect((await findWebhookEndpoint(ctx.db, ws, resend.id))?.pausedUntil).toBeNull()
  })

  it('uses the workspace retry scale over the global one (D313)', async () => {
    await endpoint('brevo')
    await ctx.db.update(workspaces).set({ webhookRetryScale: 0.01 }).where(eq(workspaces.id, ws))
    const outcome = await attempt(await openedDelivery(), 1, {
      fetch: answer(new Error('ECONNREFUSED')),
      retryScale: 1,
    })
    expect((outcome?.delivery.nextAttemptAt?.getTime() ?? 0) - clock).toBe(6_000)
    const row = await findWebhookEndpoint(ctx.db, ws, outcome?.endpoint.id ?? '')
    expect((row?.pausedUntil?.getTime() ?? 0) - clock).toBe(6_000)
  })

  it('fans nothing out to a disabled endpoint but still sends it a test', async () => {
    const own = await endpoint('unified')
    await patch(own.id, { enabled: false })
    await expect(openedDelivery()).rejects.toThrow('no delivery')
    const test = await sendTestWebhook(ctx.db, ws, own.id, undefined, { fetch: answer(200) })
    expect(test.status).toBe('succeeded')
  })
})
