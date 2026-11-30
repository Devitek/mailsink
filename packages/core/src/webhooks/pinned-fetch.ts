import type { LookupFunction } from 'node:net'
import { Agent, fetch as undiciFetch } from 'undici'
import type { FetchLike } from './send'

/** An address the guard resolved and accepted. */
export interface PinnedAddress {
  address: string
  family: number
}

/**
 * `net` lookup answering only `host`, with the addresses checked by the guard (D314): the
 * connection goes to what was checked, never to a second DNS answer (rebinding). A host
 * that did not resolve at check time fails the same way (`ENOTFOUND`).
 */
export function pinnedLookup(host: string, addresses: readonly PinnedAddress[]): LookupFunction {
  return (hostname, options, callback) => {
    if (hostname !== host || addresses.length === 0) {
      const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
        code: 'ENOTFOUND',
        hostname,
      })
      callback(error, '', 0)
      return
    }
    const wanted = options.family === 4 || options.family === 6 ? options.family : 0
    const usable = addresses.filter((a) => wanted === 0 || a.family === wanted)
    const list = usable.length > 0 ? usable : addresses
    if (options.all) {
      ;(callback as unknown as (e: null, all: PinnedAddress[]) => void)(null, [...list])
      return
    }
    const first = list[0] as PinnedAddress
    callback(null, first.address, first.family)
  }
}

/**
 * `fetch` whose connections resolve `host` to the pinned addresses only. The URL keeps
 * its host name, so the `Host` header and the TLS SNI and certificate check are unchanged.
 * One agent per request, closed once the response arrived (its body still streams). `tls.ca`
 * adds a trusted certificate (tests: a self-signed one).
 */
export function pinnedFetch(
  host: string,
  addresses: readonly PinnedAddress[],
  tls: { ca?: string } = {},
): FetchLike {
  return async (url, init) => {
    const dispatcher = new Agent({ connect: { lookup: pinnedLookup(host, addresses), ...tls } })
    try {
      const response = await undiciFetch(url, {
        ...(init as Parameters<typeof undiciFetch>[1]),
        dispatcher,
      })
      return response as unknown as Response
    } finally {
      void dispatcher.close()
    }
  }
}
