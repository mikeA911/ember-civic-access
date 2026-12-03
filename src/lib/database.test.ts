import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

// The civic migrations on real PostgreSQL in memory, next to a stand-in for
// one of Ember's tables: civic_app reaches civic.events and nothing else.
let db: PGlite

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    return (e as Error).message
  }
  throw new Error('expected an error')
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create table public.api_keys(id int); insert into public.api_keys values (1);`)
  for (const file of readdirSync('supabase/migrations').sort()) {
    const sql = readFileSync(`supabase/migrations/${file}`, 'utf8')
    await db.exec(sql)
    await db.exec(sql) // safe to re-run
  }
  await db.exec('set role civic_app')
}, 30000)

describe('civic schema', () => {
  it('lets civic_app record and read events, once per dedupe key', async () => {
    const insert = `insert into civic.events (kind, agent, agent_version, channel, conversation, data, dedupe_key)
      values ('emergency', 'civic-chat', '1', 'telegram', 'c1', '{"location":"x"}', 'k1') on conflict (dedupe_key) do nothing`
    await db.exec(insert)
    await db.exec(insert)
    expect((await db.query('select * from civic.events')).rows).toHaveLength(1)
  })

  it("keeps civic_app out of Ember's tables and from changing history", async () => {
    expect(await errorOf(db.query('select * from public.api_keys'))).toMatch(/permission denied/)
    expect(await errorOf(db.query(`update civic.events set kind = 'handoff'`))).toMatch(/permission denied/)
    expect(await errorOf(db.query('delete from civic.events'))).toMatch(/permission denied/)
  })

  it('checks kinds and channels', async () => {
    expect(
      await errorOf(db.query(`insert into civic.events (kind, agent, agent_version, channel, dedupe_key) values ('gossip', 'a', '1', 'web', 'k2')`))
    ).toMatch(/check/)
  })
})
