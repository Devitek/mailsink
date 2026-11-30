// The Brevo webhook management routes (#175, D328) checked against the OpenAPI registry
// like the others (D262): successes and Brevo errors.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch } from './openapi-check'

describeDb('OpenAPI response schemas, Brevo webhook routes', (ctx) => {
  const h = useHarness(ctx)

  it('answers what the registry declares', async () => {
    const created = await h.admin.admin.connections.create(h.workspaceId, {
      kind: 'brevo',
      name: 'Brevo hooks',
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
    const post = (body: unknown) =>
      brevo('/v3/webhooks', { method: 'POST', body: JSON.stringify(body) })

    const res = await post({
      url: 'https://hooks.example.com/brevo',
      events: ['delivered'],
      auth: { type: 'bearer', token: 'client-token' },
      headers: [{ key: 'client-id', value: 'acme' }],
      batched: true,
    })
    const { id } = (await res.json()) as { id: number }
    await post({ url: 'https://hooks.example.com/brevo', type: 'marketing', events: ['opened'] })
    await brevo('/v3/webhooks?sort=asc')
    await brevo(`/v3/webhooks/${id}`)
    await brevo('/v3/webhooks/999999')
    await brevo(`/v3/webhooks/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ events: ['opened'] }),
    })
    await brevo(`/v3/webhooks/${id}`, { method: 'PUT', body: JSON.stringify({ events: [] }) })
    await brevo(`/v3/webhooks/${id}`, { method: 'DELETE' })
    await brevo(`/v3/webhooks/${id}`, { method: 'DELETE' })

    expect(checkExchanges(log)).toEqual([])
    expect(log.map((e) => `${e.method} ${e.status}`)).toEqual([
      'post 201',
      'post 400',
      'get 200',
      'get 200',
      'get 404',
      'put 204',
      'put 400',
      'delete 204',
      'delete 404',
    ])
  })
})
