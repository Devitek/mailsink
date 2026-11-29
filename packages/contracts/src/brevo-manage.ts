import { z } from 'zod'
import { BrevoDay } from './brevo-read'
import { Email, issue } from './common'

// Brevo content and management routes of a `brevo` connection (#169, #172, D306 to D309),
// checked against developers.brevo.com on 29/11/2026: get-transac-email-content,
// get-blocked-domains, block-new-domain, delete-blocked-domain, delete-hardbounces and
// delete-an-smtp-transactional-log.

/** `GET /v3/smtp/emails/{uuid}`: one copy, its body and its events. */
export const BrevoEmailContent = z.object({
  email: z.string(),
  subject: z.string(),
  templateId: z.number().int().optional(),
  date: z.string(), // ISO 8601, UTC, seconds
  events: z.array(z.object({ name: z.string(), time: z.string() })),
  body: z.string().optional(), // the HTML, else the text
  attachmentCount: z.number().int().optional(),
})

export const BrevoEmailContentParams = z.object({ uuid: z.string() })

const DOMAIN_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/

/** A domain name (`example.com`), lowercased, without a trailing dot. */
export const BrevoDomain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((d) => d.replace(/\.$/, ''))
  .pipe(z.string().regex(DOMAIN_RE, 'Invalid domain name'))

export const BrevoBlockDomainRequest = z.object({ domain: BrevoDomain })
export const BrevoBlockedDomainParams = z.object({ domain: BrevoDomain })
export const BrevoBlockedDomainsResponse = z.object({ domains: z.array(z.string()) })

type Range = { from?: string; to?: string }
const inOrder = ({ from, to }: Range) => !from || !to || from <= to

export const BrevoDeleteHardbouncesRequest = z
  .object({
    startDate: BrevoDay.optional(),
    endDate: BrevoDay.optional(),
    contactEmail: Email.optional(),
  })
  .refine(
    (b) => inOrder({ from: b.startDate, to: b.endDate }),
    issue('date_range_order', 'endDate must not be before startDate', ['endDate']),
  )

/** 200 when nothing matched (Brevo documents an empty object), 204 otherwise. */
export const BrevoNothingDeleted = z.object({})

const MESSAGE_ID_RE = /^<[^<>\s]+@[^<>\s]+>$/

/** `{identifier}`: a message id in angle brackets with an `@`, or an address. */
export const BrevoLogIdentifier = z.string().transform((value, ctx) => {
  const text = value.trim()
  if (MESSAGE_ID_RE.test(text)) return { messageId: text } as const
  const email = Email.safeParse(text)
  if (email.success) return { email: email.data } as const
  ctx.addIssue({
    code: 'custom',
    message: 'identifier must be a message id (<…@…>) or an email address',
    params: { code: 'invalid_log_identifier' },
  })
  return z.NEVER
})

export const BrevoDeleteLogParams = z.object({ identifier: BrevoLogIdentifier })

export const BrevoDeleteLogQuery = z
  .object({ from_date: BrevoDay.optional(), to_date: BrevoDay.optional() })
  .refine(
    (q) => inOrder({ from: q.from_date, to: q.to_date }),
    issue('date_range_order', 'to_date must not be before from_date', ['to_date']),
  )

export type BrevoEmailContent = z.output<typeof BrevoEmailContent>
export type BrevoBlockedDomainsResponse = z.output<typeof BrevoBlockedDomainsResponse>
export type BrevoDeleteHardbouncesRequest = z.output<typeof BrevoDeleteHardbouncesRequest>
export type BrevoLogIdentifier = z.output<typeof BrevoLogIdentifier>
export type BrevoDeleteLogQuery = z.output<typeof BrevoDeleteLogQuery>
