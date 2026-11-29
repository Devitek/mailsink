import { BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

// Contract test of Brevo scheduled sends (#163, D303) with the official SDK
// (`@getbrevo/brevo` 6.x): `sendTransacEmail` with `scheduledAt`, `getScheduledEmailById`
// and `deleteScheduledEmailById`.

const HOUR = 3_600_000

describeDb('Brevo SDK contract: scheduled sends', (ctx) => {
  let client: BrevoClient
  const failure = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: BrevoError) => e,
    )

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await provisionBrevo()
    client = new BrevoClient({
      apiKey: seed.brevoKey,
      baseUrl: BREVO_TEST_BASE_URL,
      fetch: brevoFetch,
      maxRetries: 0,
    })
  })
  afterAll(() => stopRuntime())

  const schedule = (extra: Record<string, unknown> = {}) =>
    client.transactionalEmails.sendTransacEmail({
      sender: { email: 'shop@acme.test', name: 'Acme' },
      subject: 'Your reminder',
      textContent: 'See you',
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
      ...extra,
    })

  it('schedules a batch, reads its status, then deletes it', async () => {
    const sent = await schedule({
      messageVersions: [{ to: [{ email: 'a@acme.test' }] }, { to: [{ email: 'b@acme.test' }] }],
    }).withRawResponse()
    expect(sent.rawResponse.status).toBe(202)
    const { messageIds, batchId } = sent.data as { messageIds: string[]; batchId: string }
    expect(messageIds).toHaveLength(2)

    const batch = await client.transactionalEmails.getScheduledEmailById({ identifier: batchId })
    expect(batch).toMatchObject({ count: 1, batches: [{ status: 'queued' }] })
    const one = await client.transactionalEmails.getScheduledEmailById({
      identifier: messageIds[0] ?? '',
    })
    expect(one).toMatchObject({ status: 'queued' })

    await client.transactionalEmails.deleteScheduledEmailById({ identifier: batchId })
    const gone = await failure(
      client.transactionalEmails.getScheduledEmailById({ identifier: batchId }),
    )
    expect(gone?.statusCode).toBe(404)
    expect(gone?.body).toMatchObject({ code: 'document_not_found' })
  })

  it('cancels one message by messageId and answers Brevo errors', async () => {
    const sent = await schedule({ to: [{ email: 'c@acme.test' }] })
    const messageId = sent.messageId ?? ''
    await client.transactionalEmails.deleteScheduledEmailById({ identifier: messageId })
    const twice = await failure(
      client.transactionalEmails.deleteScheduledEmailById({ identifier: messageId }),
    )
    expect(twice?.statusCode).toBe(404)
    const bad = await failure(
      client.transactionalEmails.getScheduledEmailById({ identifier: 'not-an-id' }),
    )
    expect(bad?.statusCode).toBe(400)
    expect(bad?.body).toMatchObject({ code: 'invalid_parameter' })
    const far = await failure(
      schedule({
        to: [{ email: 'c@acme.test' }],
        scheduledAt: new Date(Date.now() + 100 * HOUR).toISOString(),
      }),
    )
    expect(far?.statusCode).toBe(400)
  })
})
