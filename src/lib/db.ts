import 'server-only'
import { Pool } from 'pg'

// The app's own data, in the `civic` schema of its Ember database, reached
// as the `civic_app` role (supabase/migrations/*_civic_events.sql). Never
// Ember's tables: Ember is reached through its API.

let pool: Pool | null = null

export function db(): Pool {
  if (pool) return pool
  const connectionString = process.env.CIVIC_DATABASE_URL
  if (!connectionString) throw new Error('CIVIC_DATABASE_URL is not set')
  pool = new Pool({ connectionString, max: 3, idleTimeoutMillis: 10_000 })
  return pool
}
