import { createFileRoute } from '@tanstack/react-router'
import { getBrevoBlockedDomains, postBrevoBlockedDomain } from '../http/dialects/brevo/manage'

export const Route = createFileRoute('/v3/smtp/blockedDomains')({
  server: { handlers: { GET: getBrevoBlockedDomains, POST: postBrevoBlockedDomain } },
})
