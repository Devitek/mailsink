import { createFileRoute } from '@tanstack/react-router'
import { getBrevoTemplates, postBrevoTemplate } from '../http/dialects/brevo/templates'

export const Route = createFileRoute('/v3/smtp/templates')({
  server: { handlers: { GET: getBrevoTemplates, POST: postBrevoTemplate } },
})
