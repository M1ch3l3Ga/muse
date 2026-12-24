import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Back, Message } from '../parts'
import {
  authorizedAt,
  clientId,
  completeLogin,
  disconnect,
  hasScopes,
  isLoginReturn,
  LIBRARY_SCOPES,
  startLogin,
  type LoginResult,
} from '../spotify/auth'
import { spotifyMessage } from '../spotify/api'
import { isSaved, setSaved } from '../spotify/library'

function loginMessage(login: LoginResult): string | null {
  switch (login.kind) {
    case 'none':
    case 'connected':
      return null
    case 'denied':
      return 'Hai annullato il collegamento con Spotify.'
    case 'lost-context':
      return 'Il collegamento è tornato in una finestra diversa da quella di partenza. Riprova da qui.'
    case 'failed':
      return `Collegamento non riuscito (${login.detail}).`
  }
}

/** Collegamento dell'account Spotify. Qui si torna sempre dopo l'autorizzazione. */
export function Spotify() {
  const [login, setLogin] = useState<LoginResult | null>(() => (isLoginReturn() ? null : { kind: 'none' }))
  const [connectedAt, setConnectedAt] = useState(authorizedAt)
  const navigate = useNavigate()

  useEffect(() => {
    if (login) return
    void completeLogin().then((result) => {
      setLogin(result)
      setConnectedAt(authorizedAt())
      if (result.kind === 'connected' && result.back) navigate(result.back, { replace: true })
    })
  }, [login, navigate])

  return (
    <>
      <h1 tabIndex={-1}>Spotify</h1>
      <Message>{login && loginMessage(login)}</Message>
      {!clientId ? (
        <p>Manca VITE_SPOTIFY_CLIENT_ID nella configurazione.</p>
      ) : !login ? (
        <p role="status">Concludo il collegamento…</p>
      ) : connectedAt ? (
        <>
          <p>Collegato dal {connectedAt.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
          <p className="small">Con Spotify Premium ascolti i brani interi in MUSE. Dopo 180 giorni il collegamento va rifatto.</p>
          <button
            className="secondary"
            onClick={() => {
              disconnect()
              setConnectedAt(null)
            }}
          >
            Scollega Spotify
          </button>
        </>
      ) : (
        <>
          <p>Serve per ascoltare i brani interi, con Premium, salvarli nei Brani che ti piacciono, trasferire le playlist e mandare con 💌 ciò che stai ascoltando.</p>
          <p className="small">Senza collegamento puoi comunque cercare, condividere e sentire le anteprime.</p>
          <button onClick={() => void startLogin()}>Collega Spotify</button>
        </>
      )}
      <Back to="/profile">Torna al profilo</Back>
    </>
  )
}

/** Aggiunge o toglie il brano dai "Brani che ti piacciono" di chi usa MUSE. */
export function SaveToSpotify({ id, explain }: { id: string; explain?: boolean }) {
  const connected = authorizedAt() !== null
  const allowed = connected && hasScopes(LIBRARY_SCOPES)
  const { pathname } = useLocation()
  const [saved, setState] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const attempt = async (action: () => Promise<boolean>) => {
    setBusy(true)
    setMessage(null)
    try {
      setState(await action())
    } catch (error) {
      setMessage(spotifyMessage(error))
    }
    setBusy(false)
  }

  useEffect(() => {
    if (!allowed) return
    let current = true
    // Se il controllo iniziale non riesce il pulsante resta usabile.
    isSaved(id).then((value) => current && setState(value), () => {})
    return () => {
      current = false
    }
  }, [allowed, id])

  if (!connected) {
    return explain ? (
      <p className="small">
        Per salvarla nei Brani che ti piacciono{' '}
        <Link className="link-inline" to="/profile/spotify">
          collega Spotify
        </Link>
        .
      </p>
    ) : null
  }
  return (
    <>
      <button
        className="text"
        disabled={busy}
        aria-pressed={saved ?? false}
        onClick={() =>
          // Il permesso si chiede solo al primo uso, poi si torna qui.
          allowed
            ? void attempt(async () => {
                await setSaved(id, !saved)
                return !saved
              })
            : void startLogin(pathname, LIBRARY_SCOPES)
        }
      >
        {saved ? '✓ Nei Brani che ti piacciono' : '+ Aggiungi ai Brani che ti piacciono'}
      </button>
      <Message>{message}</Message>
    </>
  )
}
