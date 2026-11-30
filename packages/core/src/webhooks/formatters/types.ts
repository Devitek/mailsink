import type { CanonicalEvent, ConnectionKind, PayloadFormat } from '@mailsink/contracts'

// Formatter strategy (03-contracts, « Formatter strategy », D21): one formatter per
// payload format, shared by the dispatcher, the replay, the preview and the test send.

export interface MessageForWebhook {
  id: string
  providerMessageId: string
  source: 'native' | 'resend' | 'brevo' | 'smtp'
  from: { email: string; name?: string | null }
  to: string[]
  subject: string
  tags: { name: string; value: string }[]
  /** Headers kept at ingestion (`X-Mailin-custom` of the Brevo format). */
  headers: Record<string, string>
  metadata: Record<string, unknown>
  templateId: number | null
  createdAt: Date
}

/** Process-wide facts a formatter needs besides the delivery (D292). */
export interface WebhookEnvironment {
  /** Public URL of the Mailsink UI (Brevo `mirror_link`). */
  publicUrl: string
  /**
   * `MAILSINK_WEBHOOK_RETRY_SCALE` (D294): also scales the Brevo batch window (D327),
   * which fan-out opens without the job options.
   */
  retryScale?: number
}

export interface WebhookEventDetail {
  reason?: string
  smtpCode?: number
  url?: string
  userAgent?: string
  /** First open (or proxy open) of the recipient (D291). */
  unique?: boolean
  /** Due time of `email.scheduled` (#163), ISO 8601. */
  scheduledAt?: string
}

export interface WebhookContext {
  delivery: { id: string; numericEndpointId: number }
  workspace: { id: string; slug: string; timezone: string }
  /** Absent in unit tests: `mirror_link` then falls back to http://localhost:3000. */
  environment?: WebhookEnvironment
  connection: { id: string; kind: ConnectionKind } | null
  message: MessageForWebhook
  event: {
    canonical: CanonicalEvent
    occurredAt: Date
    recipient: string | null
    detail: WebhookEventDetail
  }
}

/** What signing needs from the endpoint (D11: secrets stored in clear). */
export interface EndpointSecrets {
  /** unified / resend: the `whsec_` secret; brevo: bearer token or "user:password". */
  secret: string | null
  brevoAuth: 'none' | 'bearer' | 'basic'
  customHeaders: readonly { key: string; value: string }[]
}

export interface SignInput {
  deliveryId: string
  body: string
  endpoint: EndpointSecrets
  /** Unix seconds of this attempt. */
  timestamp: number
  canonical: CanonicalEvent
}

export interface WebhookFormatter {
  readonly format: PayloadFormat
  /** Emitted name, or null when this format has no equivalent (delivery skipped). */
  eventName(canonical: CanonicalEvent): string | null
  /** Serialized once per delivery; the stored string is what is signed and sent. */
  serialize(ctx: WebhookContext): string
  /** Called per attempt; returns every header to send (content-type included). */
  sign(input: SignInput): Record<string, string>
}
