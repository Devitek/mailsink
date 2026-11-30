import { randomBytes } from 'node:crypto'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import type { Executor } from '../src/client'
import { newId } from '../src/ids'
import { MIGRATIONS_FOLDER } from '../src/migrate'

interface JournalEntry {
  idx: number
  when: number
  tag: string
}

interface Journal {
  entries: JournalEntry[]
}

async function readJournal(folder = MIGRATIONS_FOLDER): Promise<Journal> {
  return JSON.parse(await readFile(join(folder, 'meta', '_journal.json'), 'utf8')) as Journal
}

/** Migrations shipped in packages/db/migrations, in journal order. */
export async function journalEntries(): Promise<JournalEntry[]> {
  return (await readJournal()).entries
}

/**
 * Copies the migrations folder into a temp dir, truncated after `tag`, so a test can build
 * a database as an older release left it, then upgrade it with the real folder.
 */
export async function migrationsUpTo(
  tag: string,
): Promise<{ folder: string; dispose(): Promise<void> }> {
  const folder = await mkdtemp(join(tmpdir(), 'mailsink-migrations-'))
  await cp(MIGRATIONS_FOLDER, folder, { recursive: true })
  const journal = await readJournal(folder)
  const end = journal.entries.findIndex((e) => e.tag === tag)
  if (end < 0) throw new Error(`unknown migration ${tag}`)
  journal.entries = journal.entries.slice(0, end + 1)
  await writeFile(join(folder, 'meta', '_journal.json'), JSON.stringify(journal))
  return { folder, dispose: () => rm(folder, { recursive: true, force: true }) }
}

/**
 * A workspace row written with the columns every release had, for databases built with
 * `migrationsUpTo` (the schema fixtures insert every current column, D310). Optional
 * `timezone` and `simulation` exist since 0000.
 */
export async function insertLegacyWorkspace(
  db: Executor,
  extra: { timezone?: string; simulation?: unknown } = {},
): Promise<{ id: string }> {
  const id = newId('ws')
  const slug = `legacy-${randomBytes(6).toString('hex')}`
  await db.execute(sql`insert into workspaces (id, slug, name, created_via) values
    (${id}, ${slug}, 'Legacy workspace', 'admin_api')`)
  if (extra.timezone !== undefined) {
    await db.execute(sql`update workspaces set timezone = ${extra.timezone} where id = ${id}`)
  }
  if (extra.simulation !== undefined) {
    const json = JSON.stringify(extra.simulation)
    await db.execute(sql`update workspaces set simulation = ${json}::jsonb where id = ${id}`)
  }
  return { id }
}
