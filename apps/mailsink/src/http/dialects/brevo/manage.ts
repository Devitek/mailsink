import {
  BrevoBlockDomainRequest,
  BrevoBlockedDomainParams,
  BrevoDeleteHardbouncesRequest,
  BrevoDeleteLogParams,
  BrevoDeleteLogQuery,
} from '@mailsink/contracts'
import {
  blockBrevoDomain,
  deleteBrevoHardbounces,
  deleteBrevoLog,
  listBrevoBlockedDomains,
  unblockBrevoDomain,
} from '@mailsink/core'
import { z } from 'zod'
import { limitBody } from '../../body-limit'
import { defineApi } from '../../handler'
import { queryObject, readJsonBody } from '../../validation'
import { asBrevoStatus, brevoErrorBody } from './errors'
import { BREVO_EXTENSIONS, decodedParam, parseBrevoInput } from './route'

// Brevo management routes (#172, D307 to D309): blocked domains and hard bounces of the
// workspace (scoped like the blocked contacts, D276), transactional logs of the connection.

const common = {
  auth: 'connection',
  errorFormat: brevoErrorBody,
  extensions: BREVO_EXTENSIONS,
} as const

/** Small JSON bodies: 64 KiB is far above any valid one. */
const MAX_BODY_BYTES = 64 * 1024

const bodyOf = async <S extends z.ZodType>(schema: S, request: Request) => {
  const json = await readJsonBody(await limitBody(request, MAX_BODY_BYTES)).catch((error) => {
    throw asBrevoStatus(error)
  })
  return parseBrevoInput(schema, json ?? {}, 'body')
}

/** `GET /v3/smtp/blockedDomains`: `{ domains }`. */
export const getBrevoBlockedDomains = defineApi({
  ...common,
  handler: ({ runtime, auth }) => listBrevoBlockedDomains(runtime.db.db, auth.workspace.id),
})

/** `POST /v3/smtp/blockedDomains`: 201 without a body. */
export const postBrevoBlockedDomain = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) => {
    const { domain } = await bodyOf(BrevoBlockDomainRequest, request)
    await blockBrevoDomain(runtime.db.db, auth.workspace.id, domain)
    return new Response(null, { status: 201 })
  },
})

/** `DELETE /v3/smtp/blockedDomains/{domain}`: 204, or 404 when it is not listed. */
export const deleteBrevoBlockedDomain = defineApi({
  ...common,
  params: z.object({ domain: z.string() }), // validated below, so a bad domain is a 400
  handler: async ({ runtime, auth, params }) => {
    const { domain } = await parseBrevoInput(
      BrevoBlockedDomainParams,
      { domain: decodedParam(params.domain) },
      'params',
    )
    await unblockBrevoDomain(runtime.db.db, auth.workspace.id, domain)
    return new Response(null, { status: 204 })
  },
})

/** `POST /v3/smtp/deleteHardbounces`: 204 when some were deleted, 200 `{}` when none. */
export const postBrevoDeleteHardbounces = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) => {
    const body = await bodyOf(BrevoDeleteHardbouncesRequest, request)
    const deleted = await deleteBrevoHardbounces(runtime.db.db, auth.workspace.id, body, {
      timeZone: auth.workspace.timezone,
    })
    return deleted > 0 ? new Response(null, { status: 204 }) : Response.json({})
  },
})

/** `DELETE /v3/smtp/log/{identifier}`: 204, or 404 when no message matched. */
export const deleteBrevoLogRoute = defineApi({
  ...common,
  params: z.object({ identifier: z.string() }), // validated below, so a bad one is a 400
  handler: async ({ request, runtime, auth, params }) => {
    const { identifier } = await parseBrevoInput(
      BrevoDeleteLogParams,
      { identifier: decodedParam(params.identifier) },
      'params',
    )
    const query = await parseBrevoInput(
      BrevoDeleteLogQuery,
      queryObject(new URL(request.url)),
      'query',
    )
    const count = await deleteBrevoLog(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      identifier,
      query,
      { timeZone: auth.workspace.timezone },
    )
    // The inbox refetches, as after a purge of the capture API.
    runtime.bus.publish(auth.workspace.id, {
      id: null,
      connectionId: auth.connection.id,
      event: { type: 'messages.purged', count },
    })
    return new Response(null, { status: 204 })
  },
})
