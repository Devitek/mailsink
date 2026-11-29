import type { EventOrigin } from '@mailsink/contracts'
import {
  type Database,
  deletePendingSimulationJobs,
  type Executor,
  enqueueJobs,
  insertMessageEvents,
  lockMessage,
  type MessageEventRow,
  newId,
  type SimulatedMessage,
  setMessageSchedule,
} from '@mailsink/db'
import { DomainError } from '../errors'
import { type EventBus, publishAll } from '../events/bus'
import { eventFrame } from '../events/frames'
import { type ScheduleState, scheduleStateOf } from './state'

// Scheduled send actions (#163, D301, D304): reschedule (Resend `PATCH /emails/:id`, the
// « send now » of the UI, MCP and Capture API) and the final cancellation (Resend
// `POST /emails/:id/cancel`, Brevo `DELETE /v3/smtp/email/{identifier}`). Each runs in one
// transaction with the message row locked, like the simulation, so a job that is running
// meanwhile sees the change.

export interface ScheduleChange {
  id: string
  connectionId: string | null
  scheduledAt: Date | null
  canceledAt: Date | null
  /** The `scheduled` (new due time) or `canceled` event written. */
  event: MessageEventRow
}

export interface ScheduleActionOptions {
  origin: EventOrigin
  now?: number
  /** Error of a message that is not scheduled (default: 409 `conflict`). */
  refuse?: (state: ScheduleState) => Error
}

function defaultRefusal(state: ScheduleState): Error {
  return new DomainError(
    'conflict',
    state === 'canceled'
      ? 'The message was canceled: it cannot be sent nor rescheduled'
      : 'The message is not scheduled',
  )
}

/** Locks a scheduled message of the workspace, or throws (404, then the refusal). */
async function lockScheduled(
  tx: Executor,
  workspaceId: string,
  messageId: string,
  options: ScheduleActionOptions,
  now: number,
): Promise<SimulatedMessage> {
  const message = await lockMessage(tx, messageId)
  if (!message || message.workspaceId !== workspaceId) {
    throw new DomainError('not_found', 'Message not found')
  }
  const state = scheduleStateOf(message, now)
  if (state !== 'scheduled') throw (options.refuse ?? defaultRefusal)(state)
  return message
}

async function writeEvent(
  tx: Executor,
  message: SimulatedMessage,
  type: 'scheduled' | 'canceled',
  origin: EventOrigin,
  now: number,
  data: MessageEventRow['data'],
): Promise<MessageEventRow> {
  const event: MessageEventRow = {
    id: newId('evt', now),
    workspaceId: message.workspaceId,
    messageId: message.id,
    recipientEmail: null,
    type,
    origin,
    data,
    occurredAt: new Date(now),
  }
  await insertMessageEvents(tx, [event])
  return event
}

/**
 * Moves the due time of a scheduled message (at or before now: sent at once). Its pending
 * job is replaced by one at the new time; a `scheduled` event records it, without webhook
 * (`email.scheduled` fires once, at acceptance).
 */
export async function rescheduleMessage(
  db: Database,
  workspaceId: string,
  messageId: string,
  at: Date,
  options: ScheduleActionOptions,
): Promise<ScheduleChange> {
  const now = options.now ?? Date.now()
  return db.transaction(async (tx) => {
    const message = await lockScheduled(tx, workspaceId, messageId, options, now)
    const scheduledAt = new Date(Math.max(at.getTime(), now))
    await setMessageSchedule(tx, messageId, { scheduledAt })
    await deletePendingSimulationJobs(tx, messageId)
    await enqueueJobs(tx, [
      { kind: 'simulate_delivery', workspaceId, payload: { messageId }, runAt: scheduledAt },
    ])
    const event = await writeEvent(tx, message, 'scheduled', options.origin, now, {
      scheduledAt: scheduledAt.toISOString(),
    })
    return {
      id: messageId,
      connectionId: message.connectionId,
      scheduledAt,
      canceledAt: null,
      event,
    }
  })
}

/** Cancels a scheduled message for good: kept, never simulated, `canceled` event. */
export async function cancelScheduledMessage(
  db: Database,
  workspaceId: string,
  messageId: string,
  options: ScheduleActionOptions,
): Promise<ScheduleChange> {
  const now = options.now ?? Date.now()
  return db.transaction(async (tx) => {
    const message = await lockScheduled(tx, workspaceId, messageId, options, now)
    const canceledAt = new Date(now)
    await setMessageSchedule(tx, messageId, { canceledAt })
    await deletePendingSimulationJobs(tx, messageId)
    const event = await writeEvent(tx, message, 'canceled', options.origin, now, null)
    return {
      id: messageId,
      connectionId: message.connectionId,
      scheduledAt: message.scheduledAt ?? null,
      canceledAt,
      event,
    }
  })
}

/** Publishes the event of a schedule change (D6). */
export function publishScheduleChange(
  bus: EventBus | undefined,
  workspaceId: string,
  change: ScheduleChange,
): void {
  if (!bus?.hasSubscribers(workspaceId)) return
  publishAll(bus, workspaceId, [eventFrame(change.event, change.connectionId)])
}
