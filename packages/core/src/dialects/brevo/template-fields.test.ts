import {
  BrevoCreateTemplateRequest,
  BrevoSendRequest,
  BrevoUpdateTemplateRequest,
  TestContactInput,
} from '@mailsink/contracts'
import { attachments, messages, templates } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { IngestTarget } from '../../ingestion/normalize'
import { DEFAULT_REMOTE_ATTACHMENTS } from '../../ingestion/remote-fetch'
import { type FileServer, file, startFileServer } from '../../ingestion/testing/file-server'
import { seedTarget } from '../../ingestion/testing/fixtures'
import { createTestContact } from '../../test-contacts/service'
import { sendBrevoEmail } from './send'
import { BREVO_TEST_LIST_MAX, sendBrevoTemplateTest } from './template-actions'
import { createBrevoTemplate, getBrevoTemplate, updateBrevoTemplate } from './templates'

// Template fields with an effect (#190, D316 to D318): `htmlUrl`, `attachmentUrl`, the link
// variables and the `sendTest` daily cap.

describeDb('Brevo template fields', (ctx) => {
  let target: IngestTarget
  let server: FileServer
  const remote = { ...DEFAULT_REMOTE_ATTACHMENTS, timeoutMs: 2000 }
  const fetchOpts = { maxBytes: 64 * 1024, remote }
  const deps = () => ({ db: ctx.db, maxMessageBytes: 64 * 1024, remoteAttachments: remote })
  const create = (patch: Record<string, unknown>, opts = fetchOpts) =>
    createBrevoTemplate(
      ctx.db,
      target.workspaceId,
      BrevoCreateTemplateRequest.parse({
        templateName: 'Terms',
        subject: 'Terms',
        sender: { email: 'shop@acme.test' },
        isActive: true,
        ...patch,
      }),
      opts,
    )
  const stored = async (providerIds: string[]) =>
    ctx.db.select().from(messages).where(inArray(messages.providerMessageId, providerIds))

  beforeAll(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'brevo' }
    server = await startFileServer({
      '/t/welcome.html': file('<p>Hello {{ params.name }}</p>', 'text/html'),
      '/files/terms.pdf': file('%PDF-1', 'application/pdf'),
    })
  })
  afterAll(() => server.close())

  it('downloads htmlUrl on create and update, htmlContent winning over it', async () => {
    const { id } = await create({ htmlUrl: server.url('/t/welcome.html') })
    expect((await getBrevoTemplate(ctx.db, target.workspaceId, id)).htmlContent).toBe(
      '<p>Hello {{ params.name }}</p>',
    )
    const update = (body: Record<string, unknown>) =>
      updateBrevoTemplate(
        ctx.db,
        target.workspaceId,
        id,
        BrevoUpdateTemplateRequest.parse(body),
        fetchOpts,
      )
    await update({ htmlUrl: server.url('/t/welcome.html'), htmlContent: '<p>Inline body</p>' })
    expect((await getBrevoTemplate(ctx.db, target.workspaceId, id)).htmlContent).toBe(
      '<p>Inline body</p>',
    )
    await expect(update({ htmlUrl: server.url('/t/missing.html') })).rejects.toMatchObject({
      status: 400,
      details: { issues: [{ path: ['htmlUrl'] }] },
    })
  })

  it('stores a placeholder html when downloading is off', async () => {
    const { id } = await create(
      { htmlUrl: 'https://files.acme.test/t.html' },
      { ...fetchOpts, remote: { ...remote, enabled: false } },
    )
    const { htmlContent } = await getBrevoTemplate(ctx.db, target.workspaceId, id)
    expect(htmlContent).toContain('htmlUrl not fetched')
  })

  it('attaches the attachmentUrl file to every send of the template', async () => {
    const url = server.url('/files/terms.pdf')
    const { id } = await create({ htmlContent: '<p>See the terms</p>', attachmentUrl: url })
    const [row] = await ctx.db.select().from(templates).where(eq(templates.externalId, id))
    expect(row?.attachmentUrl).toBe(url)
    const { response } = await sendBrevoEmail(
      deps(),
      target,
      BrevoSendRequest.parse({ templateId: id, to: [{ email: 'jane@acme.test' }] }),
    )
    const [message] = await stored([(response.body as { messageId: string }).messageId])
    const files = await ctx.db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, message?.id ?? ''))
    expect(files.map((f) => [f.filename, f.sizeBytes])).toEqual([['terms.pdf', 6]])
    expect(message?.metadata).toMatchObject({
      brevo: { remoteAttachments: [{ url, fetched: true }] },
    })
  })

  it('links {{ mirror }} to the stored message', async () => {
    const { id } = await create({ htmlContent: '<a href="{{ mirror }}">View online</a>' })
    const { response } = await sendBrevoEmail(
      deps(),
      target,
      BrevoSendRequest.parse({ templateId: id, to: [{ email: 'jane@acme.test' }] }),
      undefined,
      { workspaceSlug: 'acme' },
    )
    const [message] = await stored([(response.body as { messageId: string }).messageId])
    expect(message?.html).toBe(
      `<a href="http://localhost:3000/w/acme?m=${message?.id}">View online</a>`,
    )
  })

  it('caps sendTest at 50 test emails a day per connection, sending nothing past it', async () => {
    const { id } = await create({ htmlContent: '<p>Test body</p>' })
    const emails = Array.from({ length: 30 }, (_, i) => `tester${i}@acme.test`)
    for (const email of emails) {
      await createTestContact(ctx.db, target.workspaceId, TestContactInput.parse({ email }))
    }
    const count = async () =>
      (
        await ctx.db.select().from(messages).where(eq(messages.workspaceId, target.workspaceId))
      ).filter((m) => (m.metadata as { brevo?: { test?: boolean } } | null)?.brevo?.test).length
    await sendBrevoTemplateTest(deps(), target, id, { emailTo: emails })
    await expect(
      sendBrevoTemplateTest(deps(), target, id, { emailTo: emails.slice(0, 21) }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'You can not send more than 50 test emails per day',
      details: { brevo: { code: 'invalid_parameter' } },
    })
    expect(await count()).toBe(30)
    await sendBrevoTemplateTest(deps(), target, id, { emailTo: emails.slice(0, 20) })
    expect(await count()).toBe(BREVO_TEST_LIST_MAX)
  })
})
