import {
  BrevoAggregatedReportQuery,
  BrevoEventReportQuery,
  BrevoSmtpReportQuery,
} from '@mailsink/contracts'
import {
  brevoAggregatedReport,
  brevoSmtpReports,
  getBrevoEmailContent,
  listBrevoEvents,
} from '@mailsink/core'
import { z } from 'zod'
import { defineApi } from '../../handler'
import { queryObject } from '../../validation'
import { brevoErrorBody } from './errors'
import { BREVO_EXTENSIONS, decodedParam, parseBrevoInput } from './route'

// Brevo content and statistics routes of a `brevo` connection (#169, D306): the copies and
// events of the messages sent through the calling connection, days of the workspace timezone.

const common = {
  auth: 'connection',
  errorFormat: brevoErrorBody,
  extensions: BREVO_EXTENSIONS,
} as const

const queryOf = (request: Request) => queryObject(new URL(request.url))

/** `GET /v3/smtp/emails/{uuid}`: one copy, 404 when the connection did not send it. */
export const getBrevoEmailContentRoute = defineApi({
  ...common,
  params: z.object({ uuid: z.string() }),
  handler: ({ runtime, auth, params }) =>
    getBrevoEmailContent(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      decodedParam(params.uuid),
    ),
})

/** `GET /v3/smtp/statistics/events`: the unaggregated event log. */
export const getBrevoEventReport = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) =>
    listBrevoEvents(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      await parseBrevoInput(BrevoEventReportQuery, queryOf(request), 'query'),
      { timeZone: auth.workspace.timezone },
    ),
})

/** `GET /v3/smtp/statistics/reports`: one row per day. */
export const getBrevoSmtpReport = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) =>
    brevoSmtpReports(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      await parseBrevoInput(BrevoSmtpReportQuery, queryOf(request), 'query'),
      { timeZone: auth.workspace.timezone },
    ),
})

/** `GET /v3/smtp/statistics/aggregatedReport`: totals of the period. */
export const getBrevoAggregatedReport = defineApi({
  ...common,
  handler: async ({ request, runtime, auth }) =>
    brevoAggregatedReport(
      runtime.db.db,
      { workspaceId: auth.workspace.id, connectionId: auth.connection.id },
      await parseBrevoInput(BrevoAggregatedReportQuery, queryOf(request), 'query'),
      { timeZone: auth.workspace.timezone },
    ),
})
