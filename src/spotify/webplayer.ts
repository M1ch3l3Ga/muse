import { getAccessToken } from './auth'

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js'
const PLAY_URL = 'https://api.spotify.com/v1/me/player/play'

interface SdkTrack {
  id: string | null
  name: string
  artists: { name: string }[]
  /** Non documentato: c'è quando Spotify sostituisce un brano con una versione equivalente. */
  linked_from?: { id: string | null }
}

interface SdkState {
  track_window: { current_track: SdkTrack | null }
  paused: boolean
  position: number
  duration: number
}

interface SdkPlayer {
  addListener(event: string, callback: (payload: never) => void): void
  connect(): Promise<boolean>
  disconnect(): void
  togglePlay(): Promise<void>
  nextTrack(): Promise<void>
  previousTrack(): Promise<void>
  activateElement(): Promise<void>
}

type SdkGlobal = typeof globalThis & {
  Spotify?: {
    Player: new (options: {
      name: string
      getOAuthToken: (callback: (token: string) => void) => void
      enableMediaSession: boolean
    }) => SdkPlayer
  }
  onSpotifyWebPlaybackSDKReady?: () => void
}

export interface PlayerView {
  status: 'loading' | 'ready' | 'failed'
  message: string | null
  /** Brano avviato da qui; null se la musica suona altrove o è ferma. */
  trackId: string | null
  title: string
  artist: string
  paused: boolean
  position: number
  duration: number
  /** Momento a cui si riferisce `position`, in ms. */
  at: number
}

export const initialView: PlayerView = {
  status: 'loading',
  message: null,
  trackId: null,
  title: '',
  artist: '',
  paused: true,
  position: 0,
  duration: 0,
  at: 0,
}

let sdk: Promise<void> | null = null

function loadSdk(): Promise<void> {
  const global = globalThis as SdkGlobal
  if (global.Spotify) return Promise.resolve()
  sdk ??= new Promise<void>((resolve, reject) => {
    global.onSpotifyWebPlaybackSDKReady = resolve
    const script = document.createElement('script')
    script.src = SDK_URL
    script.onerror = () => {
      sdk = null
      script.remove()
      reject(new Error('player non scaricato'))
    }
    document.head.append(script)
  })
  return sdk
}

export interface WebPlayer {
  /** Va chiamata direttamente da un tocco: iOS non avvia l'audio in altro modo. */
  toggle(trackIds: string[]): Promise<void>
  skip(step: 1 | -1): Promise<void>
  close(): void
}

export function createWebPlayer(onChange: (view: PlayerView) => void): WebPlayer {
  let view = initialView
  let player: SdkPlayer | null = null
  let deviceId: string | null = null
  let requested: string[] = []
  let closed = false

  const update = (patch: Partial<PlayerView>) => {
    if (closed) return
    view = { ...view, ...patch }
    onChange(view)
  }
  const fail = (prefix: string) => (error: { message: string }) =>
    update({ status: 'failed', message: `${prefix} (${error.message}).` })

  async function start(): Promise<void> {
    await loadSdk()
    if (closed) return
    const { Player } = (globalThis as SdkGlobal).Spotify!
    player = new Player({
      name: 'MUSE',
      getOAuthToken: (callback) => {
        getAccessToken().then(callback, () =>
          update({ status: 'failed', message: 'Collega di nuovo Spotify per usare il player.' }),
        )
      },
      enableMediaSession: true,
    })
    player.addListener('ready', (event: { device_id: string }) => {
      deviceId = event.device_id
      update({ status: 'ready', message: null })
    })
    player.addListener('not_ready', () => {
      deviceId = null
      update({ status: 'loading', message: 'Player scollegato, riprovo.' })
    })
    player.addListener('player_state_changed', (state: SdkState | null) => {
      if (!state) return update({ trackId: null, paused: true })
      const { paused, position, duration } = state
      const now = state.track_window.current_track
      const trackId =
        requested.length === 1 ? requested[0] : (requested.find((id) => id === now?.id || id === now?.linked_from?.id) ?? now?.id ?? '')
      update({
        trackId: requested.length ? trackId : null,
        title: now?.name ?? '',
        artist: now?.artists.map((artist) => artist.name).join(', ') ?? '',
        paused,
        position,
        duration,
        at: Date.now(),
      })
    })
    player.addListener('autoplay_failed', () =>
      update({ message: 'L’iPhone ha bloccato l’avvio: tocca di nuovo Ascolta.' }),
    )
    player.addListener('playback_error', (error: { message: string }) =>
      update({ message: `Riproduzione non riuscita (${error.message}).` }),
    )
    player.addListener('account_error', fail('Per il player serve Spotify Premium'))
    player.addListener('authentication_error', fail('Spotify non ha accettato l’accesso al player'))
    player.addListener('initialization_error', fail('Il player non funziona in questo browser'))
    if (!(await player.connect())) fail('Player non collegato')({ message: 'connessione rifiutata' })
  }

  start().catch((error: unknown) =>
    fail('Player non disponibile')({ message: error instanceof Error ? error.message : 'errore' }),
  )

  return {
    async toggle(trackIds) {
      if (!player || !deviceId) return
      try {
        // Prima di ogni attesa, altrimenti il tocco non vale più.
        const activated = player.activateElement()
        if (view.trackId !== null && String(requested) === String(trackIds)) return await player.togglePlay()
        await activated
        requested = trackIds
        update({ message: null })
        const response = await fetch(`${PLAY_URL}?device_id=${encodeURIComponent(deviceId)}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${await getAccessToken()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: trackIds.map((id) => `spotify:track:${id}`) }),
        })
        if (!response.ok) update({ message: `Avvio non riuscito (HTTP ${response.status}).` })
      } catch (error) {
        update({
          message: `Avvio non riuscito (${error instanceof Error ? error.message : 'errore'}).`,
        })
      }
    },
    async skip(step) {
      await (step > 0 ? player?.nextTrack() : player?.previousTrack())
    },
    close() {
      closed = true
      player?.disconnect()
    },
  }
}
