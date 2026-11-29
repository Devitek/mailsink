import { Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { postMessageEventApi } from '../../capture/events'
import { installTestRuntime, request } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

// Contract test of the Brevo content and statistics routes (#169) with the official SDK
// (`@getbrevo/brevo` 6.x): `getTransacEmailContent`, `getEmailEventReport`, `getSmtpReport`
// and `getAggregatedSmtpReport`.

describeDb('Brevo SDK contract: content and statistics', (ctx) => {
  let seed: Awaited<ReturnType<typeof provisionBrevo>>
  let client: BrevoClient
  let messageId = ''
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
    const sent = await client.transactionalEmails.sendTransacEmail({
      sender: { email: 'shop@acme.test' },
      to: [{ email: 'jane@acme.test' }],
      subject: 'Your order',
      htmlContent: '<p>Thanks</p>',
      tags: ['orders'],
    })
    messageId = sent.messageId ?? ''
    const [row] = await ctx.db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.providerMessageId, messageId))
    const id = row?.id ?? ''
    for (const body of [{ type: 'status', status: 'delivered' }, { type: 'opened' }]) {
      const res = await postMessageEventApi({
        request: request(`/capture/messages/${id}/events`, {
          method: 'POST',
          bearer: seed.workspaceKey,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
        params: { id },
      })
      expect(res.status).toBe(202)
    }
  })
  afterAll(() => stopRuntime())

  it('reads the content of a copy by the uuid of the list (getTransacEmailContent)', async () => {
    const list = await client.transactionalEmails.getTransacEmailsList({ messageId })
    const uuid = list.transactionalEmails?.[0]?.uuid ?? ''
    const content = await client.transactionalEmails.getTransacEmailContent({ uuid })
    expect(content).toEqual({
      email: 'jane@acme.test',
      subject: 'Your order',
      date: expect.any(String),
      events: [
        { name: 'delivered', time: expect.any(String) },
        { name: 'opened', time: expect.any(String) },
      ],
      body: '<p>Thanks</p>',
      attachmentCount: 0,
    })
    const missing = await failure(
      client.transactionalEmails.getTransacEmailContent({ uuid: crypto.randomUUID() }),
    )
    expect(missing).toBeInstanceOf(Brevo.NotFoundError)
    expect(missing?.body).toMatchObject({ code: 'document_not_found' })
  })

  it('lists the event log with its filters (getEmailEventReport)', async () => {
    const report = await client.transactionalEmails.getEmailEventReport({
      tags: JSON.stringify(['orders']),
      sort: 'asc',
    })
    expect(report.events?.map((e) => e.event)).toEqual(['delivered', 'opened'])
    expect(report.events?.[0]).toMatchObject({ email: 'jane@acme.test', messageId, tag: 'orders' })
    const opened = await client.transactionalEmails.getEmailEventReport({
      event: 'opened',
      email: 'jane@acme.test',
      days: 1,
    })
    expect(opened.events).toHaveLength(1)
    const tooLong = await failure(client.transactionalEmails.getEmailEventReport({ days: 91 }))
    expect(tooLong).toBeInstanceOf(Brevo.BadRequestError)
    expect(tooLong?.body).toMatchObject({ code: 'out_of_range' })
  })

  it('reports per day and over the period (getSmtpReport, getAggregatedSmtpReport)', async () => {
    const daily = await client.transactionalEmails.getSmtpReport({ days: 2 })
    expect(daily.reports).toHaveLength(2)
    expect(daily.reports?.[0]).toMatchObject({ delivered: 1, opens: 1, uniqueOpens: 1 })
    const total = await client.transactionalEmails.getAggregatedSmtpReport({ tag: 'orders' })
    expect(total).toMatchObject({ delivered: 1, opens: 1, range: expect.stringMatching(/\|/) })
    const both = await failure(
      client.transactionalEmails.getSmtpReport({
        days: 2,
        startDate: '2026-01-01',
        endDate: '2026-01-02',
      }),
    )
    expect(both?.body).toMatchObject({ code: 'invalid_parameter' })
  })
})
