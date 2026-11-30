import type { EventBus } from '../../events/bus'
import { type AttemptOptions, runAttempt } from '../../webhooks/attempt'
import { parseDeliverPayload } from '../../webhooks/jobs'
import { publishDeliveries, publishEndpointDisabled } from '../../webhooks/publish'
import { redactUrl } from '../../webhooks/url-credentials'
import type { JobHandler } from '../queue'

export interface DeliverWebhookOptions extends AttemptOptions {
  /** Receives one `webhook.delivery` frame per attempt. */
  bus?: EventBus
  /** Server log: an endpoint the attempt disabled is reported there (#203). */
  log?: Pick<Console, 'warn'>
}

/** The server log line of an automatically disabled endpoint (Resend, D310). */
export function endpointDisabledLine(endpoint: {
  id: string
  workspaceId: string
  url: string
  failingSince: Date | null
}): string {
  const since = endpoint.failingSince ? ` since ${endpoint.failingSince.toISOString()}` : ''
  return `[mailsink] webhook endpoint ${endpoint.id} (workspace ${endpoint.workspaceId}, ${redactUrl(endpoint.url)}) disabled: every attempt failed${since}`
}

/**
 * `deliver_webhook` job: one attempt of one delivery. The retry schedule is the
 * delivery's own (8 attempts, D24): a failed attempt enqueues the next job itself, so the
 * handler only throws on infrastructure errors (database), which the queue retries. An
 * endpoint the attempt disabled is announced on the stream (D310) and in the server log.
 */
export function deliverWebhookHandler(options: DeliverWebhookOptions = {}): JobHandler {
  return async (job, { db }) => {
    const payload = parseDeliverPayload(job.payload)
    const outcome = await runAttempt(db, payload, options)
    if (!outcome) return
    publishDeliveries(options.bus, job.workspaceId, [
      {
        delivery: outcome.delivery,
        connectionId: outcome.endpoint.connectionId,
        endpointUrl: outcome.endpoint.url,
        durationMs: outcome.attempt.durationMs,
      },
    ])
    if (outcome.disabledEndpoint) {
      options.log?.warn(endpointDisabledLine(outcome.endpoint))
      publishEndpointDisabled(options.bus, outcome.endpoint)
    }
  }
}
