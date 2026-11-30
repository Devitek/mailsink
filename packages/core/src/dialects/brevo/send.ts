import type {
  BrevoScheduledResponse,
  BrevoSendRequest,
  BrevoSendResponse,
} from '@mailsink/contracts'
import { newId } from '@mailsink/db'
import { publishAll, type StreamFrame } from '../../events/bus'
import { messageIdHeader } from '../../ingestion/compose-eml'
import { hashRequest, runIdempotent } from '../../ingestion/idempotency'
import type { IngestDeps, IngestOutcome } from '../../ingestion/native'
import type { IngestTarget } from '../../ingestion/normalize'
import { persistEmails } from '../../ingestion/pipeline'
import { type PreparedEmail, prepareEmail } from '../../ingestion/prepare'
import { DEFAULT_REMOTE_ATTACHMENTS } from '../../ingestion/remote-fetch'
import { contactsFor } from '../../test-contacts/service'
import { webhookEnvironment } from '../../webhooks/environment'
import { resolveBrevoAttachments } from './attachments'
import { brevoIdempotencyPolicy, brevoStoredKey } from './idempotency'
import { fromBrevoRequest } from './normalize'
import { type BrevoSchedule, resolveBrevoSchedule } from './schedule'
import { loadTemplates } from './send-templates'
import { loadTemplateAttachments } from './template-remote'

const SCOPE = 'POST /v3/smtp/email'

export interface BrevoSendOptions {
  /** Zone of `time_now` (the workspace timezone). */
  timeZone?: string
  /** `sendTest` sends inactive templates too (D288). */
  allowInactive?: boolean
  /** Slug of the workspace: the link variables point at its UI page (D317). */
  workspaceSlug?: string
  /** A `sendTest` send, marked `metadata.brevo.test` and counted by the daily cap (D318). */
  test?: boolean
}

/** `metadata.brevo.test`: the mark of a `sendTest` message (D318). */
function markTest(metadata: Record<string, unknown> | null): Record<string, unknown> {
  const brevo = (metadata?.brevo ?? {}) as Record<string, unknown>
  return { ...metadata, brevo: { ...brevo, test: true } }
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
  const versions = request.messageVersions ?? [{ to: request.to ?? [] }]
  const recipients = versions.flatMap((v) => v.to.map((r) => r.email))
  const contacts = await contactsFor(deps.db, target.workspaceId, recipients)
  const now = new Date()
  const remote = deps.remoteAttachments ?? DEFAULT_REMOTE_ATTACHMENTS
  const files = await resolveBrevoAttachments(request, deps.maxMessageBytes, remote)
  const templateAttachments = await loadTemplateAttachments(templates, deps.maxMessageBytes, remote)
  const messageIds = versions.map(() => newId('msg', now.getTime()))
  const context = {
    templates,
    contacts,
    now,
    timeZone: options.timeZone,
    templateAttachments,
    messageIds,
    ...(options.workspaceSlug
      ? { linkBase: `${webhookEnvironment().publicUrl}/w/${options.workspaceSlug}` }
      : {}),
  }
  const prepared: PreparedEmail[] = []
  const scheduled = { ...request, batchId: schedule.batchId }
  for (const [index, email] of fromBrevoRequest(scheduled, context, files).entries()) {
    if (options.test) email.metadata = markTest(email.metadata)
    // One creation time per request: the entries of `emailStatus` are its sends (D303).
    const id = messageIds[index]
    const item = await prepareEmail(email, { maxMessageBytes: deps.maxMessageBytes, now, id })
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
