// Contract tests (#161, #174): url attachments and the send rules, through the official
// Brevo SDK (`@getbrevo/brevo` 6.x).
import { Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { type FileServer, file, startFileServer } from '@mailsink/core/file-server-testing'
import { attachments, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

const base = {
  sender: { email: 'billing@example.com', name: 'Acme' },
  to: [{ email: 'jane@example.com' }],
  subject: 'Invoice',
  htmlContent: '<p>Attached</p>',
}

describeDb('Brevo SDK contract: send rules', (ctx) => {
  let client: BrevoClient
  let files: FileServer
  const send = (request: Brevo.SendTransacEmailRequest) =>
    client.transactionalEmails.sendTransacEmail(request)
  const refusal = async (request: Brevo.SendTransacEmailRequest) => {
    const error = await send(request).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Brevo.BadRequestError)
    return (error as BrevoError).body as { code: string; message: string }
  }

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await provisionBrevo()
    files = await startFileServer({ '/invoice.pdf': file('%PDF-1', 'application/pdf') })
    client = new BrevoClient({
      apiKey: seed.brevoKey,
      baseUrl: BREVO_TEST_BASE_URL,
      fetch: brevoFetch,
      maxRetries: 0,
    })
  })
  afterAll(async () => {
    await files.close()
    await stopRuntime()
  })

  it('fetches a url attachment and stores the file', async () => {
    const res = await send({ ...base, attachment: [{ url: files.url('/invoice.pdf') }] })
    const [message] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, String(res.messageId)))
    const rows = await ctx.db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, message?.id ?? ''))
    expect(rows.map((r) => [r.filename, r.contentType, r.sizeBytes])).toEqual([
      ['invoice.pdf', 'application/pdf', 6],
    ])
  })

  it('answers 400 when the url cannot be fetched or the extension is refused', async () => {
    const missing = await refusal({ ...base, attachment: [{ url: files.url('/missing.pdf') }] })
    expect(missing).toMatchObject({ code: 'invalid_parameter' })
    expect(missing.message).toMatch(/^attachment\.0\.url: Unable to fetch/)
    const exe = await refusal({ ...base, attachment: [{ name: 'run.exe', content: 'TVo=' }] })
    expect(exe.code).toBe('invalid_parameter')
  })

  it('refuses sender.id, standard headers, non-boolean tracking flags and large params', async () => {
    expect(await refusal({ ...base, sender: { id: 3 } })).toMatchObject({
      code: 'invalid_parameter',
      message: expect.stringMatching(/^sender\.id: Sender id 3 not found/),
    })
    expect(await refusal({ ...base, headers: { Subject: 'x' } })).toMatchObject({
      code: 'invalid_parameter',
    })
    const to = [{ email: 'jane@example.com', removeTrackingPixel: 'yes' as unknown as boolean }]
    expect((await refusal({ ...base, to })).code).toBe('invalid_parameter')
    const params = { blob: 'x'.repeat(101 * 1024) }
    expect((await refusal({ ...base, params })).code).toBe('out_of_range')
  })

  it('accepts tracking booleans and converts header names to Title-Case', async () => {
    const res = await send({
      ...base,
      to: [{ email: 'jane@example.com', contactPixelTrackingConsent: true }],
      headers: { 'x-mailin-custom': 'order-42' },
    })
    const [message] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, String(res.messageId)))
    expect(message?.headers).toMatchObject({ 'X-Mailin-Custom': 'order-42' })
  })
})
