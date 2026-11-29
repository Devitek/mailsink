import { createFileRoute } from '@tanstack/react-router'
import { deleteBrevoScheduledRoute } from '../http/dialects/brevo/scheduled'

export const Route = createFileRoute('/v3/smtp/email/$identifier')({
  server: { handlers: { DELETE: deleteBrevoScheduledRoute } },
})
