import { z } from 'zod'
import { Address, AddressOut } from './address'
import { brevoAttachmentExtension } from './brevo-rules'
import { Email, IsoDateTime, issue, Page, PageLimit } from './common'
import { prefixedId, WorkspaceRef } from './ids'

// Brevo templates of a workspace (#30): the `templateId` of `POST /v3/smtp/email` is the
// numeric `externalId`, unique per workspace. Subject, html and text may hold
// `{{ params.x }}` and `{{ contact.X }}` placeholders (core/templates/render.ts).

export const TemplateId = prefixedId('tpl')

/** Brevo template id: positive 32-bit integer (Postgres `integer`). */
export const TemplateExternalId = z.coerce.number().int().positive().max(2_147_483_647)

/**
 * Brevo custom template identifier: letters, digits, `-` and `_`, starting with a letter,
 * at most 64 characters (get-smtp-template). Usable instead of the numeric id on the Brevo
 * template routes.
 */
export const CustomTemplateId = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/, 'Letters, digits, "-" and "_", starting with a letter')

const MAX_BODY_CHARS = 1_000_000

/** Extensions create-smtp-template allows for `attachmentUrl` (checked 30/11/2026). */
export const BREVO_TEMPLATE_ATTACHMENT_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    'xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml ' +
    'html htm zip xml ppt pptx tar ez ics mobi msg pub eps'
  ).split(' '),
)

/**
 * Brevo template `attachmentUrl`: an absolute http(s) URL whose last segment has an allowed
 * extension (D316), same rule on the Brevo routes and the Admin API (D336).
 */
export const BrevoTemplateAttachmentUrl = z
  .url({ protocol: /^https?$/ })
  .refine(
    (url) => BREVO_TEMPLATE_ATTACHMENT_EXTENSIONS.has(brevoAttachmentExtension({ url }) ?? ''),
    issue(
      'attachment_extension_unsupported',
      'Unsupported file extension: see the supported extensions of attachmentUrl',
    ),
  )

const TemplateFields = {
  name: z.string().trim().min(1).max(200),
  subject: z.string().max(998),
  html: z.string().max(MAX_BODY_CHARS).nullable().optional(),
  text: z.string().max(MAX_BODY_CHARS).nullable().optional(),
  /** Default sender of the emails sent with this template, unless the request sets one. */
  sender: Address.nullable().optional(),
  /** Brevo `customTemplateId`, unique in the workspace. */
  customTemplateId: CustomTemplateId.nullable().optional(),
  /** Default Reply-To of the emails sent with this template, unless the request sets one. */
  replyTo: Email.nullable().optional(),
  /** Brevo template tag, added to the tags of the emails sent with this template. */
  tag: z.string().max(256).nullable().optional(),
  /** Brevo `toField`, stored and returned (not applied, D285). */
  toField: z.string().max(998).nullable().optional(),
  /** Brevo `attachmentUrl`: downloaded and attached to every send of the template (D316). */
  attachmentUrl: BrevoTemplateAttachmentUrl.nullable().optional(),
}

/**
 * Brevo refuses to send with an inactive template (D285). Admin and seeded templates are
 * active unless `isActive: false`; templates created by `POST /v3/smtp/templates` start
 * inactive, as at Brevo.
 */
const IsActive = z.boolean()

const hasBody = (t: { html?: string | null; text?: string | null }) => Boolean(t.html || t.text)

/** `POST /admin/workspaces/:id/templates` and the `templates` seed of a new workspace. */
export const TemplateInput = z
  .object({
    /** Brevo `templateId`; the next free id of the workspace when absent. */
    externalId: TemplateExternalId.optional(),
    ...TemplateFields,
    isActive: IsActive.default(true),
  })
  .refine(hasBody, issue('html_or_text_required', 'html or text is required', ['html']))

/** `PATCH /admin/workspaces/:id/templates/:templateId`: absent fields are kept. */
export const TemplatePatch = z
  .object({
    name: TemplateFields.name.optional(),
    subject: TemplateFields.subject.optional(),
    html: TemplateFields.html,
    text: TemplateFields.text,
    sender: TemplateFields.sender,
    customTemplateId: TemplateFields.customTemplateId,
    replyTo: TemplateFields.replyTo,
    tag: TemplateFields.tag,
    toField: TemplateFields.toField,
    attachmentUrl: TemplateFields.attachmentUrl,
    isActive: IsActive.optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), {
    message: 'At least one field is required',
    params: { code: 'empty_patch' },
  })

export const TemplateView = z.object({
  id: TemplateId,
  externalId: z.number().int(),
  name: z.string(),
  subject: z.string(),
  html: z.string().nullable(),
  text: z.string().nullable(),
  sender: AddressOut.nullable(),
  isActive: z.boolean(),
  customTemplateId: z.string().nullable(),
  replyTo: z.string().nullable(),
  tag: z.string().nullable(),
  toField: z.string().nullable(),
  attachmentUrl: z.string().nullable(),
  /** True once Brevo `sendTest` sent this template. */
  testSent: z.boolean(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
})

/** `:templateId` of the Admin template routes: the numeric `externalId`. */
export const TemplateParams = z.object({ id: WorkspaceRef, templateId: TemplateExternalId })

/** Ascending `externalId`; `nextCursor` is the `externalId` of the last row. */
export const ListTemplatesQuery = z.object({
  cursor: TemplateExternalId.optional(),
  limit: PageLimit,
})
export const ListTemplatesResponse = Page(TemplateView)

/** At most this many templates in the `templates` seed of `POST /admin/workspaces`. */
export const MAX_SEEDED_TEMPLATES = 500
export const TemplateSeed = z.array(TemplateInput).max(MAX_SEEDED_TEMPLATES)

export type TemplateInput = z.output<typeof TemplateInput>
export type TemplateInputRaw = z.input<typeof TemplateInput>
export type TemplatePatch = z.output<typeof TemplatePatch>
export type TemplateView = z.output<typeof TemplateView>
export type ListTemplatesQuery = z.output<typeof ListTemplatesQuery>
export type ListTemplatesResponse = z.output<typeof ListTemplatesResponse>
