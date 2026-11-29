import type {
  BrevoScheduledResponse,
  BrevoSendRequest,
  BrevoSendResponse,
} from '@mailsink/contracts'
import { findTemplateByExternalId, type Template } from '@mailsink/db'
import { publishAll, type StreamFrame } from '../../events/bus'
import { messageIdHeader } from '../../ingestion/compose-eml'
import { hashRequest, runIdempotent } from '../../ingestion/idempotency'
import type { IngestDeps, IngestOutcome } from '../../ingestion/native'
import type { IngestTarget } from '../../ingestion/normalize'
import { persistEmails } from '../../ingestion/pipeline'
import { type PreparedEmail, prepareEmail } from '../../ingestion/prepare'
import { DEFAULT_REMOTE_ATTACHMENTS } from '../../ingestion/remote-fetch'
import { contactsFor } from '../../test-contacts/service'
import { resolveBrevoAttachments } from './attachments'
import { brevoIdempotencyPolicy, brevoStoredKey } from './idempotency'
import { brevoFieldError, fromBrevoRequest } from './normalize'
import { type BrevoSchedule, resolveBrevoSchedule } from './schedule'

const SCOPE = 'POST /v3/smtp/email'

export interface BrevoSendOptions {
  /** Zone of `time_now` (the workspace timezone). */
  timeZone?: string
  /** `sendTest` sends inactive templates too (D288). */
  allowInactive?: boolean
}

/**
 * The templates of the global and per-version `templateId`s: an unknown one is a 400
 * `invalid_parameter`, an inactive one too unless `allowInactive` (D285, à vérifier).
 */
async function loadTemplates(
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

async function prepareAll(
  deps: IngestDeps,
  target: IngestTarget,
  request: BrevoSendRequest,
  options: BrevoSendOptions,
  schedule: BrevoSchedule,
): Promise<PreparedEmail[]> {
  const templates = await loadTemplates(
    deps,
    target.workspaceId,
    request,
    options.allowInactive ?? false,
  )
  const firsts = (request.messageVersions ?? [{ to: request.to ?? [] }]).flatMap((v) =>
    v.to[0] ? [v.to[0].email] : [],
  )
  const contacts = await contactsFor(deps.db, target.workspaceId, firsts)
  const now = new Date()
  const context = { templates, contacts, now, timeZone: options.timeZone }
  const files = await resolveBrevoAttachments(
    request,
    deps.maxMessageBytes,
    deps.remoteAttachments ?? DEFAULT_REMOTE_ATTACHMENTS,
  )
  const prepared: PreparedEmail[] = []
  const scheduled = { ...request, batchId: schedule.batchId }
  for (const email of fromBrevoRequest(scheduled, context, files)) {
    // One creation time per request: the entries of `emailStatus` are its sends (D303).
    const item = await prepareEmail(email, { maxMessageBytes: deps.maxMessageBytes, now })
    // Brevo answers the Message-ID header of the sent message (D58 shape).
    item.email.providerMessageId = messageIdHeader(item.id)
    if (schedule.at) item.email.scheduledAt = schedule.at
    prepared.push(item)
  }
  return prepared
}

/**
 * Brevo `POST /v3/smtp/email` (#29): one message per message version (or one message),
 * stored in one transaction through the shared pipeline with `source: 'brevo'`. Answers
 * 201 `{ messageId }`, or `{ messageIds }` (in version order) with `messageVersions`; a
 * future `scheduledAt` answers 202 with the `batchId` too (#163, D303).
 * An `idempotencyKey` (read by readBrevoIdempotencyKey) is refused when reused within 30
 * minutes, whatever the body, as Brevo documents (D279).
 */
export async function sendBrevoEmail(
  deps: IngestDeps,
  target: IngestTarget,
  request: BrevoSendRequest,
  idempotencyKey?: string,
  options: BrevoSendOptions = {},
): Promise<IngestOutcome> {
  const frames: StreamFrame[] = []
  const schedule = resolveBrevoSchedule(request, Date.now())
  const outcome = await runIdempotent(
    deps.db,
    target.workspaceId,
    idempotencyKey
      ? {
          key: brevoStoredKey(target.connectionId, idempotencyKey),
          requestHash: hashRequest(SCOPE, request),
        }
      : undefined,
    {
      prepare: () => prepareAll(deps, target, request, options, schedule),
      persist: async (tx, prepared) => {
        frames.length = 0 // a retried transaction starts over
        const stored = await persistEmails(tx, target, prepared, { idempotencyKey, frames })
        const ids = stored.map((m) => m.providerMessageId)
        const body: BrevoSendResponse = request.messageVersions
          ? { messageIds: ids }
          : { messageId: ids[0] ?? '' }
        // A scheduled send answers 202 with its batch (#163, D303).
        if (schedule.at && schedule.batchId) {
          return {
            status: 202,
            body: { ...body, batchId: schedule.batchId } satisfies BrevoScheduledResponse,
          }
        }
        return { status: 201, body }
      },
    },
    idempotencyKey ? brevoIdempotencyPolicy(idempotencyKey) : undefined,
  )
  if (!outcome.replayed) publishAll(deps.bus, target.workspaceId, frames)
  return outcome
}
