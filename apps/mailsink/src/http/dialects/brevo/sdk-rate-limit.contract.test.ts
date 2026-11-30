import { BrevoClient, BrevoError } from '@getbrevo/brevo'
import { createRateLimiter } from '@mailsink/core'
import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { patchConnection } from '../../admin/connections'
import { postWorkspace } from '../../admin/workspaces'
import { ADMIN_KEY, installTestRuntime, request } from '../../test-fixtures'
import { BREVO_TEST_BASE_URL, brevoFetch } from './testing'

// Brevo's documented limits per route (#173, D331) seen through the official SDK
// (`@getbrevo/brevo` 6.x). The limiter clock is driven by the test: no real wait.

const admin = (path: string, method: string, body: unknown) =>
  request(path, {
    method,
    bearer: ADMIN_KEY,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

describeDb('Brevo SDK contract, rate limit profile', (ctx) => {
  let clock = 0
  let client: BrevoClient
  let workspaceId: string
  let connectionId: string
  const setProfile = async (rateLimitProfile: unknown) => {
    const res = await patchConnection({
      request: admin(`/admin/workspaces/${workspaceId}/connections/${connectionId}`, 'PATCH', {
        rateLimitProfile,
      }),
      params: { id: workspaceId, connectionId },
    })
    expect(res.status).toBe(200)
  }
  const list = () =>
    client.transactionalEmails.getTransacEmailsList({ email: 'jane@example.com' }).withRawResponse()
  const templates = () => client.transactionalEmails.getSmtpTemplates().withRawResponse()

  beforeAll(async () => {
    await installTestRuntime(
      ctx.handle,
      {},
      { rateLimiter: createRateLimiter({ now: () => clock }) },
    )
    const res = await postWorkspace({
      request: admin('/admin/workspaces', 'POST', {
        name: 'Acme limits',
        connections: [{ kind: 'brevo', name: 'brevo', rateLimitProfile: {} }],
      }),
    })
    const created = await res.json()
    workspaceId = created.workspace.id
    connectionId = created.connections[0].id
    const apiKey = created.connections[0].credentials.apiKey
    client = new BrevoClient({
      apiKey,
      baseUrl: BREVO_TEST_BASE_URL,
      fetch: brevoFetch,
      maxRetries: 0,
    })
  })
  afterAll(() => stopRuntime())
  beforeEach(() => {
    clock += 86_400_000
  })

  it('answers the third GET /v3/smtp/emails of a second with a 429 BrevoError', async () => {
    const first = await list()
    expect(first.rawResponse.headers.get('x-sib-ratelimit-limit')).toBe('2')
    expect(first.rawResponse.headers.get('x-sib-ratelimit-remaining')).toBe('1')
    await list()
    const error = await list().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(BrevoError)
    expect((error as BrevoError).statusCode).toBe(429)
    expect((error as BrevoError).body).toEqual({
      code: 'too_many_requests',
      message: 'Rate limit exceeded, retry in 1s',
    })
    const headers = (error as BrevoError).rawResponse?.headers
    expect(headers?.get('x-sib-ratelimit-remaining')).toBe('0')
    expect(headers?.get('retry-after')).toBe('1')
    clock += 500
    expect((await list()).rawResponse.headers.get('x-sib-ratelimit-remaining')).toBe('0')
  })

  it('keeps one bucket per row: the send row is untouched by the list row', async () => {
    await list()
    await list()
    const sent = await client.transactionalEmails
      .sendTransacEmail({
        sender: { email: 'app@example.com' },
        to: [{ email: 'jane@example.com' }],
        subject: 'Hi',
        textContent: 'Hi',
      })
      .withRawResponse()
    expect(sent.rawResponse.headers.get('x-sib-ratelimit-limit')).toBe('1000')
    expect(sent.rawResponse.headers.get('x-sib-ratelimit-remaining')).toBe('999')
  })

  it('gives the other /v3/smtp routes 300 per hour, per second with timeScale 3600', async () => {
    const hourly = await templates()
    expect(hourly.rawResponse.headers.get('x-sib-ratelimit-limit')).toBe('300')
    expect(hourly.rawResponse.headers.get('x-sib-ratelimit-reset')).toBe('12')
    await setProfile({ timeScale: 3600 })
    const fast = await templates()
    expect(fast.rawResponse.headers.get('x-sib-ratelimit-limit')).toBe('300')
    expect(fast.rawResponse.headers.get('x-sib-ratelimit-reset')).toBe('1')
  })

  it('follows the tier and sends no header once the profile is removed (D90)', async () => {
    await setProfile({ tier: 'advanced' })
    expect((await list()).rawResponse.headers.get('x-sib-ratelimit-limit')).toBe('3')
    await setProfile(null)
    const free = await list()
    expect(free.rawResponse.headers.get('x-sib-ratelimit-limit')).toBeNull()
  })
})
