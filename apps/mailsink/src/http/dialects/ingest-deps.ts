import { DEFAULT_ATTACHMENT_FETCH_TIMEOUT_MS, type IngestDeps } from '@mailsink/core'
import type { Runtime } from '../../runtime/container'

/**
 * Ingestion services of the provider dialects. Remote attachments (Resend `path`, Brevo
 * `url`, #161) follow `MAILSINK_FETCH_ATTACHMENTS` and its timeout, behind the webhook URL
 * guard: the private network policy is the one of `MAILSINK_WEBHOOK_BLOCK_PRIVATE` (D150).
 */
export function dialectIngestDeps(runtime: Runtime): IngestDeps {
  const settings = runtime.config.attachments
  return {
    db: runtime.db.db,
    maxMessageBytes: runtime.config.maxMessageBytes,
    bus: runtime.bus,
    remoteAttachments: {
      enabled: settings?.fetch ?? true,
      timeoutMs: settings?.timeoutMs ?? DEFAULT_ATTACHMENT_FETCH_TIMEOUT_MS,
      urlGuard: runtime.webhookUrlGuard,
    },
  }
}
