import type {
  BrevoCreateTemplateRequest,
  BrevoListTemplatesQuery,
  BrevoListTemplatesResponse,
  BrevoTemplateOverview,
  BrevoTemplateRef,
  BrevoUpdateTemplateRequest,
} from '@mailsink/contracts'
import {
  type Database,
  deleteTemplate,
  type Executor,
  findTemplateByCustomId,
  findTemplateByExternalId,
  listTemplatePage,
  type Template,
  type TemplateChanges,
  updateTemplate,
} from '@mailsink/db'
import { DomainError } from '../../errors'
import { insertTemplateInputs } from '../../templates/service'
import { templateConflict } from '../../templates/views'
import { type BrevoTemplateFetch, DEFAULT_TEMPLATE_FETCH, htmlOf } from './template-remote'

// Brevo `/v3/smtp/templates` (#170, D285) on the templates table of the Admin API (D128):
// `id` is the `externalId`, `customTemplateId` the custom id; a template created here
// starts inactive and only an inactive one can be deleted (405 otherwise).

export const brevoTemplateNotFound = () => new DomainError('not_found', 'Template ID not found')

const DOI_RE = /\{\{\s*doubleoptin\s*\}\}/

export function toBrevoTemplate(row: Template, single = false): BrevoTemplateOverview {
  return {
    id: row.externalId,
    name: row.name,
    subject: row.subject,
    isActive: row.isActive,
    testSent: row.testSent,
    sender: row.sender
      ? { ...(row.sender.name ? { name: row.sender.name } : {}), email: row.sender.email }
      : {},
    replyTo: row.replyTo ?? '',
    toField: row.toField ?? '',
    tag: row.tag ?? '',
    htmlContent: row.html ?? '',
    createdAt: row.createdAt.toISOString(),
    modifiedAt: row.updatedAt.toISOString(),
    ...(single ? { doiTemplate: DOI_RE.test(row.html ?? '') } : {}),
    ...(row.customId ? { customTemplateId: row.customId } : {}),
  }
}

/** The template a `{templateId}` designates (numeric id or custom id), else 404. */
export async function findBrevoTemplate(
  db: Executor,
  workspaceId: string,
  ref: BrevoTemplateRef,
): Promise<Template> {
  const row =
    typeof ref === 'number'
      ? await findTemplateByExternalId(db, workspaceId, ref)
      : await findTemplateByCustomId(db, workspaceId, ref)
  if (!row) throw brevoTemplateNotFound()
  return row
}

export async function listBrevoTemplates(
  db: Executor,
  workspaceId: string,
  query: BrevoListTemplatesQuery,
): Promise<BrevoListTemplatesResponse> {
  const page = await listTemplatePage(db, workspaceId, {
    isActive: query.templateStatus,
    sort: query.sort,
    limit: query.limit,
    offset: query.offset,
  })
  return { count: page.count, templates: page.rows.map((row) => toBrevoTemplate(row)) }
}

export async function getBrevoTemplate(
  db: Executor,
  workspaceId: string,
  ref: BrevoTemplateRef,
): Promise<BrevoTemplateOverview> {
  return toBrevoTemplate(await findBrevoTemplate(db, workspaceId, ref), true)
}

/** `POST /v3/smtp/templates`: 201 `{ id }`, inactive unless `isActive: true`. */
export async function createBrevoTemplate(
  db: Database,
  workspaceId: string,
  body: BrevoCreateTemplateRequest,
  fetch: BrevoTemplateFetch = DEFAULT_TEMPLATE_FETCH,
): Promise<{ id: number }> {
  const html = await htmlOf(body, fetch) // downloaded before the transaction
  const [view] = await db.transaction(async (tx) => {
    const views = await insertTemplateInputs(tx, workspaceId, [
      {
        name: body.templateName,
        subject: body.subject,
        html: html ?? null,
        text: null,
        sender: body.sender.email ? { email: body.sender.email, name: body.sender.name } : null,
        isActive: body.isActive ?? false,
        replyTo: body.replyTo ?? null,
        tag: body.tag ?? null,
        toField: body.toField ?? null,
      },
    ])
    const [created] = views
    if (created && body.attachmentUrl !== undefined) {
      await updateTemplate(tx, workspaceId, created.externalId, {
        attachmentUrl: body.attachmentUrl,
      })
    }
    return views
  })
  if (!view) throw new Error('template not inserted')
  return { id: view.externalId }
}

/** `PUT /v3/smtp/templates/{templateId}`: only the given fields change (204). */
export async function updateBrevoTemplate(
  db: Executor,
  workspaceId: string,
  ref: BrevoTemplateRef,
  body: BrevoUpdateTemplateRequest,
  fetch: BrevoTemplateFetch = DEFAULT_TEMPLATE_FETCH,
): Promise<void> {
  const row = await findBrevoTemplate(db, workspaceId, ref)
  const changes: TemplateChanges = {}
  const html = await htmlOf(body, fetch)
  if (body.templateName !== undefined) changes.name = body.templateName
  if (body.subject !== undefined) changes.subject = body.subject
  if (html !== undefined) changes.html = html
  if (body.attachmentUrl !== undefined) changes.attachmentUrl = body.attachmentUrl
  if (body.sender?.email) changes.sender = { email: body.sender.email, name: body.sender.name }
  if (body.isActive !== undefined) changes.isActive = body.isActive
  if (body.replyTo !== undefined) changes.replyTo = body.replyTo
  if (body.tag !== undefined) changes.tag = body.tag
  if (body.toField !== undefined) changes.toField = body.toField
  if (Object.keys(changes).length === 0) return
  await updateTemplate(db, workspaceId, row.externalId, changes).catch((error: unknown) => {
    throw templateConflict(error)
  })
}

/** `DELETE /v3/smtp/templates/{templateId}`: 404 unknown, 405 while active. */
export async function deleteBrevoTemplate(
  db: Executor,
  workspaceId: string,
  templateId: number,
): Promise<void> {
  const row = await findBrevoTemplate(db, workspaceId, templateId)
  if (row.isActive) {
    throw new DomainError('conflict', 'An active template cannot be deleted, deactivate it first', {
      status: 405,
      details: { brevo: { code: 'method_not_allowed' } },
    })
  }
  await deleteTemplate(db, workspaceId, templateId)
}
