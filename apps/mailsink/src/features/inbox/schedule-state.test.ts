import { describe, expect, it } from 'vitest'
import { badgeStatusOf, scheduleOf } from './schedule-state'

const NOW = Date.parse('2026-11-25T10:00:00Z')
const row = (patch: Partial<Parameters<typeof scheduleOf>[0]> = {}) => ({
  status: 'queued' as const,
  scheduledAt: null,
  canceledAt: null,
  ...patch,
})

describe('scheduleOf', () => {
  it('holds a queued message until its due time', () => {
    expect(scheduleOf(row({ scheduledAt: '2026-11-25T11:00:00Z' }), NOW)).toBe('scheduled')
    expect(scheduleOf(row({ scheduledAt: '2026-11-25T09:00:00Z' }), NOW)).toBeNull()
    expect(scheduleOf(row(), NOW)).toBeNull()
  })

  it('keeps a canceled message canceled', () => {
    const canceled = row({
      scheduledAt: '2026-11-25T11:00:00Z',
      canceledAt: '2026-11-25T09:30:00Z',
    })
    expect(scheduleOf(canceled, NOW)).toBe('canceled')
    expect(badgeStatusOf(canceled, NOW)).toBe('canceled')
  })

  it('shows the status once sent', () => {
    expect(
      badgeStatusOf(row({ status: 'delivered', scheduledAt: '2026-11-25T11:00:00Z' }), NOW),
    ).toBe('delivered')
  })
})
