import { createFileRoute } from '@tanstack/react-router'
import { getBrevoAggregatedReport } from '../http/dialects/brevo/statistics'

export const Route = createFileRoute('/v3/smtp/statistics/aggregatedReport')({
  server: { handlers: { GET: getBrevoAggregatedReport } },
})
