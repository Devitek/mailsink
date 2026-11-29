import type { BrevoEmailContent } from '@mailsink/contracts'
import { type Executor, findConnectionCopy } from '@mailsink/db'
import { DomainError } from '../../errors'
import { CONTENT_EVENT_NAME } from './event-names'
import { brevoTimestamp } from './read'

// `GET /v3/smtp/emails/{uuid}` (#169, D306): the `uuid` of `GET /v3/smtp/emails` is the
// recipient row id without its `rcp_` prefix, so one uuid is one copy (message and recipient).

/** One copy sent by the connection: its events oldest first, its HTML (else text) body. */
export async function getBrevoEmailContent(
  db: Executor,
  scope: { workspaceId: string; connectionId: string },
  uuid: string,
): Promise<BrevoEmailContent> {
  const copy = /^[0-9a-f-]{36}$/i.test(uuid)
    ? await findConnectionCopy(db, scope, `rcp_${uuid.toLowerCase()}`)
    : null
  if (!copy) throw new DomainError('not_found', `Transactional email ${uuid} not found`)
  const body = copy.html ?? copy.text
  return {
    email: copy.email,
    subject: copy.subject,
    ...(copy.templateId !== null ? { templateId: copy.templateId } : {}),
    date: brevoTimestamp(copy.createdAt),
    events: copy.events.flatMap((e) => {
      const name = CONTENT_EVENT_NAME[e.type]
      return name ? [{ name, time: brevoTimestamp(e.occurredAt) }] : []
    }),
    ...(body !== null ? { body } : {}),
    attachmentCount: copy.attachmentCount,
  }
}
