import {
  BrevoCreateTemplateRequest,
  BrevoListTemplatesQuery,
  BrevoSendRequest,
  type BrevoSendRequestInput,
  BrevoUpdateTemplateRequest,
  TestContactInput,
} from '@mailsink/contracts'
import { messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { beforeAll, expect, it } from 'vitest'
import type { IngestTarget } from '../../ingestion/normalize'
import { seedTarget } from '../../ingestion/testing/fixtures'
import { createTestContact } from '../../test-contacts/service'
import { sendBrevoEmail } from './send'
import { previewBrevoTemplate, sendBrevoTemplateTest } from './template-actions'
import {
  createBrevoTemplate,
  deleteBrevoTemplate,
  getBrevoTemplate,
  listBrevoTemplates,
  updateBrevoTemplate,
} from './templates'

describeDb('Brevo dialect: templates', (ctx) => {
  let target: IngestTarget
  let id = 0
  const deps = () => ({ db: ctx.db, maxMessageBytes: 1 << 20 })
  const send = (input: BrevoSendRequestInput) =>
    sendBrevoEmail(deps(), target, BrevoSendRequest.parse(input))

  beforeAll(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'brevo' }
    await createTestContact(
      ctx.db,
      target.workspaceId,
      TestContactInput.parse({ email: 'Jane@Acme.test', attributes: { FIRSTNAME: 'Jane' } }),
    )
    ;({ id } = await createBrevoTemplate(
      ctx.db,
      target.workspaceId,
      BrevoCreateTemplateRequest.parse({
        templateName: 'Welcome',
        subject: 'Hi {{ contact.FIRSTNAME|default:"there" }}',
        sender: { email: 'shop@acme.test', name: 'Acme' },
        htmlContent: '<p>{% if params.vip %}VIP {% endif %}{{ contact.EMAIL }}</p>',
        tag: 'welcome',
      }),
    ))
  })

  it('creates an inactive template, readable by id, listed and filtered by status', async () => {
    const one = await getBrevoTemplate(ctx.db, target.workspaceId, id)
    expect(one).toMatchObject({
      id,
      name: 'Welcome',
      isActive: false,
      testSent: false,
      sender: { email: 'shop@acme.test', name: 'Acme' },
      tag: 'welcome',
      replyTo: '',
      toField: '',
      doiTemplate: false,
    })
    const list = (q: Record<string, string>) =>
      listBrevoTemplates(ctx.db, target.workspaceId, BrevoListTemplatesQuery.parse(q))
    expect((await list({})).count).toBe(1)
    expect((await list({ templateStatus: 'true' })).templates).toEqual([])
    expect((await list({ templateStatus: 'false' })).templates[0]).not.toHaveProperty('doiTemplate')
  })

  it('refuses to send an inactive template, then sends it once activated', async () => {
    await expect(send({ to: [{ email: 'jane@acme.test' }], templateId: id })).rejects.toMatchObject(
      {
        status: 400,
        message: `Template ID ${id} is not active`,
      },
    )
    await updateBrevoTemplate(
      ctx.db,
      target.workspaceId,
      id,
      BrevoUpdateTemplateRequest.parse({ isActive: true }),
    )
    const { response } = await send({
      to: [{ email: 'jane@acme.test' }],
      templateId: id,
      params: { vip: true },
    })
    const { messageId } = response.body as { messageId: string }
    const [row] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.providerMessageId, messageId))
    expect(row?.subject).toBe('Hi Jane')
  })

  it('refuses to delete an active template (405)', async () => {
    await expect(deleteBrevoTemplate(ctx.db, target.workspaceId, id)).rejects.toMatchObject({
      status: 405,
    })
  })

  it('previews with params and a test contact', async () => {
    const preview = await previewBrevoTemplate({ db: ctx.db }, target.workspaceId, {
      templateId: id,
      email: 'jane@acme.test',
      params: { vip: true },
    })
    expect(preview).toEqual({
      fromEmail: 'shop@acme.test',
      fromName: 'Acme',
      subject: 'Hi Jane',
      html: '<p>VIP jane@acme.test</p>',
    })
    await expect(
      previewBrevoTemplate({ db: ctx.db }, target.workspaceId, {
        templateId: id,
        email: 'nobody@acme.test',
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('sends a test to the test list and marks the template', async () => {
    await expect(
      sendBrevoTemplateTest(deps(), target, id, { emailTo: ['nobody@acme.test'] }),
    ).rejects.toMatchObject({ details: { brevo: { unexistingEmails: ['nobody@acme.test'] } } })
    await sendBrevoTemplateTest(deps(), target, id, {})
    expect((await getBrevoTemplate(ctx.db, target.workspaceId, id)).testSent).toBe(true)
  })

  it('deletes an inactive template, then answers 404', async () => {
    await updateBrevoTemplate(ctx.db, target.workspaceId, id, { isActive: false })
    await deleteBrevoTemplate(ctx.db, target.workspaceId, id)
    await expect(getBrevoTemplate(ctx.db, target.workspaceId, id)).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})
