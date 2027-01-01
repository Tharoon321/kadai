// A throwaway Postgres in memory, loaded with the real SQL files.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { postgis } from '@electric-sql/pglite-postgis'

// The part of Supabase the SQL files rely on.
const SUPABASE_STANDIN = `
  create schema extensions;
  create schema auth;
  create table auth.users (
    id uuid primary key, instance_id uuid, aud text, role text, email text,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);`

export const readSql = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

export async function createDatabase() {
  const db = new PGlite({ extensions: { postgis, pg_trgm } })
  await db.exec(SUPABASE_STANDIN)
  for (const file of ['schema.sql', 'functions.sql', 'seed.sql', 'online.sql', 'online_seed.sql']) await db.exec(readSql(file))
  await db.exec('set search_path = public, extensions')

  const rows = async (sql, params) => (await db.query(sql, params)).rows
  // First column of the first row.
  const value = async (sql, params) => Object.values((await rows(sql, params))[0])[0]
  return { db, rows, value }
}
