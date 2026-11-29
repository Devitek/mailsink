// The Brevo content, statistics and management routes (#169, #172) checked against the
// OpenAPI registry like the others (D262): successes and Brevo errors.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch } from './openapi-check'

describeDb('OpenAPI response schemas, Brevo statistics and management routes', (ctx) => {
  const h = useHarness(ctx)

  it('answers what the registry declares', async () => {
    const created = await h.admin.admin.connections.create(h.workspaceId, {
      kind: 'brevo',
      name: 'Brevo',
    })
    const { credentials } = created
    if (credentials.kind !== 'brevo') throw new Error('no brevo connection')
    const log: Exchange[] = []
    const record = recordingFetch(log)
    const brevo = (path: string, init: RequestInit = {}) =>
      record(`${h.server.url}${path}`, {
        ...init,
        headers: { 'api-key': credentials.apiKey, 'content-type': 'application/json' },
      })
    const email = 'stats@example.com'
    const sent = await brevo('/v3/smtp/email', {
      method: 'POST',
      body: JSON.stringify({
        sender: { email: 'app@example.com' },
        to: [{ email }],
        subject: 'Brevo statistics check',
        htmlContent: '<p>Hello</p>',
        tags: ['check'],
      }),
    })
    const { messageId } = (await sent.json()) as { messageId: string }
    const [message] = (await h.sink.messages.list({ to: email })).data
    if (!message) throw new Error(`message not captured: ${JSON.stringify(log)}`)
    await h.sink.messages.triggerEvent(message.id, { type: 'status', status: 'hard_bounce' })
    const list = await brevo(`/v3/smtp/emails?email=${encodeURIComponent(email)}`)
    const uuid = ((await list.json()) as { transactionalEmails: { uuid: string }[] })
      .transactionalEmails[0]?.uuid

    await brevo(`/v3/smtp/emails/${uuid}`)
    await brevo(`/v3/smtp/emails/${crypto.randomUUID()}`)
    await brevo('/v3/smtp/statistics/events?tags=%5B%22check%22%5D&sort=asc')
    await brevo('/v3/smtp/statistics/events?days=91')
    await brevo('/v3/smtp/statistics/reports?days=2')
    await brevo('/v3/smtp/statistics/aggregatedReport?tag=check')
    await brevo('/v3/smtp/blockedDomains', {
      method: 'POST',
      body: JSON.stringify({ domain: 'blocked.example.com' }),
    })
    await brevo('/v3/smtp/blockedDomains', { method: 'POST', body: JSON.stringify({}) })
    await brevo('/v3/smtp/blockedDomains')
    await brevo('/v3/smtp/blockedDomains/blocked.example.com', { method: 'DELETE' })
    await brevo('/v3/smtp/blockedDomains/blocked.example.com', { method: 'DELETE' })
    await brevo('/v3/smtp/deleteHardbounces', { method: 'POST', body: JSON.stringify({}) })
    await brevo('/v3/smtp/deleteHardbounces', { method: 'POST', body: JSON.stringify({}) })
    await brevo(`/v3/smtp/log/${encodeURIComponent(messageId)}`, { method: 'DELETE' })
    await brevo(`/v3/smtp/log/${encodeURIComponent(messageId)}`, { method: 'DELETE' })
    await brevo('/v3/smtp/log/nope', { method: 'DELETE' })

    expect(checkExchanges(log)).toEqual([])
    expect(log.slice(2).map((e) => `${e.method} ${e.status}`)).toEqual([
      'get 200',
      'get 404',
      'get 200',
      'get 400',
      'get 200',
      'get 200',
      'post 201',
      'post 400',
      'get 200',
      'delete 204',
      'delete 404',
      'post 204',
      'post 200',
      'delete 204',
      'delete 404',
      'delete 400',
    ])
    const events = log[4]?.body as { events: { event: string }[] }
    expect(events.events.map((e) => e.event)).toContain('hardBounces')
  })
})
