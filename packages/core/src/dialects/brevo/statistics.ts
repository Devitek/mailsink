import type {
  BrevoAggregatedReport,
  BrevoAggregatedReportQuery,
  BrevoEventReportItem,
  BrevoEventReportQuery,
  BrevoEventReportResponse,
  BrevoSmtpReport,
  BrevoSmtpReportQuery,
  BrevoSmtpReportResponse,
  EventType,
} from '@mailsink/contracts'
import {
  type ConnectionEventFact,
  type ConnectionEventRow,
  type Executor,
  listConnectionEventFacts,
  listConnectionEvents,
} from '@mailsink/db'
import { zonedToday } from './days'
import { STATISTICS_NAME, typesOfStatisticsEvent } from './event-names'
import { type BrevoReadOptions, brevoTimestamp } from './read'
import { daysOf, resolveDayWindow } from './windows'

// Brevo statistics of a `brevo` connection (#169, D306): the event log and its daily and
// period reports, computed from the stored events of the connection's messages.

type Scope = { workspaceId: string; connectionId: string }

const bracketed = (id: string) => (id.startsWith('<') ? id : `<${id}>`)
const WITH_REASON = new Set<EventType>([
  'soft_bounce',
  'hard_bounce',
  'deferred',
  'suppressed',
  'failed',
  'invalid',
])

function toItem(row: ConnectionEventRow): BrevoEventReportItem {
  const tag = row.tags[0]
  const reason = WITH_REASON.has(row.type) ? row.data?.reason : undefined
  const link = row.type === 'clicked' ? row.data?.url : undefined
  return {
    date: brevoTimestamp(row.occurredAt),
    email: row.email,
    event: STATISTICS_NAME[row.type] ?? 'requests',
    messageId: row.providerMessageId,
    from: row.from.email,
    subject: row.subject,
    ...(link ? { link } : {}),
    ...(reason ? { reason } : {}),
    ...(tag ? { tag: tag.value || tag.name } : {}),
    ...(row.templateId !== null ? { templateId: row.templateId } : {}),
  }
}

/** `GET /v3/smtp/statistics/events`: the past 30 days by default, newest first. */
export async function listBrevoEvents(
  db: Executor,
  scope: Scope,
  query: BrevoEventReportQuery,
  { timeZone = 'UTC', now = new Date() }: BrevoReadOptions = {},
): Promise<BrevoEventReportResponse> {
  const { since, until } = resolveDayWindow(query, 30, timeZone, now)
  const rows = await listConnectionEvents(db, {
    ...scope,
    since,
    until,
    types: typesOfStatisticsEvent(query.event),
    tags: query.tags,
    email: query.email,
    providerMessageId: query.messageId === undefined ? undefined : bracketed(query.messageId),
    templateId: query.templateId,
    sort: query.sort,
    limit: query.limit,
    offset: query.offset,
  })
  return { events: rows.map(toItem) }
}

type Counters = Omit<BrevoSmtpReport, 'date'>
const COUNTED: Partial<Record<EventType, keyof Counters>> = {
  sent: 'requests',
  delivered: 'delivered',
  hard_bounce: 'hardBounces',
  soft_bounce: 'softBounces',
  clicked: 'clicks',
  opened: 'opens',
  complained: 'spamReports',
  suppressed: 'blocked',
  invalid: 'invalid',
  unsubscribed: 'unsubscribed',
}
const COUNTED_TYPES = Object.keys(COUNTED) as EventType[]

/** Counters of some facts: unique opens and clicks count copies (message and recipient). */
function count(facts: readonly ConnectionEventFact[]): Counters {
  const counters = Object.fromEntries(
    [...Object.values(COUNTED), 'uniqueOpens', 'uniqueClicks'].map((k) => [k, 0]),
  ) as Counters
  const opened = new Set<string>()
  const clicked = new Set<string>()
  for (const fact of facts) {
    const key = COUNTED[fact.type]
    if (key) counters[key] += 1
    const copy = `${fact.messageId} ${fact.email}`
    if (fact.type === 'opened') opened.add(copy)
    if (fact.type === 'clicked') clicked.add(copy)
  }
  return { ...counters, uniqueOpens: opened.size, uniqueClicks: clicked.size }
}

/** `GET /v3/smtp/statistics/reports`: one row per day (zeros included), 10 days by default. */
export async function brevoSmtpReports(
  db: Executor,
  scope: Scope,
  query: BrevoSmtpReportQuery,
  { timeZone = 'UTC', now = new Date() }: BrevoReadOptions = {},
): Promise<BrevoSmtpReportResponse> {
  const window = resolveDayWindow(query, 10, timeZone, now)
  const facts = await listConnectionEventFacts(db, {
    ...scope,
    since: window.since,
    until: window.until,
    types: COUNTED_TYPES,
    tags: query.tag === undefined ? undefined : [query.tag],
  })
  const byDay = new Map<string, ConnectionEventFact[]>()
  for (const fact of facts) {
    const day = zonedToday(fact.occurredAt, timeZone)
    const list = byDay.get(day)
    if (list) list.push(fact)
    else byDay.set(day, [fact])
  }
  const days = daysOf(window)
  if (query.sort === 'desc') days.reverse()
  return {
    reports: days
      .slice(query.offset, query.offset + query.limit)
      .map((date) => ({ date, ...count(byDay.get(date) ?? []) })),
  }
}

/** `GET /v3/smtp/statistics/aggregatedReport`: totals of the period, 90 days by default. */
export async function brevoAggregatedReport(
  db: Executor,
  scope: Scope,
  query: BrevoAggregatedReportQuery,
  { timeZone = 'UTC', now = new Date() }: BrevoReadOptions = {},
): Promise<BrevoAggregatedReport> {
  const window = resolveDayWindow(query, 90, timeZone, now)
  const facts = await listConnectionEventFacts(db, {
    ...scope,
    since: window.since,
    until: window.until,
    types: COUNTED_TYPES,
    tags: query.tag === undefined ? undefined : [query.tag],
  })
  return { range: `${window.start}|${window.end}`, ...count(facts) }
}
