import { createFileRoute } from '@tanstack/react-router'
import { deleteBrevoBlockedDomain } from '../http/dialects/brevo/manage'

export const Route = createFileRoute('/v3/smtp/blockedDomains/$domain')({
  server: { handlers: { DELETE: deleteBrevoBlockedDomain } },
})
