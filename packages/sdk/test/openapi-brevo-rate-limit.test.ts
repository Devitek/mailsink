// The Brevo rate limit profile (#173, D331) through the SDK and a real server: the profile is
// set with `admin.connections.update`, the answers (successes and the 429) match the
// OpenAPI registry (D262), and Brevo's headers are on every response.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch } from './openapi-check'

describeDb('OpenAPI response schemas, Brevo rate limit profile', (ctx) => {
  const h = useHarness(ctx)

  it('limits GET /v3/smtp/emails to 2 RPS with x-sib-ratelimit-* headers', async () => {
    const { connections } = h.admin.admin
    const created = await connections.create(h.workspaceId, { kind: 'brevo', name: 'Brevo' })
    const { credentials } = created
    if (credentials.kind !== 'brevo') throw new Error('no brevo connection')
    const updated = await connections.update(h.workspaceId, created.id, {
      rateLimitProfile: { tier: 'general' },
    })
    expect(updated.rateLimitProfile).toEqual({ tier: 'general', timeScale: 1 })
    const log: Exchange[] = []
    const record = recordingFetch(log)
    const list = () =>
      record(`${h.server.url}/v3/smtp/emails?email=reader%40example.com`, {
        headers: { 'api-key': credentials.apiKey },
      })
    // 2 tokens, one back every 500 ms: a slow machine may need a few more calls.
    const answers: Response[] = []
    while (answers.length < 20 && answers.at(-1)?.status !== 429) answers.push(await list())

    expect(checkExchanges(log)).toEqual([])
    const [first, limited] = [answers[0], answers.at(-1)]
    expect(first?.status).toBe(200)
    expect(first?.headers.get('x-sib-ratelimit-limit')).toBe('2')
    expect(first?.headers.get('x-sib-ratelimit-remaining')).toBe('1')
    expect(first?.headers.get('x-sib-ratelimit-reset')).toBe('1')
    expect(limited?.status).toBe(429)
    expect(limited?.headers.get('x-sib-ratelimit-remaining')).toBe('0')
    expect(limited?.headers.get('retry-after')).toBe('1')
    expect(log.at(-1)?.body).toEqual({
      code: 'too_many_requests',
      message: 'Rate limit exceeded, retry in 1s',
    })
  })
})
