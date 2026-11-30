import { DomainError } from '@mailsink/core'
import {
  findWorkspaceByRef,
  findWorkspaceMessage,
  listMessageEvents,
  listRecipients,
} from '@mailsink/db'
import type { Runtime } from '../runtime/container'
import { triggerUiEvent } from './events.server'

// Public unsubscribe page of the Brevo `{{ unsubscribe }}` link (D337): the recipient of
// the email lands there without a Mailsink session, as on Brevo's own page, and confirming
// forces `unsubscribed` (D291, D311: the recipients join the suppression list).

export type UnsubscribePage = {
  workspaceName: string
  /** The `to` addresses of the message, those the confirmation unsubscribes. */
  recipients: string[]
  /** True once the message has an `unsubscribed` event: confirming again fires nothing. */
  unsubscribed: boolean
}

async function messageOf(runtime: Runtime, slug: string, messageId: string) {
  const db = runtime.db.db
  const workspace = await findWorkspaceByRef(db, slug)
  if (!workspace || workspace.slug !== slug) return undefined
  const message = await findWorkspaceMessage(db, workspace.id, messageId)
  return message && { workspace, message }
}

/** The page of a message, or null when the link matches no message (deleted, wrong slug). */
export async function readUnsubscribePage(
  runtime: Runtime,
  slug: string,
  messageId: string,
): Promise<UnsubscribePage | null> {
  const found = await messageOf(runtime, slug, messageId)
  if (!found) return null
  const db = runtime.db.db
  const [recipients, events] = await Promise.all([
    listRecipients(db, [messageId]),
    listMessageEvents(db, messageId),
  ])
  return {
    workspaceName: found.workspace.name,
    recipients: recipients.filter((r) => r.kind === 'to').map((r) => r.email),
    unsubscribed: events.some((e) => e.type === 'unsubscribed'),
  }
}

/**
 * Confirms the unsubscription: forces `unsubscribed` on every recipient (origin `ui`, frames
 * and webhooks as the viewer action), once per message. 404 when the link matches nothing,
 * 409 for a message still scheduled or canceled (nothing was sent yet).
 */
export async function confirmUnsubscribe(
  runtime: Runtime,
  slug: string,
  messageId: string,
): Promise<UnsubscribePage> {
  const page = await readUnsubscribePage(runtime, slug, messageId)
  if (!page) throw new DomainError('not_found', 'Message not found')
  if (page.unsubscribed) return page
  await triggerUiEvent(runtime, slug, messageId, { type: 'unsubscribed' })
  return { ...page, unsubscribed: true }
}
