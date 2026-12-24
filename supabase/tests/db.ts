// Applica le migrazioni vere a un PostgreSQL in memoria, con le sole parti di Supabase che usa.
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

export const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const SUPABASE = `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), instance_id uuid, aud varchar, role varchar, email varchar unique,
    encrypted_password varchar, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz default now(), updated_at timestamptz, confirmation_token varchar, recovery_token varchar,
    email_change varchar, email_change_token_new varchar);
  create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users,
    identity_data jsonb not null, provider text not null, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
    unique (provider_id, provider));
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text, created_at timestamptz default now());
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  -- Supabase può concedere tutto in automatico: la migrazione deve reggere anche così.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`

let db: PGlite

export const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

export const run = (sql: string) => db.exec(sql)

/** Esegue come farebbe l'app: con il ruolo e l'identità di una persona, o senza accesso. */
export async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid ?? ''])
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    const result = await tx.query<T>(sql, params)
    return { rows: result.rows, changed: result.affectedRows ?? 0 }
  })
}

export const signUp = async (invite: string | null, username: string, name = 'Prova') =>
  (
    await rows<{ id: string }>('insert into auth.users (raw_user_meta_data) values ($1) returning id', [
      { invite, username, name },
    ])
  )[0].id

export const newInvite = async (admin: string) =>
  (await as<{ code: string }>(admin, 'select create_invite() as code')).rows[0].code

/** Database nuovo e vuoto. */
export async function empty(): Promise<void> {
  db = new PGlite()
  await db.exec(SUPABASE)
  for (const file of readdirSync(new URL('../migrations/', import.meta.url)).sort()) await db.exec(read(`migrations/${file}`))
}

/** Database nuovo con l'amministratrice già iscritta. */
export async function start(): Promise<string> {
  await empty()
  const [{ codice }] = await rows<{ codice: string }>(read('primo-invito.sql'))
  return signUp(codice, 'admin')
}
