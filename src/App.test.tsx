import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { AccountContext, type Account } from './account/account'
import { App, Member, SECTIONS } from './App'
import { CircleContext, describe as describeCircle, type CircleData, type Recommendation, type Review } from './circle'
import { card, type Item } from './contents'
import { MOODS } from './pages/Recommendations'
import { ago } from './parts'

vi.stubGlobal('matchMedia', () => ({ matches: false }))

const person = { id: 'me', username: 'prova', name: 'élodie', bio: 'Ciao', avatar_path: null, is_admin: false }
const other = { ...person, id: 'lei', username: 'lei', name: 'Nora' }
const third = { ...person, id: 'terza', username: 'terza', name: 'Zoe' }
const signedIn = (is_admin = false): Account => ({ state: 'ready', profile: { ...person, is_admin }, reload: async () => {} })

const TRACK = 'a'.repeat(22)
const recommendation = (id: string, owner: string, to: string, reviews: Review[] = []): Recommendation => ({
  id,
  owner,
  created_at: '2026-12-24T10:00:00Z',
  recommendations: { track_id: TRACK, message: '<b>Senti</b>', tags: ['Felice'], reviews },
  content_recipients: [{ user_id: to }],
})
const DATA: CircleData = {
  people: [person, other, third],
  friendships: [
    { a: 'lei', b: 'me', requester: 'lei', accepted_at: '2026-12-24' },
    { a: 'me', b: 'terza', requester: 'terza', accepted_at: null },
  ],
  groups: [
    { id: 'g1', name: 'Treno', description: '', photo_path: null, group_members: [{ user_id: 'me', role: 'member' }, { user_id: 'lei', role: 'creator' }], group_invites: [] },
    { id: 'g2', name: 'Pioggia', description: '', photo_path: null, group_members: [], group_invites: [{ user_id: 'me', invited_by: 'lei' }] },
  ],
  recommendations: [recommendation('r1', 'lei', 'me'), recommendation('r2', 'me', 'lei', [{ author: 'lei', stars: 4, body: 'Bella' }])],
  notices: [{ id: 'n1', actor: 'lei', kind: 'review', content_id: 'r2', group_id: null, created_at: '2026-12-24T10:00:00Z', read_at: null, contents: null }],
}

const render = (path: string, account: Account = signedIn(), data = DATA) => {
  const circle = { ...describeCircle('me', data), stamp: 1, reload: async () => {} }
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <AccountContext value={account}>
        <CircleContext value={circle}>{account.state === 'ready' ? <Member profile={account.profile} /> : <App />}</CircleContext>
      </AccountContext>
    </MemoryRouter>,
  )
}

test('ogni sezione ha il suo titolo ed è segnata nella barra', () => {
  for (const { path, title } of SECTIONS) {
    const html = render(path)
    expect(html).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`))
    expect(html.match(/aria-current="page"[^>]*href="([^"]+)"/)?.[1] ?? '').toBe(path)
  }
})

test('amici: richieste ricevute, amici e altre persone restano distinti', () => {
  const { friends, incoming, outgoing } = describeCircle('me', DATA)
  expect([friends, incoming, outgoing].map((l) => l.map((p) => p.id))).toEqual([['lei'], ['terza'], []])
  expect(describeCircle('terza', DATA).outgoing.map((p) => p.id)).toEqual(['me'])
  const html = render('/amici')
  expect(html).toContain('Accetta')
  expect(html).toContain('Conosci già tutti')
  expect(render('/persone/lei')).toContain('Rimuovi dagli amici')
  expect(render('/persone/me')).not.toContain('Aggiungi agli amici')
})

test('gruppi: un membro non vede i comandi di chi amministra, e un invito non apre il gruppo', () => {
  expect(render('/gruppi')).toContain('Ti invita Nora')
  const html = render('/gruppi/g1')
  expect(html).toContain('Esci dal gruppo')
  for (const text of ['Gestisci', 'Invita un amico', 'Modifica gruppo', 'Elimina']) expect(html).not.toContain(text)
  expect(render('/gruppi/g1/modifica')).toContain('non disponibile')
  expect(render('/gruppi/g2')).toContain('non disponibile')
})

test('consigli: da valutare in Home, recensione visibile a chi ha consigliato', () => {
  const home = render('/')
  expect(home).toContain('Consigliata a te')
  expect(home).toContain('5 stelle')
  expect(home).toContain('&lt;b&gt;Senti&lt;/b&gt;')
  // Un consiglio da valutare e una novità.
  expect(home).toMatch(/class="badge">2</)
  expect(render('/consigli/r2')).toContain('4 stelle su 5')
  expect(render('/consigli/r1')).toContain('Quanto ti piace')
  expect(render('/consigli/nulla')).toContain('non è disponibile')
})

test('condividere e consigliare: destinatari, gruppi e mood', () => {
  const share = render(`/brano/${TRACK}/condividi?gruppo=g1`)
  expect(share).toMatch(/aria-pressed="true">Treno</)
  expect(share).not.toContain('Pioggia')
  const advise = render(`/brano/${TRACK}/consiglia`)
  for (const mood of MOODS) expect(advise).toContain(`>${mood}<`)
  expect(advise).toMatch(/<button disabled="">Invia il consiglio/)
  expect(render('/brano/corto')).toContain('Brano non trovato')
})

test('l’elenco dei mood è lo stesso del database', () => {
  const sql = readFileSync('supabase/migrations/0003_canzoni_consigli.sql', 'utf8')
  const list = sql.match(/tags <@ array\[([^\]]+)\]/)![1]
  expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual(MOODS)
})

test('date relative', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  expect(['2026-12-24T12:00:05Z', '2026-12-24T11:40:00Z', '2026-12-24T09:00:00Z', '2026-12-23T12:00:00Z', '2026-11-01T12:00:00Z'].map((d) => ago(d, now))).toEqual([
    'adesso', '20 minuti fa', '3 ore fa', 'ieri', '1 novembre 2026',
  ])
})

test('un indirizzo sconosciuto propone di tornare alla Home', () => {
  expect(render('/nulla')).toContain('Pagina non trovata')
})

test('riconosce il ritorno da Spotify', async () => {
  const { isLoginReturn } = await import('./spotify/auth')
  for (const [search, expected] of [['', false], ['?code=c&state=s', true], ['?error=access_denied', true]] as const) {
    vi.stubGlobal('location', { search })
    expect(isLoginReturn()).toBe(expected)
  }
})

test('senza accesso non si vede nessuna sezione', () => {
  for (const path of ['/accedi', '/password-dimenticata', '/nuova-password/abc', '/invito/abc']) {
    const html = render(path, { state: 'signed-out' })
    expect(html).not.toContain('<nav')
    expect(html).not.toContain('Il tuo profilo')
  }
  for (const path of ['/', '/profile', '/profile/inviti', '/amici', '/gruppi/g1']) {
    expect(render(path, { state: 'signed-out' })).not.toContain('<h1')
  }
})

test('gli inviti compaiono solo a chi amministra', () => {
  expect(render('/profile')).not.toContain('Inviti a MUSE')
  expect(render('/profile/inviti')).toContain('riservati')
  expect(render('/profile', signedIn(true))).toContain('Inviti a MUSE')
  expect(render('/profile/inviti', signedIn(true))).toContain('Crea un invito')
})

test('username e messaggi di errore', async () => {
  const { cleanUsername, errorText, USERNAME } = await import('./account/client')
  expect(cleanUsername(' @Prova_1 ')).toBe('prova_1')
  for (const bad of ['ab', 'con spazio', 'perché', 'x'.repeat(25)]) expect(USERNAME.test(bad)).toBe(false)
  expect(errorText({ code: 'invalid_credentials' })).toContain('non corrette')
  expect(errorText({ code: 'P0001', message: 'members_limit' })).toContain('siete già in 6')
  expect(errorText({})).toContain('riprova')
})

test('💌: hanno il loro conto, separato dalle novità', () => {
  const heart = { ...DATA.notices[0], id: 'n2', kind: 'heart' as const }
  const circle = describeCircle('me', { ...DATA, notices: [...DATA.notices, heart, { ...heart, id: 'n3', read_at: 'x' }] })
  expect([circle.notices.length, circle.unread, circle.unreadHearts]).toEqual([1, 1, 1])
})

test('💌: senza Spotify si sceglie una canzone, e senza canzone non si invia', () => {
  const html = render('/cuori')
  expect(html).toContain('Scegli tu una canzone')
  expect(html).toMatch(/<button class="heart"[^>]*disabled/)
})

test('una capsula senza canzoni leggibili è chiusa; le altre mostrano la prima canzone', () => {
  const base: Item = {
    id: 'c', kind: 'capsule', owner: 'lei', visibility: 'direct', group_id: null, created_at: '', photos: [],
    song_shares: null, playlists: null, song_chains: null, soundtrack_months: null,
    capsules: { title: 'Porto', open_on: '2027-03-14', capsule_tracks: [] },
  }
  expect(card(base)).toMatchObject({ locked: true, track: null, note: 'Si apre il 14 marzo 2027' })
  const capsule_tracks = [{ track_id: 'b', position: 2 }, { track_id: 'a', position: 1 }]
  expect(card({ ...base, capsules: { ...base.capsules!, capsule_tracks } })).toMatchObject({ locked: false, track: 'a', note: 'Aperta' })
})
