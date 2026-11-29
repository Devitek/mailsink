import { createFileRoute } from '@tanstack/react-router'
import { getBrevoSmtpReport } from '../http/dialects/brevo/statistics'

export const Route = createFileRoute('/v3/smtp/statistics/reports')({
  server: { handlers: { GET: getBrevoSmtpReport } },
})
