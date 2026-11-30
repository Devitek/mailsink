import { z } from 'zod'
import { brevoAttachmentExtension } from './brevo-rules'
import { Email, issue } from './common'
import { CustomTemplateId, TemplateExternalId } from './templates'

// Brevo template routes of a `brevo` connection (#170, D285), checked against
// developers.brevo.com on 29/11/2026: `GET/POST /v3/smtp/templates`,
// `GET/PUT/DELETE /v3/smtp/templates/{templateId}`, `POST …/{templateId}/sendTest` and
// `POST /v3/smtp/template/preview`. Same table as the Admin template API (D128).

/** `{templateId}` of get and update: the numeric id or the `customTemplateId`. */
export const BrevoTemplateRef = z.union([
  z
    .string()
    .regex(/^\d+$/)
    .transform((s) => Number(s))
    .pipe(z.number().int().positive().max(2_147_483_647)),
  CustomTemplateId,
])

/** `{templateId}` of delete and sendTest: numeric only (delete-smtp-template). */
export const BrevoNumericTemplateParams = z.object({ templateId: TemplateExternalId })

export const BrevoListTemplatesQuery = z.object({
  templateStatus: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(0).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(['asc', 'desc']).default('desc'),
  // Accepted, filters nothing: every Mailsink template is html code, none was made with an
  // editor (D285, D316).
  editorType: z.enum(['richTextEditor']).optional(),
})

/** `sender` of create and update: an email (and name); a sender `id` is not supported. */
const BrevoTemplateSender = z
  .object({
    email: Email.optional(),
    id: z.number().int().optional(),
    name: z.string().max(70).optional(),
  })
  .refine(
    (s) => s.id === undefined,
    issue('sender_id_unsupported', 'sender.id is not supported, use sender.email', ['id']),
  )
  .refine(
    (s) => s.email !== undefined,
    issue('sender_email_required', 'sender.email is required', ['email']),
  )

const HtmlContent = z
  .string()
  .refine(
    (h) => h.length > 10,
    issue('html_too_short', 'htmlContent must have more than 10 characters'),
  )

/** Extensions create-smtp-template allows for `attachmentUrl` (checked 30/11/2026). */
export const BREVO_TEMPLATE_ATTACHMENT_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    'xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml ' +
    'html htm zip xml ppt pptx tar ez ics mobi msg pub eps'
  ).split(' '),
)

/** An absolute http(s) URL whose last segment has an allowed extension (D316). */
const AttachmentUrl = z
  .url({ protocol: /^https?$/ })
  .refine(
    (url) => BREVO_TEMPLATE_ATTACHMENT_EXTENSIONS.has(brevoAttachmentExtension({ url }) ?? ''),
    issue(
      'attachment_extension_unsupported',
      'Unsupported file extension: see the supported extensions of attachmentUrl',
    ),
  )

const Fields = {
  htmlContent: HtmlContent.optional(),
  /** Downloaded once by the create or update (D316); `htmlContent` wins when both are sent. */
  htmlUrl: z.url({ protocol: /^https?$/ }).optional(),
  /** Downloaded and attached to every send of the template (D316). */
  attachmentUrl: AttachmentUrl.optional(),
  isActive: z.boolean().optional(),
  replyTo: Email.optional(),
  tag: z.string().max(256).optional(),
  /** Display name of the `to` recipients: `{FNAME}` or `{{ contact.FNAME }}` (D316). */
  toField: z.string().max(998).optional(),
}

export const BrevoCreateTemplateRequest = z
  .object({
    templateName: z.string().trim().min(1).max(200),
    subject: z.string().min(1).max(998),
    sender: BrevoTemplateSender,
    ...Fields,
  })
  .refine(
    (b) => b.htmlContent !== undefined || b.htmlUrl !== undefined,
    issue('html_content_required', 'htmlContent or htmlUrl is required', ['htmlContent']),
  )

export const BrevoUpdateTemplateRequest = z.object({
  templateName: z.string().trim().min(1).max(200).optional(),
  subject: z.string().min(1).max(998).optional(),
  sender: BrevoTemplateSender.optional(),
  ...Fields,
})

export const BrevoCreateTemplateResponse = z.object({ id: z.number().int() })

/** getSmtpTemplateOverview of the official SDK. */
export const BrevoTemplateOverview = z.object({
  id: z.number().int(),
  name: z.string(),
  subject: z.string(),
  isActive: z.boolean(),
  testSent: z.boolean(),
  sender: z.object({ name: z.string().optional(), email: z.string().optional() }),
  replyTo: z.string(),
  toField: z.string(),
  tag: z.string(),
  htmlContent: z.string(),
  createdAt: z.string(),
  modifiedAt: z.string(),
  /** Single template reads only: true when the html holds `{{ doubleoptin }}`. */
  doiTemplate: z.boolean().optional(),
  customTemplateId: z.string().optional(),
})

export const BrevoListTemplatesResponse = z.object({
  count: z.number().int(),
  templates: z.array(BrevoTemplateOverview),
})

export const BrevoSendTestRequest = z.object({ emailTo: z.array(Email).max(50).optional() })

export const BrevoPreviewRequest = z
  .object({
    templateId: TemplateExternalId,
    email: Email.optional(),
    params: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (b) => b.email !== undefined || b.params !== undefined,
    issue('email_or_params_required', 'email or params is required', ['email']),
  )

export const BrevoPreviewResponse = z.object({
  fromEmail: z.string().optional(),
  fromName: z.string().optional(),
  html: z.string().optional(),
  subject: z.string().optional(),
  previewText: z.string().optional(),
  usedFeedNames: z.array(z.string()).optional(),
})

export type BrevoTemplateRef = z.output<typeof BrevoTemplateRef>
export type BrevoListTemplatesQuery = z.output<typeof BrevoListTemplatesQuery>
export type BrevoCreateTemplateRequest = z.output<typeof BrevoCreateTemplateRequest>
export type BrevoUpdateTemplateRequest = z.output<typeof BrevoUpdateTemplateRequest>
export type BrevoTemplateOverview = z.output<typeof BrevoTemplateOverview>
export type BrevoListTemplatesResponse = z.output<typeof BrevoListTemplatesResponse>
export type BrevoSendTestRequest = z.output<typeof BrevoSendTestRequest>
export type BrevoPreviewRequest = z.output<typeof BrevoPreviewRequest>
export type BrevoPreviewResponse = z.output<typeof BrevoPreviewResponse>
