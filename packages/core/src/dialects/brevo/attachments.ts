import type { BrevoSendRequest } from '@mailsink/contracts'
import { DomainError } from '../../errors'
import type { NormalizedAttachment } from '../../ingestion/normalize'
import {
  loadRemoteAttachment,
  type RemoteAttachmentRecord,
} from '../../ingestion/remote-attachment'
import { type RemoteAttachmentOptions, RemoteFetchError } from '../../ingestion/remote-fetch'

/** Attachments of a Brevo request, shared by every message version, and the url trace. */
export interface BrevoAttachments {
  attachments: NormalizedAttachment[]
  remote: RemoteAttachmentRecord[]
}

/** A base64 `content` attachment, decoded. */
export const decodeBrevoAttachment = (a: { content?: string; name?: string }) => ({
  filename: a.name ?? null,
  content: new Uint8Array(Buffer.from(a.content ?? '', 'base64')),
})

/** A failed download of a body `field` (an attachment, `htmlUrl`, a template attachment). */
export function fetchFailed(
  field: string,
  error: RemoteFetchError,
  what = 'the attachment url',
): DomainError {
  const message = `Unable to fetch ${what}: ${error.message}`
  return new DomainError('validation_error', message, {
    status: 400,
    details: {
      in: 'body',
      issues: [
        {
          path: [field],
          // out_of_range for an oversized file, invalid_parameter otherwise (to verify, #107)
          code: error.reason === 'too_large' ? 'too_big' : 'custom',
          message,
          params: { code: `attachment_fetch_${error.reason}` },
        },
      ],
    },
  })
}

/**
 * Attachments of a Brevo request in request order, `url` files downloaded once for all
 * versions (#161, D295), named after `name` or the URL's last segment, content type derived
 * from that name. A failed download is a 400 on `attachment.<i>.url` (wording to verify
 * live, #107).
 */
export async function resolveBrevoAttachments(
  request: BrevoSendRequest,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<BrevoAttachments> {
  const out: BrevoAttachments = { attachments: [], remote: [] }
  for (const [index, a] of (request.attachment ?? []).entries()) {
    if (a.content !== undefined || a.url === undefined) {
      out.attachments.push(decodeBrevoAttachment(a))
      continue
    }
    try {
      const spec = { url: a.url, filename: a.name ?? null }
      const loaded = await loadRemoteAttachment(spec, maxBytes, options)
      out.attachments.push(loaded.attachment)
      out.remote.push(loaded.record)
    } catch (error) {
      if (error instanceof RemoteFetchError) throw fetchFailed(`attachment.${index}.url`, error)
      throw error
    }
  }
  return out
}
