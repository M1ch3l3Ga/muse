import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const TOKENS = 'muse.spotify.tokens'
const PENDING = 'muse.spotify.login'
let store: Map<string, string>
const fetchMock = vi.fn()
const json = (data: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers })
const saved = () => JSON.parse(store.get(TOKENS) ?? 'null')

function connect(expiresAt = Date.now() + 3_600_000) {
  store.set(TOKENS, JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt, authorizedAt: 1 }))
}
function visit(search: string) {
  vi.stubGlobal('location', { search, pathname: '/muse/', hash: '', origin: 'https://x.test' })
}

beforeEach(() => {
  vi.resetModules()
  store = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  })
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('fetch', fetchMock.mockReset())
})
afterEach(() => vi.unstubAllGlobals())

test('PKCE: esempio della RFC 7636', async () => {
  const { challengeFor, randomToken } = await import('./pkce')
  expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  )
  expect(randomToken()).toMatch(/^[\w-]{43}$/)
})

test('login: rifiuta uno state diverso e segnala il contesto perso', async () => {
  const { completeLogin } = await import('./auth')
  visit('?code=c&state=altro')
  expect((await completeLogin()).kind).toBe('lost-context')
  store.set(PENDING, JSON.stringify({ verifier: 'v', state: 's' }))
  expect((await completeLogin()).kind).toBe('failed')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('login riuscito: salva i token e pulisce l’indirizzo', async () => {
  const { completeLogin } = await import('./auth')
  visit('?code=c&state=s')
  store.set(PENDING, JSON.stringify({ verifier: 'v', state: 's' }))
  fetchMock.mockResolvedValue(json({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }))
  expect(await completeLogin()).toEqual({ kind: 'connected' })
  expect(saved()).toMatchObject({ accessToken: 'a', refreshToken: 'r' })
  expect(store.has(PENDING)).toBe(false)
  expect(history.replaceState).toHaveBeenCalledWith(null, '', '/muse/')
})

test('rinnovo: uno solo alla volta, sostituisce il refresh token se arriva', async () => {
  connect(0)
  const { getAccessToken } = await import('./auth')
  fetchMock.mockResolvedValueOnce(json({ access_token: 'a2', refresh_token: 'r2', expires_in: 0 }))
  expect(await Promise.all([getAccessToken(), getAccessToken()])).toEqual(['a2', 'a2'])
  expect(fetchMock).toHaveBeenCalledTimes(1)
  fetchMock.mockResolvedValueOnce(json({ access_token: 'a3', expires_in: 3600 }))
  await getAccessToken()
  expect(saved()).toMatchObject({ accessToken: 'a3', refreshToken: 'r2', authorizedAt: 1 })
})

test('rinnovo: invalid_grant scollega, un errore del server no', async () => {
  connect(0)
  const { fetchNowPlaying } = await import('./player')
  fetchMock.mockResolvedValueOnce(json({}, 503))
  expect((await fetchNowPlaying()).kind).toBe('error')
  expect(saved()).not.toBeNull()
  fetchMock.mockResolvedValueOnce(json({ error: 'invalid_grant' }, 400))
  expect((await fetchNowPlaying()).kind).toBe('reconnect')
  expect(saved()).toBeNull()
})

test('brano in ascolto: 204, 403 e 401 con un solo nuovo tentativo', async () => {
  connect()
  const { fetchNowPlaying } = await import('./player')
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  expect((await fetchNowPlaying()).kind).toBe('nothing')
  fetchMock.mockResolvedValueOnce(json({}, 403))
  expect((await fetchNowPlaying()).kind).toBe('forbidden')
  fetchMock
    .mockResolvedValueOnce(json({}, 401))
    .mockResolvedValueOnce(json({ access_token: 'a2', expires_in: 3600 }))
    .mockResolvedValueOnce(json({}, 401))
  expect((await fetchNowPlaying()).kind).toBe('reconnect')
  expect(fetchMock).toHaveBeenCalledTimes(5)
})

test('429: rispetta Retry-After senza richiamare Spotify', async () => {
  connect()
  const { fetchNowPlaying } = await import('./player')
  fetchMock.mockResolvedValueOnce(json({}, 429, { 'Retry-After': '7' }))
  expect(await fetchNowPlaying()).toEqual({ kind: 'rate-limited', seconds: 7 })
  expect((await fetchNowPlaying()).kind).toBe('rate-limited')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('interpreta brani, podcast, file locali e item nullo', async () => {
  const { parseNowPlaying } = await import('./player')
  expect(parseNowPlaying({ item: null, currently_playing_type: 'track' }).kind).toBe('nothing')
  expect(parseNowPlaying({ item: null, currently_playing_type: 'episode' }).kind).toBe('unsupported')
  expect(parseNowPlaying({ item: { id: null, name: 'x', is_local: true } }).kind).toBe('unsupported')
  expect(
    parseNowPlaying({
      is_playing: true,
      currently_playing_type: 'track',
      item: {
        id: 'id1',
        name: 'Brano',
        artists: [{ name: 'A' }, { name: 'B' }],
        album: { images: [640, 300, 64].map((width) => ({ url: `u${width}`, width })) },
      },
    }),
  ).toEqual({
    kind: 'track',
    track: { id: 'id1', title: 'Brano', artist: 'A, B', coverUrl: 'u300', playing: true },
  })
})

test('player: avvia il brano sul dispositivo dell’app, poi alterna pausa e ripresa', async () => {
  connect()
  const events: Record<string, (payload: unknown) => void> = {}
  const calls: string[] = []
  vi.stubGlobal('Spotify', {
    Player: class {
      addListener = (name: string, callback: (payload: unknown) => void) => (events[name] = callback)
      connect = async () => true
      disconnect = () => calls.push('disconnect')
      togglePlay = async () => void calls.push('toggle')
      activateElement = async () => void calls.push('activate')
    },
  })
  const { createWebPlayer, initialView } = await import('./webplayer')
  let view = initialView
  const player = createWebPlayer((next) => (view = next))
  await vi.waitFor(() => expect(events.ready).toBeDefined())
  events.ready({ device_id: 'd 1' })
  expect(view.status).toBe('ready')

  fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
  const started = player.toggle(['id1'])
  // L'audio va sbloccato subito, dentro il tocco.
  expect(calls).toEqual(['activate'])
  await started
  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('https://api.spotify.com/v1/me/player/play?device_id=d%201')
  expect(options).toMatchObject({ method: 'PUT', body: '{"uris":["spotify:track:id1"]}' })

  const current = (id: string | null) => ({
    paused: false, position: 5, duration: 100, track_window: { current_track: { id, name: 'N', artists: [{ name: 'A' }] } },
  })
  events.player_state_changed(current('altra-versione'))
  expect(view).toMatchObject({ trackId: 'id1', paused: false, position: 5 })
  await player.toggle(['id1'])
  expect(calls).toContain('toggle')
  expect(fetchMock).toHaveBeenCalledTimes(1)

  // In sequenza conta il brano che suona davvero.
  await player.toggle(['id1', 'id2'])
  expect(fetchMock.mock.calls[1][1].body).toBe('{"uris":["spotify:track:id1","spotify:track:id2"]}')
  events.player_state_changed(current('id2'))
  expect(view).toMatchObject({ trackId: 'id2', title: 'N', artist: 'A' })

  events.player_state_changed(null)
  expect(view.trackId).toBeNull()
  events.account_error({ message: 'x' })
  expect(view.status).toBe('failed')
  player.close()
  expect(calls).toContain('disconnect')
})

test('trasferimento: la playlist nasce visibile solo a chi lo ha scelto, poi riceve i brani in ordine', async () => {
  connect()
  const { createCopy, fillCopy } = await import('./playlist')
  fetchMock.mockImplementation(async () => Response.json({ id: 'p1' }, { status: 201 }))
  expect(await createCopy('Binari', false)).toBe('p1')
  await fillCopy('p1', ['b', 'a'])
  const sent = fetchMock.mock.calls.map(([url, options]) => [options.method, url, JSON.parse(options.body)])
  expect(sent[0]).toMatchObject(['POST', 'https://api.spotify.com/v1/me/playlists', { name: 'Binari', public: false }])
  expect(sent[1]).toEqual(['PUT', 'https://api.spotify.com/v1/playlists/p1/items', { uris: ['spotify:track:b', 'spotify:track:a'] }])
  fetchMock.mockImplementation(async () => new Response(null, { status: 404 }))
  await expect(fillCopy('p1', ['a'])).rejects.toThrow('Su Spotify non c’è più')
})
