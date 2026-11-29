// Scheduled send routes (#163) checked against the OpenAPI registry like the others (D262):
// Resend `PATCH /emails/{id}` and `POST /emails/{id}/cancel`, Brevo
// `POST /v3/smtp/email` (202), `GET /v3/smtp/emailStatus/{identifier}` and
// `DELETE /v3/smtp/email/{identifier}`, the Capture API send-now and cancel, through the SDK.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { createMailsink } from '../src'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch, routeOf } from './openapi-check'

const HOUR = 3_600_000

describeDb('OpenAPI response schemas, scheduled sends', (ctx) => {
  const h = useHarness(ctx)

  it('answers what the registry declares', async () => {
    const log: Exchange[] = []
    const record = recordingFetch(log)
    const call = (key: string, path: string, init: RequestInit = {}, header = 'authorization') =>
      record(`${h.server.url}${path}`, {
        ...init,
        headers: {
          [header]: header === 'authorization' ? `Bearer ${key}` : key,
          'content-type': 'application/json',
        },
      })
    const at = new Date(Date.now() + HOUR).toISOString()

    const resend = await call(h.connectionKey, '/emails', {
      method: 'POST',
      body: JSON.stringify({
        from: 'Acme <app@example.com>',
        to: 'jane@example.com',
        subject: 'Later',
        text: 'Later',
        scheduled_at: at,
      }),
    })
    const { id } = (await resend.json()) as { id: string }
    await call(h.connectionKey, `/emails/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduled_at: 'in 2 hours' }),
    })
    await call(h.connectionKey, `/emails/${id}`, { method: 'PATCH', body: '{}' })
    await call(h.connectionKey, `/emails/${id}/cancel`, { method: 'POST' })
    await call(h.connectionKey, `/emails/${id}/cancel`, { method: 'POST' })

    const created = await h.admin.admin.connections.create(h.workspaceId, {
      kind: 'brevo',
      name: 'Brevo',
    })
    if (created.credentials.kind !== 'brevo') throw new Error('no brevo connection')
    const brevoKey = created.credentials.apiKey
    const brevo = (path: string, init: RequestInit = {}) => call(brevoKey, path, init, 'api-key')
    const scheduled = await brevo('/v3/smtp/email', {
      method: 'POST',
      body: JSON.stringify({
        sender: { email: 'app@example.com' },
        to: [{ email: 'jane@example.com' }],
        subject: 'Later',
        textContent: 'Later',
        scheduledAt: at,
      }),
    })
    const { messageId, batchId } = (await scheduled.json()) as Record<string, string>
    await brevo(`/v3/smtp/emailStatus/${batchId}`)
    await brevo(`/v3/smtp/emailStatus/${encodeURIComponent(messageId ?? '')}`)
    await brevo('/v3/smtp/emailStatus/nope')
    await brevo(`/v3/smtp/email/${batchId}`, { method: 'DELETE' })
    await brevo(`/v3/smtp/email/${batchId}`, { method: 'DELETE' })

    const sink = createMailsink({ ...h.sink.options, fetch: record })
    const later = await call(h.connectionKey, '/emails', {
      method: 'POST',
      body: JSON.stringify({
        from: 'Acme <app@example.com>',
        to: 'jane@example.com',
        subject: 'Later',
        text: 'Later',
        scheduled_at: at,
      }),
    })
    const messageOf = `msg_${((await later.json()) as { id: string }).id}`
    await sink.messages.sendNow(messageOf)
    await sink.messages.cancelScheduled(messageOf).catch(() => undefined)
    const other = await h.send({ subject: 'Now' })
    await sink.messages.cancelScheduled(other).catch(() => undefined)

    expect(checkExchanges(log)).toEqual([])
    const statuses = log.map((e) => `${e.method} ${routeOf(e.method, e.path).path} ${e.status}`)
    expect(statuses).toEqual([
      'post /emails 200',
      'patch /emails/{id} 200',
      'patch /emails/{id} 422',
      'post /emails/{id}/cancel 200',
      'post /emails/{id}/cancel 400',
      'post /v3/smtp/email 202',
      'get /v3/smtp/emailStatus/{identifier} 200',
      'get /v3/smtp/emailStatus/{identifier} 200',
      'get /v3/smtp/emailStatus/{identifier} 400',
      'delete /v3/smtp/email/{identifier} 204',
      'delete /v3/smtp/email/{identifier} 404',
      'post /emails 200',
      'post /capture/messages/{id}/send-now 200',
      'post /capture/messages/{id}/cancel 409',
      'post /capture/messages/{id}/cancel 409',
    ])
  })
})
