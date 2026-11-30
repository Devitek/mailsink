import { runBatchAttempt } from '../../webhooks/batch-attempt'
import { parseBatchPayload } from '../../webhooks/batch-jobs'
import { publishDeliveries } from '../../webhooks/publish'
import type { JobHandler } from '../queue'
import type { DeliverWebhookOptions } from './deliver-webhook'

/**
 * `deliver_webhook_batch` job: one attempt of a Brevo batch (D327). Like a single delivery,
 * a failed attempt enqueues the next job itself; one `webhook.delivery` frame per event.
 */
export function deliverWebhookBatchHandler(options: DeliverWebhookOptions = {}): JobHandler {
  return async (job, { db }) => {
    const outcome = await runBatchAttempt(db, parseBatchPayload(job.payload), options)
    if (!outcome) return
    publishDeliveries(
      options.bus,
      job.workspaceId,
      outcome.deliveries.map((delivery) => ({
        delivery,
        connectionId: outcome.endpoint.connectionId,
        endpointUrl: outcome.endpoint.url,
        durationMs: outcome.durationMs,
      })),
    )
  }
}
