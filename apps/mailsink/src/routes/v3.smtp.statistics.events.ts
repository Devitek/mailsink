import { createFileRoute } from '@tanstack/react-router'
import { getBrevoEventReport } from '../http/dialects/brevo/statistics'

export const Route = createFileRoute('/v3/smtp/statistics/events')({
  server: { handlers: { GET: getBrevoEventReport } },
})
