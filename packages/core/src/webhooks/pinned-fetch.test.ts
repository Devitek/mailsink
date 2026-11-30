import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pinnedFetch, pinnedLookup } from './pinned-fetch'
import { guardRequest, privateAddressGuard } from './url-guard'

const lookupOnce = (lookup: ReturnType<typeof pinnedLookup>, hostname: string, all = false) =>
  new Promise<unknown>((resolve, reject) => {
    lookup(hostname, { all }, (error, address, family) => {
      if (error) reject(error)
      else resolve(all ? address : { address, family })
    })
  })

describe('pinned connections (DNS rebinding, D314)', () => {
  let server: Server
  let port = 0
  const hosts: (string | undefined)[] = []

  beforeAll(async () => {
    server = createServer((req, res) => {
      hosts.push(req.headers.host)
      res.end('pinned')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it('connects to the pinned address and keeps the host name in the Host header', async () => {
    // `rebind.test` resolves nowhere: only the pinned address can be reached.
    const doFetch = pinnedFetch('rebind.test', [{ address: '127.0.0.1', family: 4 }])
    const response = await doFetch(`http://rebind.test:${port}/hook`, { method: 'POST' })
    expect(await response.text()).toBe('pinned')
    expect(hosts.at(-1)).toBe(`rebind.test:${port}`)
  })

  it('fails like an unknown host when the guard found no address', async () => {
    const doFetch = pinnedFetch('nowhere.test', [])
    await expect(doFetch(`http://nowhere.test:${port}/`, { method: 'POST' })).rejects.toThrow()
  })

  it('answers the pinned addresses only, for the pinned host only', async () => {
    const lookup = pinnedLookup('hooks.test', [
      { address: '198.51.100.7', family: 4 },
      { address: '2001:db8::7', family: 6 },
    ])
    expect(await lookupOnce(lookup, 'hooks.test')).toEqual({ address: '198.51.100.7', family: 4 })
    expect(await lookupOnce(lookup, 'hooks.test', true)).toHaveLength(2)
    await expect(lookupOnce(lookup, 'other.test')).rejects.toMatchObject({ code: 'ENOTFOUND' })
  })

  it('resolves once: a second DNS answer is never used', async () => {
    const answers = [['198.51.100.7'], ['127.0.0.1']]
    let calls = 0
    const guard = privateAddressGuard(async () => {
      const list = answers[Math.min(calls++, answers.length - 1)] ?? []
      return list.map((address) => ({ address, family: 4 }))
    })
    const guarded = await guardRequest(guard, 'https://rebind.test/hook')
    expect(guarded.refused).toBeNull()
    expect(guarded.fetch).toBeTypeOf('function')
    expect(calls).toBe(1)
    // The next check sees the rebound answer and refuses.
    expect((await guardRequest(guard, 'https://rebind.test/hook')).refused).toMatch(/127\.0\.0\.1/)
  })

  it('pins nothing for IP literals and for guards without resolve', async () => {
    const guard = privateAddressGuard(async () => [])
    expect(await guardRequest(guard, 'http://198.51.100.7/x')).toEqual({ refused: null })
    expect(await guardRequest(async () => 'no', 'http://hooks.test/')).toEqual({ refused: 'no' })
    expect(await guardRequest(undefined, 'http://hooks.test/')).toEqual({ refused: null })
  })
})
