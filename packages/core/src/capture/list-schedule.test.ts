import { ListMessagesQuery } from '@mailsink/contracts'
import { createTestWorkspace, describeDb } from '@mailsink/db/testing'
import { beforeAll, expect, it } from 'vitest'
import { readInboxFacets } from './inbox'
import { listCapturedMessages } from './service'
import { insertCapturedMessage } from './testing/fixtures'

// `GET /capture/messages?schedule=` (D323): the derived schedule state, not a status.

const HOUR = 3_600_000

describeDb('capture: schedule filter', (ctx) => {
  let ws: string
  const ids: Record<string, string> = {}
  const found = async (q: Record<string, unknown>) =>
    (await listCapturedMessages(ctx.db, ws, ListMessagesQuery.parse(q))).data
      .map((m) => Object.keys(ids).find((k) => ids[k] === m.id))
      .sort()

  beforeAll(async () => {
    ws = (await createTestWorkspace(ctx.db)).id
    const add = async (key: string, f: Parameters<typeof insertCapturedMessage>[2]) => {
      ids[key] = (await insertCapturedMessage(ctx.db, ws, f)).id
    }
    const ahead = new Date(Date.now() + HOUR)
    await add('scheduled', { status: 'queued', scheduledAt: ahead })
    await add('canceled', { status: 'queued', scheduledAt: ahead, canceledAt: new Date() })
    await add('due', { status: 'delivered', scheduledAt: new Date(Date.now() - HOUR) })
    await add('immediate', { status: 'queued' })
  })

  it('filters held and canceled messages, alone or together', async () => {
    expect(await found({ schedule: 'scheduled' })).toEqual(['scheduled'])
    expect(await found({ schedule: 'canceled' })).toEqual(['canceled'])
    expect(await found({ schedule: 'scheduled,canceled' })).toEqual(['canceled', 'scheduled'])
    expect(await found({ schedule: ['canceled'], status: 'queued' })).toEqual(['canceled'])
    expect(await found({})).toEqual(['canceled', 'due', 'immediate', 'scheduled'])
  })

  it('keeps a canceled message queued for the status filter', async () => {
    expect(await found({ status: 'queued' })).toEqual(['canceled', 'immediate', 'scheduled'])
  })

  it('refuses an unknown schedule state', () => {
    expect(ListMessagesQuery.safeParse({ schedule: 'sent' }).success).toBe(false)
  })

  it('counts the schedule states in the inbox facets', async () => {
    const facets = await readInboxFacets(ctx.db, ws)
    expect(facets.bySchedule).toEqual({ scheduled: 1, canceled: 1 })
  })
})
