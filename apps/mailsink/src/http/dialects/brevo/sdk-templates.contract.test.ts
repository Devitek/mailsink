import { type Brevo, BrevoClient, type BrevoError } from '@getbrevo/brevo'
import { messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch, provisionBrevo } from './testing'

// Contract test of the Brevo templates (#162, #170, #171) with the official SDK
// (`@getbrevo/brevo` 6.x): `transactionalEmails.createSmtpTemplate`, `getSmtpTemplates`,
// `getSmtpTemplate`, `updateSmtpTemplate`, `deleteSmtpTemplate`, `sendTestTemplate`,
// `postPreviewSmtpEmailTemplates`, and `sendTransacEmail` with a per-version templateId.

describeDb('Brevo SDK contract: templates', (ctx) => {
  let client: BrevoClient
  const failure = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: BrevoError) => e,
    )

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await provisionBrevo({
      templates: [
        {
          externalId: 1,
          name: 'Base',
          subject: 'Base for {{ contact.FIRSTNAME|default:"you" }}',
          html: '<p>{% for item in params.items %}{{ item.name }};{% endfor %}</p>',
          sender: { email: 'shop@example.com', name: 'Acme' },
        },
      ],
      testContacts: [{ email: 'jane@example.com', attributes: { FIRSTNAME: 'Jane' } }],
    })
    client = new BrevoClient({
      apiKey: seed.brevoKey,
      baseUrl: BREVO_TEST_BASE_URL,
      fetch: brevoFetch,
      maxRetries: 0,
    })
  })
  afterAll(() => stopRuntime())

  it('creates, reads, lists, activates and deletes a template', async () => {
    const t = client.transactionalEmails
    const { id } = await t.createSmtpTemplate({
      templateName: 'Order Confirmation - EN',
      subject: 'Thanks for your purchase !',
      sender: { email: 'shop@example.com', name: 'Acme' },
      htmlContent: '<p>Thanks {{ params.name }}</p>',
      tag: 'orders',
    })
    expect(await t.getSmtpTemplate({ templateId: id })).toMatchObject({
      id,
      name: 'Order Confirmation - EN',
      isActive: false,
      tag: 'orders',
      sender: { email: 'shop@example.com', name: 'Acme' },
      doiTemplate: false,
    })
    const inactive = await t.getSmtpTemplates({ templateStatus: false })
    expect(inactive.templates?.map((x) => x.id)).toEqual([id])
    const all = await t.getSmtpTemplates({ sort: 'asc', limit: 1, offset: 1 })
    expect([all.count, all.templates?.map((x) => x.id)]).toEqual([2, [id]])

    await t.updateSmtpTemplate({ templateId: id, isActive: true })
    const denied = await failure(t.deleteSmtpTemplate({ templateId: id }))
    expect([denied?.statusCode, (denied?.body as { code?: string })?.code]).toEqual([
      405,
      'method_not_allowed',
    ])
    await t.updateSmtpTemplate({ templateId: id, isActive: false })
    await t.deleteSmtpTemplate({ templateId: id })
    const gone = await failure(t.getSmtpTemplate({ templateId: id }))
    expect(gone?.statusCode).toBe(404)
  })

  it('refuses a template with a short htmlContent (400)', async () => {
    const error = await failure(
      client.transactionalEmails.createSmtpTemplate({
        templateName: 'Short',
        subject: 'x',
        sender: { email: 'shop@example.com' },
        htmlContent: '<p>x</p>',
      }),
    )
    expect(error?.statusCode).toBe(400)
  })

  it('sends a per-version templateId with the global one (#162)', async () => {
    const t = client.transactionalEmails
    const { id } = await t.createSmtpTemplate({
      templateName: 'Other',
      subject: 'Other {{ params.n }}',
      sender: { email: 'other@example.com' },
      htmlContent: '<p>Other {{ params.n }}</p>',
      isActive: true,
    })
    // The 6.x SDK types do not list messageVersions[].templateId, Brevo documents it.
    const version = { to: [{ email: 'b@example.com' }], templateId: id, params: { n: 2 } }
    const res = await t.sendTransacEmail({
      templateId: 1,
      params: { items: [{ name: 'Mat' }, { name: 'Block' }] },
      messageVersions: [
        { to: [{ email: 'jane@example.com' }] },
        version as Brevo.SendTransacEmailRequest.MessageVersions.Item,
      ],
    })
    const rows = await ctx.db
      .select()
      .from(messages)
      .where(inArray(messages.providerMessageId, res.messageIds ?? []))
    const byId = new Map(rows.map((r) => [r.providerMessageId, r]))
    const [first, second] = (res.messageIds ?? []).map((m) => byId.get(m))
    expect(first).toMatchObject({ subject: 'Base for Jane', html: '<p>Mat;Block;</p>' })
    expect(second).toMatchObject({
      subject: 'Other 2',
      from: { email: 'other@example.com' },
      templateRef: {
        templateId: id,
        params: { items: [{ name: 'Mat' }, { name: 'Block' }], n: 2 },
      },
    })
    const refused = await failure(
      t.sendTransacEmail({
        sender: { email: 'shop@example.com' },
        subject: 'x',
        textContent: 'x',
        messageVersions: [version as Brevo.SendTransacEmailRequest.MessageVersions.Item],
      }),
    )
    expect(refused?.statusCode).toBe(400)
  })

  it('previews and sends a test to the test contacts', async () => {
    const t = client.transactionalEmails
    const preview = await t.postPreviewSmtpEmailTemplates({
      templateId: 1,
      email: 'jane@example.com',
      params: { items: [{ name: 'Mat' }] },
    } as Brevo.PostPreviewSmtpEmailTemplatesRequest)
    expect(preview).toEqual({
      fromEmail: 'shop@example.com',
      fromName: 'Acme',
      subject: 'Base for Jane',
      html: '<p>Mat;</p>',
    })
    await t.sendTestTemplate({ templateId: 1, body: { emailTo: ['jane@example.com'] } })
    expect((await t.getSmtpTemplate({ templateId: 1 })).testSent).toBe(true)
    const error = await failure(
      t.sendTestTemplate({ templateId: 1, body: { emailTo: ['nobody@example.com'] } }),
    )
    expect([
      error?.statusCode,
      (error?.body as { unexistingEmails?: string[] })?.unexistingEmails,
    ]).toEqual([400, ['nobody@example.com']])
  })
})
