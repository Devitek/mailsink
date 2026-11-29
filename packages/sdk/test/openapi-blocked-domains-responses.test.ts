// The Capture blocked domains routes (#195, D319) checked against the OpenAPI registry like
// the others (D262), through the SDK.
import { describeDb } from '@mailsink/db/testing'
import { expect, it } from 'vitest'
import { createMailsink } from '../src'
import { useHarness } from './harness'
import { checkExchanges, type Exchange, recordingFetch } from './openapi-check'

describeDb('OpenAPI response schemas, blocked domains', (ctx) => {
  const h = useHarness(ctx)

  it('answers what the registry declares', async () => {
    const log: Exchange[] = []
    const sink = createMailsink({ ...h.sink.options, fetch: recordingFetch(log) })

    const added = await sink.blockedDomains.add('Acme.test')
    expect(added.domain).toBe('acme.test')
    expect(await sink.blockedDomains.add('acme.test')).toEqual(added)
    await sink.blockedDomains.add('example.com')
    expect(await sink.blockedDomains.list()).toEqual({
      data: [added, expect.objectContaining({ domain: 'example.com' })],
    })
    await sink.blockedDomains.add('not a domain').catch(() => undefined)
    expect(await sink.blockedDomains.delete('acme.test')).toEqual({ count: 1 })
    expect(await sink.blockedDomains.clear()).toEqual({ count: 1 })

    expect(checkExchanges(log)).toEqual([])
    expect(log.map((e) => `${e.method} ${e.status}`)).toEqual([
      'post 201',
      'post 200',
      'post 201',
      'get 200',
      'post 422',
      'delete 200',
      'delete 200',
    ])
  })
})
