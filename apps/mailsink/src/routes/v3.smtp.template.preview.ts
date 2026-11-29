import { createFileRoute } from '@tanstack/react-router'
import { postBrevoTemplatePreview } from '../http/dialects/brevo/templates'

export const Route = createFileRoute('/v3/smtp/template/preview')({
  server: { handlers: { POST: postBrevoTemplatePreview } },
})
