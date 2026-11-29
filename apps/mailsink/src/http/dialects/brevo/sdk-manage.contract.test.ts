import { Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { messageRecipients, messages } from '@mailsink/db'
import { createTestSuppression, describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

// Contract test of the Brevo management routes (#172) with the official SDK
// (`@getbrevo/brevo` 6.x): `getBlockedDomains`, `blockNewDomain`, `deleteBlockedDomain`,
// `deleteHardbounces` and `deleteAnSmtpTransactionalLog`.

describeDb('Brevo SDK contract: management routes', (ctx) => {
  let seed: Awaited<ReturnType<typeof provisionBrevo>>
  let client: BrevoClient
  const emails = (c: BrevoClient) => c.transactionalEmails
  const failure = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: BrevoError) => e,
    )
  const send = async (to: string) =>
    (
      await emails(client).sendTransacEmail({
        sender: { email: 'shop@acme.test' },
        to: [{ email: to }],
        subject: 'Hello',
        textContent: 'Hi',
      })
    ).messageId ?? ''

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

  it('blocks a domain, suppresses its recipients, then unblocks it', async () => {
    await emails(client).blockNewDomain({ domain: 'Blocked.test' })
    await emails(client).blockNewDomain({ domain: 'blocked.test' })
    expect(await emails(client).getBlockedDomains()).toEqual({ domains: ['blocked.test'] })
    const messageId = await send('ann@blocked.test')
    const [row] = await ctx.db
      .select({ status: messageRecipients.status, reason: messageRecipients.statusReason })
      .from(messageRecipients)
      .innerJoin(messages, eq(messages.id, messageRecipients.messageId))
      .where(eq(messages.providerMessageId, messageId))
    expect(row).toEqual({ status: 'suppressed', reason: 'on the blocked domain list' })
    await emails(client).deleteBlockedDomain({ domain: 'blocked.test' })
    expect(await emails(client).getBlockedDomains()).toEqual({ domains: [] })
    const again = await failure(emails(client).deleteBlockedDomain({ domain: 'blocked.test' }))
    expect(again).toBeInstanceOf(Brevo.NotFoundError)
    const invalid = await failure(emails(client).blockNewDomain({ domain: 'not a domain' }))
    expect(invalid).toBeInstanceOf(Brevo.BadRequestError)
    expect(invalid?.body).toMatchObject({ code: 'invalid_parameter' })
  })

  it('deletes hard bounces from the blocked contacts (deleteHardbounces)', async () => {
    await createTestSuppression(ctx.db, seed.workspaceId, 'gone@acme.test')
    await createTestSuppression(ctx.db, seed.workspaceId, 'spam@acme.test', 'complained')
    await emails(client).deleteHardbounces({ contactEmail: 'gone@acme.test' })
    await emails(client).deleteHardbounces({})
    const left = await emails(client).getTransacBlockedContacts()
    expect(left.contacts?.map((c) => c.email)).toEqual(['spam@acme.test'])
    const order = await failure(
      emails(client).deleteHardbounces({ startDate: '2026-02-01', endDate: '2026-01-01' }),
    )
    expect(order).toBeInstanceOf(Brevo.BadRequestError)
  })

  it('deletes transactional logs by message id or address (deleteAnSmtpTransactionalLog)', async () => {
    const first = await send('log@acme.test')
    await send('log@acme.test')
    await emails(client).deleteAnSmtpTransactionalLog({ identifier: first })
    expect((await emails(client).getTransacEmailsList({ messageId: first })).count).toBe(0)
    await emails(client).deleteAnSmtpTransactionalLog({
      identifier: 'log@acme.test',
      from_date: '2026-01-01',
    })
    expect((await emails(client).getTransacEmailsList({ email: 'log@acme.test' })).count).toBe(0)
    const missing = await failure(
      emails(client).deleteAnSmtpTransactionalLog({ identifier: 'log@acme.test' }),
    )
    expect(missing).toBeInstanceOf(Brevo.NotFoundError)
    const invalid = await failure(
      emails(client).deleteAnSmtpTransactionalLog({ identifier: 'not-an-id' }),
    )
    expect(invalid).toBeInstanceOf(Brevo.BadRequestError)
  })
})
