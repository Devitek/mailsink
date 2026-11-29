import { type ResendEmailRef, ResendUpdateEmailRequest } from '@mailsink/contracts'
import { DomainError } from '../errors'
import type { LiveDeps } from '../events/live'
import { resolveResendSchedule } from '../scheduling/resend-date'
import {
  cancelScheduledMessage,
  publishScheduleChange,
  rescheduleMessage,
  type ScheduleActionOptions,
} from '../scheduling/service'
import type { ScheduleState } from '../scheduling/state'
import { resendError } from './resend'
import { messageIdOfResend, resendIdOf } from './resend-ingest'
import { UUID_RE } from './resend-read'

// Resend `PATCH /emails/:id` (update-email) and `POST /emails/:id/cancel` (cancel-email)
// (#163, D302): both answer `{ object: 'email', id }`. Resend documents no error for an email
// that is not scheduled; Mailsink answers `400 validation_error` (à vérifier en réel, #107).

function messageIdOf(resendId: string): string {
  if (!UUID_RE.test(resendId)) {
    throw new DomainError('validation_error', 'The `id` must be a valid UUID.', {
      details: { resend: 'invalid_parameter' },
    })
  }
  return messageIdOfResend(resendId)
}

const refusal = (action: 'update' | 'cancel') => (state: ScheduleState) =>
  resendError({
    name: 'validation_error',
    status: 400,
    message:
      state !== 'canceled'
        ? 'This email is not scheduled.'
        : action === 'update'
          ? 'This email has been canceled and cannot be rescheduled.'
          : 'This email has already been canceled.',
  })

const notFound = (error: unknown) =>
  error instanceof DomainError && error.code === 'not_found'
    ? new DomainError('not_found', 'Email not found')
    : error

const options = (now: number, action: 'update' | 'cancel'): ScheduleActionOptions => ({
  origin: 'api',
  now,
  refuse: refusal(action),
})

/** `PATCH /emails/:id`: a new `scheduled_at` (ISO 8601 or natural language, 30 days max). */
export async function updateResendEmail(
  live: LiveDeps,
  workspaceId: string,
  resendId: string,
  body: unknown,
): Promise<ResendEmailRef> {
  const messageId = messageIdOf(resendId)
  const parsed = ResendUpdateEmailRequest.safeParse(body)
  if (!parsed.success) {
    throw resendError({
      name: 'missing_required_field',
      status: 422,
      message: 'Missing `scheduled_at` field.',
    })
  }
  const now = Date.now()
  const schedule = resolveResendSchedule(parsed.data.scheduled_at, now)
  if (!schedule.ok)
    throw resendError({ name: 'validation_error', status: 400, message: schedule.message })
  const at = schedule.at ?? new Date(now)
  const change = await rescheduleMessage(
    live.db,
    workspaceId,
    messageId,
    at,
    options(now, 'update'),
  ).catch((error: unknown) => {
    throw notFound(error)
  })
  publishScheduleChange(live.bus, workspaceId, change)
  return { object: 'email', id: resendIdOf(messageId) }
}

/** `POST /emails/:id/cancel`: final, a canceled email cannot be rescheduled. */
export async function cancelResendEmail(
  live: LiveDeps,
  workspaceId: string,
  resendId: string,
): Promise<ResendEmailRef> {
  const messageId = messageIdOf(resendId)
  const change = await cancelScheduledMessage(
    live.db,
    workspaceId,
    messageId,
    options(Date.now(), 'cancel'),
  ).catch((error: unknown) => {
    throw notFound(error)
  })
  publishScheduleChange(live.bus, workspaceId, change)
  return { object: 'email', id: resendIdOf(messageId) }
}
