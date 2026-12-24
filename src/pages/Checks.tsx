import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isInstalled,
  isPushSupported,
  subscribe,
  vapidPublicKey,
  type PushResult,
} from '../push/subscribe'
import {
  authorizedAt,
  clientId,
  completeLogin,
  disconnect,
  startLogin,
  type LoginResult,
} from '../spotify/auth'
import { fetchNowPlaying, trackUrl, type NowPlaying } from '../spotify/player'
import { createWebPlayer, initialView, type WebPlayer } from '../spotify/webplayer'

export function Checks() {
  return (
    <>
      <h1 tabIndex={-1}>Prove tecniche</h1>
      <p className="small">Da fare sull’iPhone. L’elenco completo è nel README del progetto.</p>
      <InstallCard />
      <SpotifyCard />
      <PushCard />
    </>
  )
}

function InstallCard() {
  return (
    <section className="box">
      <h2>1. App su Home</h2>
      {isInstalled() ? (
        <p>Aperta dalla schermata Home.</p>
      ) : (
        <p>
          Sei nel browser. In Safari tocca Condividi, poi “Aggiungi alla schermata Home”, e riapri
          l’app dalla nuova icona prima di continuare.
        </p>
      )}
    </section>
  )
}

function loginMessage(login: LoginResult): string | null {
  switch (login.kind) {
    case 'none':
    case 'connected':
      return null
    case 'denied':
      return 'Hai annullato il collegamento con Spotify.'
    case 'lost-context':
      return 'Il login è tornato in una finestra diversa da quella di partenza. Annotalo: la prova del login è fallita.'
    case 'failed':
      return `Collegamento non riuscito (${login.detail}).`
  }
}

function nowMessage(now: Exclude<NowPlaying, { kind: 'track' }>): string {
  switch (now.kind) {
    case 'nothing':
      return 'Nessun brano in ascolto. Avviane uno in Spotify e torna qui.'
    case 'unsupported':
      return `Stai ascoltando un contenuto non supportato (${now.what}).`
    case 'reconnect':
      return 'Il collegamento con Spotify è scaduto. Collegalo di nuovo.'
    case 'forbidden':
      return 'Spotify ha rifiutato l’accesso (403). Questo account potrebbe non essere tra gli utenti autorizzati dell’app.'
    case 'rate-limited':
      return `Troppe richieste a Spotify. Riprova tra ${now.seconds} secondi.`
    case 'error':
      return `Lettura non riuscita (${now.detail}).`
  }
}

function SpotifyCard() {
  const [login, setLogin] = useState<LoginResult | null>(null)
  const [connectedAt, setConnectedAt] = useState(authorizedAt)
  const [now, setNow] = useState<NowPlaying | null>(null)
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)

  const update = useCallback(async () => {
    if (!authorizedAt()) return
    const result = await fetchNowPlaying()
    setNow(result)
    setCheckedAt(new Date())
    setConnectedAt(authorizedAt())
  }, [])

  useEffect(() => {
    void completeLogin().then((result) => {
      setLogin(result)
      setConnectedAt(authorizedAt())
      void update()
    })
    const onVisible = () => {
      if (document.visibilityState === 'visible') void update()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [update])

  if (!clientId) {
    return (
      <section className="box">
        <h2>2. Spotify</h2>
        <p>Manca VITE_SPOTIFY_CLIENT_ID nella configurazione.</p>
      </section>
    )
  }

  const message = login && loginMessage(login)
  return (
    <section className="box">
      <h2>2. Spotify</h2>
      <div role="status" className="stack">
        {message && <p className="warning">{message}</p>}
        {now && now.kind !== 'track' && <p>{nowMessage(now)}</p>}
      </div>
      {now?.kind === 'track' && (
        <>
          <div className="track">
            {now.track.coverUrl && <img src={now.track.coverUrl} alt="" />}
            <div>
              <p className="label">{now.track.playing ? 'Stai ascoltando' : 'In pausa'} su Spotify</p>
              <p className="title">{now.track.title}</p>
              <p>{now.track.artist}</p>
            </div>
          </div>
          <h3>Player A: dentro l’app</h3>
          <Player trackId={now.track.id} />
          <h3>Player B: riquadro Spotify</h3>
          <Embed key={now.track.id} trackId={now.track.id} />
          <a className="button secondary" href={trackUrl(now.track.id)} target="_blank" rel="noopener">
            Apri su Spotify
          </a>
        </>
      )}
      {checkedAt && <p className="small">Ultima lettura: {checkedAt.toLocaleTimeString('it-IT')}</p>}
      {connectedAt ? (
        <>
          <p className="small">Collegato il {connectedAt.toLocaleDateString('it-IT')}</p>
          <button className="secondary" onClick={() => void update()}>
            Rileggi il brano
          </button>
          <button
            className="secondary"
            onClick={() => {
              disconnect()
              setConnectedAt(null)
              setNow(null)
              setCheckedAt(null)
            }}
          >
            Scollega Spotify
          </button>
        </>
      ) : (
        <button disabled={!login} onClick={() => void startLogin()}>
          Collega Spotify
        </button>
      )}
    </section>
  )
}

/** Si carica solo su richiesta: il riquadro contatta Spotify appena compare. */
function Embed({ trackId }: { trackId: string }) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <button className="secondary" onClick={() => setOpen(true)}>
        Mostra il riquadro
      </button>
    )
  }
  return (
    <iframe
      title="Player Spotify"
      src={`https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}`}
      height="152"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen"
    />
  )
}

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function Player({ trackId }: { trackId: string }) {
  const [view, setView] = useState(initialView)
  const [time, setTime] = useState(Date.now)
  const player = useRef<WebPlayer | null>(null)

  useEffect(() => {
    const created = createWebPlayer(setView)
    player.current = created
    return () => created.close()
  }, [])

  const active = view.trackId === trackId
  const playing = active && !view.paused
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setTime(Date.now()), 500)
    return () => clearInterval(timer)
  }, [playing])

  const elapsed = playing ? Math.max(0, time - view.at) : 0
  const position = active ? Math.min(view.position + elapsed, view.duration) : 0
  return (
    <>
      {view.status !== 'failed' && (
        <button disabled={view.status !== 'ready'} onClick={() => void player.current?.toggle(trackId)}>
          {view.status !== 'ready' ? 'Preparo il player…' : playing ? 'Pausa' : 'Ascolta qui'}
        </button>
      )}
      {active && (
        <div className="progress">
          <progress aria-label="Avanzamento del brano" max={view.duration || 1} value={position} />
          <span className="small">
            {clock(position)} di {clock(view.duration)}
          </span>
        </div>
      )}
      <p role="status" className="warning">
        {view.message}
      </p>
    </>
  )
}

function pushMessage(result: PushResult): string {
  switch (result.kind) {
    case 'subscribed':
      return 'Notifiche attive. Copia l’iscrizione e mandala al PC per la prova.'
    case 'unsupported':
      return 'Le notifiche non sono disponibili qui.'
    case 'denied':
      return 'Permesso negato. Si cambia in Impostazioni di iOS, Notifiche, MUSE.'
    case 'failed':
      return `Attivazione non riuscita (${result.detail}).`
  }
}

function PushCard() {
  const [result, setResult] = useState<PushResult | null>(null)
  const [copied, setCopied] = useState(false)

  let body
  if (!vapidPublicKey) {
    body = <p>Manca VITE_VAPID_PUBLIC_KEY nella configurazione.</p>
  } else if (!isPushSupported()) {
    body = <p>Non disponibili qui: servono iOS 16.4 o successivo e l’app aperta dalla Home.</p>
  } else {
    body = (
      <>
        <button
          onClick={async () => {
            setCopied(false)
            setResult(await subscribe())
          }}
        >
          Attiva le notifiche
        </button>
        <p role="status">{result && pushMessage(result)}</p>
        {result?.kind === 'subscribed' && (
          <>
            <textarea readOnly rows={4} aria-label="Iscrizione alle notifiche" value={result.json} />
            <button
              className="secondary"
              onClick={() =>
                navigator.clipboard.writeText(result.json).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? 'Copiata' : 'Copia l’iscrizione'}
            </button>
          </>
        )}
      </>
    )
  }
  return (
    <section className="box">
      <h2>3. Notifiche</h2>
      {body}
    </section>
  )
}
