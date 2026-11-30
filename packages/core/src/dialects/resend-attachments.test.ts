import { attachments, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { getCapturedMessage } from '../capture/service'
import { isDomainError } from '../errors'
import type { IngestTarget } from '../ingestion/normalize'
import { DEFAULT_REMOTE_ATTACHMENTS } from '../ingestion/remote-fetch'
import { type FileServer, file, startFileServer } from '../ingestion/testing/file-server'
import { seedTarget } from '../ingestion/testing/fixtures'
import { sendResendEmail } from './resend-ingest'

const email = (attachmentsInput: unknown[]) => ({
  from: 'Acme <app@example.com>',
  to: ['jane@example.com'],
  subject: 'Invoice',
  html: '<p><img src="cid:logo"></p>',
  attachments: attachmentsInput,
})

async function refusal(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (isDomainError(error)) return { status: error.status, details: error.details }
    throw error
  }
  throw new Error('expected a refusal')
}

describeDb('Resend path attachments (#161)', (ctx) => {
  let target: IngestTarget
  let server: FileServer
  beforeAll(async () => {
    target = { ...(await seedTarget(ctx.db)), source: 'resend' }
    server = await startFileServer({
      '/invoice.pdf': file('%PDF-1', 'application/pdf'),
      '/logo.png': file('PNG', 'image/png'),
      '/big.pdf': file('x'.repeat(4096)),
    })
  })
  afterAll(() => server.close())
  const remote = { ...DEFAULT_REMOTE_ATTACHMENTS, timeoutMs: 2000 }
  const deps = (patch = {}) => ({
    db: ctx.db,
    maxMessageBytes: 64 * 1024,
    remoteAttachments: { ...remote, ...patch },
  })
  const rowsOf = async (id: string) => ({
    message: (
      await ctx.db
        .select()
        .from(messages)
        .where(eq(messages.id, `msg_${id}`))
    )[0],
    files: await ctx.db
      .select()
      .from(attachments)
      .where(eq(attachments.messageId, `msg_${id}`)),
  })

  it('fetches path files, derives the type from the name and keeps inline content ids', async () => {
    const { response } = await sendResendEmail(
      deps(),
      target,
      email([
        { path: server.url('/invoice.pdf'), filename: 'Invoice 42.pdf' },
        { path: server.url('/logo.png'), content_id: 'logo' },
      ]),
    )
    const { message, files } = await rowsOf((response.body as { id: string }).id)
    expect(files.map((f) => [f.filename, f.contentType, f.disposition, f.sizeBytes])).toEqual(
      expect.arrayContaining([
        ['Invoice 42.pdf', 'application/pdf', 'attachment', 6],
        ['logo.png', 'image/png', 'inline', 3],
      ]),
    )
    expect(message?.metadata).toMatchObject({
      resend: {
        remoteAttachments: [
          { fetched: true, bytes: 6 },
          { fetched: true, bytes: 3 },
        ],
      },
    })
  })

  it('answers 422 invalid_attachment when the file cannot be fetched', async () => {
    const out = await refusal(
      sendResendEmail(deps(), target, email([{ path: server.url('/missing.pdf') }])),
    )
    expect(out).toEqual({ status: 422, details: { resend: 'invalid_attachment' } })
    const blocked = deps({ urlGuard: async () => 'blocked: private address' })
    const guarded = await refusal(
      sendResendEmail(blocked, target, email([{ path: server.url('/invoice.pdf') }])),
    )
    expect(guarded.status).toBe(422)
  })

  it('answers 413 when the file exceeds the size cap', async () => {
    const small = { ...deps(), maxMessageBytes: 1024 }
    const out = await refusal(
      sendResendEmail(small, target, email([{ path: server.url('/big.pdf') }])),
    )
    expect(out).toEqual({ status: 413, details: { resend: 'validation_error' } })
  })

  it('stores an empty placeholder when fetching is disabled (D295)', async () => {
    const { response } = await sendResendEmail(
      deps({ enabled: false }),
      target,
      email([{ path: 'https://files.example.com/report.pdf' }]),
    )
    const { message, files } = await rowsOf((response.body as { id: string }).id)
    expect(files.map((f) => [f.filename, f.contentType, f.sizeBytes])).toEqual([
      ['report.pdf', 'application/pdf', 0],
    ])
    expect(message?.metadata).toEqual({
      resend: {
        remoteAttachments: [
          {
            url: 'https://files.example.com/report.pdf',
            filename: 'report.pdf',
            fetched: false,
            bytes: 0,
          },
        ],
      },
    })
    const detail = await getCapturedMessage(ctx.db, target.workspaceId, message?.id ?? '')
    expect(detail.attachments.map((a) => [a.filename, a.fetched])).toEqual([['report.pdf', false]])
  })
})
