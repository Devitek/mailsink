import {
  BrevoCreateTemplateRequest,
  BrevoListTemplatesQuery,
  BrevoNumericTemplateParams,
  BrevoPreviewRequest,
  BrevoSendTestRequest,
  BrevoTemplateRef,
  BrevoUpdateTemplateRequest,
} from '@mailsink/contracts'
import {
  createBrevoTemplate,
  DEFAULT_REMOTE_ATTACHMENTS,
  deleteBrevoTemplate,
  getBrevoTemplate,
  listBrevoTemplates,
  previewBrevoTemplate,
  sendBrevoTemplateTest,
  updateBrevoTemplate,
} from '@mailsink/core'
import { z } from 'zod'
import type { Runtime } from '../../../runtime/container'
import { limitBody } from '../../body-limit'
import { defineApi } from '../../handler'
import { queryObject, readJsonBody } from '../../validation'
import { dialectIngestDeps } from '../ingest-deps'
import { asBrevoStatus, brevoErrorBody } from './errors'
import { BREVO_EXTENSIONS, parseBrevoInput } from './route'

// Brevo template routes of a `brevo` connection (#170, D285, D288): the templates of the
// workspace (the table of the Admin API, D128).

const common = {
  auth: 'connection',
  errorFormat: brevoErrorBody,
  extensions: BREVO_EXTENSIONS,
} as const

const Raw = z.object({ templateId: z.string() }) // validated below, so a bad id is a 400

/** The JSON body under `MAILSINK_MAX_MESSAGE_BYTES`, parsed (400 when invalid). */
const bodyOf = async <S extends z.ZodType>(schema: S, request: Request, maxBytes: number) =>
  parseBrevoInput(
    schema,
    (await readJsonBody(await limitBody(request, maxBytes)).catch(rethrow)) ?? {},
    'body',
  )

const rethrow = (error: unknown): never => {
  throw asBrevoStatus(error)
}

/** `htmlUrl` downloads: the remote attachment settings and the message cap (D316). */
const templateFetch = (runtime: Runtime) => {
  const deps = dialectIngestDeps(runtime)
  return {
    maxBytes: deps.maxMessageBytes,
    remote: deps.remoteAttachments ?? DEFAULT_REMOTE_ATTACHMENTS,
  }
}

const refOf = (templateId: string) =>
  parseBrevoInput(z.object({ templateId: BrevoTemplateRef }), { templateId }, 'params')
const idOf = (templateId: string) =>
  parseBrevoInput(BrevoNumericTemplateParams, { templateId }, 'params')

/** `GET /v3/smtp/templates`: offset pages by creation, `templateStatus` filter. */
export const getBrevoTemplates = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) =>
    listBrevoTemplates(
      runtime.db.db,
      auth.workspace.id,
      await parseBrevoInput(BrevoListTemplatesQuery, queryObject(new URL(request.url)), 'query'),
    ),
})

/** `POST /v3/smtp/templates`: 201 `{ id }`. */
export const postBrevoTemplate = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) => {
    const body = await bodyOf(BrevoCreateTemplateRequest, request, runtime.config.maxMessageBytes)
    const created = await createBrevoTemplate(
      runtime.db.db,
      auth.workspace.id,
      body,
      templateFetch(runtime),
    ).catch(rethrow)
    return Response.json(created, { status: 201 })
  },
})

/** `GET /v3/smtp/templates/{templateId}`: numeric id or custom id. */
export const getBrevoTemplateById = defineApi({
  ...common,
  params: Raw,
  handler: async ({ runtime, auth, params }) =>
    getBrevoTemplate(runtime.db.db, auth.workspace.id, (await refOf(params.templateId)).templateId),
})

/** `PUT /v3/smtp/templates/{templateId}`: 204. */
export const putBrevoTemplate = defineApi({
  ...common,
  params: Raw,
  handler: async ({ request, runtime, auth, params }) => {
    const { templateId } = await refOf(params.templateId)
    const body = await bodyOf(BrevoUpdateTemplateRequest, request, runtime.config.maxMessageBytes)
    await updateBrevoTemplate(
      runtime.db.db,
      auth.workspace.id,
      templateId,
      body,
      templateFetch(runtime),
    ).catch(rethrow)
    return new Response(null, { status: 204 })
  },
})

/** `DELETE /v3/smtp/templates/{templateId}`: 204, 405 while the template is active. */
export const deleteBrevoTemplateById = defineApi({
  ...common,
  params: Raw,
  handler: async ({ runtime, auth, params }) => {
    const { templateId } = await idOf(params.templateId)
    await deleteBrevoTemplate(runtime.db.db, auth.workspace.id, templateId)
    return new Response(null, { status: 204 })
  },
})

/** `POST /v3/smtp/templates/{templateId}/sendTest`: 204. */
export const postBrevoTemplateTest = defineApi({
  ...common,
  params: Raw,
  handler: async ({ request, runtime, auth, params }) => {
    const { templateId } = await idOf(params.templateId)
    const body = await bodyOf(BrevoSendTestRequest, request, runtime.config.maxMessageBytes)
    await sendBrevoTemplateTest(
      dialectIngestDeps(runtime),
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id, source: 'brevo' },
      templateId,
      body,
      { timeZone: auth.workspace.timezone, workspaceSlug: auth.workspace.slug },
    ).catch(rethrow)
    return new Response(null, { status: 204 })
  },
})

/** `POST /v3/smtp/template/preview`: the rendered subject and html. */
export const postBrevoTemplatePreview = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) =>
    previewBrevoTemplate(
      { db: runtime.db.db },
      auth.workspace.id,
      await bodyOf(BrevoPreviewRequest, request, runtime.config.maxMessageBytes),
      auth.workspace.timezone,
    ),
})
