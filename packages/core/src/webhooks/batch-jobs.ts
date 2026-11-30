import type { NewJob } from '@mailsink/db'
import { PermanentJobError } from '../jobs/queue'

/** Payload of a `deliver_webhook_batch` job: one attempt of one Brevo batch (D327). */
export interface DeliverBatchPayload {
  batchId: string
  endpointId: string
  /** 1-based; the first attempt closes the window and splits it by 500 events. */
  attemptNo: number
}

export function deliverBatchJob(
  workspaceId: string,
  payload: DeliverBatchPayload,
  runAt?: Date,
): NewJob {
  return {
    kind: 'deliver_webhook_batch',
    workspaceId,
    payload,
    ...(runAt ? { runAt } : {}),
  }
}

export function parseBatchPayload(payload: unknown): DeliverBatchPayload {
  const p = (payload ?? {}) as Partial<DeliverBatchPayload>
  if (
    typeof p.batchId !== 'string' ||
    typeof p.endpointId !== 'string' ||
    !Number.isInteger(p.attemptNo)
  ) {
    throw new PermanentJobError(
      'deliver_webhook_batch payload needs batchId, endpointId and attemptNo',
    )
  }
  return { batchId: p.batchId, endpointId: p.endpointId, attemptNo: p.attemptNo as number }
}
