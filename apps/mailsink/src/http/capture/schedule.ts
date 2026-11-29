// Scheduled send actions (03-contracts, « Capture », #163, D304): workspace scope auth (D12).
import { MessageId } from '@mailsink/contracts'
import { cancelScheduled, sendScheduledNow } from '@mailsink/core'
import { z } from 'zod'
import { defineApi } from '../handler'

const MessageParams = z.object({ id: MessageId })

/**
 * POST /capture/messages/:id/send-now: the due time of a scheduled message becomes now, so
 * its simulation and webhooks run at the next worker tick (the accelerated path of tests).
 * 409 `conflict` when the message is not scheduled (sent, canceled or immediate).
 */
export const postSendNowApi = defineApi({
  auth: 'workspace',
  params: MessageParams,
  handler: ({ runtime, auth, params }) =>
    sendScheduledNow({ db: runtime.db.db, bus: runtime.bus }, auth.workspace.id, params.id, 'api'),
})

/** POST /capture/messages/:id/cancel: cancels a scheduled message for good (409 otherwise). */
export const postCancelScheduledApi = defineApi({
  auth: 'workspace',
  params: MessageParams,
  handler: ({ runtime, auth, params }) =>
    cancelScheduled({ db: runtime.db.db, bus: runtime.bus }, auth.workspace.id, params.id, 'api'),
})
