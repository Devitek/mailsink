import { createFileRoute } from '@tanstack/react-router'
import { deleteBrevoLogRoute } from '../http/dialects/brevo/manage'

export const Route = createFileRoute('/v3/smtp/log/$identifier')({
  server: { handlers: { DELETE: deleteBrevoLogRoute } },
})
