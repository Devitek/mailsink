import { createFileRoute } from '@tanstack/react-router'
import { postBrevoDeleteHardbounces } from '../http/dialects/brevo/manage'

export const Route = createFileRoute('/v3/smtp/deleteHardbounces')({
  server: { handlers: { POST: postBrevoDeleteHardbounces } },
})
