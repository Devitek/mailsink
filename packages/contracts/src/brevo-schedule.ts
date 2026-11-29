import { z } from 'zod'
import { brevoMonthEnd } from './brevo-read'
import { issue } from './common'

// Brevo scheduled sends (#163, D303), checked against developers.brevo.com on 29/11/2026
// (reference/send-transac-email, get-scheduled-email-by-id, delete-scheduled-email-by-id,
// docs/schedule-batch-sendings) and `@getbrevo/brevo` 6.2.

/** How far ahead `scheduledAt` may be: 72 hours (docs/schedule-batch-sendings). */
export const BREVO_MAX_SCHEDULE_MS = 72 * 60 * 60 * 1000

/**
 * 202 of a scheduled `POST /v3/smtp/email`: Brevo types the body as `any`; Mailsink answers
 * the 201 shape (`messageId`, or `messageIds` with `messageVersions`) plus the `batchId`
 * of the batch, generated when the request has none (à vérifier en réel, #107).
 */
export const BrevoScheduledResponse = z.object({
  messageId: z.string().optional(),
  messageIds: z.array(z.string()).optional(),
  batchId: z.uuid(),
})

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MESSAGE_ID = /^<[^<>\s@]+@[^<>\s@]+>$/

/** A `batchId` (a UUIDv4) or a `messageId` (`<…@…>`), the two identifiers Brevo accepts. */
export const BrevoScheduleIdentifier = z
  .string()
  .refine(
    (v) => UUID_V4.test(v) || MESSAGE_ID.test(v),
    'identifier must be a batchId (UUIDv4) or a messageId (<...@domain>)',
  )

export const BrevoScheduleParams = z.object({ identifier: BrevoScheduleIdentifier })

/** Whether an identifier is a `batchId` (else a `messageId`). */
export const isBrevoBatchId = (identifier: string) => UUID_V4.test(identifier)

export const BrevoScheduleStatus = z.enum(['processed', 'inProgress', 'queued'])

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format')
  .refine((d) => new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'Invalid date')

/** `GET /v3/smtp/emailStatus/{identifier}` query; ignored with a `messageId`. */
export const BrevoEmailStatusQuery = z
  .object({
    startDate: Day.optional(),
    endDate: Day.optional(),
    sort: z.enum(['asc', 'desc']).default('desc'),
    status: BrevoScheduleStatus.optional(),
    limit: z.coerce.number().int().min(0).max(500).default(100),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine(
    (q) => (q.startDate === undefined) === (q.endDate === undefined),
    issue('date_range_required', 'startDate and endDate go together', ['startDate']),
  )
  .refine(
    (q) => !q.startDate || !q.endDate || q.startDate <= q.endDate,
    issue('date_range_order', 'endDate must not be before startDate', ['endDate']),
  )
  .refine(
    (q) => !q.startDate || !q.endDate || q.endDate <= brevoMonthEnd(q.startDate),
    issue('date_range_too_long', 'The date range is at most one month', ['endDate']),
  )

/** One scheduled send: dates as Brevo writes them (nanoseconds, `Z`). */
export const BrevoScheduledEntry = z.object({
  createdAt: z.string(),
  scheduledAt: z.string(),
  status: BrevoScheduleStatus,
})

export const BrevoScheduledBatchResponse = z.object({
  batches: z.array(BrevoScheduledEntry),
  count: z.number().int(),
})

/** A batch (`batches`, `count`) or one message (its entry), as the SDK types it. */
export const BrevoEmailStatusResponse = z.union([BrevoScheduledBatchResponse, BrevoScheduledEntry])

export type BrevoScheduledResponse = z.output<typeof BrevoScheduledResponse>
export type BrevoEmailStatusQuery = z.output<typeof BrevoEmailStatusQuery>
export type BrevoScheduleStatus = z.output<typeof BrevoScheduleStatus>
export type BrevoScheduledEntry = z.output<typeof BrevoScheduledEntry>
export type BrevoEmailStatusResponse = z.output<typeof BrevoEmailStatusResponse>
