import { beforeEach, expect, test } from 'vitest'
import { as, newInvite, rows, signUp, start } from './db'

// Ada e Bruna sono amiche; Carla è un'estranea; Dora si aggiunge quando serve.
let ada: string
let bruna: string
let carla: string
const TRACK = 'abcdefghijklmnopqrstuv'

const count = async (uid: string, table: string) => (await as(uid, `select * from ${table}`)).rows.length
const befriend = async (one: string, other: string) => {
  await as(one, 'select request_friend($1)', [other])
  await as(other, 'select accept_friend($1)', [one])
}
const share = async (uid: string, visibility: string, group: string | null = null, to: string[] | null = null) =>
  (await as<{ id: string }>(uid, 'select share_song($1, $2, $3, $4, $5) as id', [TRACK, 'Ciao', visibility, group, to])).rows[0].id
const recommend = async (uid: string, to: string[], tags = ['Felice']) =>
  (await as<{ id: string }>(uid, 'select recommend_song($1, $2, $3, $4) as id', [TRACK, '', tags, to])).rows[0].id
const newGroup = async (uid: string) =>
  (await as<{ id: string }>(uid, "select create_group('Treno', '') as id")).rows[0].id
const join = async (group: string, by: string, person: string) => {
  await as(by, 'select invite_to_group($1, $2)', [group, person])
  await as(person, 'select answer_group_invite($1, true)', [group])
}
/** Che cosa di un contenuto è leggibile: riga, dettagli e commenti. */
const sees = async (uid: string) => [await count(uid, 'contents'), await count(uid, 'song_shares'), await count(uid, 'comments')]
const notes = async (uid: string) =>
  (await as<{ kind: string }>(uid, 'select kind from notifications order by created_at')).rows.map((r) => r.kind)

beforeEach(async () => {
  ada = await start()
  bruna = await signUp(await newInvite(ada), 'bruna')
  carla = await signUp(await newInvite(ada), 'carla')
  await befriend(ada, bruna)
})

test('richiesta, accettazione, rifiuto e rimozione di un’amicizia', async () => {
  await as(ada, 'select request_friend($1)', [carla])
  await as(ada, 'select request_friend($1)', [carla])
  await expect(as(ada, 'select accept_friend($1)', [carla])).rejects.toThrow('request_gone')
  expect(await rows('select 1 from friendships where accepted_at is not null')).toHaveLength(1)
  await as(carla, 'select remove_friend($1)', [ada])
  await expect(as(carla, 'select accept_friend($1)', [ada])).rejects.toThrow('request_gone')
  expect(await notes(carla)).toEqual([])

  // Due richieste incrociate diventano un'amicizia.
  await as(ada, 'select request_friend($1)', [carla])
  await as(carla, 'select request_friend($1)', [ada])
  expect(await rows('select 1 from friendships where accepted_at is not null')).toHaveLength(2)

  await expect(as(ada, 'select request_friend($1)', [ada])).rejects.toThrow('not_allowed')
  await expect(as(null, 'select request_friend($1)', [ada])).rejects.toThrow('permission denied')
  await expect(as(carla, 'update friendships set accepted_at = now()')).rejects.toThrow('permission denied')
  expect(await count(bruna, 'friendships')).toBe(1)
})

test('una canzone per gli amici non la vedono né estranei né ex amici', async () => {
  const id = await share(ada, 'friends')
  await as(bruna, 'insert into comments (content_id, body) values ($1, $2)', [id, 'Bella'])
  expect(await sees(bruna)).toEqual([1, 1, 1])
  expect(await sees(carla)).toEqual([0, 0, 0])
  await as(ada, 'select request_friend($1)', [carla])
  expect(await sees(carla)).toEqual([0, 0, 0])
  await expect(as(carla, 'insert into comments (content_id, body) values ($1, $2)', [id, 'X'])).rejects.toThrow('row-level security')

  await as(bruna, 'select remove_friend($1)', [ada])
  expect(await sees(bruna)).toEqual([0, 0, 0])
  expect(await sees(ada)).toEqual([1, 1, 1])
})

test('solo io e destinatari scelti', async () => {
  await share(ada, 'private')
  expect(await sees(bruna)).toEqual([0, 0, 0])
  await befriend(ada, carla)
  await share(ada, 'direct', null, [bruna, carla])
  expect(await sees(bruna)).toEqual([1, 1, 0])
  // Chi riceve non sa chi altro ha ricevuto.
  expect(await count(bruna, 'content_recipients')).toBe(1)
  expect(await count(ada, 'content_recipients')).toBe(2)
  for (const to of [null, [], [null]] as unknown[]) await expect(share(ada, 'direct', null, to as string[] | null)).rejects.toThrow('not_allowed')
  await expect(share(bruna, 'direct', null, [carla])).rejects.toThrow('not_allowed')
  await expect(share(ada, 'public')).rejects.toThrow('check')
  await expect(as(ada, "insert into contents (kind, owner, visibility) values ('song', $1, 'private')", [ada])).rejects.toThrow('permission denied')
})

test('il gruppo si legge solo finché se ne fa parte', async () => {
  const group = await newGroup(ada)
  await expect(share(bruna, 'group', group)).rejects.toThrow('not_allowed')
  await as(ada, 'select invite_to_group($1, $2)', [group, bruna])
  const mine = await share(ada, 'group', group)
  // Con il solo invito si vede il nome del gruppo, non le canzoni né le persone.
  expect([await count(bruna, 'groups'), await count(bruna, 'group_members'), ...(await sees(bruna))]).toEqual([1, 0, 0, 0, 0])
  await as(bruna, 'select answer_group_invite($1, true)', [group])
  const hers = await share(bruna, 'group', group)
  await as(ada, 'insert into comments (content_id, body) values ($1, $2)', [hers, 'Bella'])
  expect(await sees(bruna)).toEqual([2, 2, 1])
  expect([await count(carla, 'groups'), await count(carla, 'group_members'), ...(await sees(carla))]).toEqual([0, 0, 0, 0, 0])

  // Uscendo restano solo le proprie canzoni, senza ciò che ne dice il gruppo.
  await as(bruna, 'select remove_member($1, $2)', [group, bruna])
  expect([await count(bruna, 'groups'), await count(bruna, 'group_members'), ...(await sees(bruna))]).toEqual([0, 0, 1, 1, 0])
  await expect(share(bruna, 'group', group)).rejects.toThrow('not_allowed')
  const before = (await notes(bruna)).length
  await as(ada, 'insert into comments (content_id, body) values ($1, $2)', [hers, 'Ancora'])
  expect(await notes(bruna)).toHaveLength(before)
  expect((await as(bruna, 'delete from contents where id = $1', [mine])).changed).toBe(0)
  expect((await as(bruna, 'delete from contents where id = $1', [hers])).changed).toBe(1)
})

test('ruoli del gruppo', async () => {
  const dora = await signUp(await newInvite(ada), 'dora')
  await befriend(ada, carla)
  await befriend(bruna, dora)
  const group = await newGroup(ada)
  await join(group, ada, bruna)
  await join(group, ada, carla)

  await expect(as(bruna, 'select invite_to_group($1, $2)', [group, dora])).rejects.toThrow('not_allowed')
  await expect(as(ada, 'select invite_to_group($1, $2)', [group, dora])).rejects.toThrow('not_allowed')
  await expect(as(bruna, 'select set_group_admin($1, $2, true)', [group, bruna])).rejects.toThrow('not_allowed')
  expect((await as(bruna, "update groups set name = 'X'")).changed).toBe(0)

  await as(ada, 'select set_group_admin($1, $2, true)', [group, bruna])
  await join(group, bruna, dora)
  expect((await as(bruna, "update groups set name = 'Pioggia'")).changed).toBe(1)
  await as(bruna, 'select remove_member($1, $2)', [group, carla])
  await expect(as(bruna, 'select remove_member($1, $2)', [group, ada])).rejects.toThrow('not_allowed')
  await expect(as(dora, 'select remove_member($1, $2)', [group, bruna])).rejects.toThrow('not_allowed')
  await expect(as(ada, 'select remove_member($1, $2)', [group, ada])).rejects.toThrow('not_allowed')
  await expect(as(ada, 'select set_group_admin($1, $2, false)', [group, ada])).rejects.toThrow('not_allowed')
  expect((await as(bruna, 'delete from groups')).changed).toBe(0)
  expect((await as(ada, 'delete from groups')).changed).toBe(1)
})

test('immagine del gruppo', async () => {
  const group = await newGroup(ada)
  const add = "insert into storage.objects (bucket_id, name) values ('groups', $1)"
  await as(ada, add, [`${group}/a.jpg`])
  await expect(as(bruna, add, [`${group}/b.jpg`])).rejects.toThrow('row-level security')
  expect(await count(bruna, 'storage.objects')).toBe(0)
  await as(ada, 'select invite_to_group($1, $2)', [group, bruna])
  expect(await count(bruna, 'storage.objects')).toBe(1)
  expect((await as(bruna, 'delete from storage.objects')).changed).toBe(0)
  await expect(as(ada, 'update groups set photo_path = $1', ['altro/a.jpg'])).rejects.toThrow('check')
})

test('commenti: propri, sotto le proprie canzoni, e avviso a chi ha condiviso', async () => {
  await befriend(ada, carla)
  const id = await share(ada, 'friends')
  const say = 'insert into comments (content_id, body) values ($1, $2)'
  for (const who of [ada, bruna, carla]) await as(who, say, [id, 'Ciao'])
  expect((await notes(ada)).filter((k) => k === 'comment')).toHaveLength(2)
  await expect(as(bruna, 'insert into comments (content_id, body, author) values ($1, $2, $3)', [id, 'X', ada])).rejects.toThrow('permission denied')
  await expect(as(bruna, say, [id, '  '])).rejects.toThrow('check')
  expect((await as(bruna, 'delete from comments')).changed).toBe(1)
  expect((await as(ada, 'delete from comments')).changed).toBe(2)
})

test('un consiglio arriva solo a chi è scelto e la recensione torna solo al mittente', async () => {
  await befriend(ada, carla)
  const dora = await signUp(await newInvite(ada), 'dora')
  const id = await recommend(ada, [bruna, carla], ['Felice', 'Felice', 'Da festa'])
  expect(await rows('select cardinality(tags) as n from recommendations')).toEqual([{ n: 2 }])
  expect([await count(bruna, 'recommendations'), await count(dora, 'recommendations')]).toEqual([1, 0])
  expect(await notes(bruna)).toContain('recommendation')

  const review = 'select review_song($1, $2, $3)'
  await as(bruna, review, [id, 4, 'Bella'])
  await as(bruna, review, [id, 5, 'Bellissima'])
  expect((await as(ada, 'select stars, body from reviews')).rows).toEqual([{ stars: 5, body: 'Bellissima' }])
  expect((await notes(ada)).filter((k) => k === 'review')).toHaveLength(1)
  expect([await count(bruna, 'reviews'), await count(carla, 'reviews'), await count(dora, 'reviews')]).toEqual([1, 0, 0])
  for (const [who, stars, error] of [[ada, 5, 'not_allowed'], [dora, 5, 'not_allowed'], [carla, 6, 'check'], [carla, 0, 'check']] as const) {
    await expect(as(who, review, [id, stars, ''])).rejects.toThrow(error)
  }

  // Finita l'amicizia, ciò che è stato mandato di persona resta.
  await as(ada, 'select remove_friend($1)', [bruna])
  expect(await count(bruna, 'recommendations')).toBe(1)
  await expect(recommend(ada, [bruna])).rejects.toThrow('not_allowed')
})

test('tag di mood: da 1 a 3, solo dall’elenco', async () => {
  for (const tags of [[], ['Triste'], ['Felice', 'Romantica', 'Energica', 'Sognante']]) {
    await expect(recommend(ada, [bruna], tags)).rejects.toThrow('check')
  }
  // Una condivisione non si recensisce, un consiglio non si commenta.
  const song = await share(ada, 'direct', null, [bruna])
  await expect(as(bruna, 'select review_song($1, 5)', [song])).rejects.toThrow('foreign key')
  const rec = await recommend(ada, [bruna])
  await expect(as(bruna, "insert into comments (content_id, body) values ($1, 'X')", [rec])).rejects.toThrow('foreign key')
})

test('notifiche: solo le proprie, si possono solo segnare come lette', async () => {
  expect(await notes(ada)).toEqual(['friend_accepted'])
  expect(await notes(bruna)).toEqual(['friend_request'])
  expect(await notes(carla)).toEqual([])
  expect((await as(ada, 'update notifications set read_at = now()')).changed).toBe(1)
  await expect(as(ada, "update notifications set kind = 'comment'")).rejects.toThrow('permission denied')
  await expect(as(ada, 'select * from track_cache')).rejects.toThrow('permission denied')
})
