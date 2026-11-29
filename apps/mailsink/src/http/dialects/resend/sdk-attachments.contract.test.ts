// Contract tests (#161, #174): remote `path` attachments and the attachment rules, through
// the official `resend` SDK.
import { ResendSendResponse } from '@mailsink/contracts'
import { type FileServer, file, startFileServer } from '@mailsink/core/file-server-testing'
import { attachments } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { Resend } from 'resend'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { createResendWorkspace } from './test-seed'
import { startResendServer } from './test-server'

const from = 'Acme <billing@example.com>'

describeDb('Resend SDK contract: attachments', (ctx) => {
  let server: Awaited<ReturnType<typeof startResendServer>>
  let files: FileServer
  let resend: Resend

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await createResendWorkspace()
    server = await startResendServer()
    files = await startFileServer({ '/static/invoice.pdf': file('%PDF-1', 'application/pdf') })
    resend = new Resend(seed.resendKey, { baseUrl: server.baseUrl })
  })
  afterAll(async () => {
    await files.close()
    await server.close()
    await stopRuntime()
  })

  it('fetches a path attachment (docs example) and stores it inline with content_id', async () => {
    const sent = await resend.emails.send({
      from,
      to: ['jane@example.com'],
      subject: 'Receipt',
      html: '<p>Thanks <img src="cid:logo-image"></p>',
      attachments: [
        { path: files.url('/static/invoice.pdf'), filename: 'invoice.pdf' },
        { path: files.url('/static/invoice.pdf'), filename: 'logo.png', contentId: 'logo-image' },
      ],
    })
    expect(sent.error).toBeNull()
    const { id } = ResendSendResponse.parse(sent.data)
    const rows = await ctx.db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, `msg_${id}`))
    expect(rows.map((r) => [r.filename, r.contentType, r.contentId, r.sizeBytes])).toEqual(
      expect.arrayContaining([
        ['invoice.pdf', 'application/pdf', null, 6],
        ['logo.png', 'image/png', 'logo-image', 6],
      ]),
    )
  })

  it('answers invalid_attachment when the path cannot be fetched or the type is refused', async () => {
    const missing = await resend.emails.send({
      from,
      to: 'jane@example.com',
      subject: 'Receipt',
      text: 'x',
      attachments: [{ path: files.url('/static/missing.pdf') }],
    })
    expect(missing.error).toMatchObject({ statusCode: 422, name: 'invalid_attachment' })
    const exe = await resend.emails.send({
      from,
      to: 'jane@example.com',
      subject: 'Tool',
      text: 'x',
      attachments: [{ filename: 'setup.exe', content: Buffer.from('MZ') }],
    })
    expect(exe.error).toMatchObject({ statusCode: 422, name: 'invalid_attachment' })
  })

  it('refuses more than 75 tags and a content id of 128 characters', async () => {
    const tags = Array.from({ length: 76 }, (_, i) => ({ name: `t${i}`, value: 'v' }))
    const many = await resend.emails.send({
      from,
      to: 'a@example.com',
      subject: 's',
      text: 'x',
      tags,
    })
    expect(many.error).toMatchObject({ statusCode: 400, name: 'validation_error' })
    const cid = await resend.emails.send({
      from,
      to: 'a@example.com',
      subject: 's',
      text: 'x',
      attachments: [{ filename: 'a.png', content: Buffer.from('x'), contentId: 'c'.repeat(128) }],
    })
    expect(cid.error).toMatchObject({ statusCode: 400, name: 'validation_error' })
  })
})
