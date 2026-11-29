import { createFileRoute } from '@tanstack/react-router'
import { getBrevoEmailStatusRoute } from '../http/dialects/brevo/scheduled'

export const Route = createFileRoute('/v3/smtp/emailStatus/$identifier')({
  server: { handlers: { GET: getBrevoEmailStatusRoute } },
})
