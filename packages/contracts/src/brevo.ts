import { z } from 'zod'
import {
  BREVO_ATTACHMENT_EXTENSIONS,
  BREVO_MAX_PARAMS_BYTES,
  BREVO_MAX_TOTAL_PARAMS_BYTES,
  BREVO_STANDARD_HEADERS,
  brevoAttachmentExtension,
  brevoHeaderName,
  paramsBytes,
} from './brevo-rules'
import { Email, IsoDateTime, issue } from './common'
import { TemplateExternalId } from './templates'

// Brevo drop-in dialect, `POST /v3/smtp/email` (#29), mirrors `SendTransacEmailRequest` of
// the official SDK (`@getbrevo/brevo` 6.x). Unknown keys are dropped, as Brevo ignores them.

/** Brevo caps a message version at 99 recipients and a request at 2000. */
export const BREVO_MAX_VERSION_RECIPIENTS = 99
export const BREVO_MAX_TOTAL_RECIPIENTS = 2000

export const BrevoAddress = z.object({
  email: Email,
  name: z.string().max(70).optional(),
})

/**
 * A recipient: an address plus Brevo's per-recipient tracking booleans (« A value other
 * than `true`/`false` is rejected »), validated then dropped (Mailsink adds no pixel).
 */
const BrevoRecipient = BrevoAddress.extend({
  contactPixelTrackingConsent: z.boolean().optional(),
  removeTrackingPixel: z.boolean().optional(),
}).transform(({ email, name }) => (name === undefined ? { email } : { email, name }))
const Recipients = z.array(BrevoRecipient).max(BREVO_MAX_VERSION_RECIPIENTS)

/**
 * `sender`: an address, or a sender `id` (dedicated IP senders). Mailsink has no sender
 * registry to resolve an id against, so an id is refused with Brevo's 400 (D297).
 */
export const BrevoSender = z
  .object({ email: Email.optional(), name: z.string().max(70).optional(), id: z.int().optional() })
  .transform((s, ctx) => {
    if (s.id !== undefined) {
      ctx.issues.push({
        code: 'custom',
        input: s.id,
        path: ['id'],
        message: `Sender id ${s.id} not found: Mailsink has no sender registry, send sender.email`,
        params: { code: 'sender_id_unsupported' },
      })
      return z.NEVER
    }
    if (s.email === undefined) {
      ctx.issues.push({
        code: 'custom',
        input: s,
        path: ['email'],
        message: 'sender.email is required when sender.id is absent',
        params: { code: 'sender_email_required' },
      })
      return z.NEVER
    }
    return s.name === undefined ? { email: s.email } : { email: s.email, name: s.name }
  })
const Params = z.record(z.string(), z.unknown())

export const BrevoAttachment = z
  .object({
    content: z.base64().optional(),
    url: z.url().optional(), // fetched at ingestion (#161)
    name: z.string().min(1).max(255).optional(),
  })
  .refine((a) => a.content !== undefined || a.url !== undefined, {
    message: 'An attachment needs content or url',
    params: { code: 'attachment_content_required' },
  })
  .refine((a) => a.content === undefined || a.name !== undefined, {
    message: 'name is required with content',
    params: { code: 'attachment_name_required' },
    path: ['name'],
  })
  .refine((a) => BREVO_ATTACHMENT_EXTENSIONS.has(brevoAttachmentExtension(a) ?? ''), {
    message: 'Unsupported file extension: see the supported extensions of the attachment field',
    params: { code: 'attachment_extension_unsupported' },
    path: ['name'],
  })

export const BrevoMessageVersion = z.object({
  to: Recipients.min(1),
  cc: Recipients.optional(),
  bcc: Recipients.optional(),
  replyTo: BrevoAddress.optional(),
  subject: z.string().max(998).optional(),
  htmlContent: z.string().optional(),
  textContent: z.string().optional(),
  params: Params.optional(),
  /** Only with a global `templateId` (send-transac-email, #162). */
  templateId: TemplateExternalId.optional(),
})

const recipientCount = (r: { to?: unknown[]; cc?: unknown[]; bcc?: unknown[] }) =>
  (r.to?.length ?? 0) + (r.cc?.length ?? 0) + (r.bcc?.length ?? 0)

export const BrevoSendRequest = z
  .object({
    sender: BrevoSender.optional(),
    to: Recipients.optional(),
    cc: Recipients.optional(),
    bcc: Recipients.optional(),
    replyTo: BrevoAddress.optional(),
    subject: z.string().max(998).optional(),
    htmlContent: z.string().optional(),
    textContent: z.string().optional(),
    templateId: TemplateExternalId.optional(),
    params: Params.optional(),
    headers: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .superRefine((h, ctx) => {
        for (const name of Object.keys(h)) {
          if (!BREVO_STANDARD_HEADERS.has(name.toLowerCase())) continue
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: `Standard email headers are not supported in headers: use the body fields`,
            params: { code: 'standard_header_unsupported' },
          })
        }
      })
      .transform((h) =>
        Object.fromEntries(Object.entries(h).map(([k, v]) => [brevoHeaderName(k), String(v)])),
      )
      .optional(),
    attachment: z.array(BrevoAttachment).max(100).optional(),
    tags: z.array(z.string()).optional(), // Brevo documents no bound (D298)
    scheduledAt: IsoDateTime.optional(), // stored, not delayed
    batchId: z.uuid().optional(),
    messageVersions: z.array(BrevoMessageVersion).min(1).max(1000).optional(),
  })
  .refine(
    (b) => b.messageVersions !== undefined || (b.to?.length ?? 0) > 0,
    issue('to_required', 'to is required when messageVersions is absent', ['to']),
  )
  .refine(
    (b) => b.templateId !== undefined || Boolean(b.htmlContent || b.textContent),
    issue('content_required', 'htmlContent, textContent or templateId is required', [
      'htmlContent',
    ]),
  )
  .refine(
    (b) => b.templateId !== undefined || b.sender !== undefined,
    issue('sender_required', 'sender is required when templateId is absent', ['sender']),
  )
  .refine(
    (b) =>
      b.templateId !== undefined ||
      b.subject !== undefined ||
      (b.messageVersions?.every((v) => v.subject !== undefined) ?? false),
    issue('subject_required', 'subject is required when templateId is absent', ['subject']),
  )
  .refine(
    (b) =>
      b.templateId !== undefined || !b.messageVersions?.some((v) => v.templateId !== undefined),
    issue(
      'version_template_requires_global',
      'messageVersions[].templateId needs a global templateId',
      ['messageVersions'],
    ),
  )
  .refine(
    (b) =>
      Boolean(b.htmlContent || b.textContent) ||
      !b.messageVersions?.some((v) => v.htmlContent !== undefined || v.textContent !== undefined),
    issue(
      'version_content_requires_global',
      'messageVersions[].htmlContent and textContent need a global htmlContent or textContent',
      ['messageVersions'],
    ),
  )
  .refine(
    (b) =>
      (b.messageVersions
        ? b.messageVersions.reduce((sum, v) => sum + recipientCount(v), 0)
        : recipientCount(b)) <= BREVO_MAX_TOTAL_RECIPIENTS,
    issue('too_many_recipients', `At most ${BREVO_MAX_TOTAL_RECIPIENTS} recipients`, ['to']),
  )
  .superRefine((b, ctx) => {
    const tooLarge = (path: PropertyKey[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message, params: { code: 'params_too_large' } })
    const objects = [
      { path: ['params'], params: b.params },
      ...(b.messageVersions ?? []).map((v, i) => ({
        path: ['messageVersions', i, 'params'],
        params: v.params,
      })),
    ]
    let total = 0
    for (const { path, params } of objects) {
      const bytes = paramsBytes(params)
      total += bytes
      if (bytes > BREVO_MAX_PARAMS_BYTES) tooLarge(path, 'params must not exceed 100 KB')
    }
    if (total > BREVO_MAX_TOTAL_PARAMS_BYTES) {
      tooLarge(['params'], 'Cumulative params across all versions must not exceed 1000 KB')
    }
  })

/** 201: `messageId` for a single message, `messageIds` (one per version) otherwise. */
export const BrevoSendResponse = z.union([
  z.object({ messageId: z.string() }), // "<msg_…@mailsink>", the Message-ID header
  z.object({ messageIds: z.array(z.string()) }),
])

/** Brevo error codes Mailsink answers with (developers.brevo.com, « Error codes »). */
export const BrevoErrorCode = z.enum([
  'invalid_parameter',
  'missing_parameter',
  'out_of_range',
  'unauthorized',
  'permission_denied',
  'document_not_found',
  'method_not_allowed', // deleting an active template (delete-smtp-template, #170)
  'duplicate_parameter', // also a reused idempotency key with another body (D279)
  'too_many_requests', // not in Brevo's list, which only documents the 429 status
  'chaos_injected', // Mailsink chaos (D93), whatever the drawn status
  'internal_error',
])

export const BrevoError = z.object({
  code: BrevoErrorCode,
  message: z.string(),
  /** sendTest only: the addresses that are not test contacts (send-test-template, D288). */
  unexistingEmails: z.array(z.string()).optional(),
})

export type BrevoAddress = z.output<typeof BrevoAddress>
export type BrevoAttachment = z.output<typeof BrevoAttachment>
export type BrevoMessageVersion = z.output<typeof BrevoMessageVersion>
export type BrevoSendRequest = z.output<typeof BrevoSendRequest>
export type BrevoSendRequestInput = z.input<typeof BrevoSendRequest>
export type BrevoSendResponse = z.output<typeof BrevoSendResponse>
export type BrevoErrorCode = z.output<typeof BrevoErrorCode>
export type BrevoError = z.output<typeof BrevoError>
