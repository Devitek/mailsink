// Schedule state of a message (#163, D301), derived from `scheduled_at`, `canceled_at` and
// the aggregate status: no extra status value, a scheduled message stays `queued`.

export interface ScheduleFields {
  status: string
  scheduledAt?: Date | null
  canceledAt?: Date | null
}

export type ScheduleState = 'scheduled' | 'canceled' | null

/**
 * `canceled` once canceled (final); `scheduled` while the due time is ahead and nothing
 * was sent (status `queued`); null otherwise (immediate send, or due and simulated).
 */
export function scheduleStateOf(message: ScheduleFields, now: number = Date.now()): ScheduleState {
  if (message.canceledAt) return 'canceled'
  if (message.status === 'queued' && message.scheduledAt && message.scheduledAt.getTime() > now) {
    return 'scheduled'
  }
  return null
}
