import type { WebhookEnvironment } from './formatters/types'

// Process-wide facts of the formatters (D292), set once by the runtime from its config:
// fan-out runs from the ingestion pipeline, the SMTP server, the events API and the
// simulation jobs, none of which knows the public URL otherwise.

const DEFAULT_ENVIRONMENT: WebhookEnvironment = { publicUrl: 'http://localhost:3000' }

let current: WebhookEnvironment = DEFAULT_ENVIRONMENT

/** Called by the runtime at boot; `reset` (no argument) restores the default. */
export function configureWebhookEnvironment(environment?: Partial<WebhookEnvironment>): void {
  current = { ...DEFAULT_ENVIRONMENT, ...environment }
}

export const webhookEnvironment = (): WebhookEnvironment => current
