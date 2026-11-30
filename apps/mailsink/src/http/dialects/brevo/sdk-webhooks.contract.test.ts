import { Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { listWebhookEndpointViews } from '@mailsink/core'
import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

// Contract test of Brevo's webhook management API (#175, D328) with the official SDK
// (`@getbrevo/brevo` 6.x, `webhooks` client): create, list, get, update, delete, the
// transactional-only rule and the 40-webhook limit.

describeDb('Brevo SDK contract: webhooks', (ctx) => {
  let seed: Awaited<ReturnType<typeof provisionBrevo>>
  let client: BrevoClient
  const failure = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: BrevoError) => e,
    )

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    seed = await provisionBrevo()
    client = new BrevoClient({
      apiKey: seed.brevoKey,
      baseUrl: BREVO_TEST_BASE_URL,
      fetch: brevoFetch,
      maxRetries: 0,
    })
  })
  afterAll(() => stopRuntime())

  it('creates, reads, updates and deletes a webhook seen by the UI as an endpoint', async () => {
    const { id } = await client.webhooks.createWebhook({
      url: 'https://hooks.example.com/brevo',
      description: 'Acme deliveries',
      events: ['delivered', 'hardBounce', 'request'],
      type: 'transactional',
      auth: { type: 'bearer', token: 'client-token' },
      headers: [{ key: 'client-id', value: 'acme' }],
      batched: true,
    })
    expect(id).toBeTypeOf('number')
    const one = await client.webhooks.getWebhook({ webhookId: id })
    expect(one).toMatchObject({
      id,
      url: 'https://hooks.example.com/brevo',
      description: 'Acme deliveries',
      events: ['request', 'delivered', 'hardBounce'],
      type: 'transactional',
      auth: { type: 'bearer', token: 'client-token' },
      headers: [{ key: 'client-id', value: 'acme' }],
      batched: true,
    })
    expect(one.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)

    // Same row for the UI and the Capture API: a brevo endpoint scoped to the connection.
    const { data } = await listWebhookEndpointViews(ctx.db, seed.workspaceId, {})
    expect(data.find((e) => e.numericId === id)).toMatchObject({
      connectionId: seed.brevoConnectionId,
      payloadFormat: 'brevo',
      batched: true,
      brevoAuth: { type: 'bearer' },
    })

    await client.webhooks.updateWebhook({
      webhookId: id,
      url: 'https://acme:s3cret@hooks.example.com/v2',
      events: ['opened'],
      batched: false,
      auth: {},
    })
    const updated = await client.webhooks.getWebhook({ webhookId: id })
    expect(updated).toMatchObject({ url: 'https://acme:s3cret@hooks.example.com/v2' })
    expect(updated.events).toEqual(['opened'])
    expect(updated.auth).toBeUndefined()
    expect(updated.batched).toBeUndefined()

    const second = await client.webhooks.createWebhook({
      url: 'https://hooks.example.com/second',
      events: ['click'],
    })
    const desc = await client.webhooks.getWebhooks()
    expect(desc.webhooks.map((w) => w.id)).toEqual([second.id, id])
    const asc = await client.webhooks.getWebhooks({ sort: 'asc' })
    expect(asc.webhooks.map((w) => w.id)).toEqual([id, second.id])
    expect((await client.webhooks.getWebhooks({ type: 'marketing' })).webhooks).toEqual([])

    await client.webhooks.deleteWebhook({ webhookId: id })
    await client.webhooks.deleteWebhook({ webhookId: second.id })
    const gone = await failure(client.webhooks.getWebhook({ webhookId: id }))
    expect(gone).toBeInstanceOf(Brevo.NotFoundError)
    expect(gone?.body).toMatchObject({ code: 'document_not_found' })
  })

  it('refuses marketing, inbound, sms, missing events and a bad auth (400)', async () => {
    const bad = async (request: Parameters<BrevoClient['webhooks']['createWebhook']>[0]) => {
      const error = await failure(client.webhooks.createWebhook(request))
      expect(error).toBeInstanceOf(Brevo.BadRequestError)
      return error?.body as { code: string; message: string }
    }
    const url = 'https://hooks.example.com/x'
    expect(await bad({ url, events: ['opened'], type: 'marketing' })).toMatchObject({
      code: 'invalid_parameter',
      message: expect.stringContaining('transactional'),
    })
    await bad({ url, type: 'inbound', domain: 'inbound.example.com' })
    await bad({ url, events: ['opened'], channel: 'sms' })
    expect(await bad({ url })).toMatchObject({ code: 'missing_parameter' })
    await bad({ url, events: ['listAddition'] })
    await bad({ url, events: ['opened'], auth: { type: 'digest', token: 't' } })
    await bad({ url: 'not a url', events: ['opened'] })
    const unknown = await failure(client.webhooks.getWebhook({ webhookId: 999_999 }))
    expect(unknown).toBeInstanceOf(Brevo.NotFoundError)
  })

  it('limits an account to 40 webhooks', async () => {
    for (let i = 0; i < 40; i++) {
      await client.webhooks.createWebhook({
        url: `https://hooks.example.com/${i}`,
        events: ['opened'],
      })
    }
    const error = await failure(
      client.webhooks.createWebhook({ url: 'https://hooks.example.com/41', events: ['opened'] }),
    )
    expect(error).toBeInstanceOf(Brevo.BadRequestError)
    expect(error?.body).toMatchObject({ message: expect.stringMatching(/limited to 40/) })
  })
})
