import { createFileRoute } from '@tanstack/react-router'
import { getBrevoEmailContentRoute } from '../http/dialects/brevo/statistics'

export const Route = createFileRoute('/v3/smtp/emails/$uuid')({
  server: { handlers: { GET: getBrevoEmailContentRoute } },
})
