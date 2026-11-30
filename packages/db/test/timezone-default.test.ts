import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { migrate } from '../src/migrate'
import { workspaces } from '../src/schema'
import { createTestWorkspace, describeDb } from '../src/testing'
import { insertLegacyWorkspace, migrationsUpTo } from './journal'

describeDb(
  'workspaces.timezone (D290)',
  (ctx) => {
    let legacy: Awaited<ReturnType<typeof migrationsUpTo>>
    const ids = { untouched: '', custom: '' }

    beforeAll(async () => {
      // Database as 0004 left it: the column default was UTC.
      legacy = await migrationsUpTo('0004_invalid_status_and_url_credentials')
      await migrate(ctx.handle, { migrationsFolder: legacy.folder })
      ids.untouched = (await insertLegacyWorkspace(ctx.db)).id
      ids.custom = (await insertLegacyWorkspace(ctx.db, { timezone: 'America/New_York' })).id
      await migrate(ctx.handle)
    }, 60_000)
    afterAll(() => legacy?.dispose())

    const timezoneOf = async (id: string) => {
      const [row] = await ctx.db.select().from(workspaces).where(eq(workspaces.id, id))
      return row?.timezone
    }

    it('moves the rows holding the old UTC default to Europe/Paris', async () => {
      expect(await timezoneOf(ids.untouched)).toBe('Europe/Paris')
    })

    it('keeps any other zone', async () => {
      expect(await timezoneOf(ids.custom)).toBe('America/New_York')
    })

    it('defaults a new workspace to Europe/Paris', async () => {
      expect((await createTestWorkspace(ctx.db)).timezone).toBe('Europe/Paris')
    })
  },
  { migrate: false },
)
