import { guardRequest, type UrlGuard } from '../webhooks/url-guard'

/** Default of `MAILSINK_ATTACHMENT_FETCH_TIMEOUT_MS`: the whole download, redirects included. */
export const DEFAULT_ATTACHMENT_FETCH_TIMEOUT_MS = 10_000

/** Redirects followed by a download, each hop checked by the URL guard. */
export const MAX_ATTACHMENT_REDIRECTS = 5

/**
 * How remote attachments (Resend `path`, Brevo `url`) are handled at ingestion (#161, D295):
 * fetched by default; `enabled: false` (`MAILSINK_FETCH_ATTACHMENTS=false`, isolated
 * environments) stores a placeholder instead. The guard is the webhook one (D150).
 */
export interface RemoteAttachmentOptions {
  enabled: boolean
  timeoutMs: number
  urlGuard?: UrlGuard | undefined
  fetch?: typeof fetch
}

export const DEFAULT_REMOTE_ATTACHMENTS: RemoteAttachmentOptions = {
  enabled: true,
  timeoutMs: DEFAULT_ATTACHMENT_FETCH_TIMEOUT_MS,
}

export type RemoteFetchReason =
  | 'invalid_url'
  | 'blocked'
  | 'timeout'
  | 'http_status'
  | 'too_large'
  | 'network'

/** A download that failed; the dialects word it in their own error format. */
export class RemoteFetchError extends Error {
  constructor(
    readonly reason: RemoteFetchReason,
    message: string,
  ) {
    super(message)
    this.name = 'RemoteFetchError'
  }
}

export interface FetchedFile {
  content: Uint8Array
  /** `Content-Type` of the response, without parameters; null when absent. */
  contentType: string | null
}

function httpUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new RemoteFetchError('invalid_url', `${raw} is not an absolute URL`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new RemoteFetchError('invalid_url', `${raw} is not an http or https URL`)
  }
  return url
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? Number.NaN)
  if (declared > maxBytes) throw tooLarge(maxBytes)
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = response.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw tooLarge(maxBytes)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

const tooLarge = (maxBytes: number) =>
  new RemoteFetchError('too_large', `the file exceeds the ${maxBytes} bytes limit`)

/** Checks one hop; the returned `fetch` connects to the checked addresses (D314). */
async function guarded(url: URL, guard: UrlGuard | undefined) {
  const { refused, fetch: pinned } = await guardRequest(guard, url.href)
  if (refused) throw new RemoteFetchError('blocked', refused)
  return pinned
}

/**
 * Downloads a remote attachment: http or https only, every hop (redirects included) checked
 * by the guard and connected to the addresses it checked, the whole exchange under
 * `timeoutMs`, the body capped at `maxBytes`. Throws RemoteFetchError.
 */
export async function fetchRemoteFile(
  raw: string,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<FetchedFile> {
  const signal = AbortSignal.timeout(options.timeoutMs)
  let url = httpUrl(raw)
  try {
    for (let hop = 0; hop <= MAX_ATTACHMENT_REDIRECTS; hop++) {
      const pinned = await guarded(url, options.urlGuard)
      const doFetch = options.fetch ?? pinned ?? fetch
      const response = await doFetch(url.href, { redirect: 'manual', signal })
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel()
        url = httpUrl(new URL(location, url).href)
        continue
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw new RemoteFetchError('http_status', `the server answered ${response.status}`)
      }
      const content = await readCapped(response, maxBytes)
      const type = response.headers.get('content-type')?.split(';')[0]?.trim() || null
      return { content, contentType: type }
    }
    throw new RemoteFetchError('network', `more than ${MAX_ATTACHMENT_REDIRECTS} redirects`)
  } catch (error) {
    if (error instanceof RemoteFetchError) throw error
    if (signal.aborted) {
      throw new RemoteFetchError('timeout', `no complete answer within ${options.timeoutMs} ms`)
    }
    throw new RemoteFetchError('network', `the request failed (${(error as Error).message})`)
  }
}
