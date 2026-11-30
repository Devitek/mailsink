import { WebhookEndpointInput } from '@mailsink/contracts'
import { findWebhookEndpoint, jobs, listWebhookAttempts, webhookDeliveries } from '@mailsink/db'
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
import { runAttempt } from './attempt'
import { type BatchAttemptOptions, runBatchAttempt } from './batch-attempt'
import type { DeliverBatchPayload } from './batch-jobs'
import { BREVO_BATCH_WINDOW_MS } from './batch-window'
import { createWebhookEndpoint, patchWebhookEndpoint } from './endpoints'
import type { FetchLike } from './send'

// Brevo batched webhooks (D327, https://developers.brevo.com/docs/batch-webhooks).

const SCALE = 0.001

describeDb('Brevo batched webhooks (D327)', (ctx) => {
  let ws = ''
  let con = ''
  let endpointId = ''
  let bodies: unknown[] = []
  let status = 200
  const receiver: FetchLike = async (_url, init) => {
    bodies.push(JSON.parse(String(init.body)))
    return new Response('', { status })
  }

  beforeEach(async () => {
    await ctx.db.delete(jobs)
    bodies = []
    status = 200
    ws = (await createTestWorkspace(ctx.db, { webhookRetryScale: SCALE })).id
    con = (await createTestConnection(ctx.db, ws)).id
    const created = await createWebhookEndpoint(
      ctx.db,
      ws,
      WebhookEndpointInput.parse({
        connectionId: null,
        url: 'https://hooks.example.com/in',
        payloadFormat: 'brevo',
        events: ['opened'],
        batched: true,
      }),
    )
    endpointId = created.id
  })

  async function opened(email = 'jane@example.com') {
    const msg = await createTestMessage(ctx.db, ws, { connectionId: con })
    await createTestRecipients(ctx.db, msg, [{ email }])
    await triggerMessageEvent(ctx.db, ws, msg.id, { type: 'opened' })
  }
  const batchJobs = async () =>
    (await ctx.db.select().from(jobs)).filter((j) => j.kind === 'deliver_webhook_batch')
  const deliveries = () =>
    ctx.db.select().from(webhookDeliveries).where(eq(webhookDeliveries.endpointId, endpointId))
  const run = (payload: DeliverBatchPayload, options: BatchAttemptOptions = {}) =>
    runBatchAttempt(ctx.db, payload, { fetch: receiver, ...options })

  it('collects the events of a window and sends them as one JSON array', async () => {
    const before = Date.now()
    await opened('ann@example.com')
    await opened('bob@example.com')
    const [job, other] = await batchJobs()
    expect(other).toBeUndefined() // one window, one job
    expect(await ctx.db.select().from(jobs).where(eq(jobs.kind, 'deliver_webhook'))).toEqual([])
    const wait = (job?.runAt.getTime() ?? 0) - before
    expect(wait).toBeGreaterThanOrEqual(BREVO_BATCH_WINDOW_MS * SCALE - 50)
    expect(wait).toBeLessThan(BREVO_BATCH_WINDOW_MS * SCALE + 1000)
    const rows = await deliveries()
    expect(new Set(rows.map((d) => d.batchId)).size).toBe(1)

    const outcome = await run(job?.payload as DeliverBatchPayload)
    expect(outcome?.deliveries).toHaveLength(2)
    expect(bodies).toHaveLength(1)
    const [batch] = bodies as Record<string, unknown>[][]
    expect(batch?.map((e) => [e.event, e.email])).toEqual([
      ['opened', 'ann@example.com'],
      ['opened', 'bob@example.com'],
    ])
    for (const row of await deliveries()) {
      expect(row).toMatchObject({ status: 'succeeded', attemptCount: 1, lastStatusCode: 200 })
      expect(await listWebhookAttempts(ctx.db, row.id)).toHaveLength(1)
    }
    // Sent again by a replayed job: nothing happens.
    expect(await run(job?.payload as DeliverBatchPayload)).toBeNull()
    // The window is closed: the next event opens another one.
    await opened()
    expect(await batchJobs()).toHaveLength(2)
  })

  it('retries a batch on the Brevo schedule and stops on a 5xx', async () => {
    await opened()
    const [job] = await batchJobs()
    const payload = job?.payload as DeliverBatchPayload
    status = 429
    const first = await run(payload)
    expect(first?.deliveries[0]).toMatchObject({ status: 'retrying', attemptCount: 1 })
    const next = (await batchJobs()).find((j) => (j.payload as DeliverBatchPayload).attemptNo === 2)
    const delay = (next?.runAt.getTime() ?? 0) - (first?.deliveries[0]?.createdAt.getTime() ?? 0)
    expect(delay).toBeGreaterThan(0)
    expect(delay).toBeLessThan(10 * 60_000) // 10 min scaled by 0.001, plus the test time
    status = 503
    const second = await run(next?.payload as DeliverBatchPayload)
    expect(second?.deliveries[0]).toMatchObject({ status: 'failed', attemptCount: 2 })
  })

  it('splits a window above the batch size into several batches', async () => {
    await opened('a@example.com')
    await opened('b@example.com')
    await opened('c@example.com')
    const [job] = await batchJobs()
    await run(job?.payload as DeliverBatchPayload, { batchSize: 2 })
    const extra = (await batchJobs()).filter((j) => j.id !== job?.id)
    expect(extra).toHaveLength(1)
    await run(extra[0]?.payload as DeliverBatchPayload, { batchSize: 2 })
    expect((bodies as unknown[][]).map((b) => b.length)).toEqual([2, 1])
    expect(new Set((await deliveries()).map((d) => d.batchId)).size).toBe(2)
  })

  it('sends nothing to a disabled endpoint and wraps single sends in an array', async () => {
    await opened()
    const [job] = await batchJobs()
    await patchWebhookEndpoint(ctx.db, ws, endpointId, { enabled: false })
    const stopped = await run(job?.payload as DeliverBatchPayload)
    expect(stopped?.deliveries[0]).toMatchObject({ status: 'failed' })
    expect(bodies).toEqual([])

    // A delivery made before batching was turned on still reaches the endpoint as an array.
    await patchWebhookEndpoint(ctx.db, ws, endpointId, { enabled: true, batched: false })
    await opened('solo@example.com')
    const [single] = (await deliveries()).filter((d) => !d.batchId)
    await patchWebhookEndpoint(ctx.db, ws, endpointId, { batched: true })
    await runAttempt(ctx.db, { deliveryId: single?.id ?? '', attemptNo: 1 }, { fetch: receiver })
    expect(bodies).toEqual([[expect.objectContaining({ email: 'solo@example.com' })]])
    expect((await findWebhookEndpoint(ctx.db, ws, endpointId))?.batched).toBe(true)
  })

  it('refuses batched on another format', async () => {
    await expect(
      createWebhookEndpoint(
        ctx.db,
        ws,
        WebhookEndpointInput.parse({
          connectionId: null,
          url: 'https://hooks.example.com/in',
          payloadFormat: 'resend',
          events: ['email.opened'],
          batched: true,
        }),
      ),
    ).rejects.toMatchObject({ code: 'validation_error' })
  })
})
