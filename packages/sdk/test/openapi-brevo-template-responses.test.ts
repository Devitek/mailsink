// The Brevo template routes (#170) and the test contacts (#171) checked against the OpenAPI
// registry like the others (D262): successes and Brevo errors, 405 included.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch } from './openapi-check'

describeDb('OpenAPI response schemas, Brevo template routes', (ctx) => {
  const h = useHarness(ctx)

  it('answers what the registry declares', async () => {
    const created = await h.admin.admin.connections.create(h.workspaceId, {
      kind: 'brevo',
      name: 'Brevo templates',
    })
    const { credentials } = created
    if (credentials.kind !== 'brevo') throw new Error('no brevo connection')
    const log: Exchange[] = []
    const record = recordingFetch(log)
    const admin = h.admin.with({ fetch: record })
    const brevo = (path: string, method = 'GET', body?: unknown) =>
      record(`${h.server.url}${path}`, {
        method,
        headers: { 'api-key': credentials.apiKey, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })

    await admin.admin.testContacts.create(h.workspaceId, {
      email: 'tester@example.com',
      attributes: { FIRSTNAME: 'Tess' },
    })
    await admin.admin.testContacts.list(h.workspaceId)
    await admin.admin.testContacts.get(h.workspaceId, 'tester@example.com')
    await admin.admin.testContacts.update(h.workspaceId, 'tester@example.com', { attributes: {} })

    const answer = await brevo('/v3/smtp/templates', 'POST', {
      templateName: 'Acme order',
      subject: 'Order for {{ contact.FIRSTNAME }}',
      sender: { email: 'shop@example.com', name: 'Acme' },
      htmlContent: '<p>Thanks {{ params.name }}</p>',
    })
    const { id } = (await answer.json()) as { id: number }
    await brevo('/v3/smtp/templates', 'POST', { templateName: 'Bad', subject: 'x' })
    await brevo('/v3/smtp/templates?templateStatus=false&limit=10')
    await brevo(`/v3/smtp/templates/${id}`)
    await brevo('/v3/smtp/templates/999999')
    await brevo(`/v3/smtp/templates/${id}`, 'PUT', { isActive: true })
    await brevo(`/v3/smtp/templates/${id}`, 'DELETE')
    await brevo('/v3/smtp/template/preview', 'POST', { templateId: id, params: { name: 'Jo' } })
    await brevo(`/v3/smtp/templates/${id}/sendTest`, 'POST', { emailTo: ['nobody@example.com'] })
    await brevo(`/v3/smtp/templates/${id}/sendTest`, 'POST', {})
    await brevo(`/v3/smtp/templates/${id}`, 'PUT', { isActive: false })
    await brevo(`/v3/smtp/templates/${id}`, 'DELETE')
    await admin.admin.testContacts.delete(h.workspaceId, 'tester@example.com')

    expect(checkExchanges(log)).toEqual([])
    expect(log.map((e) => `${e.method} ${e.status}`)).toEqual([
      'post 201',
      'get 200',
      'get 200',
      'patch 200',
      'post 201',
      'post 400',
      'get 200',
      'get 200',
      'get 404',
      'put 204',
      'delete 405',
      'post 200',
      'post 400',
      'post 204',
      'put 204',
      'delete 204',
      'delete 204',
    ])
  })
})
