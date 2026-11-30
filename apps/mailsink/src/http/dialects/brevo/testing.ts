// Test-only helpers of the Brevo dialect (imported by *.test.ts files only).
import { postWorkspace } from '../../admin/workspaces'
import { ADMIN_KEY, request } from '../../test-fixtures'
import {
  deleteBrevoBlockedDomain,
  deleteBrevoLogRoute,
  getBrevoBlockedDomains,
  postBrevoBlockedDomain,
  postBrevoDeleteHardbounces,
} from './manage'
import { deleteBrevoBlockedContact, getBrevoBlockedContacts, getBrevoEmails } from './read'
import { deleteBrevoScheduledRoute, getBrevoEmailStatusRoute } from './scheduled'
import { postBrevoEmail } from './send'
import {
  getBrevoAggregatedReport,
  getBrevoEmailContentRoute,
  getBrevoEventReport,
  getBrevoSmtpReport,
} from './statistics'
import {
  deleteBrevoTemplateById,
  getBrevoTemplateById,
  getBrevoTemplates,
  postBrevoTemplate,
  postBrevoTemplatePreview,
  postBrevoTemplateTest,
  putBrevoTemplate,
} from './templates'
import {
  deleteBrevoWebhookRoute,
  getBrevoWebhookRoute,
  getBrevoWebhooks,
  postBrevoWebhook,
  putBrevoWebhook,
} from './webhooks'

/**
 * Provisions, through the Admin API, a workspace with a `brevo` and a `resend` connection
 * plus the given template seed. Needs an installed test runtime.
 */
export async function provisionBrevo(extra: Record<string, unknown> = {}) {
  const res = await postWorkspace({
    request: request('/admin/workspaces', {
      method: 'POST',
      bearer: ADMIN_KEY,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Brevo',
        connections: [
          { kind: 'brevo', name: 'brevo' },
          { kind: 'resend', name: 'resend' },
        ],
        ...extra,
      }),
    }),
  })
  if (res.status !== 201) throw new Error(`provisioning failed: ${await res.text()}`)
  const created = await res.json()
  return {
    workspaceId: created.workspace.id as string,
    workspaceKey: created.workspaceKey as string,
    brevoConnectionId: created.connections[0].id as string,
    brevoKey: created.connections[0].credentials.apiKey as string,
    resendKey: created.connections[1].credentials.apiKey as string,
  }
}

type Handler = (input: { request: Request; params?: Record<string, string> }) => Promise<Response>

/** Routes of #169 and #172 without a path parameter. */
const FIXED_ROUTES: Record<string, Handler> = {
  'GET /v3/smtp/statistics/events': getBrevoEventReport,
  'GET /v3/smtp/statistics/reports': getBrevoSmtpReport,
  'GET /v3/smtp/statistics/aggregatedReport': getBrevoAggregatedReport,
  'GET /v3/smtp/blockedDomains': getBrevoBlockedDomains,
  'POST /v3/smtp/blockedDomains': postBrevoBlockedDomain,
  'POST /v3/smtp/deleteHardbounces': postBrevoDeleteHardbounces,
  'GET /v3/webhooks': getBrevoWebhooks,
  'POST /v3/webhooks': postBrevoWebhook,
}

/** Routes of #169 and #172 with one path parameter. */
const PARAM_ROUTES: { pattern: RegExp; name: string; handler: Handler }[] = [
  {
    pattern: /^GET \/v3\/smtp\/emails\/([^/]+)$/,
    name: 'uuid',
    handler: getBrevoEmailContentRoute,
  },
  {
    pattern: /^DELETE \/v3\/smtp\/blockedDomains\/([^/]+)$/,
    name: 'domain',
    handler: deleteBrevoBlockedDomain,
  },
  {
    pattern: /^DELETE \/v3\/smtp\/log\/([^/]+)$/,
    name: 'identifier',
    handler: deleteBrevoLogRoute,
  },
  { pattern: /^GET \/v3\/webhooks\/([^/]+)$/, name: 'webhookId', handler: getBrevoWebhookRoute },
  { pattern: /^PUT \/v3\/webhooks\/([^/]+)$/, name: 'webhookId', handler: putBrevoWebhook },
  {
    pattern: /^DELETE \/v3\/webhooks\/([^/]+)$/,
    name: 'webhookId',
    handler: deleteBrevoWebhookRoute,
  },
]

/** The official SDK's base URL in tests: its fetch is routed by `brevoFetch`. */
export const BREVO_TEST_BASE_URL = 'http://mailsink.test/v3'

/** Routes the Brevo SDK requests to the in-process route handlers. */
export const brevoFetch: typeof fetch = async (input, init) => {
  const req = new Request(input, init)
  const { pathname } = new URL(req.url)
  const route = `${req.method} ${pathname}`
  if (route === 'POST /v3/smtp/email') return postBrevoEmail({ request: req })
  if (route === 'GET /v3/smtp/emails') return getBrevoEmails({ request: req })
  if (route === 'GET /v3/smtp/blockedContacts') return getBrevoBlockedContacts({ request: req })
  const fixed = FIXED_ROUTES[route]
  if (fixed) return fixed({ request: req })
  const param = PARAM_ROUTES.map((r) => ({ ...r, match: r.pattern.exec(route) })).find(
    (r) => r.match,
  )
  if (param)
    return param.handler({ request: req, params: { [param.name]: param.match?.[1] ?? '' } })
  if (route === 'GET /v3/smtp/templates') return getBrevoTemplates({ request: req })
  if (route === 'POST /v3/smtp/templates') return postBrevoTemplate({ request: req })
  if (route === 'POST /v3/smtp/template/preview') return postBrevoTemplatePreview({ request: req })
  const test = /^POST \/v3\/smtp\/templates\/([^/]+)\/sendTest$/.exec(route)
  if (test) return postBrevoTemplateTest({ request: req, params: { templateId: test[1] ?? '' } })
  const one = /^(GET|PUT|DELETE) \/v3\/smtp\/templates\/([^/]+)$/.exec(route)
  if (one) {
    const handler = { GET: getBrevoTemplateById, PUT: putBrevoTemplate }[one[1] ?? '']
    return (handler ?? deleteBrevoTemplateById)({
      request: req,
      params: { templateId: one[2] ?? '' },
    })
  }
  const blocked = /^DELETE \/v3\/smtp\/blockedContacts\/([^/]+)$/.exec(route)
  if (blocked)
    return deleteBrevoBlockedContact({ request: req, params: { email: blocked[1] ?? '' } })
  const status = /^GET \/v3\/smtp\/emailStatus\/([^/]+)$/.exec(route)
  if (status)
    return getBrevoEmailStatusRoute({ request: req, params: { identifier: status[1] ?? '' } })
  const scheduled = /^DELETE \/v3\/smtp\/email\/([^/]+)$/.exec(route)
  if (scheduled) {
    return deleteBrevoScheduledRoute({ request: req, params: { identifier: scheduled[1] ?? '' } })
  }
  return new Response('not found', { status: 404 })
}
