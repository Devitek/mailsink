import type { EventOrigin, MessageScheduleResponse } from '@mailsink/contracts'
import type { LiveDeps } from '../events/live'
import {
  cancelScheduledMessage,
  publishScheduleChange,
  rescheduleMessage,
  type ScheduleChange,
} from './service'

// « Send now » and « Cancel » of a scheduled message (#163, D304), shared by the Capture API
// (`POST /capture/messages/:id/send-now`, `/cancel`), the MCP tools and the viewer. A
// message that is not scheduled answers 409 `conflict`, an unknown one 404.

const view = (change: ScheduleChange): MessageScheduleResponse => ({
  id: change.id,
  scheduledAt: change.scheduledAt?.toISOString() ?? null,
  canceledAt: change.canceledAt?.toISOString() ?? null,
})

/** Moves the due time to now: the simulation and its webhooks run within a worker tick. */
export async function sendScheduledNow(
  live: LiveDeps,
  workspaceId: string,
  messageId: string,
  origin: EventOrigin,
): Promise<MessageScheduleResponse> {
  const now = Date.now()
  const change = await rescheduleMessage(live.db, workspaceId, messageId, new Date(now), {
    origin,
    now,
  })
  publishScheduleChange(live.bus, workspaceId, change)
  return view(change)
}

/** Cancels the scheduled message for good. */
export async function cancelScheduled(
  live: LiveDeps,
  workspaceId: string,
  messageId: string,
  origin: EventOrigin,
): Promise<MessageScheduleResponse> {
  const change = await cancelScheduledMessage(live.db, workspaceId, messageId, { origin })
  publishScheduleChange(live.bus, workspaceId, change)
  return view(change)
}
