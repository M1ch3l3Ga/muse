import { beforeEach, expect, test } from 'vitest'
import { as, newInvite, read, rows, run, signUp, start } from './db'

// Ada e Bruna sono amiche; Carla è un'estranea.
let ada: string
let bruna: string
let carla: string
const T = (n: number) => String(n).padStart(22, 'a')

const call = async <R = string>(uid: string, name: string, args: Record<string, unknown>) => {
  const keys = Object.keys(args)
  const sql = `select ${name}(${keys.map((k, i) => `${k} := $${i + 1}`)}) as x`
  return (await as<{ x: R }>(uid, sql, Object.values(args))).rows[0].x
}
const count = async (uid: string, table: string) => (await as(uid, `select * from ${table}`)).rows.length
const befriend = async (one: string, other: string) => {
  await call(one, 'request_friend', { person: other })
  await call(other, 'accept_friend', { person: one })
}
const groupWith = async (owner: string, ...people: string[]) => {
  const gid = await call(owner, 'create_group', { name: 'Treno', description: '' })
  for (const person of people) {
    await call(owner, 'invite_to_group', { gid, person })
    await call(person, 'answer_group_invite', { gid, accept: true })
  }
  return gid
}
const notes = async (uid: string, kind: string) =>
  (await as(uid, 'select 1 from notifications where kind = $1', [kind])).rows.length
const photo = async (uid: string, name = 'a') => {
  const path = `${uid}/${name}.jpg`
  await as(uid, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [path])
  return path
}
const sees = async (uid: string, path: string) => (await as(uid, 'select 1 from storage.objects where name = $1', [path])).rows.length

beforeEach(async () => {
  ada = await start()
  bruna = await signUp(await newInvite(ada), 'bruna')
  carla = await signUp(await newInvite(ada), 'carla')
  await befriend(ada, bruna)
})

// 💌 e notifiche ------------------------------------------------------------

test('💌 arriva solo a chi è scelto, serve una canzone, e si risponde solo a ciò che si è ricevuto', async () => {
  const id = await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  expect([await count(bruna, 'hearts'), await count(ada, 'hearts'), await count(carla, 'hearts')]).toEqual([1, 1, 0])
  expect(await notes(bruna, 'heart')).toBe(1)
  await expect(call(ada, 'send_heart', { track: '', recipients: [bruna] })).rejects.toThrow('check')
  await expect(call(ada, 'send_heart', { track: null, recipients: [bruna] })).rejects.toThrow('null value')
  await expect(call(ada, 'send_heart', { track: T(1), recipients: [carla] })).rejects.toThrow('not_allowed')
  await call(bruna, 'send_heart', { track: T(2), recipients: [ada], reply_to: id })
  await expect(call(ada, 'send_heart', { track: T(2), recipients: [bruna], reply_to: id })).rejects.toThrow('not_allowed')
})

const PUSH = { endpoint: 'https://web.push.apple.com/x', p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) }
const claim = () => rows<{ kind: string; actor_name: string; track_id: string; title: string }>('select * from claim_push()')

test('ogni notifica parte una volta sola, verso chi usa il telefono e solo se non l’ha spenta', async () => {
  await call(bruna, 'save_push', PUSH)
  await rows('update notifications set pushed_at = now()')
  await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  expect(await claim()).toMatchObject([{ kind: 'heart', actor_name: 'Prova', track_id: T(1) }])
  expect(await claim()).toEqual([])

  await as(bruna, "insert into muted_topics (topic) values ('hearts')")
  await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  expect(await claim()).toEqual([])
  expect(await notes(bruna, 'heart')).toBe(2)
  await as(bruna, 'delete from muted_topics')

  // Lo stesso telefono passa a un'altra persona.
  await call(carla, 'save_push', PUSH)
  await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  expect(await claim()).toEqual([])
  await call(bruna, 'remove_push', { endpoint: PUSH.endpoint })
  expect(await rows('select 1 from push_subscriptions')).toHaveLength(1)
})

test('iscrizioni: solo servizi dei browser, e nessuno legge quelle altrui', async () => {
  for (const endpoint of ['https://10.0.0.1/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com.finto.it/x', 'https://finto.it/https://web.push.apple.com/']) {
    await expect(call(ada, 'save_push', { ...PUSH, endpoint })).rejects.toThrow('check')
  }
  await expect(as(ada, 'select * from push_subscriptions')).rejects.toThrow('permission denied')
  await expect(as(ada, 'select * from claim_push()')).rejects.toThrow('permission denied')
  await as(ada, "insert into muted_topics (topic) values ('groups')")
  expect(await count(bruna, 'muted_topics')).toBe(0)
  await expect(as(ada, "insert into muted_topics (user_id, topic) values ($1, 'groups')", [bruna])).rejects.toThrow('permission denied')
})

test('il file di attivazione sveglia la funzione a ogni notifica', async () => {
  await run(`create schema net; create schema cron; create table net.calls (url text);
    create function net.http_post(url text, headers jsonb, body jsonb) returns void language sql as $$ insert into net.calls values (url) $$;
    create function cron.schedule(a text, b text, c text) returns void language sql as $$ select $$;`)
  await run(read('attiva-notifiche.sql').replace(/create extension.*/g, ''))
  await call(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  expect(await rows('select url from net.calls')).toEqual([{ url: 'INDIRIZZO/functions/v1/push' }])
})

// Playlist -------------------------------------------------------------------

const playlist = (uid: string, more: Record<string, unknown> = {}) =>
  call(uid, 'create_playlist', { title: 'Binari', description: '', collaborative: true, photos: [], visibility: 'friends', ...more })
const order = async (cid: string) =>
  (await rows<{ t: string }>('select track_id as t from playlist_tracks where content_id = $1 order by position', [cid])).map((r) => +r.t.replace(/^a+/, ''))
const item = async (cid: string, n: number) =>
  (await rows<{ id: string }>('select id from playlist_tracks where content_id = $1 and track_id = $2', [cid, T(n)]))[0].id

test('playlist collaborativa: chi la vede aggiunge e sposta, ma toglie solo i propri brani', async () => {
  const cid = await playlist(ada)
  for (const n of [1, 2]) await call(ada, 'add_to_playlist', { cid, track: T(n) })
  await call(bruna, 'add_to_playlist', { cid, track: T(3) })
  await call(bruna, 'add_to_playlist', { cid, track: T(4) })
  expect(await notes(ada, 'playlist_track')).toBe(1)
  await expect(call(bruna, 'add_to_playlist', { cid, track: T(3) })).rejects.toThrow('duplicate')
  await expect(call(carla, 'add_to_playlist', { cid, track: T(5) })).rejects.toThrow('not_allowed')

  await call(bruna, 'move_in_playlist', { item: await item(cid, 3), up: true })
  await call(ada, 'move_in_playlist', { item: await item(cid, 1), up: true })
  expect(await order(cid)).toEqual([1, 3, 2, 4])
  await expect(call(bruna, 'remove_from_playlist', { item: await item(cid, 1) })).rejects.toThrow('not_allowed')
  await call(bruna, 'remove_from_playlist', { item: await item(cid, 3) })
  await call(ada, 'remove_from_playlist', { item: await item(cid, 4) })
  await call(ada, 'move_in_playlist', { item: await item(cid, 1), up: false })
  expect(await order(cid)).toEqual([2, 1])
})

test('playlist non collaborativa o privata: la modifica solo chi l’ha creata', async () => {
  const cid = await playlist(ada, { collaborative: false })
  await expect(call(bruna, 'add_to_playlist', { cid, track: T(1) })).rejects.toThrow('not_allowed')
  await expect(call(bruna, 'update_playlist', { cid, title: 'X', description: '', collaborative: true, photos: [], visibility: 'friends' })).rejects.toThrow('not_allowed')
  await expect(call(bruna, 'delete_content', { cid })).rejects.toThrow('not_allowed')
  expect(await count(bruna, 'playlists')).toBe(1)
  await call(ada, 'update_playlist', { cid, title: 'Mia', description: '', collaborative: true, photos: [], visibility: 'private' })
  expect(await rows('select title, collaborative from playlists')).toEqual([{ title: 'Mia', collaborative: false }])
  expect([await count(bruna, 'playlists'), await count(bruna, 'playlist_tracks')]).toEqual([0, 0])
})

test('al massimo 100 brani', async () => {
  const cid = await playlist(ada)
  await rows('insert into playlist_tracks (content_id, track_id, position, added_by) select $1, lpad(n::text, 22, \'a\'), n, $2 from generate_series(1, 100) n', [cid, ada])
  await expect(call(ada, 'add_to_playlist', { cid, track: T(101) })).rejects.toThrow('playlist_full')
})

test('copie su Spotify: ognuno la propria, gli altri vedono solo quelle con il link', async () => {
  const cid = await playlist(ada)
  const copy = (uid: string, is_public: boolean) => call(uid, 'save_copy', { cid, spotify_id: T(9), is_public, tracks: [T(1)] })
  await copy(ada, false)
  expect(await count(bruna, 'playlist_copies')).toBe(0)
  await copy(ada, true)
  expect([await count(bruna, 'playlist_copies'), await count(carla, 'playlist_copies')]).toEqual([1, 0])
  await expect(copy(carla, true)).rejects.toThrow('not_allowed')
  expect((await as(bruna, 'delete from playlist_copies')).changed).toBe(0)
})

test('uscendo dal gruppo si perde la playlist degli altri e si conserva solo ciò che si è aggiunto alla propria', async () => {
  const gid = await groupWith(ada, bruna)
  const theirs = await playlist(ada, { visibility: 'group', in_group: gid })
  const own = await playlist(bruna, { visibility: 'group', in_group: gid })
  await call(ada, 'add_to_playlist', { cid: own, track: T(1) })
  await call(bruna, 'add_to_playlist', { cid: own, track: T(2) })
  await call(bruna, 'remove_member', { gid, person: bruna })
  expect([await count(bruna, 'playlists'), await count(bruna, 'playlist_tracks')]).toEqual([1, 1])
  await expect(call(bruna, 'add_to_playlist', { cid: theirs, track: T(3) })).rejects.toThrow('not_allowed')
  const before = await notes(bruna, 'playlist_track')
  await call(ada, 'add_to_playlist', { cid: own, track: T(5) })
  expect(await notes(bruna, 'playlist_track')).toBe(before)
})

// The Soundtrack --------------------------------------------------------------

const month = (uid: string, more: Record<string, unknown> = {}) =>
  call(uid, 'save_month', { year: 2025, month: 7, title: 'Mare', description: '', tracks: [T(1)], photos: [], visibility: 'private', ...more })

test('un mese ha da una a tre canzoni, una volta sola, e mai nel futuro', async () => {
  const cid = await month(ada)
  expect(await month(ada, { title: 'Mare mosso', tracks: [T(3), T(2), T(1)] })).toBe(cid)
  expect(await rows('select track_id from month_tracks order by position')).toEqual([3, 2, 1].map((n) => ({ track_id: T(n) })))
  await expect(month(ada, { tracks: [1, 2, 3, 4].map(T) })).rejects.toThrow('check')
  await expect(month(ada, { tracks: [] })).rejects.toThrow('not_allowed')
  await expect(month(ada, { tracks: [T(1), T(1)] })).rejects.toThrow('duplicate')
  await expect(month(ada, { year: 2999 })).rejects.toThrow('not_allowed')
  expect(await rows('select count(*)::int as n from month_tracks')).toEqual([{ n: 3 }])
})

test('un mese privato resta privato; condiviso compare come nuovo, e la foto segue la stessa regola', async () => {
  const path = await photo(ada)
  expect([await sees(ada, path), await sees(bruna, path)]).toEqual([1, 0])
  const cid = await month(ada, { photos: [path] })
  await rows("update contents set created_at = '2025-01-01'")
  expect([await count(bruna, 'soundtrack_months'), await count(bruna, 'month_tracks'), await sees(bruna, path)]).toEqual([0, 0, 0])
  await month(ada, { photos: [path], visibility: 'friends' })
  expect([await count(bruna, 'soundtrack_months'), await count(bruna, 'month_tracks'), await sees(bruna, path), await sees(carla, path)]).toEqual([1, 1, 1, 0])
  expect(await rows("select 1 from contents where created_at > now() - interval '1 minute'")).toHaveLength(1)
  // Nessuno può mostrare una foto altrui come propria.
  await expect(month(bruna, { photos: [path] })).rejects.toThrow('not_allowed')
  await expect(as(bruna, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${ada}/z.jpg`])).rejects.toThrow('row-level security')
  expect(await call<string[]>(ada, 'delete_content', { cid })).toEqual([path])
  expect([await sees(ada, path), await sees(bruna, path)]).toEqual([1, 0])
})

// Sound Capsules ----------------------------------------------------------------

const capsule = (uid: string, more: Record<string, unknown> = {}) =>
  call(uid, 'create_capsule', {
    title: 'Porto', description: 'Tenda', occasion: 'Agosto', letter: 'Segreto', tracks: [T(1)], photos: [], open_on: '2999-01-01',
    visibility: 'direct', recipients: [bruna], ...more,
  })
/** Riga, titolo, lettera, canzoni e foto leggibili da una persona. */
const opened = async (uid: string) =>
  Promise.all(['contents', 'capsules', 'capsule_contents', 'capsule_tracks', 'photos'].map((t) => count(uid, t)))

test('una capsula chiusa non la legge nessuno, nemmeno chi l’ha creata', async () => {
  const path = await photo(ada)
  const cid = await capsule(ada, { photos: [path] })
  expect(await notes(bruna, 'capsule')).toBe(1)
  for (const who of [ada, bruna]) {
    expect(await opened(who)).toEqual([1, 1, 0, 0, 0])
    expect(await sees(who, path)).toBe(0)
  }
  expect(await opened(carla)).toEqual([0, 0, 0, 0, 0])
  const edit = { cid, title: 'X', description: '', occasion: '', letter: '', tracks: [T(1)], photos: [], visibility: 'direct', recipients: [bruna] }
  await expect(call(ada, 'update_capsule', edit)).rejects.toThrow('not_allowed')
  // Il file non si può collegare a un altro contenuto per rileggerlo.
  await expect(month(ada, { photos: [path] })).rejects.toThrow('duplicate')

  for (const open_on of ['2020-01-01', null]) await expect(call(ada, 'reschedule_capsule', { cid, open_on })).rejects.toThrow('date_passed')
  await expect(call(bruna, 'reschedule_capsule', { cid, open_on: '2998-01-01' })).rejects.toThrow('not_allowed')
  await call(ada, 'reschedule_capsule', { cid, open_on: '2998-01-01' })
  await expect(as(ada, "update capsules set open_on = '2020-01-01'")).rejects.toThrow('permission denied')
  await expect(as(ada, 'select announce_openings()')).rejects.toThrow('permission denied')
  await expect(call(ada, 'fill_capsule', edit)).rejects.toThrow()

  await rows('select announce_openings()')
  expect(await notes(bruna, 'capsule_opened')).toBe(0)
  await rows('update capsules set open_on = today()')
  await rows('select announce_openings()')
  await rows('select announce_openings()')
  expect([await notes(ada, 'capsule_opened'), await notes(bruna, 'capsule_opened'), await notes(carla, 'capsule_opened')]).toEqual([1, 1, 0])
  for (const who of [ada, bruna]) {
    expect(await opened(who)).toEqual([1, 1, 1, 1, 1])
    expect(await sees(who, path)).toBe(1)
  }
  expect(await opened(carla)).toEqual([0, 0, 0, 0, 0])
  await call(ada, 'update_capsule', { ...edit, title: 'Nuovo' })
  expect(await notes(bruna, 'capsule')).toBe(1)
  await expect(call(ada, 'reschedule_capsule', { cid, open_on: '2998-01-01' })).rejects.toThrow('not_allowed')
})

test('una capsula chiusa si può eliminare, e i file da togliere si conoscono lo stesso', async () => {
  const path = await photo(ada)
  const cid = await capsule(ada, { photos: [path], visibility: 'private', recipients: null })
  expect(await opened(bruna)).toEqual([0, 0, 0, 0, 0])
  await expect(call(bruna, 'delete_content', { cid })).rejects.toThrow('not_allowed')
  expect(await call<string[]>(ada, 'delete_content', { cid })).toEqual([path])
})

test('limiti della capsula: canzoni, foto, data passata', async () => {
  await expect(capsule(ada, { tracks: [] })).rejects.toThrow('not_allowed')
  await expect(capsule(ada, { tracks: Array.from({ length: 11 }, (_, i) => T(i)) })).rejects.toThrow('check')
  await expect(capsule(ada, { photos: Array.from({ length: 7 }, (_, i) => `${ada}/${i}.jpg`) })).rejects.toThrow('not_allowed')
  await expect(capsule(ada, { open_on: '2020-01-01' })).rejects.toThrow('date_passed')
  await expect(capsule(ada, { recipients: [carla] })).rejects.toThrow('not_allowed')
  await capsule(ada, { open_on: null })
  expect((await opened(bruna)).slice(0, 4)).toEqual([1, 1, 1, 1])
})

// Song Chain ----------------------------------------------------------------------

test('la catena cresce a turno, con un motivo e senza sovrapposizioni', async () => {
  const gid = await groupWith(ada, bruna)
  const cid = await call(ada, 'create_chain', { title: 'Luci', theme: '', track: T(1), visibility: 'group', in_group: gid })
  const add = (uid: string, n: number, after: number, reason = 'La luce') => call(uid, 'add_link', { cid, track: T(n), reason, after })
  // Chi l'ha iniziata può mettere anche il secondo anello, poi tocca a un'altra persona.
  await add(ada, 2, 1)
  await expect(add(ada, 3, 2)).rejects.toThrow('not_your_turn')
  await expect(add(bruna, 3, 1)).rejects.toThrow('chain_moved')
  await expect(add(bruna, 3, 2, '  ')).rejects.toThrow('check')
  await expect(add(bruna, 1, 2)).rejects.toThrow('duplicate')
  await expect(add(carla, 3, 2)).rejects.toThrow('not_allowed')
  await add(bruna, 3, 2)
  await add(ada, 4, 3)
  expect([await notes(ada, 'chain_link'), await notes(bruna, 'chain_link')]).toEqual([1, 1])
  expect([await count(bruna, 'chain_links'), await count(carla, 'chain_links'), await count(carla, 'song_chains')]).toEqual([4, 0, 0])
  await expect(as(bruna, "update chain_links set reason = 'X'")).rejects.toThrow('permission denied')
  await expect(call(ada, 'create_chain', { title: 'X', theme: '', track: T(1), visibility: 'private' })).rejects.toThrow('not_allowed')

  await call(bruna, 'remove_member', { gid, person: bruna })
  expect([await count(bruna, 'chain_links'), await count(bruna, 'song_chains')]).toEqual([0, 0])
  await expect(add(bruna, 5, 4)).rejects.toThrow('not_allowed')
})

test('finita l’amicizia resta solo ciò che era stato mandato di persona', async () => {
  const add = (uid: string, name: string, args: Record<string, unknown>) => call(uid, name, args)
  await playlist(ada)
  await month(ada, { visibility: 'friends' })
  await add(ada, 'create_chain', { title: 'Luci', theme: '', track: T(1), visibility: 'friends' })
  await add(ada, 'send_heart', { track: T(1), recipients: [bruna] })
  const cid = await capsule(ada, { open_on: null })
  expect(await count(bruna, 'contents')).toBe(5)
  await add(ada, 'remove_friend', { person: bruna })
  expect((await as(bruna, 'select kind from contents order by kind')).rows).toEqual([{ kind: 'capsule' }, { kind: 'heart' }])
  // Chi modifica può lasciare la destinataria di prima, ma non aggiungere estranei.
  const edit = { cid, title: 'X', description: '', occasion: '', letter: '', tracks: [T(1)], photos: [], visibility: 'direct' }
  await add(ada, 'update_capsule', { ...edit, recipients: [bruna] })
  await expect(add(ada, 'update_capsule', { ...edit, recipients: [bruna, carla] })).rejects.toThrow('not_allowed')
})
