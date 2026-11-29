import type { DeliveryStatus } from '@mailsink/contracts'
import type { BadgeStatus } from '@mailsink/ui'

// Schedule state of an inbox row or viewed message (#163, D304), as the server derives it
// (core scheduling/state.ts): canceled for good, or held until a due time still ahead.

export interface ScheduleFields {
  status: DeliveryStatus
  scheduledAt: string | null
  canceledAt: string | null
}

export function scheduleOf(m: ScheduleFields, now: number): 'scheduled' | 'canceled' | null {
  if (m.canceledAt) return 'canceled'
  if (m.status === 'queued' && m.scheduledAt && Date.parse(m.scheduledAt) > now) {
    return 'scheduled'
  }
  return null
}

/** The badge of a message: its schedule state when it has one, else its status. */
export const badgeStatusOf = (m: ScheduleFields, now: number): BadgeStatus =>
  scheduleOf(m, now) ?? m.status
