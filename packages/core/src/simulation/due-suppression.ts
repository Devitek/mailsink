import type { Executor, SimulatedMessage, SimulatedRecipient } from '@mailsink/db'
import { findBlockReasons } from '../suppression/block-reasons'
import type { createRecorder } from './recorder'

/**
 * Scheduled sends (D322): the suppression list and the blocked domains are checked when the
 * send goes out, at the due time, as Resend and Brevo check them when they send. The queued
 * recipients of a scheduled message that are listed then become `suppressed` (event and
 * `email.suppressed` webhook in the run); the others are simulated as usual.
 */
export async function suppressAtDueTime(
  tx: Executor,
  message: SimulatedMessage,
  recipients: readonly SimulatedRecipient[],
  recorder: ReturnType<typeof createRecorder>,
): Promise<void> {
  if (!message.scheduledAt) return
  const queued = recipients.filter((r) => r.status === 'queued')
  const reasonOf = await findBlockReasons(
    tx,
    message.workspaceId,
    queued.map((r) => r.email),
  )
  for (const recipient of queued) {
    const reason = reasonOf(recipient.email)
    if (reason) await recorder.record(recipient, 'suppressed', { reason })
  }
}
