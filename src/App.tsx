import { useCallback, useEffect, useState } from 'react'
import {
  isInstalled,
  isPushSupported,
  subscribe,
  vapidPublicKey,
  type PushResult,
} from './push/subscribe'
import {
  authorizedAt,
  clientId,
  completeLogin,
  disconnect,
  startLogin,
  type LoginResult,
} from './spotify/auth'
import { fetchNowPlaying, trackUrl, type NowPlaying } from './spotify/player'

export function App() {
  return (
    <main>
      <header>
        <h1>Senti questa</h1>
        <p>Prova tecnica: tre controlli da fare sull’iPhone.</p>
      </header>
      <InstallCard />
      <SpotifyCard />
      <PushCard />
    </main>
  )
}

function InstallCard() {
  return (
    <section>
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
      <section>
        <h2>2. Spotify</h2>
        <p>Manca VITE_SPOTIFY_CLIENT_ID nella configurazione.</p>
      </section>
    )
  }

  const message = login && loginMessage(login)
  return (
    <section>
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
          <a className="button" href={trackUrl(now.track.id)} target="_blank" rel="noopener">
            Apri in Spotify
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

function pushMessage(result: PushResult): string {
  switch (result.kind) {
    case 'subscribed':
      return 'Notifiche attive. Copia l’iscrizione e mandala al PC per la prova.'
    case 'unsupported':
      return 'Le notifiche non sono disponibili qui.'
    case 'denied':
      return 'Permesso negato. Si cambia in Impostazioni di iOS, Notifiche, Senti questa.'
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
    <section>
      <h2>3. Notifiche</h2>
      {body}
    </section>
  )
}
