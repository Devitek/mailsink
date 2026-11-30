import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { migrate } from '../src/migrate'
import { describeDb } from '../src/testing'
import { insertLegacyWorkspace, migrationsUpTo } from './journal'

type Row = { id: string; disabled_at: Date | string | null; disabled_reason: string | null }

// Migration 0009 (#190, D310): an endpoint disabled before it gets its last update as the
// disable time, with no known reason; enabled ones stay without a disable time.
describeDb(
  'migration 0009: webhook endpoint state',
  (ctx) => {
    let legacy: Awaited<ReturnType<typeof migrationsUpTo>>
    let rows: Map<string, Row>

    beforeAll(async () => {
      legacy = await migrationsUpTo('0008_blocked_domains')
      await migrate(ctx.handle, { migrationsFolder: legacy.folder })
      const ws = await insertLegacyWorkspace(ctx.db)
      for (const [id, enabled] of [
        ['whe_on', true],
        ['whe_off', false],
      ] as const) {
        await ctx.db.execute(sql`insert into webhook_endpoints
          (id, workspace_id, url, payload_format, events, secret, enabled, updated_at)
          values (${id}, ${ws.id}, 'https://hooks.example.com/in', 'unified'::payload_format,
            '{email.sent}'::webhook_event[], 'whsec_x', ${enabled}, '2026-11-01T10:00:00Z')`)
      }
      await migrate(ctx.handle)
      const result = await ctx.db.execute<Row>(
        sql`select id, disabled_at, disabled_reason from webhook_endpoints`,
      )
      rows = new Map(result.rows.map((r) => [r.id, r]))
    }, 60_000)
    afterAll(() => legacy?.dispose())

    it('dates the disabled endpoints at their last update, reason unknown', () => {
      const off = rows.get('whe_off')
      expect(new Date(off?.disabled_at ?? 0).toISOString()).toBe('2026-11-01T10:00:00.000Z')
      expect(off?.disabled_reason).toBeNull()
    })

    it('leaves the enabled endpoints alone', () => {
      expect(rows.get('whe_on')?.disabled_at).toBeNull()
    })
  },
  { migrate: false },
)
