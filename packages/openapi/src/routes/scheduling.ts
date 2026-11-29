import {
  BrevoEmailStatusQuery,
  BrevoEmailStatusResponse,
  BrevoScheduleParams,
  MessageId,
  MessageScheduleResponse,
  ResendEmailRef,
  ResendUpdateEmailRequest,
} from '@mailsink/contracts'
import { z } from 'zod'
import type { RouteSpec } from '../route'

// Scheduled sends (#163, D302 to D304): Resend reschedule and cancel, Brevo status and
// cancel, and the Capture API actions.

const resend = { tag: 'Resend', auth: 'connection', errorDialect: 'resend' } as const
const brevo = { tag: 'Brevo', auth: 'brevo', errorDialect: 'brevo', ingestion: true } as const
const messages = { tag: 'Capture: messages', auth: 'workspace' } as const
const ResendParams = z.object({ id: z.string() })
const MessageParams = z.object({ id: MessageId })

export const SCHEDULING_ROUTES: RouteSpec[] = [
  {
    ...resend,
    operationId: 'resendUpdateEmail',
    method: 'patch',
    path: '/emails/{id}',
    summary: 'Resend: reschedule a scheduled email',
    description:
      '`scheduled_at` is ISO 8601 or natural language (`in 1 min`, `tomorrow at 9am ET`), at most 30 days ahead. An email that is not scheduled (sent, canceled) answers `400 validation_error`.',
    params: ResendParams,
    body: ResendUpdateEmailRequest,
    success: [{ status: 200, description: 'Rescheduled.', schema: ResendEmailRef }],
    errorStatuses: { validation_error: [400, 422] },
  },
  {
    ...resend,
    operationId: 'resendCancelEmail',
    method: 'post',
    path: '/emails/{id}/cancel',
    summary: 'Resend: cancel a scheduled email (final)',
    params: ResendParams,
    success: [{ status: 200, description: 'Canceled.', schema: ResendEmailRef }],
    errorStatuses: { validation_error: [400, 422] },
  },
  {
    ...brevo,
    operationId: 'brevoGetScheduledEmail',
    method: 'get',
    path: '/v3/smtp/emailStatus/{identifier}',
    summary: 'Brevo: the scheduled sends of a batchId, or one scheduled messageId',
    description:
      'A `batchId` (UUIDv4) answers `{ batches, count }` (filters `startDate`/`endDate`, `status`, `sort`, `limit`, `offset`); a `messageId` (`<…@…>`) answers its entry and ignores them. `queued` until the due time, `inProgress` while the simulation runs, then `processed`. A canceled send is gone (`404`).',
    params: BrevoScheduleParams,
    query: BrevoEmailStatusQuery,
    success: [{ status: 200, description: 'The schedule.', schema: BrevoEmailStatusResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoDeleteScheduledEmail',
    method: 'delete',
    path: '/v3/smtp/email/{identifier}',
    summary: 'Brevo: cancel a scheduled batch or message',
    description:
      'Cancels every send of the identifier still scheduled; the messages stay in the inbox, canceled. Nothing left to cancel answers `400 invalid_parameter`.',
    params: BrevoScheduleParams,
    success: [{ status: 204, description: 'Canceled.' }],
  },
  {
    ...messages,
    operationId: 'sendScheduledNow',
    method: 'post',
    path: '/capture/messages/{id}/send-now',
    summary: 'Send a scheduled message now (its due time becomes now)',
    params: MessageParams,
    success: [{ status: 200, description: 'Due now.', schema: MessageScheduleResponse }],
    errors: ['conflict'],
  },
  {
    ...messages,
    operationId: 'cancelScheduledMessage',
    method: 'post',
    path: '/capture/messages/{id}/cancel',
    summary: 'Cancel a scheduled message for good',
    params: MessageParams,
    success: [{ status: 200, description: 'Canceled.', schema: MessageScheduleResponse }],
    errors: ['conflict'],
  },
]
