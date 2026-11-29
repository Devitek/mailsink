import { privateAddressGuard } from '@mailsink/core'
import { type FileServer, file, startFileServer } from '@mailsink/core/file-server-testing'
import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../runtime/boot'
import { installTestRuntime } from '../test-fixtures'
import { brevoFetch, provisionBrevo } from './brevo/testing'

// Remote attachments follow the webhook private network policy (#161, D150, D296).
describeDb('remote attachments behind MAILSINK_WEBHOOK_BLOCK_PRIVATE', (ctx) => {
  let files: FileServer
  let brevoKey: string
  beforeAll(async () => {
    await installTestRuntime(
      ctx.handle,
      { webhookBlockPrivate: true },
      { webhookUrlGuard: privateAddressGuard() },
    )
    brevoKey = (await provisionBrevo()).brevoKey
    files = await startFileServer({ '/a.pdf': file('%PDF-1', 'application/pdf') })
  })
  afterAll(async () => {
    await files.close()
    await stopRuntime()
  })

  it('refuses a url on a loopback address with the guard reason', async () => {
    const res = await brevoFetch('http://mailsink.test/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { email: 'billing@example.com' },
        to: [{ email: 'jane@example.com' }],
        subject: 'Invoice',
        textContent: 'Attached',
        attachment: [{ url: files.url('/a.pdf') }],
      }),
    })
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.code).toBe('invalid_parameter')
    expect(body.message).toContain('blocked: 127.0.0.1')
  })
})
