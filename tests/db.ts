import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const migrationDir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))

/**
 * Supabase provides the `auth` and `storage` schemas plus the `anon` and
 * `authenticated` roles. PGlite has none of those, so the migration test
 * creates the smallest stubs the SQL actually touches.
 */
const SUPABASE_STUBS = `
  create schema if not exists auth;
  create schema if not exists storage;

  do $$ begin create role anon; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

  create table if not exists auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  create table if not exists storage.buckets (
    id text primary key,
    name text,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
  );

  create table if not exists storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text
  );

  create or replace function storage.foldername(p_name text)
  returns text[]
  language sql
  immutable
  as $$ select string_to_array(p_name, '/'); $$;
`

export async function createTestDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(SUPABASE_STUBS)

  for (const file of ['0001_init.sql', '0002_typed_mcq.sql', '0003_pdf_mcq.sql']) {
    await db.exec(await readFile(`${migrationDir}${file}`, 'utf8'))
  }

  return db
}

export async function actAs(db: PGlite, userId: string): Promise<void> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId])
}
