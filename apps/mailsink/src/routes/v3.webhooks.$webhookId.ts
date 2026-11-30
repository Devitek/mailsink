import { createFileRoute } from '@tanstack/react-router'
import {
  deleteBrevoWebhookRoute,
  getBrevoWebhookRoute,
  putBrevoWebhook,
} from '../http/dialects/brevo/webhooks'

export const Route = createFileRoute('/v3/webhooks/$webhookId')({
  server: {
    handlers: {
      GET: getBrevoWebhookRoute,
      PUT: putBrevoWebhook,
      DELETE: deleteBrevoWebhookRoute,
    },
  },
})
