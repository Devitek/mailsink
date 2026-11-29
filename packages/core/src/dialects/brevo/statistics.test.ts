import {
  BrevoAggregatedReportQuery,
  BrevoEventReportQuery,
  BrevoSmtpReportQuery,
} from '@mailsink/contracts'
import { messageEvents, newId } from '@mailsink/db'
import {
  createTestConnection,
  createTestMessage,
  createTestRecipients,
  createTestWorkspace,
  describeDb,
} from '@mailsink/db/testing'
import { beforeAll, expect, it } from 'vitest'
import { brevoAggregatedReport, brevoSmtpReports, listBrevoEvents } from './statistics'

const NOW = new Date('2026-11-20T12:00:00Z')
const at = (iso: string) => new Date(iso)

describeDb('Brevo dialect: statistics', (ctx) => {
  let scope: { workspaceId: string; connectionId: string }
  const events = (q: Record<string, unknown>, timeZone = 'UTC') =>
    listBrevoEvents(ctx.db, scope, BrevoEventReportQuery.parse(q), { now: NOW, timeZone })

  beforeAll(async () => {
    const ws = await createTestWorkspace(ctx.db)
    const con = await createTestConnection(ctx.db, ws.id, { kind: 'brevo', name: 'B' })
    const other = await createTestConnection(ctx.db, ws.id, { kind: 'brevo', name: 'B2' })
    scope = { workspaceId: ws.id, connectionId: con.id }
    const message = async (connectionId: string, id: string, tag: string) => {
      const m = await createTestMessage(ctx.db, ws.id, {
        connectionId,
        source: 'brevo',
        providerMessageId: id,
        subject: 'Order',
        from: { email: 'shop@acme.test' },
        tags: [{ name: 'brevo', value: tag }],
        templateRef: { templateId: 7, params: {} },
        createdAt: at('2026-11-18T08:00:00Z'),
      })
      await createTestRecipients(ctx.db, m, [
        { email: 'jane@acme.test' },
        { email: 'joe@acme.test' },
      ])
      return m
    }
    const m1 = await message(con.id, '<m1@mailsink>', 'orders')
    const m2 = await message(con.id, '<m2@mailsink>', 'news')
    const m3 = await message(other.id, '<m3@mailsink>', 'orders')
    const row = (
      messageId: string,
      type: (typeof messageEvents.$inferInsert)['type'],
      recipientEmail: string | null,
      iso: string,
      data: (typeof messageEvents.$inferInsert)['data'] = null,
    ) => ({
      id: newId('evt', Date.parse(iso)),
      workspaceId: ws.id,
      messageId,
      recipientEmail,
      type,
      origin: 'simulation' as const,
      data,
      occurredAt: at(iso),
    })
    await ctx.db.insert(messageEvents).values([
      row(m1.id, 'accepted', null, '2026-11-18T08:00:00Z'),
      row(m1.id, 'sent', 'jane@acme.test', '2026-11-18T08:00:01Z'),
      row(m1.id, 'delivered', 'jane@acme.test', '2026-11-18T08:00:02Z'),
      row(m1.id, 'opened', 'jane@acme.test', '2026-11-18T08:00:03Z', { unique: true }),
      row(m1.id, 'opened', 'jane@acme.test', '2026-11-18T08:00:04Z'),
      row(m1.id, 'clicked', 'jane@acme.test', '2026-11-18T08:00:05Z', {
        url: 'https://acme.test/a',
      }),
      row(m1.id, 'sent', 'joe@acme.test', '2026-11-18T08:00:01Z'),
      row(m1.id, 'hard_bounce', 'joe@acme.test', '2026-11-18T23:30:00Z', {
        reason: 'No such user',
      }),
      row(m2.id, 'sent', 'jane@acme.test', '2026-11-19T10:00:00Z'),
      row(m2.id, 'proxy_opened', 'jane@acme.test', '2026-11-19T10:00:01Z'),
      row(m2.id, 'soft_bounce', 'joe@acme.test', '2026-11-19T10:00:02Z', {
        reason: 'Mailbox full',
      }),
      row(m3.id, 'sent', 'jane@acme.test', '2026-11-19T10:00:00Z'),
      row(m1.id, 'sent', 'old@acme.test', '2026-08-01T10:00:00Z'),
    ])
  })

  it('lists the events of the connection with Brevo names, newest first', async () => {
    const { events: all } = await events({})
    expect(all).toHaveLength(10)
    expect(all[0]).toEqual({
      date: '2026-11-19T10:00:02Z',
      email: 'joe@acme.test',
      event: 'softBounces',
      messageId: '<m2@mailsink>',
      from: 'shop@acme.test',
      subject: 'Order',
      reason: 'Mailbox full',
      tag: 'news',
      templateId: 7,
    })
    expect(all.map((e) => e.event)).toContain('loadedByProxy')
    const click = all.find((e) => e.event === 'clicks')
    expect(click).toMatchObject({ link: 'https://acme.test/a', tag: 'orders' })
  })

  it('filters by event, address, message, tags, template and window', async () => {
    const names = async (q: Record<string, unknown>) =>
      (await events(q)).events.map((e) => `${e.event} ${e.email}`)
    expect(await names({ event: 'bounces', sort: 'asc' })).toEqual([
      'hardBounces joe@acme.test',
      'softBounces joe@acme.test',
    ])
    expect(await names({ event: 'requests', email: 'JANE@acme.test' })).toEqual([
      'requests jane@acme.test',
      'requests jane@acme.test',
    ])
    expect((await events({ messageId: 'm2@mailsink' })).events).toHaveLength(3)
    expect((await events({ tags: '["news"]' })).events).toHaveLength(3)
    expect((await events({ templateId: 8 })).events).toEqual([])
    expect((await events({ days: 2 })).events).toHaveLength(3)
    expect((await events({ startDate: '2026-08-01', endDate: '2026-08-01' })).events).toHaveLength(
      1,
    )
    expect((await events({ limit: 2, offset: 9 })).events).toHaveLength(1)
    // 23:30 UTC on the 18th is the 19th in Paris.
    const paris = await events(
      { startDate: '2026-11-19', endDate: '2026-11-19', event: 'hardBounces' },
      'Europe/Paris',
    )
    expect(paris.events).toHaveLength(1)
  })

  it('reports per day, zeros included, in the workspace timezone', async () => {
    const { reports } = await brevoSmtpReports(
      ctx.db,
      scope,
      BrevoSmtpReportQuery.parse({ days: 3 }),
      { now: NOW, timeZone: 'Europe/Paris' },
    )
    expect(reports.map((r) => r.date)).toEqual(['2026-11-20', '2026-11-19', '2026-11-18'])
    expect(reports[2]).toEqual({
      date: '2026-11-18',
      requests: 2,
      delivered: 1,
      hardBounces: 0,
      softBounces: 0,
      clicks: 1,
      uniqueClicks: 1,
      opens: 2,
      uniqueOpens: 1,
      spamReports: 0,
      blocked: 0,
      invalid: 0,
      unsubscribed: 0,
    })
    expect(reports[1]).toMatchObject({ requests: 1, hardBounces: 1, softBounces: 1 })
    expect(reports[0]).toMatchObject({ requests: 0, delivered: 0 })
    const tagged = await brevoSmtpReports(
      ctx.db,
      scope,
      BrevoSmtpReportQuery.parse({ days: 3, tag: 'news', sort: 'asc', limit: 1, offset: 1 }),
      { now: NOW, timeZone: 'Europe/Paris' },
    )
    expect(tagged.reports).toEqual([expect.objectContaining({ date: '2026-11-19', requests: 1 })])
  })

  it('aggregates the period with its range', async () => {
    const report = await brevoAggregatedReport(
      ctx.db,
      scope,
      BrevoAggregatedReportQuery.parse({}),
      { now: NOW },
    )
    expect(report).toMatchObject({
      range: '2026-08-23|2026-11-20',
      requests: 3,
      delivered: 1,
      hardBounces: 1,
      softBounces: 1,
      opens: 2,
      uniqueOpens: 1,
    })
    const dated = await brevoAggregatedReport(
      ctx.db,
      scope,
      BrevoAggregatedReportQuery.parse({ startDate: '2026-08-01', endDate: '2026-08-31' }),
      { now: NOW },
    )
    expect(dated).toMatchObject({ range: '2026-08-01|2026-08-31', requests: 1, delivered: 0 })
  })
})
