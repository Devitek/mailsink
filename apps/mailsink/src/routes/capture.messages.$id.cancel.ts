import { createFileRoute } from '@tanstack/react-router'
import { postCancelScheduledApi } from '../http/capture/schedule'

export const Route = createFileRoute('/capture/messages/$id/cancel')({
  server: { handlers: { POST: postCancelScheduledApi } },
})
