import { getAccessToken, ReconnectError } from './auth'

const URL_NOW = 'https://api.spotify.com/v1/me/player/currently-playing'
const DEFAULT_RETRY_S = 30

export interface Track {
  id: string
  title: string
  artist: string
  coverUrl: string | null
  playing: boolean
}

export type NowPlaying =
  | { kind: 'track'; track: Track }
  | { kind: 'nothing' }
  | { kind: 'unsupported'; what: 'podcast' | 'pubblicità' | 'file locale' }
  | { kind: 'reconnect' }
  | { kind: 'forbidden' }
  | { kind: 'rate-limited'; seconds: number }
  | { kind: 'error'; detail: string }

interface ApiResponse {
  is_playing?: boolean
  currently_playing_type?: string
  item?: {
    id: string | null
    name: string
    is_local?: boolean
    artists?: { name: string }[]
    album?: { images?: { url: string; width: number | null }[] }
  } | null
}

export function trackUrl(id: string): string {
  return `https://open.spotify.com/track/${encodeURIComponent(id)}`
}

export function parseNowPlaying(data: ApiResponse): NowPlaying {
  if (data.currently_playing_type === 'episode') return { kind: 'unsupported', what: 'podcast' }
  if (data.currently_playing_type === 'ad') return { kind: 'unsupported', what: 'pubblicità' }
  const item = data.item
  if (!item) return { kind: 'nothing' }
  if (item.is_local || !item.id) return { kind: 'unsupported', what: 'file locale' }
  const images = item.album?.images ?? []
  // Dalla più grande alla più piccola: basta la più piccola da almeno 200 px.
  const cover = images.filter((image) => (image.width ?? 0) >= 200).at(-1) ?? images[0]
  return {
    kind: 'track',
    track: {
      id: item.id,
      title: item.name,
      artist: (item.artists ?? []).map((artist) => artist.name).join(', '),
      coverUrl: cover?.url ?? null,
      playing: data.is_playing ?? false,
    },
  }
}

let blockedUntil = 0
let running: Promise<NowPlaying> | null = null

async function request(): Promise<NowPlaying> {
  const wait = Math.ceil((blockedUntil - Date.now()) / 1000)
  if (wait > 0) return { kind: 'rate-limited', seconds: wait }
  try {
    const call = async (force: boolean) =>
      fetch(URL_NOW, {
        headers: { Authorization: `Bearer ${await getAccessToken(force)}` },
        cache: 'no-store',
      })
    let response = await call(false)
    if (response.status === 401) response = await call(true)
    if (response.status === 204) return { kind: 'nothing' }
    if (response.status === 401) return { kind: 'reconnect' }
    if (response.status === 403) return { kind: 'forbidden' }
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After')) || DEFAULT_RETRY_S
      blockedUntil = Date.now() + seconds * 1000
      return { kind: 'rate-limited', seconds }
    }
    if (!response.ok) return { kind: 'error', detail: `HTTP ${response.status}` }
    return parseNowPlaying((await response.json()) as ApiResponse)
  } catch (error) {
    if (error instanceof ReconnectError) return { kind: 'reconnect' }
    return { kind: 'error', detail: error instanceof Error ? error.message : 'sconosciuto' }
  }
}

/** Le chiamate contemporanee condividono la stessa richiesta. */
export function fetchNowPlaying(): Promise<NowPlaying> {
  running ??= request().finally(() => {
    running = null
  })
  return running
}
