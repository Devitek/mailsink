import type { BrevoSendRequest } from '@mailsink/contracts'
import { findTemplateByExternalId, type Template } from '@mailsink/db'
import type { IngestDeps } from '../../ingestion/native'
import { brevoFieldError } from './normalize'

/**
 * The templates of the global and per-version `templateId`s: an unknown one is a 400
 * `invalid_parameter`, an inactive one too unless `allowInactive` (D285, à vérifier).
 */
export async function loadTemplates(
  deps: IngestDeps,
  workspaceId: string,
  request: BrevoSendRequest,
  allowInactive: boolean,
): Promise<Map<number, Template>> {
  const ids = new Set<number>()
  if (request.templateId !== undefined) ids.add(request.templateId)
  for (const v of request.messageVersions ?? [])
    if (v.templateId !== undefined) ids.add(v.templateId)
  const templates = new Map<number, Template>()
  for (const id of ids) {
    const template = await findTemplateByExternalId(deps.db, workspaceId, id)
    if (!template) {
      throw brevoFieldError('templateId', 'template_not_found', `Template ID ${id} does not exist`)
    }
    if (!template.isActive && !allowInactive) {
      throw brevoFieldError('templateId', 'template_inactive', `Template ID ${id} is not active`)
    }
    templates.set(id, template)
  }
  return templates
}
