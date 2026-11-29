import type { ResendSendRequest } from '@mailsink/contracts'
import type { NormalizedAttachment } from '../ingestion/normalize'
import { loadRemoteAttachment, type RemoteAttachmentRecord } from '../ingestion/remote-attachment'
import { type RemoteAttachmentOptions, RemoteFetchError } from '../ingestion/remote-fetch'
import { decodeResendAttachment, resendError } from './resend'

/**
 * Attachments of a Resend request in request order, `path` files downloaded (#161, D295):
 * the declared `content_type` wins, else it is derived from `filename` (or the URL's last
 * segment), as Resend documents; `content_id` makes it inline. A failed download is a
 * `422 invalid_attachment`, an oversized file a `413 validation_error` (wording to verify
 * live, #107). The trace goes to `metadata.resend.remoteAttachments`.
 */
export async function resolveResendAttachments(
  request: ResendSendRequest,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<{ attachments: NormalizedAttachment[]; metadata: Record<string, unknown> | null }> {
  const attachments: NormalizedAttachment[] = []
  const remote: RemoteAttachmentRecord[] = []
  for (const [index, a] of (request.attachments ?? []).entries()) {
    if (a.content !== undefined || a.path === undefined) {
      attachments.push(decodeResendAttachment(a))
      continue
    }
    try {
      const spec = {
        url: a.path,
        filename: a.filename ?? null,
        contentType: a.content_type,
        contentId: a.content_id,
      }
      const loaded = await loadRemoteAttachment(spec, maxBytes, options)
      attachments.push(loaded.attachment)
      remote.push(loaded.record)
    } catch (error) {
      if (!(error instanceof RemoteFetchError)) throw error
      const message = `Unable to fetch \`attachments[${index}].path\`: ${error.message}.`
      throw resendError(
        error.reason === 'too_large'
          ? { name: 'validation_error', status: 413, message }
          : { name: 'invalid_attachment', status: 422, message },
      )
    }
  }
  return {
    attachments,
    metadata: remote.length > 0 ? { resend: { remoteAttachments: remote } } : null,
  }
}
