import type { NormalizedAttachment } from './normalize'
import { fetchRemoteFile, type RemoteAttachmentOptions } from './remote-fetch'

/** One remote attachment of a dialect request (Resend `path`, Brevo `url`). */
export interface RemoteAttachmentSpec {
  url: string
  filename: string | null
  contentType?: string | undefined
  contentId?: string | undefined
}

/**
 * Trace of a remote attachment kept in the message metadata (`<dialect>.remoteAttachments`):
 * `fetched: false` marks the empty placeholder stored when fetching is disabled (D295).
 */
export interface RemoteAttachmentRecord {
  url: string
  filename: string | null
  fetched: boolean
  bytes: number
}

/** Last path segment of a URL, decoded; null when the path has none. */
export function filenameFromUrl(raw: string): string | null {
  try {
    const segment = new URL(raw).pathname.split('/').pop() ?? ''
    return segment ? decodeURIComponent(segment) : null
  } catch {
    return null
  }
}

/** Extension of a file name, lower-cased and without the dot; null when there is none. */
export function extensionOf(filename: string | null): string | null {
  const match = /\.([^./\\]+)$/.exec(filename ?? '')
  return match?.[1] ? match[1].toLowerCase() : null
}

/**
 * Downloads one remote attachment (fetchRemoteFile, throws RemoteFetchError), or builds the
 * empty placeholder when fetching is disabled. The file name defaults to the URL's last
 * segment; the content type is the declared one, else derived from the file name (compose),
 * else the response `Content-Type` when the name carries no extension.
 */
export async function loadRemoteAttachment(
  spec: RemoteAttachmentSpec,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<{ attachment: NormalizedAttachment; record: RemoteAttachmentRecord }> {
  const filename = spec.filename ?? filenameFromUrl(spec.url)
  const base = {
    filename,
    ...(spec.contentType ? { contentType: spec.contentType } : {}),
    ...(spec.contentId ? { contentId: spec.contentId } : {}),
  }
  if (!options.enabled) {
    return {
      attachment: { ...base, content: new Uint8Array(0) },
      record: { url: spec.url, filename, fetched: false, bytes: 0 },
    }
  }
  const file = await fetchRemoteFile(spec.url, maxBytes, options)
  const fallbackType =
    !spec.contentType && !extensionOf(filename) && file.contentType
      ? { contentType: file.contentType }
      : {}
  return {
    attachment: { ...base, ...fallbackType, content: file.content },
    record: { url: spec.url, filename, fetched: true, bytes: file.content.byteLength },
  }
}
