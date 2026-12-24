// Prova la funzione server vera, con risposte finte di Spotify e Supabase.
import { beforeEach, expect, test, vi } from 'vitest'

const ID = 'a'.repeat(22)
const OTHER = 'b'.repeat(22)
const item = (id: string) => ({
  id,
  name: 'Titolo',
  artists: [{ name: 'Uno' }, { name: 'Due' }],
  album: { name: 'Album', images: [{ url: 'grande', width: 640 }, { url: 'media', width: 300 }, { url: 'piccola', width: 64 }] },
})
const row = (id: string) => ({ track_id: id, title: 'In cache', artist: 'A', album: 'B', cover_url: null })

let handler: (request: Request) => Promise<Response>
let calls: string[]
let env: Record<string, string>
let answers: Record<string, () => Response>

const ask = async (body: unknown, authorization = 'Bearer valido') => {
  const response = await handler(
    new Request('https://x/', { method: 'POST', headers: { Authorization: authorization }, body: JSON.stringify(body) }),
  )
  return { status: response.status, retry: response.headers.get('Retry-After'), ...(await response.json()) }
}

beforeEach(async () => {
  calls = []
  env = {
    SUPABASE_URL: 'https://db',
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"pubblica"}',
    SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}',
    SPOTIFY_CLIENT_ID: 'id',
    SPOTIFY_CLIENT_SECRET: 'segreto',
  }
  answers = {
    'POST https://accounts.spotify.com/api/token': () => Response.json({ access_token: 't', expires_in: 3600 }),
    'GET https://api.spotify.com/v1/search': () => Response.json({ tracks: { items: [item(ID)] } }),
    'GET https://api.spotify.com/v1/tracks': () => Response.json(item('c'.repeat(22))),
    'GET https://db/rest': () => Response.json([]),
  }
  vi.stubGlobal('Deno', { env: { get: (name: string) => env[name] }, serve: (h: typeof handler) => (handler = h) })
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    const call = `${options.method ?? 'GET'} ${url}`
    calls.push(call)
    if (url.endsWith('/auth/v1/user')) {
      return new Response(null, { status: new Headers(options.headers).get('Authorization') === 'Bearer valido' ? 200 : 401 })
    }
    const answer = Object.entries(answers).find(([prefix]) => call.startsWith(prefix))
    return answer ? answer[1]() : new Response(null, { status: 204 })
  })
  vi.resetModules()
  await import('../functions/spotify/index')
})

test('senza accesso a MUSE non si arriva a Spotify', async () => {
  expect(await ask({ query: 'yellow' }, 'Bearer finto')).toMatchObject({ status: 401 })
  expect(calls.some((call) => call.includes('spotify'))).toBe(false)
})

test('la ricerca restituisce solo i dati che servono e li mette in cache', async () => {
  expect(await ask({ query: ' yellow ', offset: 10 })).toMatchObject({
    status: 200,
    tracks: [{ id: ID, title: 'Titolo', artist: 'Uno, Due', album: 'Album', cover: 'media' }],
  })
  const request = calls.find((call) => call.includes('/search'))!
  expect(request).toContain('q=yellow&')
  expect(request).toContain('limit=10&offset=10')
  expect(calls).toContain('POST https://db/rest/v1/track_cache')
})

test('legge dalla cache e chiede a Spotify solo ciò che manca, con l’ID richiesto', async () => {
  answers['GET https://db/rest'] = () => Response.json([row(ID)])
  const { tracks } = await ask({ ids: [ID, OTHER, OTHER, "x'); drop"] })
  expect(tracks.map((t: { id: string; title: string }) => [t.id, t.title])).toEqual([[ID, 'In cache'], [OTHER, 'Titolo']])
  expect(calls.filter((call) => call.includes('/v1/tracks/'))).toHaveLength(1)
  expect(calls.some((call) => call.startsWith('DELETE https://db/rest/v1/track_cache?expires_at=lt.'))).toBe(true)
})

test('un brano tolto da Spotify manca dalla risposta, senza errori', async () => {
  answers['GET https://api.spotify.com/v1/tracks'] = () => new Response(null, { status: 404 })
  expect(await ask({ ids: [ID] })).toMatchObject({ status: 200, tracks: [] })
})

test('richieste non valide, limite di Spotify e configurazione mancante', async () => {
  for (const body of [null, {}, { query: '  ' }, { query: 'x', offset: -1 }, { ids: [] }, { ids: ['corto'] }]) {
    expect(await ask(body)).toMatchObject({ status: 400 })
  }
  answers['GET https://api.spotify.com/v1/search'] = () => new Response(null, { status: 429, headers: { 'Retry-After': '7' } })
  expect(await ask({ query: 'x' })).toMatchObject({ status: 429, error: 'busy', retry: '7' })
  vi.resetModules()
  await import('../functions/spotify/index')
  env.SPOTIFY_CLIENT_SECRET = ''
  expect(await ask({ query: 'x' })).toMatchObject({ status: 503, error: 'not_configured' })
})
