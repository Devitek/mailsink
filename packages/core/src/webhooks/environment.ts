import type { WebhookEnvironment } from './formatters/types'

// Process-wide facts of the formatters (D292), set once by the runtime from its config:
// fan-out runs from the ingestion pipeline, the SMTP server, the events API and the
// simulation jobs, none of which knows the public URL otherwise. Kept on globalThis, like
// the runtime slot: the production build bundles this package twice (the Nitro entry that
// boots the runtime and the SSR chunk of the routes), and a module-scope value set by one
// copy was invisible to the other, so Brevo links and `mirror_link` fell back to the
// default URL.

const DEFAULT_ENVIRONMENT: WebhookEnvironment = { publicUrl: 'http://localhost:3000' }
const ENVIRONMENT_KEY = Symbol.for('mailsink.webhookEnvironment')

type Holder = typeof globalThis & { [ENVIRONMENT_KEY]?: WebhookEnvironment }

/** Called by the runtime at boot; `reset` (no argument) restores the default. */
export function configureWebhookEnvironment(environment?: Partial<WebhookEnvironment>): void {
  ;(globalThis as Holder)[ENVIRONMENT_KEY] = { ...DEFAULT_ENVIRONMENT, ...environment }
}

export const webhookEnvironment = (): WebhookEnvironment =>
  (globalThis as Holder)[ENVIRONMENT_KEY] ?? DEFAULT_ENVIRONMENT
