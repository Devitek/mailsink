import {
  type BrevoEmailStatusQuery,
  type BrevoEmailStatusResponse,
  type BrevoScheduledEntry,
  type BrevoScheduleStatus,
  isBrevoBatchId,
} from '@mailsink/contracts'
import { type Database, listScheduledMessages, type ScheduledMessageRow } from '@mailsink/db'
import { DomainError } from '../../errors'
import type { LiveDeps } from '../../events/live'
import { cancelScheduledMessage, publishScheduleChange } from '../../scheduling/service'
import { scheduleStateOf } from '../../scheduling/state'
import { zonedDayRange, zonedToday } from './days'
import { brevoFieldError } from './normalize'
import { brevoNanoDate } from './schedule'

// Brevo `GET /v3/smtp/emailStatus/{identifier}` and `DELETE /v3/smtp/email/{identifier}`
// (#163, D303), on the scheduled sends of the calling connection. A canceled send is gone,
// as Brevo deletes it: 404 `document_not_found`.

export interface BrevoScope {
  workspaceId: string
  connectionId: string
}

const NOT_FOUND = 'Record(s) for identifier not found'
const IN_FLIGHT = new Set(['queued', 'sent', 'deferred'])
const DAY_MS = 86_400_000

/** `queued` until due, `inProgress` while the simulation runs, then `processed`. */
function statusOf(rows: readonly ScheduledMessageRow[], now: number): BrevoScheduleStatus {
  if (rows.some((r) => scheduleStateOf(r, now) === 'scheduled')) return 'queued'
  return rows.some((r) => IN_FLIGHT.has(r.status)) ? 'inProgress' : 'processed'
}

/** The sends of a batch: the messages of one request share their creation time. */
function entriesOf(rows: readonly ScheduledMessageRow[], now: number): BrevoScheduledEntry[] {
  const groups = new Map<string, ScheduledMessageRow[]>()
  for (const row of rows) {
    const key = `${row.createdAt.getTime()} ${row.scheduledAt?.getTime()}`
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.values()].map((group) => {
    const [first] = group as [ScheduledMessageRow]
    return {
      createdAt: brevoNanoDate(first.createdAt),
      scheduledAt: brevoNanoDate(first.scheduledAt ?? first.createdAt),
      status: statusOf(group, now),
    }
  })
}

async function lookup(
  db: Database,
  scope: BrevoScope,
  identifier: string,
  extra: Partial<Parameters<typeof listScheduledMessages>[1]> = {},
): Promise<ScheduledMessageRow[]> {
  const key = isBrevoBatchId(identifier) ? { batchId: identifier } : { messageId: identifier }
  const rows = await listScheduledMessages(db, { ...scope, ...key, ...extra })
  return rows.filter((r) => r.canceledAt === null)
}

/** The sends of a batch (filtered, paged) or the one scheduled message. */
export async function getBrevoEmailStatus(
  db: Database,
  scope: BrevoScope,
  identifier: string,
  query: BrevoEmailStatusQuery,
  options: { timeZone?: string; now?: number } = {},
): Promise<BrevoEmailStatusResponse> {
  const now = options.now ?? Date.now()
  if (!isBrevoBatchId(identifier)) {
    const rows = await lookup(db, scope, identifier)
    const [entry] = entriesOf(rows, now)
    if (!entry) throw new DomainError('not_found', NOT_FOUND)
    return entry
  }
  const timeZone = options.timeZone ?? 'UTC'
  let window = {}
  if (query.startDate && query.endDate) {
    const oldest = zonedToday(new Date(now - 30 * DAY_MS), timeZone)
    if (query.startDate < oldest) {
      throw brevoFieldError(
        'startDate',
        'start_date_too_old',
        'startDate cannot be more than 30 days older than the current date',
      )
    }
    window = zonedDayRange(query.startDate, query.endDate, timeZone)
  }
  const rows = await lookup(db, scope, identifier, { ...window, sort: query.sort })
  if (rows.length === 0) throw new DomainError('not_found', NOT_FOUND)
  const entries = entriesOf(rows, now).filter((e) => !query.status || e.status === query.status)
  return { batches: entries.slice(query.offset, query.offset + query.limit), count: entries.length }
}

/** Cancels the scheduled message, or every scheduled message of the batch: 204. */
export async function deleteBrevoScheduled(
  live: LiveDeps,
  scope: BrevoScope,
  identifier: string,
): Promise<void> {
  const now = Date.now()
  const rows = await lookup(live.db, scope, identifier)
  if (rows.length === 0) throw new DomainError('not_found', NOT_FOUND)
  const pending = rows.filter((r) => scheduleStateOf(r, now) === 'scheduled')
  if (pending.length === 0) {
    throw brevoFieldError(
      'identifier',
      'schedule_processed',
      'The scheduled email(s) have already been processed',
    )
  }
  for (const row of pending) {
    try {
      const change = await cancelScheduledMessage(live.db, scope.workspaceId, row.id, {
        origin: 'api',
        now,
      })
      publishScheduleChange(live.bus, scope.workspaceId, change)
    } catch (error) {
      // Sent or canceled meanwhile: the others are still canceled.
      if (!(error instanceof DomainError)) throw error
    }
  }
}
