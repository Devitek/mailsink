import { BrevoSendRequest, type BrevoSendRequestInput } from '@mailsink/contracts'
import { attachments, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { IngestTarget } from '../../ingestion/normalize'
import { DEFAULT_REMOTE_ATTACHMENTS } from '../../ingestion/remote-fetch'
import { type FileServer, file, startFileServer } from '../../ingestion/testing/file-server'
import { seedTarget } from '../../ingestion/testing/fixtures'
import { sendBrevoEmail } from './send'

const base: BrevoSendRequestInput = {
  sender: { email: 'app@example.com' },
  subject: 'Invoice',
  textContent: 'Attached',
}

describeDb('Brevo url attachments (#161)', (ctx) => {
  let target: IngestTarget
  let server: FileServer
  beforeAll(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'brevo' }
    server = await startFileServer({
      '/files/invoice.pdf': file('%PDF-1', 'application/pdf'),
      '/big.pdf': file('x'.repeat(4096)),
    })
  })
  afterAll(() => server.close())
  const send = (input: BrevoSendRequestInput, patch = {}, maxMessageBytes = 64 * 1024) =>
    sendBrevoEmail(
      {
        db: ctx.db,
        maxMessageBytes,
        remoteAttachments: { ...DEFAULT_REMOTE_ATTACHMENTS, timeoutMs: 2000, ...patch },
      },
      target,
      BrevoSendRequest.parse(input),
    )
  const filesOf = async (providerIds: string[]) => {
    const rows = await ctx.db
      .select({ id: messages.id, metadata: messages.metadata })
      .from(messages)
      .where(inArray(messages.providerMessageId, providerIds))
    const files = await ctx.db
      .select()
      .from(attachments)
      .where(
        inArray(
          attachments.messageId,
          rows.map((r) => r.id),
        ),
      )
    return { rows, files }
  }

  it('fetches a url once and attaches it to every version', async () => {
    const { response } = await send({
      ...base,
      attachment: [{ url: server.url('/files/invoice.pdf') }],
      messageVersions: [{ to: [{ email: 'a@example.com' }] }, { to: [{ email: 'b@example.com' }] }],
    })
    const { messageIds } = response.body as { messageIds: string[] }
    const { rows, files } = await filesOf(messageIds)
    expect(files.map((f) => [f.filename, f.contentType, f.sizeBytes])).toEqual([
      ['invoice.pdf', 'application/pdf', 6],
      ['invoice.pdf', 'application/pdf', 6],
    ])
    expect(rows[0]?.metadata).toMatchObject({
      brevo: { remoteAttachments: [{ filename: 'invoice.pdf', fetched: true, bytes: 6 }] },
    })
  })

  it('answers 400 on attachment.<i>.url when the file cannot be fetched', async () => {
    const input = {
      ...base,
      to: [{ email: 'a@example.com' }],
      attachment: [{ name: 'a.txt', content: 'aGk=' }, { url: server.url('/missing.pdf') }],
    }
    await expect(send(input)).rejects.toMatchObject({
      status: 400,
      details: { issues: [{ path: ['attachment.1.url'], code: 'custom' }] },
    })
    const tooBig = { ...input, attachment: [{ url: server.url('/big.pdf') }] }
    await expect(send(tooBig, {}, 1024)).rejects.toMatchObject({
      details: { issues: [{ code: 'too_big' }] },
    })
  })

  it('stores an empty placeholder when fetching is disabled (D295)', async () => {
    const { response } = await send(
      {
        ...base,
        to: [{ email: 'a@example.com' }],
        attachment: [{ url: 'https://files.example.com/terms.pdf', name: 'Terms.pdf' }],
      },
      { enabled: false },
    )
    const { messageId } = response.body as { messageId: string }
    const { rows, files } = await filesOf([messageId])
    expect(files.map((f) => [f.filename, f.sizeBytes])).toEqual([['Terms.pdf', 0]])
    expect(rows[0]?.metadata).toEqual({
      brevo: {
        remoteAttachments: [
          {
            url: 'https://files.example.com/terms.pdf',
            filename: 'Terms.pdf',
            fetched: false,
            bytes: 0,
          },
        ],
      },
    })
    const [row] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.id, rows[0]?.id ?? ''))
    expect(row?.source).toBe('brevo')
  })
})
