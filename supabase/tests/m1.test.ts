// Prova la migrazione vera su un PostgreSQL in memoria, con le sole parti di Supabase che usa.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const SUPABASE = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  -- Supabase può concedere tutto in automatico: la migrazione deve reggere anche così.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`

let db: PGlite
let admin: string
let guest: string

const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

/** Esegue come farebbe l'app: con il ruolo e l'identità di una persona, o senza accesso. */
async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [uid ?? ''])
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    const result = await tx.query<T>(sql, params)
    return { rows: result.rows, changed: result.affectedRows ?? 0 }
  })
}

const signUp = async (invite: string | null, username: string, name = 'Prova') =>
  (
    await rows<{ id: string }>('insert into auth.users (raw_user_meta_data) values ($1) returning id', [
      { invite, username, name },
    ])
  )[0].id

const newInvite = async () => (await as<{ code: string }>(admin, 'select create_invite() as code')).rows[0].code

beforeEach(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  await db.exec(read('migrations/0001_account_inviti_profili.sql'))
  const [{ codice }] = await rows<{ codice: string }>(read('primo-invito.sql'))
  admin = await signUp(codice, 'admin')
  guest = await signUp(await newInvite(), 'ospite')
})

test('il primo invito crea l’amministratrice, gli altri no, e non si può rifare', async () => {
  expect(await rows('select username, is_admin from profiles order by username')).toEqual([
    { username: 'admin', is_admin: true },
    { username: 'ospite', is_admin: false },
  ])
  expect(await rows(read('primo-invito.sql'))).toEqual([])
})

test('senza un invito valido l’account non nasce', async () => {
  const used = await newInvite()
  await signUp(used, 'terza')
  const expired = await newInvite()
  await rows("update app_invites set expires_at = now() - interval '1 second' where used_at is null")
  for (const code of [null, '', 'inventato', used, expired]) {
    await expect(signUp(code, 'intrusa')).rejects.toThrow('invalid_invite')
  }
  expect(await rows("select 1 from auth.users where raw_user_meta_data ->> 'username' = 'intrusa'")).toEqual([])
})

test('se l’iscrizione fallisce l’invito resta utilizzabile', async () => {
  const code = await newInvite()
  await expect(signUp(code, 'ospite')).rejects.toThrow()
  await expect(signUp(code, 'Non Valido')).rejects.toThrow()
  await expect(signUp(code, 'terza', '   ')).rejects.toThrow()
  await signUp(code, 'terza')
})

test('la pagina di invito rivela gli username solo a chi ha un codice valido', async () => {
  const code = await newInvite()
  const check = async (c: string, u: string | null) =>
    (await as<{ r: string }>(null, 'select check_invite($1, $2) as r', [c, u])).rows[0].r
  expect(await check(code, null)).toBe('ok')
  expect(await check(code, 'libero')).toBe('ok')
  expect(await check(code, 'ospite')).toBe('username_taken')
  expect(await check('inventato', 'ospite')).toBe('invalid')
})

test('solo l’amministratrice crea, vede e annulla gli inviti', async () => {
  await newInvite()
  await expect(as(guest, 'select create_invite()')).rejects.toThrow('not_admin')
  await expect(as(null, 'select create_invite()')).rejects.toThrow('permission denied')
  expect((await as(guest, 'select id from app_invites')).rows).toEqual([])
  expect((await as(guest, 'delete from app_invites')).changed).toBe(0)
  expect((await as(admin, 'select id from app_invites')).rows).toHaveLength(3)
  // L'impronta non è leggibile nemmeno da lei; gli inviti usati restano.
  await expect(as(admin, 'select code_hash from app_invites')).rejects.toThrow('permission denied')
  expect((await as(admin, 'delete from app_invites')).changed).toBe(1)
})

test('persone e inviti aperti insieme non superano 6', async () => {
  for (let i = 0; i < 4; i++) await newInvite()
  await expect(newInvite()).rejects.toThrow('members_limit')
  await rows("update app_invites set expires_at = now() where used_at is null")
  await newInvite()
})

test('ognuno vede e modifica solo il proprio profilo', async () => {
  const names = async (uid: string) =>
    (await as<{ username: string }>(uid, 'select username from profiles order by 1')).rows.map((r) => r.username)
  expect(await names(guest)).toEqual(['ospite'])
  expect(await names(admin)).toEqual(['admin', 'ospite'])
  await expect(as(null, 'select * from profiles')).rejects.toThrow('permission denied')

  expect((await as(guest, "update profiles set name = 'Nuovo', bio = 'Ciao'")).changed).toBe(1)
  expect((await as(admin, "update profiles set name = 'X' where id = $1", [guest])).changed).toBe(0)
  await expect(as(guest, 'update profiles set is_admin = true')).rejects.toThrow('permission denied')
  await expect(as(guest, 'delete from profiles')).rejects.toThrow('permission denied')
  await expect(as(guest, 'update profiles set avatar_path = $1', [`${admin}/a.jpg`])).rejects.toThrow('check')
})

test('le foto stanno nella cartella di chi le carica', async () => {
  const add = 'insert into storage.objects (bucket_id, name) values ($1, $2)'
  await as(guest, add, ['avatars', `${guest}/a.jpg`])
  await as(admin, add, ['avatars', `${admin}/a.jpg`])
  await expect(as(guest, add, ['avatars', `${admin}/b.jpg`])).rejects.toThrow('row-level security')
  await expect(as(guest, add, ['avatars', 'b.jpg'])).rejects.toThrow('row-level security')
  await expect(as(null, add, ['avatars', `${guest}/b.jpg`])).rejects.toThrow('row-level security')
  expect((await as(guest, 'select name from storage.objects')).rows).toEqual([{ name: `${guest}/a.jpg` }])
  expect((await as(null, 'select name from storage.objects')).rows).toEqual([])
  expect((await as(guest, 'delete from storage.objects')).changed).toBe(1)
})
