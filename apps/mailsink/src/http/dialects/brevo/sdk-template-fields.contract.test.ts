// Contract test (#190, D316 to D318): template fields with an effect through the official
// Brevo SDK (`@getbrevo/brevo` 6.x): `htmlUrl`, `attachmentUrl`, `toField`, the `{{ mirror }}`
// link and the `sendTest` daily cap.
import { Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { type FileServer, file, startFileServer } from '@mailsink/core/file-server-testing'
import { attachments, messageRecipients, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

describeDb('Brevo SDK contract: template fields', (ctx) => {
  let client: BrevoClient
  let files: FileServer

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await provisionBrevo({
      testContacts: [{ email: 'jane@example.com', attributes: { FNAME: 'Jane', LNAME: 'Doe' } }],
    })
    files = await startFileServer({
      '/welcome.html': file('<p>Hi {{ params.name }}, <a href="{{ mirror }}">view</a></p>'),
      '/terms.pdf': file('%PDF-1', 'application/pdf'),
    })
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

  it('creates from htmlUrl and sends with the attachment, toField and mirror link', async () => {
    const t = client.transactionalEmails
    const { id } = await t.createSmtpTemplate({
      templateName: 'Welcome',
      subject: 'Welcome',
      sender: { email: 'shop@example.com' },
      htmlUrl: files.url('/welcome.html'),
      attachmentUrl: files.url('/terms.pdf'),
      toField: '{FNAME} {LNAME}',
      isActive: true,
    })
    expect((await t.getSmtpTemplate({ templateId: id })).htmlContent).toContain('{{ mirror }}')
    const res = await t.sendTransacEmail({
      templateId: id,
      to: [{ email: 'jane@example.com' }],
      params: { name: 'Jane' },
    })
    const [message] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, String(res.messageId)))
    const msgId = message?.id ?? ''
    expect(message?.html).toContain(`/w/`)
    expect(message?.html).toContain(`?m=${msgId}">view</a>`)
    const [rcpt] = await ctx.db
      .select()
      .from(messageRecipients)
      .where(eq(messageRecipients.messageId, msgId))
    expect(rcpt?.name).toBe('Jane Doe')
    const rows = await ctx.db.select().from(attachments).where(eq(attachments.messageId, msgId))
    expect(rows.map((r) => [r.filename, r.sizeBytes])).toEqual([['terms.pdf', 6]])
  })

  it('answers 400 when htmlUrl cannot be fetched', async () => {
    const error = await client.transactionalEmails
      .createSmtpTemplate({
        templateName: 'Broken',
        subject: 'Broken',
        sender: { email: 'shop@example.com' },
        htmlUrl: files.url('/missing.html'),
      })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Brevo.BadRequestError)
    expect((error as BrevoError).body).toMatchObject({
      code: 'invalid_parameter',
      message: expect.stringMatching(/^htmlUrl: Unable to fetch htmlUrl/),
    })
  })

  it('refuses a sendTest past 50 test emails a day', async () => {
    const t = client.transactionalEmails
    const { id } = await t.createSmtpTemplate({
      templateName: 'Test',
      subject: 'Test',
      sender: { email: 'shop@example.com' },
      htmlContent: '<p>Test body</p>',
    })
    for (let i = 0; i < 50; i++) await t.sendTestTemplate({ templateId: id, body: {} })
    const error = await t.sendTestTemplate({ templateId: id, body: {} }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Brevo.BadRequestError)
    expect((error as BrevoError).body).toEqual({
      code: 'invalid_parameter',
      message: 'You can not send more than 50 test emails per day',
    })
  })
})
