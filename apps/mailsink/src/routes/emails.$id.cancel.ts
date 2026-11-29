import { createFileRoute } from '@tanstack/react-router'
import { cancelResendEmailRoute } from '../http/dialects/resend/emails'

export const Route = createFileRoute('/emails/$id/cancel')({
  server: { handlers: { POST: cancelResendEmailRoute } },
})
