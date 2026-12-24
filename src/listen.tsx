import { useEffect, useRef, useState } from 'react'
import { Message } from './parts'
import { authorizedAt } from './spotify/auth'
import { trackUrl } from './spotify/player'
import { SpotifyLogo } from './ui'
import { createWebPlayer, initialView, type WebPlayer } from './spotify/webplayer'

/** Con Spotify collegato si prova il brano intero; altrimenti resta l'anteprima di Spotify. */
export function Listen({ id }: { id: string }) {
  const [full, setFull] = useState(() => authorizedAt() !== null)
  return (
    <div className="box">
      <SpotifyLogo />
      {full ? <Player trackId={id} giveUp={() => setFull(false)} /> : <Preview id={id} />}
      <a className="button secondary" href={trackUrl(id)} target="_blank" rel="noopener">
        Apri su Spotify
      </a>
    </div>
  )
}

/** Si carica solo su richiesta: il riquadro contatta Spotify appena compare. */
function Preview({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  if (open) {
    return (
      <iframe
        title="Player Spotify"
        src={`https://open.spotify.com/embed/track/${encodeURIComponent(id)}`}
        height="152"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen"
      />
    )
  }
  return (
    <>
      <button className="secondary" onClick={() => setOpen(true)}>
        Ascolta l’anteprima
      </button>
      <p className="small">Per il brano intero servono Spotify Premium e il collegamento dal profilo.</p>
    </>
  )
}

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** Il player di Spotify dentro MUSE, per un brano o per un elenco in sequenza. */
function usePlayer() {
  const [view, setView] = useState(initialView)
  const [time, setTime] = useState(Date.now)
  const player = useRef<WebPlayer | null>(null)
  useEffect(() => {
    const created = createWebPlayer(setView)
    player.current = created
    return () => created.close()
  }, [])
  const active = view.trackId !== null
  const playing = active && !view.paused
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setTime(Date.now()), 500)
    return () => clearInterval(timer)
  }, [playing])
  const elapsed = playing ? Math.max(0, time - view.at) : 0
  return { view, player, active, playing, position: active ? Math.min(view.position + elapsed, view.duration) : 0 }
}

function Progress({ position, duration }: { position: number; duration: number }) {
  return (
    <div className="progress">
      <progress aria-label="Avanzamento del brano" max={duration || 1} value={position} />
      <span className="small">
        {clock(position)} di {clock(duration)}
      </span>
    </div>
  )
}

function Player({ trackId, giveUp }: { trackId: string; giveUp: () => void }) {
  const { view, player, active, playing, position } = usePlayer()
  return (
    <>
      {view.status === 'failed' ? (
        <button className="secondary" onClick={giveUp}>
          Usa l’anteprima
        </button>
      ) : (
        <button disabled={view.status !== 'ready'} onClick={() => void player.current?.toggle([trackId])}>
          {view.status !== 'ready' ? 'Preparo il player…' : playing ? 'Pausa' : 'Ascolta'}
        </button>
      )}
      {active && <Progress position={position} duration={view.duration} />}
      <Message>{view.message}</Message>
    </>
  )
}

const NO_QUEUE = 'Qui puoi ascoltare l’anteprima di ogni canzone, toccandola. Per ascoltarla tutta di seguito servono Spotify Premium e il collegamento dal profilo.'

/** Una playlist dall'inizio alla fine. */
export function ListenAll({ ids }: { ids: string[] }) {
  if (authorizedAt() === null) return <p className="small">{NO_QUEUE}</p>
  return <Queue ids={ids} />
}

function Queue({ ids }: { ids: string[] }) {
  const { view, player, active, playing, position } = usePlayer()
  // La sequenza resta quella di quando è partita, anche se intanto la playlist cambia.
  const [queue, setQueue] = useState(ids)
  const at = queue.indexOf(view.trackId ?? '')
  if (view.status === 'failed') {
    return (
      <>
        <Message>{view.message}</Message>
        <p className="small">{NO_QUEUE}</p>
      </>
    )
  }
  return (
    <div className="box">
      <SpotifyLogo />
      {active && (
        <p>
          <b>{view.title}</b>
          <br />
          {view.artist}
          {at >= 0 && `, ${at + 1} di ${queue.length}`}
        </p>
      )}
      <button
        disabled={view.status !== 'ready'}
        onClick={() => {
          const list = active ? queue : ids
          setQueue(list)
          void player.current?.toggle(list)
        }}
      >
        {view.status !== 'ready' ? 'Preparo il player…' : playing ? 'Pausa' : active ? 'Riprendi' : 'Ascolta tutta'}
      </button>
      {active && (
        <>
          <Progress position={position} duration={view.duration} />
          <div className="pair">
            <button className="secondary" disabled={at === 0} onClick={() => void player.current?.skip(-1)}>
              Precedente
            </button>
            <button className="secondary" disabled={at === queue.length - 1} onClick={() => void player.current?.skip(1)}>
              Successiva
            </button>
          </div>
        </>
      )}
      <Message>{view.message}</Message>
    </div>
  )
}
