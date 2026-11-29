import { TriggerEventRequest, WebhookEndpointInput } from '@mailsink/contracts'
import {
  insertMessageEvents,
  listMessageEvents,
  type MessageEventRow,
  messageRecipients,
  newId,
  webhookDeliveries,
  workspaces,
} from '@mailsink/db'
import {
  createTestConnection,
  createTestMessage,
  createTestRecipients,
  createTestWorkspace,
  describeDb,
} from '@mailsink/db/testing'
import { eq } from 'drizzle-orm'
import { beforeEach, expect, it } from 'vitest'
import { createWebhookEndpoint } from '../webhooks/endpoints'
import { recordEngagement } from './engagement'
import { triggerMessageEvent } from './manual'

describeDb('Brevo engagement events (D291, D293)', (ctx) => {
  let ws = ''
  let con = ''
  let brevo = ''
  let resend = ''
  const trigger = (messageId: string, body: unknown) =>
    triggerMessageEvent(ctx.db, ws, messageId, TriggerEventRequest.parse(body))
  const endpoint = (payloadFormat: 'brevo' | 'resend', events: string[]) =>
    createWebhookEndpoint(
      ctx.db,
      ws,
      WebhookEndpointInput.parse({
        connectionId: null,
        url: 'http://127.0.0.1:9/hook',
        payloadFormat,
        events,
      }),
    )
  const dialectEvents = async (messageId: string, endpointId: string) =>
    (
      await ctx.db
        .select()
        .from(webhookDeliveries)
        .where(eq(webhookDeliveries.messageId, messageId))
    )
      .filter((d) => d.endpointId === endpointId)
      .map((d) => d.dialectEvent)
      .sort()

  beforeEach(async () => {
    ws = (await createTestWorkspace(ctx.db)).id
    con = (await createTestConnection(ctx.db, ws)).id
    brevo = (
      await endpoint('brevo', [
        'opened',
        'uniqueOpened',
        'proxyOpen',
        'uniqueProxyOpen',
        'unsubscribed',
      ])
    ).id
    resend = (await endpoint('resend', ['email.opened'])).id
  })

  async function message(links: { url: string }[] = []) {
    const msg = await createTestMessage(ctx.db, ws, {
      connectionId: con,
      status: 'delivered',
      links,
    })
    await createTestRecipients(ctx.db, msg, [{ email: 'jane@example.com', status: 'delivered' }])
    return msg
  }

  it('sends unique_opened on the first open only, opened on every open', async () => {
    const msg = await message()
    const first = await trigger(msg.id, { type: 'opened', userAgent: 'UA' })
    expect(first.events[0]?.data).toEqual({ userAgent: 'UA', unique: true })
    const second = await trigger(msg.id, { type: 'opened' })
    expect(second.events[0]?.data).toBeNull()
    expect(await dialectEvents(msg.id, brevo)).toEqual(['opened', 'opened', 'unique_opened'])
    expect(await dialectEvents(msg.id, resend)).toEqual(['email.opened', 'email.opened'])
  })

  it('forces proxy opens and unsubscriptions, Brevo only, statuses untouched', async () => {
    const msg = await message()
    await trigger(msg.id, { type: 'opened' })
    await trigger(msg.id, { type: 'proxy_opened' })
    await trigger(msg.id, { type: 'proxy_opened' })
    await trigger(msg.id, { type: 'unsubscribed', userAgent: 'Mozilla/5.0 (iPhone) Mobile' })
    expect(await dialectEvents(msg.id, brevo)).toEqual([
      'opened',
      'proxy_open',
      'proxy_open',
      'unique_opened',
      'unique_proxy_open',
      'unsubscribed',
    ])
    expect(await dialectEvents(msg.id, resend)).toEqual(['email.opened'])
    const [recipient] = await ctx.db
      .select()
      .from(messageRecipients)
      .where(eq(messageRecipients.messageId, msg.id))
    expect(recipient?.status).toBe('delivered')
  })

  it('simulates 1 to 3 opens per opening recipient, the first one unique', async () => {
    const [row] = await ctx.db.select().from(workspaces).where(eq(workspaces.id, ws))
    await ctx.db
      .update(workspaces)
      .set({ simulation: { ...(row?.simulation ?? {}), openRate: 100, clickRate: 100 } as never })
      .where(eq(workspaces.id, ws))
    const msg = await message([{ url: 'https://example.com/a' }])
    const at = Date.parse('2026-11-23T10:00:00Z')
    const delivered: MessageEventRow = {
      id: newId('evt', at),
      workspaceId: ws,
      messageId: msg.id,
      recipientEmail: 'jane@example.com',
      type: 'delivered',
      origin: 'simulation',
      data: null,
      occurredAt: new Date(at),
    }
    await insertMessageEvents(ctx.db, [delivered])
    // Draws: open, click, link, then the reopens (0.99: two more opens).
    const draws = [0, 0, 0, 0.99]
    await ctx.db.transaction((tx) =>
      recordEngagement(tx, ws, con, [delivered], { random: () => () => draws.shift() ?? 0 }),
    )
    const events = await listMessageEvents(ctx.db, msg.id)
    expect(events.map((e) => [e.type, e.occurredAt.getTime() - at, e.data?.unique])).toEqual([
      ['delivered', 0, undefined],
      ['opened', 1, true],
      ['clicked', 2, undefined],
      ['opened', 3, undefined],
      ['opened', 4, undefined],
    ])
  })
})
