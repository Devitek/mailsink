import type { BrevoMessageVersion, BrevoSendRequest } from '@mailsink/contracts'
import type { Template } from '@mailsink/db'
import { DomainError } from '../../errors'
import type { NormalizedEmail } from '../../ingestion/normalize'
import { renderTemplate } from '../../templates/render'
import { type BrevoAttachments, decodeBrevoAttachment } from './attachments'

/** Name of the Mailsink tag each Brevo tag string becomes (`{ name: 'tag', value }`). */
export const BREVO_TAG_NAME = 'tag'

/** A 400 `validation_error` on one body field, as the parser would raise it. */
export function brevoFieldError(field: string, code: string, message: string): DomainError {
  return new DomainError('validation_error', message, {
    status: 400,
    details: {
      in: 'body',
      issues: [{ path: [field], code: 'custom', message, params: { code } }],
    },
  })
}

type Version = Partial<BrevoMessageVersion> & Pick<BrevoMessageVersion, 'to'>

function metadataOf(
  request: BrevoSendRequest,
  remote: BrevoAttachments['remote'],
): Record<string, unknown> | null {
  const brevo = {
    ...(request.scheduledAt ? { scheduledAt: request.scheduledAt } : {}),
    ...(request.batchId ? { batchId: request.batchId } : {}),
    ...(remote.length > 0 ? { remoteAttachments: remote } : {}),
  }
  return Object.keys(brevo).length > 0 ? { brevo } : null
}

/** What a Brevo send renders with, loaded by the caller (send.ts). */
export interface BrevoSendContext {
  /** The templates of the global and per-version `templateId`s, by id. */
  templates: ReadonlyMap<number, Template>
  /** `contact` of each first `to` address (lowercased), from the test contacts (D287). */
  contacts?: ReadonlyMap<string, Record<string, unknown>>
  /** `time_now` and its zone (the workspace timezone). */
  now?: Date
  timeZone?: string
}

/** Tags of a version: the request ones, then the template tag when it is not among them. */
function tagsOf(request: BrevoSendRequest, template: Template | null): string[] {
  const tags = request.tags ?? []
  return template?.tag && !tags.includes(template.tag) ? [...tags, template.tag] : tags
}

/**
 * Brevo `POST /v3/smtp/email` (validated) to one NormalizedEmail per message version, or a
 * single one without `messageVersions`. A version uses its own `templateId` (#162), else
 * the global one. With a template, its subject, sender, Reply-To (each unless the request
 * sets one), tag, html and text are used; the request bodies are ignored, as Brevo does.
 * Version params override the global ones. Subject and bodies go through the Brevo
 * Template Language (D126, D286) with `params`, `contact` (the test contact of the first
 * `to` address, else `EMAIL` only) and `time_now`.
 * `files` carries the attachments with `url` files fetched (resolveBrevoAttachments);
 * without it only `content` attachments are kept.
 */
export function fromBrevoRequest(
  request: BrevoSendRequest,
  context: BrevoSendContext,
  files?: BrevoAttachments,
): NormalizedEmail[] {
  const versions: Version[] = request.messageVersions ?? [{ to: request.to ?? [] }]
  const metadata = metadataOf(request, files?.remote ?? [])
  const attachments =
    files?.attachments ??
    (request.attachment ?? []).filter((a) => a.content !== undefined).map(decodeBrevoAttachment)
  return versions.map((version) => {
    const templateId = version.templateId ?? request.templateId
    const template = templateId === undefined ? null : (context.templates.get(templateId) ?? null)
    const from = request.sender ?? template?.sender ?? undefined
    if (!from) throw brevoFieldError('sender', 'sender_required', 'sender is missing')
    const params = { ...request.params, ...version.params }
    const first = version.to[0]?.email.toLowerCase() ?? ''
    const contact = context.contacts?.get(first) ?? { EMAIL: first }
    const vars = { params, contact, now: context.now, timeZone: context.timeZone }
    const render = (source: string | null | undefined, html = false) =>
      source ? renderTemplate(source, vars, { html }) : null
    const subject = version.subject ?? request.subject ?? template?.subject ?? ''
    const html = template ? template.html : (version.htmlContent ?? request.htmlContent)
    const text = template ? template.text : (version.textContent ?? request.textContent)
    const replyTo =
      version.replyTo ?? request.replyTo ?? (template?.replyTo ? { email: template.replyTo } : null)
    return {
      from,
      to: version.to,
      cc: version.cc ?? request.cc ?? [],
      bcc: version.bcc ?? request.bcc ?? [],
      replyTo: replyTo ? [replyTo] : [],
      subject: render(subject) ?? '',
      html: render(html, true),
      text: render(text),
      headers: request.headers ?? {},
      tags: tagsOf(request, template).map((value) => ({ name: BREVO_TAG_NAME, value })),
      metadata,
      attachments,
      ...(template ? { templateRef: { templateId: template.externalId, params } } : {}),
    } satisfies NormalizedEmail
  })
}
