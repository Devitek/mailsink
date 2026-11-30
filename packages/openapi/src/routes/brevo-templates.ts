import {
  BrevoCreateTemplateRequest,
  BrevoCreateTemplateResponse,
  BrevoListTemplatesQuery,
  BrevoListTemplatesResponse,
  BrevoNumericTemplateParams,
  BrevoPreviewRequest,
  BrevoPreviewResponse,
  BrevoSendTestRequest,
  BrevoTemplateOverview,
  BrevoUpdateTemplateRequest,
} from '@mailsink/contracts'
import { z } from 'zod'
import type { RouteSpec } from '../route'

const brevo = { tag: 'Brevo', auth: 'brevo', errorDialect: 'brevo', ingestion: true } as const

const Ref = z.object({
  templateId: z.string().meta({ description: 'Numeric template id or customTemplateId.' }),
})

/** Brevo template routes of a `brevo` connection (#170, D285, D288). */
export const BREVO_TEMPLATE_ROUTES: RouteSpec[] = [
  {
    ...brevo,
    operationId: 'brevoListTemplates',
    method: 'get',
    path: '/v3/smtp/templates',
    summary: 'Brevo: the templates of the workspace',
    description:
      'Offset pages by creation (newest first unless `sort=asc`), filtered on `templateStatus`; `count` is the filtered total.',
    query: BrevoListTemplatesQuery,
    success: [{ status: 200, description: 'A page.', schema: BrevoListTemplatesResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoCreateTemplate',
    method: 'post',
    path: '/v3/smtp/templates',
    summary: 'Brevo: create a template',
    description:
      'Inactive unless `isActive: true`; `htmlContent` must have more than 10 characters, else `htmlUrl` is downloaded once (400 when it cannot be). `attachmentUrl` is attached to every send of the template, `toField` names the `to` recipients.',
    body: BrevoCreateTemplateRequest,
    success: [{ status: 201, description: 'Created.', schema: BrevoCreateTemplateResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoGetTemplate',
    method: 'get',
    path: '/v3/smtp/templates/{templateId}',
    summary: 'Brevo: template detail',
    params: Ref,
    success: [{ status: 200, description: 'The template.', schema: BrevoTemplateOverview }],
  },
  {
    ...brevo,
    operationId: 'brevoUpdateTemplate',
    method: 'put',
    path: '/v3/smtp/templates/{templateId}',
    summary: 'Brevo: update a template',
    description: 'Only the given fields change; `isActive` activates or deactivates it.',
    params: Ref,
    body: BrevoUpdateTemplateRequest,
    success: [{ status: 204, description: 'Updated.' }],
  },
  {
    ...brevo,
    operationId: 'brevoDeleteTemplate',
    method: 'delete',
    path: '/v3/smtp/templates/{templateId}',
    summary: 'Brevo: delete an inactive template',
    description: 'An active template answers 405 `method_not_allowed`.',
    params: BrevoNumericTemplateParams,
    success: [{ status: 204, description: 'Deleted.' }],
    errors: ['conflict'],
    errorStatuses: { conflict: [405] },
  },
  {
    ...brevo,
    operationId: 'brevoSendTestTemplate',
    method: 'post',
    path: '/v3/smtp/templates/{templateId}/sendTest',
    summary: 'Brevo: send a template to test contacts',
    description:
      'One message per `emailTo` address, each a test contact of the workspace (else 400 with `unexistingEmails`), or to every test contact (at most 50) when `emailTo` is empty. At most 50 test emails per connection and day (workspace time zone): past it, 400 and nothing is sent.',
    params: BrevoNumericTemplateParams,
    body: BrevoSendTestRequest,
    bodyOptional: true,
    success: [{ status: 204, description: 'Sent.' }],
  },
  {
    ...brevo,
    operationId: 'brevoPreviewTemplate',
    method: 'post',
    path: '/v3/smtp/template/preview',
    summary: 'Brevo: render a template',
    description:
      'Renders the subject and html with `params` and the attributes of the test contact `email`.',
    body: BrevoPreviewRequest,
    success: [{ status: 200, description: 'The rendered template.', schema: BrevoPreviewResponse }],
    errors: ['not_found'],
  },
]
