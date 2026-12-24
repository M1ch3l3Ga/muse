// Funzione server "spotify": ricerca nel catalogo e dati dei brani, solo per chi ha un account MUSE.
// Il segreto di Spotify sta nei segreti della funzione. Nessuna dipendenza: si pubblica anche incollandola nel pannello.
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void }

interface Track {
  id: string
  title: string
  artist: string
  album: string
  cover: string | null
}
interface SpotifyTrack {
  id: string
  name: string
  artists: { name: string }[]
  album: { name: string; images: { url: string; width: number | null }[] }
}
interface CacheRow {
  track_id: string
  title: string
  artist: string
  album: string
  cover_url: string | null
  expires_at: string
}

const API = 'https://api.spotify.com/v1'
const PAGE = 10
const MAX_IDS = 50
const TRACK_ID = /^[A-Za-z0-9]{22}$/
const DAY_MS = 24 * 60 * 60 * 1000

const env = (name: string) => Deno.env.get(name) ?? ''
const key = (dictionary: string, legacy: string): string => {
  const value = env(dictionary)
  return value ? (JSON.parse(value) as Record<string, string>).default : env(legacy)
}
const baseUrl = () => env('SUPABASE_URL')

class Failure extends Error {
  constructor(readonly code: string, readonly status: number, readonly retryAfter?: string) {
    super(code)
  }
}

async function isMember(request: Request): Promise<boolean> {
  const authorization = request.headers.get('Authorization')
  if (!authorization) return false
  const response = await fetch(`${baseUrl()}/auth/v1/user`, {
    headers: { Authorization: authorization, apikey: key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY') },
  })
  return response.ok
}

let token: { value: string; expiresAt: number } | null = null
async function spotifyToken(): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value
  const id = env('SPOTIFY_CLIENT_ID')
  const secret = env('SPOTIFY_CLIENT_SECRET')
  if (!id || !secret) throw new Failure('not_configured', 503)
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}` },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  })
  if (!response.ok) throw new Failure('spotify_login', 502)
  const data = (await response.json()) as { access_token: string; expires_in: number }
  token = { value: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 }
  return token.value
}

async function spotify<T>(path: string): Promise<T | null> {
  const response = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${await spotifyToken()}` } })
  if (response.status === 404) return null
  if (response.status === 429) throw new Failure('busy', 429, response.headers.get('Retry-After') ?? '30')
  if (response.status === 401) token = null
  if (!response.ok) throw new Failure('spotify', 502)
  return (await response.json()) as T
}

function toTrack(item: SpotifyTrack, id = item.id): Track {
  const images = item.album.images
  return {
    id,
    title: item.name,
    artist: item.artists.map((artist) => artist.name).join(', '),
    album: item.album.name,
    // Dalla più grande alla più piccola: basta la più piccola da almeno 300 px.
    cover: (images.filter((image) => (image.width ?? 0) >= 300).at(-1) ?? images[0])?.url ?? null,
  }
}

function database(query: string, options: RequestInit = {}): Promise<Response> {
  const secret = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
  // Le chiavi nuove vanno solo in "apikey"; quelle vecchie sono JWT e servono anche come autorizzazione.
  const legacy: Record<string, string> = secret.startsWith('eyJ') ? { Authorization: `Bearer ${secret}` } : {}
  return fetch(`${baseUrl()}/rest/v1/track_cache${query}`, {
    ...options,
    headers: { apikey: secret, ...legacy, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
  })
}

/** La cache fa risparmiare richieste ma non è indispensabile: se non risponde si prosegue. */
async function remember(tracks: Track[]): Promise<void> {
  if (tracks.length === 0) return
  const rows: CacheRow[] = tracks.map((track) => ({
    track_id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    cover_url: track.cover,
    expires_at: new Date(Date.now() + DAY_MS).toISOString(),
  }))
  const saved = await database('', { method: 'POST', body: JSON.stringify(rows) })
  if (!saved.ok) console.error('cache non aggiornata', saved.status)
}

async function search(query: string, offset: number): Promise<Track[]> {
  const params = new URLSearchParams({ q: query, type: 'track', market: 'IT', limit: String(PAGE), offset: String(offset) })
  const data = await spotify<{ tracks: { items: SpotifyTrack[] } }>(`/search?${params}`)
  const tracks = (data?.tracks.items ?? []).map((item) => toTrack(item))
  await remember(tracks)
  return tracks
}

async function read(ids: string[]): Promise<Track[]> {
  // I dati scaduti si eliminano, non solo si ignorano.
  await database(`?expires_at=lt.${new Date().toISOString()}`, { method: 'DELETE' })
  const cached = await database(`?track_id=in.(${ids.join(',')})`)
  const rows = cached.ok ? ((await cached.json()) as CacheRow[]) : []
  const known = rows.map(({ track_id: id, title, artist, album, cover_url: cover }) => ({ id, title, artist, album, cover }))
  const missing = ids.filter((id) => !known.some((track) => track.id === id))
  // Spotify non permette più di leggere tanti brani con una sola richiesta.
  const found = await Promise.all(
    missing.map(async (id) => {
      const item = await spotify<SpotifyTrack>(`/tracks/${id}?market=IT`)
      return item && toTrack(item, id)
    }),
  )
  const fresh = found.filter((track) => track !== null)
  await remember(fresh)
  return [...known, ...fresh]
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
}
const reply = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  try {
    if (!(await isMember(request))) return reply({ error: 'not_allowed' }, 401)
    const input = (await request.json().catch(() => null)) as { query?: unknown; offset?: unknown; ids?: unknown } | null
    if (Array.isArray(input?.ids)) {
      const ids = [...new Set(input.ids)].filter((id): id is string => typeof id === 'string' && TRACK_ID.test(id))
      if (ids.length === 0 || ids.length > MAX_IDS) return reply({ error: 'bad_request' }, 400)
      return reply({ tracks: await read(ids) })
    }
    const query = typeof input?.query === 'string' ? input.query.trim().slice(0, 100) : ''
    const offset = Number(input?.offset ?? 0)
    if (!query || !Number.isInteger(offset) || offset < 0 || offset > 90) return reply({ error: 'bad_request' }, 400)
    return reply({ tracks: await search(query, offset) })
  } catch (error) {
    if (error instanceof Failure) {
      return reply({ error: error.code }, error.status, error.retryAfter ? { 'Retry-After': error.retryAfter } : {})
    }
    console.error(error instanceof Error ? error.message : 'errore')
    return reply({ error: 'unexpected' }, 500)
  }
})

export {}
