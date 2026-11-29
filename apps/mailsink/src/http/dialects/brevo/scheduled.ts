import { BrevoEmailStatusQuery, BrevoScheduleParams } from '@mailsink/contracts'
import { deleteBrevoScheduled, getBrevoEmailStatus } from '@mailsink/core'
import { z } from 'zod'
import { defineApi } from '../../handler'
import { queryObject } from '../../validation'
import { brevoErrorBody } from './errors'
import { BREVO_EXTENSIONS, parseBrevoInput } from './route'

// Brevo scheduled sends of a `brevo` connection (#163, D303): `GET
// /v3/smtp/emailStatus/{identifier}` and `DELETE /v3/smtp/email/{identifier}`, the
// identifier a `batchId` (UUIDv4) or a `messageId` (`<…@…>`), else 400.

const common = {
  auth: 'connection',
  errorFormat: brevoErrorBody,
  extensions: BREVO_EXTENSIONS,
} as const

const decoded = (value: string | undefined) => {
  try {
    return decodeURIComponent(value ?? '')
  } catch {
    return value ?? ''
  }
}

const identifierOf = async (params: { identifier: string }) =>
  (await parseBrevoInput(BrevoScheduleParams, { identifier: decoded(params.identifier) }, 'params'))
    .identifier

/** `GET /v3/smtp/emailStatus/{identifier}`: the sends of a batch, or one message. */
export const getBrevoEmailStatusRoute = defineApi({
  ...common,
  params: z.object({ identifier: z.string() }), // validated below, so a bad one is a 400
  handler: async ({ request, runtime, auth, params }) =>
    getBrevoEmailStatus(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      await identifierOf(params),
      await parseBrevoInput(BrevoEmailStatusQuery, queryObject(new URL(request.url)), 'query'),
      { timeZone: auth.workspace.timezone },
    ),
})

/** `DELETE /v3/smtp/email/{identifier}`: cancels the scheduled send(s), 204. */
export const deleteBrevoScheduledRoute = defineApi({
  ...common,
  params: z.object({ identifier: z.string() }),
  handler: async ({ runtime, auth, params }) => {
    await deleteBrevoScheduled(
      { db: runtime.db.db, bus: runtime.bus },
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      await identifierOf(params),
    )
    return new Response(null, { status: 204 })
  },
})
