import { describe, expect, it } from 'vitest'
import {
  BrevoAggregatedReportQuery,
  BrevoEventReportQuery,
  BrevoSmtpReportQuery,
  brevoDaySpan,
} from './brevo-stats'
import { issueCode } from './common'

type Schema =
  | typeof BrevoEventReportQuery
  | typeof BrevoSmtpReportQuery
  | typeof BrevoAggregatedReportQuery
const codes = (schema: Schema, q: unknown) =>
  schema.safeParse(q).error?.issues.map((i) => issueCode(i) ?? i.code) ?? []

describe('Brevo statistics queries', () => {
  it('counts calendar days with both ends included', () => {
    expect(brevoDaySpan('2026-01-01', '2026-01-01')).toBe(1)
    expect(brevoDaySpan('2026-01-01', '2026-03-31')).toBe(90)
  })

  it('applies the documented defaults of the event log', () => {
    expect(BrevoEventReportQuery.parse({})).toEqual({ limit: 2500, offset: 0, sort: 'desc' })
    expect(
      BrevoEventReportQuery.parse({
        email: 'Jane@Acme.test',
        event: 'hardBounces',
        templateId: '4',
        days: '7',
      }),
    ).toMatchObject({ email: 'jane@acme.test', event: 'hardBounces', templateId: 4, days: 7 })
  })

  it('reads tags as a serialized array, a comma list or repeated', () => {
    const tags = (v: unknown) => BrevoEventReportQuery.parse({ tags: v }).tags
    expect(tags('["orders","vip"]')).toEqual(['orders', 'vip'])
    expect(tags('orders, vip')).toEqual(['orders', 'vip'])
    expect(tags(['orders', 'vip', 'orders'])).toEqual(['orders', 'vip'])
    expect(codes(BrevoEventReportQuery, { tags: '[broken' })).toEqual(['custom'])
  })

  it('refuses windows Brevo refuses', () => {
    expect(codes(BrevoEventReportQuery, { days: '91' })).toEqual(['too_big'])
    expect(codes(BrevoEventReportQuery, { startDate: '2026-01-01' })).toEqual([
      'date_range_required',
    ])
    expect(
      codes(BrevoEventReportQuery, { startDate: '2026-01-01', endDate: '2026-04-01' }),
    ).toEqual(['date_range_too_long'])
    expect(
      codes(BrevoEventReportQuery, { days: 3, startDate: '2026-01-01', endDate: '2026-01-02' }),
    ).toEqual(['days_with_dates'])
    expect(codes(BrevoEventReportQuery, { limit: '2501' })).toEqual(['too_big'])
    expect(codes(BrevoEventReportQuery, { event: 'click' })).toEqual(['invalid_value'])
    expect(codes(BrevoSmtpReportQuery, { days: '31' })).toEqual(['too_big'])
    expect(codes(BrevoSmtpReportQuery, { startDate: '2026-01-01', endDate: '2026-01-31' })).toEqual(
      ['date_range_too_long'],
    )
    expect(codes(BrevoAggregatedReportQuery, { days: '90' })).toEqual([])
  })

  it('defaults the daily report to 10 rows', () => {
    expect(BrevoSmtpReportQuery.parse({ tag: 'orders' })).toEqual({
      limit: 10,
      offset: 0,
      sort: 'desc',
      tag: 'orders',
    })
  })
})
