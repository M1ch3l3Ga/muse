// Copia di sicurezza di MUSE e ripristino in un progetto Supabase nuovo. Istruzioni nel README.
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>
export interface Copy {
  tables: Record<string, Row[]>
  accounts: { id: string; email: string; created_at: string }[]
  files: { bucket: string; path: string }[]
}

/** Ogni tabella viene dopo quelle a cui fa riferimento. Profili e notifiche hanno un passaggio a parte. */
const ORDER = [
  'friendships', 'groups', 'group_members', 'group_invites', 'contents', 'content_recipients', 'song_shares', 'recommendations',
  'comments', 'reviews', 'photos', 'hearts', 'muted_topics', 'playlists', 'playlist_tracks', 'playlist_copies', 'soundtrack_months',
  'month_tracks', 'capsules', 'capsule_contents', 'capsule_tracks', 'song_chains', 'chain_links',
]
const DATA = 'dati.json'
const AT_ONCE = 5

/** I percorsi arrivano dal server: non devono poter uscire dalla cartella della copia. */
function inside(folder: string, bucket: string, path: string): string {
  const root = resolve(folder, 'file')
  const full = resolve(root, bucket, path)
  if (!full.startsWith(root + sep)) throw new Error(`Percorso non valido: ${bucket}/${path}`)
  return full
}

async function each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += AT_ONCE) await Promise.all(items.slice(i, i + AT_ONCE).map(work))
}

export async function save(client: SupabaseClient, folder: string): Promise<Copy> {
  const { data, error } = await client.rpc('export_data')
  if (error) throw new Error(`Dati non letti: ${error.message}`)
  const copy = data as Copy
  await mkdir(folder, { recursive: true })
  await each(copy.files, async ({ bucket, path }) => {
    const file = await client.storage.from(bucket).download(path)
    if (file.error) throw new Error(`Foto non scaricata: ${bucket}/${path}`)
    const target = inside(folder, bucket, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, new Uint8Array(await file.data.arrayBuffer()))
  })
  // Per ultimo: se c'è questo file, la copia è completa.
  await writeFile(join(folder, DATA), JSON.stringify(copy))
  return copy
}

export const open = async (folder: string) => JSON.parse(await readFile(join(folder, DATA), 'utf8')) as Copy

export async function upload(client: SupabaseClient, folder: string, copy: Copy): Promise<void> {
  await each(copy.files, async ({ bucket, path }) => {
    const { error } = await client.storage
      .from(bucket)
      .upload(path, await readFile(inside(folder, bucket, path)), { contentType: 'image/jpeg', upsert: true })
    if (error) throw new Error(`Foto non caricata: ${bucket}/${path} (${error.message})`)
  })
}

/** SQL da eseguire in un progetto nuovo, dopo le migrazioni. Si ferma se MUSE contiene già qualcuno. */
export function restoreSql(copy: Copy): string {
  const unknown = Object.keys(copy.tables).filter((name) => ![...ORDER, 'profiles', 'notifications'].includes(name))
  if (unknown.length) throw new Error(`Tabelle da aggiungere al ripristino: ${unknown.join(', ')}`)
  const tag = `$copia_${randomBytes(8).toString('hex')}$`
  return `do $ripristino$
declare
  copy jsonb := ${tag}${JSON.stringify({ tables: copy.tables, accounts: copy.accounts })}${tag}::jsonb;
  account jsonb;
  person public.profiles;
  code text;
begin
  if exists (select 1 from public.profiles) then
    raise exception 'MUSE contiene già delle persone: il ripristino serve a un progetto nuovo.';
  end if;
  for account in select * from jsonb_array_elements(copy -> 'accounts') loop
    select * into person from jsonb_populate_recordset(null::public.profiles, copy -> 'tables' -> 'profiles') p
    where p.id = (account ->> 'id')::uuid;
    -- Ogni account passa da un invito, come sempre. Senza password: ognuno la sceglie da "Password dimenticata".
    code := gen_random_uuid()::text;
    insert into public.app_invites (code_hash) values (public.hash_code(code));
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', person.id, 'authenticated', 'authenticated', account ->> 'email', '', now(),
      '{"provider": "email", "providers": ["email"]}', jsonb_build_object('invite', code, 'username', person.username, 'name', person.name),
      (account ->> 'created_at')::timestamptz, now(), '', '', '', '');
    insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (gen_random_uuid(), person.id::text, person.id,
      jsonb_build_object('sub', person.id, 'email', account ->> 'email', 'email_verified', true), 'email', now(), now());
    update public.profiles set bio = person.bio, avatar_path = person.avatar_path, is_admin = person.is_admin, created_at = person.created_at
    where id = person.id;
  end loop;
  delete from public.app_invites;
${ORDER.map((name) => `  insert into public.${name} select * from jsonb_populate_recordset(null::public.${name}, copy -> 'tables' -> '${name}');`).join('\n')}
  -- Le righe appena inserite hanno creato avvisi: restano solo quelli della copia, già considerati consegnati.
  delete from public.notifications;
  insert into public.notifications select * from jsonb_populate_recordset(null::public.notifications, copy -> 'tables' -> 'notifications');
  update public.notifications set pushed_at = now() where pushed_at is null;
end
$ripristino$;
`
}
