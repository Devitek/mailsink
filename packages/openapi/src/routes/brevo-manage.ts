import {
  BrevoAggregatedReport,
  BrevoAggregatedReportQuery,
  BrevoBlockDomainRequest,
  BrevoBlockedDomainsResponse,
  BrevoDeleteHardbouncesRequest,
  BrevoDeleteLogQuery,
  BrevoEmailContent,
  BrevoEventReportQuery,
  BrevoEventReportResponse,
  BrevoNothingDeleted,
  BrevoSmtpReportQuery,
  BrevoSmtpReportResponse,
} from '@mailsink/contracts'
import { z } from 'zod'
import type { RouteSpec } from '../route'

const brevo = { tag: 'Brevo', auth: 'brevo', errorDialect: 'brevo', ingestion: true } as const

const days = 'days of the workspace timezone'

/** Brevo content, statistics and management routes (#169, #172, D306 to D309). */
export const BREVO_MANAGE_ROUTES: RouteSpec[] = [
  {
    ...brevo,
    operationId: 'brevoGetEmailContent',
    method: 'get',
    path: '/v3/smtp/emails/{uuid}',
    summary: 'Brevo: one sent copy with its body and events',
    description:
      'The `uuid` of `GET /v3/smtp/emails`: one message and recipient sent by the connection.',
    params: z.object({ uuid: z.string().meta({ description: 'uuid of GET /v3/smtp/emails.' }) }),
    success: [{ status: 200, description: 'The copy.', schema: BrevoEmailContent }],
    errors: ['not_found'],
  },
  {
    ...brevo,
    operationId: 'brevoEventReport',
    method: 'get',
    path: '/v3/smtp/statistics/events',
    summary: 'Brevo: the unaggregated events of the connection',
    description: `The past 30 days by default; \`startDate\`/\`endDate\` (${days}, at most 90) or \`days\` (at most 90).`,
    query: BrevoEventReportQuery,
    success: [{ status: 200, description: 'A page.', schema: BrevoEventReportResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoSmtpReport',
    method: 'get',
    path: '/v3/smtp/statistics/reports',
    summary: 'Brevo: counters per day',
    description: `The past 10 days by default; \`startDate\`/\`endDate\` (${days}, at most 30) or \`days\` (at most 30).`,
    query: BrevoSmtpReportQuery,
    success: [{ status: 200, description: 'A page of days.', schema: BrevoSmtpReportResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoAggregatedReport',
    method: 'get',
    path: '/v3/smtp/statistics/aggregatedReport',
    summary: 'Brevo: counters over a period',
    description: `The past 90 days by default; \`startDate\`/\`endDate\` (${days}, at most 90) or \`days\` (at most 90).`,
    query: BrevoAggregatedReportQuery,
    success: [{ status: 200, description: 'The totals.', schema: BrevoAggregatedReport }],
  },
  {
    ...brevo,
    operationId: 'brevoListBlockedDomains',
    method: 'get',
    path: '/v3/smtp/blockedDomains',
    summary: 'Brevo: the blocked domains of the workspace',
    success: [{ status: 200, description: 'Every domain.', schema: BrevoBlockedDomainsResponse }],
  },
  {
    ...brevo,
    operationId: 'brevoBlockDomain',
    method: 'post',
    path: '/v3/smtp/blockedDomains',
    summary: 'Brevo: block a domain',
    description: 'Recipients of the domain are stored `suppressed` (Brevo `blocked`).',
    body: BrevoBlockDomainRequest,
    success: [{ status: 201, description: 'Blocked (also when already listed).' }],
  },
  {
    ...brevo,
    operationId: 'brevoUnblockDomain',
    method: 'delete',
    path: '/v3/smtp/blockedDomains/{domain}',
    summary: 'Brevo: unblock a domain',
    params: z.object({ domain: z.string().meta({ description: 'A blocked domain.' }) }),
    success: [{ status: 204, description: 'Unblocked.' }],
    errors: ['not_found'],
  },
  {
    ...brevo,
    operationId: 'brevoDeleteHardbounces',
    method: 'post',
    path: '/v3/smtp/deleteHardbounces',
    summary: 'Brevo: remove hard bounces from the blocked contacts',
    description: `Optional \`startDate\`, \`endDate\` (${days}) and \`contactEmail\`.`,
    body: BrevoDeleteHardbouncesRequest,
    bodyOptional: true,
    success: [
      { status: 204, description: 'Hard bounces deleted.' },
      { status: 200, description: 'No hard bounce matched.', schema: BrevoNothingDeleted },
    ],
  },
  {
    ...brevo,
    operationId: 'brevoDeleteLog',
    method: 'delete',
    path: '/v3/smtp/log/{identifier}',
    summary: 'Brevo: delete the transactional logs of a message id or an address',
    description: `Deletes the connection's messages (with their events and content) with that message id (\`<…@…>\`) or sent to that address, optionally created between \`from_date\` and \`to_date\` (${days}).`,
    params: z.object({
      identifier: z.string().meta({ description: 'A message id (<…@…>) or an email address.' }),
    }),
    query: BrevoDeleteLogQuery,
    success: [{ status: 204, description: 'Deleted.' }],
    errors: ['not_found'],
  },
]
