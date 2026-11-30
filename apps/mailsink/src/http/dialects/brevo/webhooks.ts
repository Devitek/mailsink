import {
  BrevoCreateWebhookRequest,
  BrevoListWebhooksQuery,
  BrevoUpdateWebhookRequest,
  BrevoWebhookParams,
} from '@mailsink/contracts'
import {
  createBrevoWebhook,
  deleteBrevoWebhook,
  getBrevoWebhook,
  listBrevoWebhooks,
  updateBrevoWebhook,
} from '@mailsink/core'
import { z } from 'zod'
import { limitBody } from '../../body-limit'
import { defineApi } from '../../handler'
import { queryObject, readJsonBody } from '../../validation'
import { asBrevoStatus, brevoErrorBody } from './errors'
import { BREVO_EXTENSIONS, decodedParam, parseBrevoInput } from './route'

// Brevo webhook management (`/v3/webhooks`, #175, D328): the brevo-format endpoints
// scoped to the calling connection, by numeric id.

const common = {
  auth: 'connection',
  errorFormat: brevoErrorBody,
  extensions: BREVO_EXTENSIONS,
} as const

const MAX_BODY_BYTES = 64 * 1024

const brevoStatus = (error: unknown) => {
  throw asBrevoStatus(error)
}

const bodyOf = async <S extends z.ZodType>(schema: S, request: Request) => {
  const json = await readJsonBody(await limitBody(request, MAX_BODY_BYTES)).catch(brevoStatus)
  return parseBrevoInput(schema, json ?? {}, 'body')
}

const idOf = async (params: { webhookId?: string }) =>
  (
    await parseBrevoInput(
      BrevoWebhookParams,
      { webhookId: decodedParam(params.webhookId) },
      'params',
    )
  ).webhookId

type Auth = { workspace: { id: string }; connection: { id: string } }
const accountOf = (auth: Auth) => ({
  workspaceId: auth.workspace.id,
  connectionId: auth.connection.id,
})

/** `GET /v3/webhooks`: `{ webhooks }`, `type` and `sort` filters. */
export const getBrevoWebhooks = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) => {
    const query = await parseBrevoInput(
      BrevoListWebhooksQuery,
      queryObject(new URL(request.url)),
      'query',
    )
    return listBrevoWebhooks(runtime.db.db, accountOf(auth), query)
  },
})

/** `POST /v3/webhooks`: 201 `{ id }`. */
export const postBrevoWebhook = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) => {
    const body = await bodyOf(BrevoCreateWebhookRequest, request)
    const created = await createBrevoWebhook(runtime.db.db, accountOf(auth), body, {
      urlGuard: runtime.webhookUrlGuard,
    }).catch(brevoStatus)
    return Response.json(created, { status: 201 })
  },
})

const withId = z.object({ webhookId: z.string() }) // validated below, so a bad id is a 400

/** `GET /v3/webhooks/{webhookId}`. */
export const getBrevoWebhookRoute = defineApi({
  ...common,
  params: withId,
  handler: async ({ runtime, auth, params }) =>
    getBrevoWebhook(runtime.db.db, accountOf(auth), await idOf(params)),
})

/** `PUT /v3/webhooks/{webhookId}`: 204. */
export const putBrevoWebhook = defineApi({
  ...common,
  params: withId,
  handler: async ({ request, runtime, auth, params }) => {
    const id = await idOf(params)
    const body = await bodyOf(BrevoUpdateWebhookRequest, request)
    await updateBrevoWebhook(runtime.db.db, accountOf(auth), id, body, {
      urlGuard: runtime.webhookUrlGuard,
    }).catch(brevoStatus)
    return new Response(null, { status: 204 })
  },
})

/** `DELETE /v3/webhooks/{webhookId}`: 204. */
export const deleteBrevoWebhookRoute = defineApi({
  ...common,
  params: withId,
  handler: async ({ runtime, auth, params }) => {
    await deleteBrevoWebhook(runtime.db.db, accountOf(auth), await idOf(params))
    return new Response(null, { status: 204 })
  },
})
