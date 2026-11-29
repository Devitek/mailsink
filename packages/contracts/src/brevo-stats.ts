import { z } from 'zod'
import { BrevoDay } from './brevo-read'
import { Email, issue } from './common'
import { TemplateExternalId } from './templates'

// Brevo statistics routes of a `brevo` connection (#169, D306), checked against
// developers.brevo.com on 29/11/2026 (get-email-event-report, get-smtp-report,
// get-aggregated-smtp-report). Days are calendar days of the workspace timezone (D284).

const DAY_MS = 86_400_000

/** Calendar days from `start` to `end`, both included. */
export const brevoDaySpan = (start: string, end: string) =>
  Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS) + 1

type Window = { startDate?: string; endDate?: string; days?: number }

/** `startDate`/`endDate` (both or none, in order, at most `max` days) or `days` (1 to `max`). */
function windowShape(max: number) {
  return {
    startDate: BrevoDay.optional(),
    endDate: BrevoDay.optional(),
    days: z.coerce.number().int().min(1).max(max).optional(),
  }
}

function checkWindow<S extends z.ZodType<Window>>(schema: S, max: number): S {
  return schema
    .refine(
      (q) => (q.startDate === undefined) === (q.endDate === undefined),
      issue('date_range_required', 'startDate and endDate go together', ['startDate']),
    )
    .refine(
      (q) => q.days === undefined || q.startDate === undefined,
      issue('days_with_dates', 'days is not compatible with startDate and endDate', ['days']),
    )
    .refine(
      (q) => !q.startDate || !q.endDate || q.startDate <= q.endDate,
      issue('date_range_order', 'endDate must not be before startDate', ['endDate']),
    )
    .refine(
      (q) => !q.startDate || !q.endDate || brevoDaySpan(q.startDate, q.endDate) <= max,
      issue('date_range_too_long', `The date range is at most ${max} days`, ['endDate']),
    ) as S
}

const Sort = z.enum(['asc', 'desc']).default('desc')
const Offset = z.coerce.number().int().min(0).default(0)

/** Event names of the Brevo event log, as `event` filter and in each item. */
export const BrevoStatisticsEvent = z.enum([
  'bounces',
  'hardBounces',
  'softBounces',
  'delivered',
  'spam',
  'requests',
  'opened',
  'clicks',
  'invalid',
  'deferred',
  'blocked',
  'unsubscribed',
  'error',
  'loadedByProxy',
])

/** `tags`: « serialized and urlencoded array » (`["a","b"]`), a comma list or repeated. */
const Tags = z.union([z.string(), z.array(z.string())]).transform((v, ctx) => {
  const values: string[] = []
  for (const item of [v].flat()) {
    const text = item.trim()
    if (!text.startsWith('[')) {
      values.push(...text.split(','))
      continue
    }
    try {
      const parsed: unknown = JSON.parse(text)
      if (!Array.isArray(parsed)) throw new Error('not an array')
      values.push(...parsed.map(String))
    } catch {
      ctx.addIssue({ code: 'custom', message: 'tags must be a JSON array of strings' })
      return z.NEVER
    }
  }
  return [...new Set(values.map((t) => t.trim()).filter(Boolean))]
})

export const BrevoEventReportQuery = checkWindow(
  z.object({
    ...windowShape(90),
    limit: z.coerce.number().int().min(0).max(2500).default(2500),
    offset: Offset,
    email: Email.optional(),
    event: BrevoStatisticsEvent.optional(),
    tags: Tags.optional(),
    messageId: z.string().trim().min(1).optional(),
    templateId: TemplateExternalId.optional(),
    sort: Sort,
  }),
  90,
)

export const BrevoEventReportItem = z.object({
  date: z.string(), // ISO 8601, UTC, seconds
  email: z.string(),
  event: BrevoStatisticsEvent,
  messageId: z.string(),
  from: z.string().optional(),
  link: z.string().optional(), // clicks
  reason: z.string().optional(), // bounces, deferred, blocked, error
  subject: z.string().optional(),
  tag: z.string().optional(), // the first tag of the message
  templateId: z.number().int().optional(),
})

export const BrevoEventReportResponse = z.object({ events: z.array(BrevoEventReportItem) })

/** Counters of a day (`reports[]`) or of the period (`aggregatedReport`). */
const Counters = {
  requests: z.number().int(),
  delivered: z.number().int(),
  hardBounces: z.number().int(),
  softBounces: z.number().int(),
  clicks: z.number().int(),
  uniqueClicks: z.number().int(),
  opens: z.number().int(),
  uniqueOpens: z.number().int(),
  spamReports: z.number().int(),
  blocked: z.number().int(),
  invalid: z.number().int(),
  unsubscribed: z.number().int(),
}

export const BrevoSmtpReportQuery = checkWindow(
  z.object({
    ...windowShape(30),
    limit: z.coerce.number().int().min(0).default(10),
    offset: Offset,
    tag: z.string().trim().min(1).optional(),
    sort: Sort,
  }),
  30,
)

export const BrevoSmtpReport = z.object({ date: z.string(), ...Counters }) // date: YYYY-MM-DD
export const BrevoSmtpReportResponse = z.object({ reports: z.array(BrevoSmtpReport) })

export const BrevoAggregatedReportQuery = checkWindow(
  z.object({ ...windowShape(90), tag: z.string().trim().min(1).optional() }),
  90,
)

export const BrevoAggregatedReport = z.object({ range: z.string(), ...Counters }) // "start|end"

export type BrevoStatisticsEvent = z.output<typeof BrevoStatisticsEvent>
export type BrevoEventReportQuery = z.output<typeof BrevoEventReportQuery>
export type BrevoEventReportItem = z.output<typeof BrevoEventReportItem>
export type BrevoEventReportResponse = z.output<typeof BrevoEventReportResponse>
export type BrevoSmtpReportQuery = z.output<typeof BrevoSmtpReportQuery>
export type BrevoSmtpReport = z.output<typeof BrevoSmtpReport>
export type BrevoSmtpReportResponse = z.output<typeof BrevoSmtpReportResponse>
export type BrevoAggregatedReportQuery = z.output<typeof BrevoAggregatedReportQuery>
export type BrevoAggregatedReport = z.output<typeof BrevoAggregatedReport>
