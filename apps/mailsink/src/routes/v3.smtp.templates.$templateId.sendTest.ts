import { createFileRoute } from '@tanstack/react-router'
import { postBrevoTemplateTest } from '../http/dialects/brevo/templates'

export const Route = createFileRoute('/v3/smtp/templates/$templateId/sendTest')({
  server: { handlers: { POST: postBrevoTemplateTest } },
})
