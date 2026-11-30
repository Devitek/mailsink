import { createFileRoute } from '@tanstack/react-router'
import { getBrevoWebhooks, postBrevoWebhook } from '../http/dialects/brevo/webhooks'

export const Route = createFileRoute('/v3/webhooks')({
  server: { handlers: { GET: getBrevoWebhooks, POST: postBrevoWebhook } },
})
