import type { MessageScheduleResponse } from '@mailsink/contracts'
import { cancelScheduled, sendScheduledNow } from '@mailsink/core'
import type { Runtime } from '../runtime/container'
import { workspaceOfSlug } from './messages.server'

export type ScheduleAction = 'send_now' | 'cancel'

/**
 * « Send now » and « Cancel » of a scheduled message in the viewer (#163, D304): the
 * services of `POST /capture/messages/:id/send-now` and `/cancel` with origin `ui`.
 */
export async function scheduleUiAction(
  runtime: Runtime,
  slug: string,
  messageId: string,
  action: ScheduleAction,
): Promise<MessageScheduleResponse> {
  const { id: workspaceId } = await workspaceOfSlug(runtime, slug)
  const live = { db: runtime.db.db, bus: runtime.bus }
  return action === 'send_now'
    ? sendScheduledNow(live, workspaceId, messageId, 'ui')
    : cancelScheduled(live, workspaceId, messageId, 'ui')
}
