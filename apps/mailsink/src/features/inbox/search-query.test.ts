import { ListMessagesQuery, type MessageSummary } from '@mailsink/contracts'
import { describe, expect, it } from 'vitest'
import { matchesFilters, parseSearchBox, toListQuery } from './search-query'

describe('inbox search box', () => {
  it('sends plain words to the full text search', () => {
    expect(parseSearchBox('booking confirmed')).toEqual({ q: 'booking confirmed' })
    expect(parseSearchBox(undefined)).toEqual({})
  })

  it('reads to: and from: operators, quoted or not', () => {
    expect(parseSearchBox('to:jane@acme.io from:"Acme Studio" invoice')).toEqual({
      to: 'jane@acme.io',
      from: 'Acme Studio',
      q: 'invoice',
    })
    expect(parseSearchBox('FROM:billing')).toEqual({ from: 'billing' })
  })

  it('searches recipients for a lone address or domain', () => {
    expect(parseSearchBox('@gmail.test')).toEqual({ to: '@gmail.test' })
    expect(parseSearchBox('julie.martin@')).toEqual({ to: 'julie.martin@' })
    expect(parseSearchBox('to:x a@b')).toEqual({ to: 'x', q: 'a@b' })
  })

  it('builds a valid Capture list query', () => {
    const query = toListQuery(
      { q: 'to:jane', status: 'hard_bounce', connectionId: 'con_1', tag: 'env:staging' },
      'cursor',
      100,
    )
    expect(ListMessagesQuery.parse(query)).toMatchObject({
      to: 'jane',
      status: ['hard_bounce'],
      connectionId: 'con_1',
      tag: 'env:staging',
      cursor: 'cursor',
      limit: 100,
    })
    expect(toListQuery({}, undefined, 50)).toEqual({ limit: 50 })
    expect(
      ListMessagesQuery.parse(toListQuery({ schedule: 'canceled' }, undefined, 50)),
    ).toMatchObject({ schedule: ['canceled'] })
  })
})

describe('stream messages against the filters', () => {
  const message = {
    id: 'msg_1',
    connectionId: 'con_1',
    status: 'delivered',
    tags: [{ name: 'env', value: 'staging' }],
  } as MessageSummary

  it('tells what the browser can check', () => {
    expect(matchesFilters({}, message)).toBe(true)
    expect(matchesFilters({ status: 'delivered', tag: 'env' }, message)).toBe(true)
    expect(matchesFilters({ tag: 'env:staging', connectionId: 'con_1' }, message)).toBe(true)
    expect(matchesFilters({ status: 'failed' }, message)).toBe(false)
    expect(matchesFilters({ connectionId: 'con_2' }, message)).toBe(false)
    expect(matchesFilters({ tag: 'env:prod' }, message)).toBe(false)
  })

  it('checks the schedule state (D323)', () => {
    const now = Date.parse('2026-11-25T10:00:00Z')
    const held = {
      ...message,
      status: 'queued',
      scheduledAt: '2026-11-25T11:00:00Z',
      canceledAt: null,
    } as MessageSummary
    expect(matchesFilters({ schedule: 'scheduled' }, held, now)).toBe(true)
    expect(matchesFilters({ schedule: 'canceled' }, held, now)).toBe(false)
    expect(matchesFilters({ schedule: 'scheduled' }, message, now)).toBe(false)
  })

  it('leaves the search box to the server', () => {
    expect(matchesFilters({ q: 'invoice' }, message)).toBeUndefined()
    expect(matchesFilters({ q: 'invoice', status: 'failed' }, message)).toBe(false)
  })
})
