import { randomUUID } from 'node:crypto'
import { BREVO_MAX_SCHEDULE_MS, type BrevoSendRequest } from '@mailsink/contracts'
import { brevoFieldError } from './normalize'

// Brevo `scheduledAt` of `POST /v3/smtp/email` (#163, D303): a UTC date-time with its offset
// (send-transac-email), at most 72 hours ahead (docs/schedule-batch-sendings). A date that is
// not ahead sends at once (Brevo documents nothing, à vérifier en réel, #107). Brevo may
// delay a scheduled email by up to 5 minutes; Mailsink sends at the exact time.

export interface BrevoSchedule {
  /** Due time, or null for an immediate send. */
  at: Date | null
  /** The request `batchId`, else a UUIDv4 generated for a scheduled send. */
  batchId: string | undefined
}

/** Due time and batch of a request; a date too far ahead is a 400 `invalid_parameter`. */
export function resolveBrevoSchedule(request: BrevoSendRequest, now: number): BrevoSchedule {
  if (!request.scheduledAt) return { at: null, batchId: request.batchId }
  const at = Date.parse(request.scheduledAt)
  if (at - now > BREVO_MAX_SCHEDULE_MS) {
    throw brevoFieldError(
      'scheduledAt',
      'schedule_too_far',
      'scheduledAt cannot be more than 72 hours in the future',
    )
  }
  if (at <= now) return { at: null, batchId: request.batchId }
  return { at: new Date(at), batchId: request.batchId ?? randomUUID() }
}

const pad = (iso: string) => iso.replace(/\.(\d{3})Z$/, '.$1000000Z')

/** A date as Brevo writes it in `emailStatus` (`2022-02-26T11:36:43.576000000Z`). */
export const brevoNanoDate = (date: Date) => pad(date.toISOString())
