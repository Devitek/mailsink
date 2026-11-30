import type { Template } from '@mailsink/db'
import type { NormalizedAttachment } from '../../ingestion/normalize'
import { DEFAULT_MAX_MESSAGE_BYTES } from '../../ingestion/prepare'
import {
  loadRemoteAttachment,
  type RemoteAttachmentRecord,
} from '../../ingestion/remote-attachment'
import {
  DEFAULT_REMOTE_ATTACHMENTS,
  fetchRemoteFile,
  type RemoteAttachmentOptions,
  RemoteFetchError,
} from '../../ingestion/remote-fetch'
import { fetchFailed } from './attachments'

// Remote fields of a Brevo template (#190, D316), downloaded with the mechanics of the
// remote attachments (D296: URL guard, redirects, timeout, size cap; D295: off switch).

/** Body stored for an `htmlUrl` when downloading is off (`MAILSINK_FETCH_ATTACHMENTS=false`). */
export const htmlUrlPlaceholder = (url: string) =>
  `<!-- htmlUrl not fetched (MAILSINK_FETCH_ATTACHMENTS=false): ${url.replaceAll('--', '%2D%2D')} -->`

/**
 * The html of a template created or updated with `htmlUrl`: the downloaded body, read as
 * UTF-8, or the placeholder when downloading is off. A failed download is a 400 on `htmlUrl`.
 */
export async function fetchTemplateHtml(
  url: string,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<string> {
  if (!options.enabled) return htmlUrlPlaceholder(url)
  try {
    const file = await fetchRemoteFile(url, maxBytes, options)
    return new TextDecoder().decode(file.content)
  } catch (error) {
    if (error instanceof RemoteFetchError) throw fetchFailed('htmlUrl', error, 'htmlUrl')
    throw error
  }
}

/** How `htmlUrl` is downloaded: the remote attachment options and the message cap (D316). */
export interface BrevoTemplateFetch {
  maxBytes: number
  remote: RemoteAttachmentOptions
}

export const DEFAULT_TEMPLATE_FETCH: BrevoTemplateFetch = {
  maxBytes: DEFAULT_MAX_MESSAGE_BYTES,
  remote: DEFAULT_REMOTE_ATTACHMENTS,
}

/** The html of a create or update: `htmlContent`, else the `htmlUrl` body, else nothing. */
export async function htmlOf(
  body: { htmlContent?: string | undefined; htmlUrl?: string | undefined },
  fetch: BrevoTemplateFetch,
): Promise<string | undefined> {
  if (body.htmlContent !== undefined) return body.htmlContent
  if (body.htmlUrl === undefined) return undefined
  return fetchTemplateHtml(body.htmlUrl, fetch.maxBytes, fetch.remote)
}

export interface TemplateAttachment {
  attachment: NormalizedAttachment
  record: RemoteAttachmentRecord
}

/**
 * The `attachmentUrl` file of each template that has one, by template id, downloaded once
 * per send (named after the URL's last segment). A failed download is a 400 on `templateId`
 * (Brevo's answer is to verify live, #107).
 */
export async function loadTemplateAttachments(
  templates: ReadonlyMap<number, Template>,
  maxBytes: number,
  options: RemoteAttachmentOptions,
): Promise<Map<number, TemplateAttachment>> {
  const out = new Map<number, TemplateAttachment>()
  for (const [id, template] of templates) {
    if (!template.attachmentUrl) continue
    try {
      const spec = { url: template.attachmentUrl, filename: null }
      out.set(id, await loadRemoteAttachment(spec, maxBytes, options))
    } catch (error) {
      if (error instanceof RemoteFetchError) {
        throw fetchFailed('templateId', error, `the attachmentUrl of template ${id}`)
      }
      throw error
    }
  }
  return out
}
