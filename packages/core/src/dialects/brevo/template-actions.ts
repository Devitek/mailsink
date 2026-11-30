import type {
  BrevoPreviewRequest,
  BrevoPreviewResponse,
  BrevoSendRequest,
  BrevoSendTestRequest,
} from '@mailsink/contracts'
import {
  countBrevoTestSends,
  findTestContact,
  listTestContacts,
  updateTemplate,
} from '@mailsink/db'
import { DomainError } from '../../errors'
import type { IngestDeps } from '../../ingestion/native'
import type { IngestTarget } from '../../ingestion/normalize'
import { renderTemplate } from '../../templates/render'
import { zonedDayRange, zonedToday } from './days'
import { sendBrevoEmail } from './send'
import { findBrevoTemplate } from './templates'

// Brevo `sendTest` and `template/preview` (#170, D288). The workspace test contacts (D287)
// are the Brevo test list and the source of `contact.*`.

/** Brevo's cap: « You can not send more than 50 test emails per day » (send-test-template). */
export const BREVO_TEST_LIST_MAX = 50

/** The cap is counted per connection (a Brevo account) over the workspace's calendar day. */
async function checkDailyCap(
  deps: IngestDeps,
  connectionId: string | null,
  wanted: number,
  timeZone = 'UTC',
): Promise<void> {
  if (!connectionId) return
  const today = zonedToday(new Date(), timeZone)
  const { since } = zonedDayRange(today, today, timeZone)
  const sent = await countBrevoTestSends(deps.db, connectionId, since)
  if (sent + wanted <= BREVO_TEST_LIST_MAX) return
  throw new DomainError(
    'validation_error',
    `You can not send more than ${BREVO_TEST_LIST_MAX} test emails per day`,
    {
      status: 400,
      details: { brevo: { code: 'invalid_parameter' } },
    },
  )
}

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
 * A request that would take the connection past 50 test emails today sends nothing (D318).
 */
export async function sendBrevoTemplateTest(
  deps: IngestDeps,
  target: IngestTarget,
  templateId: number,
  body: BrevoSendTestRequest,
  options: { timeZone?: string; workspaceSlug?: string } = {},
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
  const unique = [...new Set(emails)]
  await checkDailyCap(deps, target.connectionId, unique.length, options.timeZone)
  const request: BrevoSendRequest = {
    templateId: template.externalId,
    messageVersions: unique.map((email) => ({ to: [{ email }] })),
  }
  await sendBrevoEmail(deps, target, request, undefined, {
    ...options,
    allowInactive: true,
    test: true,
  })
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
