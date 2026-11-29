import { createFileRoute } from '@tanstack/react-router'
import { postSendNowApi } from '../http/capture/schedule'

export const Route = createFileRoute('/capture/messages/$id/send-now')({
  server: { handlers: { POST: postSendNowApi } },
})
