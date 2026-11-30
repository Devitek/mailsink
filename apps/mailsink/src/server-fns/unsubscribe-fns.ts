import { MessageId } from '@mailsink/contracts'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { whenRuntimeReady } from '../runtime/slot'
import { confirmUnsubscribe, readUnsubscribePage } from './unsubscribe.server'

// Public on purpose (D337): the recipient of the email opens the `{{ unsubscribe }}` link
// without a Mailsink session, as on Brevo's page. The workspace slug and the message id of
// the link are the only credentials, and they only allow what the recipient could do.

const UnsubscribeTarget = z.object({ slug: z.string().min(1).max(200), id: MessageId })

export const getUnsubscribePageFn = createServerFn({ method: 'GET' })
  .validator(UnsubscribeTarget)
  .handler(async ({ data }) => readUnsubscribePage(await whenRuntimeReady(), data.slug, data.id))

export const confirmUnsubscribeFn = createServerFn({ method: 'POST' })
  .validator(UnsubscribeTarget)
  .handler(async ({ data }) => confirmUnsubscribe(await whenRuntimeReady(), data.slug, data.id))
