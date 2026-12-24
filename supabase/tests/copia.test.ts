import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, test } from 'vitest'
import { open, restoreSql, save, upload, type Copy } from '../../scripts/copia.ts'
import { as, empty, newInvite, rows, run, signUp, start } from './db'

const T = (n: number) => String(n).padStart(22, 'a')
const call = async (uid: string, name: string, args: Record<string, unknown>) =>
  (await as<{ x: string }>(uid, `select ${name}(${Object.keys(args).map((key, i) => `${key} := $${i + 1}`)}) as x`, Object.values(args))).rows[0].x
const exported = async () => (await rows<{ x: Copy }>('select export_data() as x'))[0].x
const sorted = (copy: Copy) => ({
  accounts: copy.accounts.map((a) => a.email).sort(),
  tables: Object.fromEntries(
    Object.entries(copy.tables).map(([name, list]) => [name, list.map(({ pushed_at: _, ...row }) => JSON.stringify(row)).sort()]),
  ),
})

test('una copia si ripristina uguale in un progetto nuovo, e solo lì', async () => {
  const ada = await start()
  const bruna = await signUp(await newInvite(ada), 'bruna', "L'amica $1 $$")
  await run("update auth.users set email = id || '@prova.test'")
  await call(ada, 'request_friend', { person: bruna })
  await call(bruna, 'accept_friend', { person: ada })
  const gid = await call(ada, 'create_group', { name: 'Treno', description: '' })
  await call(ada, 'invite_to_group', { gid, person: bruna })
  await call(bruna, 'answer_group_invite', { gid, accept: true })
  const extra = await call(ada, 'create_group', { name: 'Altro', description: '' })
  await call(ada, 'invite_to_group', { gid: extra, person: bruna })
  const direct = { visibility: 'direct', recipients: [bruna] }
  const song = await call(ada, 'share_song', { track: T(1), message: 'Riga\n"due" \\ $copia$', visibility: 'group', in_group: gid })
  await as(bruna, 'insert into comments (content_id, body) values ($1, $2)', [song, 'Sì 💌'])
  const advice = await call(ada, 'recommend_song', { track: T(1), message: '', tags: ['Felice'], recipients: [bruna] })
  await call(bruna, 'review_song', { cid: advice, stars: 5, body: '' })
  const heart = await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  await call(bruna, 'send_heart', { track: T(2), recipients: [ada], reply_to: heart })
  await as(bruna, "insert into muted_topics (topic) values ('groups')")
  const list = await call(ada, 'create_playlist', { title: 'P', description: '', collaborative: true, photos: [`${ada}/p.jpg`], ...direct })
  await call(ada, 'add_to_playlist', { cid: list, track: T(1) })
  await call(bruna, 'add_to_playlist', { cid: list, track: T(2) })
  await call(bruna, 'save_copy', { cid: list, spotify_id: T(9), is_public: true, tracks: [T(1)] })
  await call(ada, 'save_month', { year: 2026, month: 1, title: 'M', description: '', tracks: [T(1)], photos: [], visibility: 'private' })
  const capsule = { title: 'C', description: '', occasion: '', letter: 'Lettera', tracks: [T(3)], photos: [], ...direct }
  await call(ada, 'create_capsule', { ...capsule, open_on: '2099-01-01' })
  await call(ada, 'create_chain', { title: 'S', theme: '', track: T(1), visibility: 'group', in_group: gid })
  await as(ada, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${ada}/p.jpg`])

  const before = await exported()
  // Ogni tabella ha almeno una riga: una tabella nuova dimenticata qui o nel ripristino fa fallire la prova.
  expect(Object.entries(before.tables).filter(([, list]) => list.length === 0)).toEqual([])
  expect(before.files).toEqual([{ bucket: 'photos', path: `${ada}/p.jpg` }])
  expect(JSON.stringify(before)).not.toMatch(/encrypted_password|code_hash|p256dh/)
  await expect(run(restoreSql(before))).rejects.toThrow('contiene già delle persone')

  await empty()
  await run(restoreSql(before))
  expect(sorted(await exported())).toEqual(sorted(before))
  expect(await rows('select count(*)::int n from app_invites')).toEqual([{ n: 0 }])
  expect(await rows('select count(*)::int n from notifications where pushed_at is null')).toEqual([{ n: 0 }])
  // Le regole valgono come prima: la capsula resta chiusa e l'amministratrice può invitare.
  expect((await as(bruna, 'select * from capsule_contents')).rows).toEqual([])
  expect((await as(bruna, 'select * from capsules')).rows).toHaveLength(1)
  await newInvite(ada)
  expect(() => restoreSql({ ...before, tables: { ...before.tables, nuova: [] } })).toThrow('nuova')
}, 60_000)

test('la copia la legge solo la chiave segreta', async () => {
  const ada = await start()
  await expect(as(ada, 'select export_data()')).rejects.toThrow('permission denied')
  await expect(as(null, 'select export_data()')).rejects.toThrow('permission denied')
  await expect(as(null, 'select * from unused_files()')).rejects.toThrow('permission denied')
}, 60_000)

test('si puliscono solo le proprie foto senza uso, mai quelle di una capsula chiusa', async () => {
  const ada = await start()
  const bruna = await signUp(await newInvite(ada), 'bruna')
  const file = (bucket: string, name: string, age = '2 days') =>
    rows('insert into storage.objects (bucket_id, name, created_at) values ($1, $2, now() - $3::interval)', [bucket, name, age])
  for (const name of ['usata', 'chiusa', 'vecchia']) await file('photos', `${ada}/${name}.jpg`)
  await file('photos', `${ada}/recente.jpg`, '1 hour')
  await file('photos', `${bruna}/altrui.jpg`)
  await file('avatars', `${ada}/attuale.jpg`)
  await file('avatars', `${ada}/precedente.jpg`)
  await rows('update profiles set avatar_path = $1 where id = $2', [`${ada}/attuale.jpg`, ada])
  await call(ada, 'create_playlist', { title: 'P', description: '', collaborative: false, photos: [`${ada}/usata.jpg`], visibility: 'private' })
  const capsule = { title: 'C', description: '', occasion: '', letter: '', tracks: [T(3)], photos: [`${ada}/chiusa.jpg`], visibility: 'private' }
  await call(ada, 'create_capsule', { ...capsule, open_on: '2099-01-01' })
  expect((await as(ada, 'select * from unused_files() order by path')).rows).toEqual([
    { bucket: 'avatars', path: `${ada}/precedente.jpg` },
    { bucket: 'photos', path: `${ada}/vecchia.jpg` },
  ])
}, 60_000)

test('la copia salva e ricarica anche i file, senza uscire dalla sua cartella', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'muse-'))
  const sent: Record<string, string> = {}
  const client = (files: Copy['files']) =>
    ({
      rpc: async () => ({ data: { tables: {}, accounts: [], files } }),
      storage: {
        from: (bucket: string) => ({
          download: async (path: string) => (path === 'x/manca.jpg' ? { error: {} } : { data: new Blob([path]) }),
          upload: async (path: string, body: Uint8Array) => {
            sent[`${bucket}/${path}`] = new TextDecoder().decode(body)
            return { error: null }
          },
        }),
      },
    }) as unknown as SupabaseClient
  try {
    const files = [{ bucket: 'photos', path: 'x/1.jpg' }, { bucket: 'avatars', path: 'x/2.jpg' }]
    await save(client(files), folder)
    await upload(client(files), folder, await open(folder))
    expect(sent).toEqual({ 'photos/x/1.jpg': 'x/1.jpg', 'avatars/x/2.jpg': 'x/2.jpg' })
    const other = join(folder, 'incompleta')
    await expect(save(client([{ bucket: 'photos', path: 'x/manca.jpg' }]), other)).rejects.toThrow('Foto non scaricata')
    expect(await readdir(other)).not.toContain('dati.json')
    await expect(save(client([{ bucket: 'photos', path: '../../../fuori.jpg' }]), folder)).rejects.toThrow('Percorso non valido')
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
