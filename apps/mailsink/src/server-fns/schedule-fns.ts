import { MessageId } from '@mailsink/contracts'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { signedIn } from './messages-fns'
import { scheduleUiAction } from './schedule.server'

/** « Send now » / « Cancel » of a scheduled message in the viewer (#163). */
export const scheduleActionFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(
    z.object({
      slug: z.string().min(1).max(200),
      id: MessageId,
      action: z.enum(['send_now', 'cancel']),
    }),
  )
  .handler(({ context, data }) =>
    scheduleUiAction(context.runtime, data.slug, data.id, data.action),
  )
