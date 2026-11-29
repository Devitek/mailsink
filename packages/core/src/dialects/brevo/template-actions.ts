import type {
  BrevoPreviewRequest,
  BrevoPreviewResponse,
  BrevoSendRequest,
  BrevoSendTestRequest,
} from '@mailsink/contracts'
import { findTestContact, listTestContacts, updateTemplate } from '@mailsink/db'
import { DomainError } from '../../errors'
import type { IngestDeps } from '../../ingestion/native'
import type { IngestTarget } from '../../ingestion/normalize'
import { renderTemplate } from '../../templates/render'
import { sendBrevoEmail } from './send'
import { findBrevoTemplate } from './templates'

// Brevo `sendTest` and `template/preview` (#170, D288). The workspace test contacts (D287)
// are the Brevo test list and the source of `contact.*`.

/** Brevo's cap on one test list send (50 test emails a day, the daily count is not kept). */
export const BREVO_TEST_LIST_MAX = 50

const notSent = (unexistingEmails: string[]) =>
  new DomainError(
    'validation_error',
    'Test email could not be sent to the following email addresses',
    {
      status: 400,
      details: { brevo: { code: 'invalid_parameter', unexistingEmails } },
    },
  )

/**
 * `POST /v3/smtp/templates/{templateId}/sendTest`: one message per address of `emailTo`,
 * each a test contact of the workspace (else 400 with `unexistingEmails`), or to the whole
 * test list when `emailTo` is empty. Inactive templates are sent too; `testSent` turns true.
 */
export async function sendBrevoTemplateTest(
  deps: IngestDeps,
  target: IngestTarget,
  templateId: number,
  body: BrevoSendTestRequest,
  timeZone?: string,
): Promise<void> {
  const template = await findBrevoTemplate(deps.db, target.workspaceId, templateId)
  let emails = body.emailTo ?? []
  if (emails.length > 0) {
    const missing: string[] = []
    for (const email of new Set(emails)) {
      if (!(await findTestContact(deps.db, target.workspaceId, email))) missing.push(email)
    }
    if (missing.length > 0) throw notSent(missing)
  } else {
    const list = await listTestContacts(deps.db, target.workspaceId, {
      limit: BREVO_TEST_LIST_MAX,
    })
    emails = list.map((c) => c.email)
    if (emails.length === 0) throw notSent([])
  }
  const request: BrevoSendRequest = {
    templateId: template.externalId,
    messageVersions: [...new Set(emails)].map((email) => ({ to: [{ email }] })),
  }
  await sendBrevoEmail(deps, target, request, undefined, { timeZone, allowInactive: true })
  await updateTemplate(deps.db, target.workspaceId, template.externalId, { testSent: true })
}

/**
 * `POST /v3/smtp/template/preview`: the template rendered with `params` and the attributes
 * of the test contact `email` (400 when it is not one).
 */
export async function previewBrevoTemplate(
  deps: Pick<IngestDeps, 'db'>,
  workspaceId: string,
  body: BrevoPreviewRequest,
  timeZone?: string,
): Promise<BrevoPreviewResponse> {
  const template = await findBrevoTemplate(deps.db, workspaceId, body.templateId)
  let contact: Record<string, unknown> = {}
  if (body.email !== undefined) {
    const row = await findTestContact(deps.db, workspaceId, body.email)
    if (!row) {
      throw new DomainError('validation_error', 'Contact email not found', { status: 400 })
    }
    contact = { ...row.attributes, EMAIL: row.email }
  }
  const vars = { params: body.params ?? {}, contact, now: new Date(), timeZone }
  return {
    ...(template.sender ? { fromEmail: template.sender.email } : {}),
    ...(template.sender?.name ? { fromName: template.sender.name } : {}),
    html: renderTemplate(template.html ?? '', vars, { html: true }),
    subject: renderTemplate(template.subject, vars),
  }
}
