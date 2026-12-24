import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Form } from '../account/form'
import { useCircle } from '../circle'
import { Back, Chips, Cover, SongRow, trackTitle } from '../parts'
import { authorizedAt } from '../spotify/auth'
import { trackUrl } from '../spotify/player'
import { createWebPlayer, initialView, type WebPlayer } from '../spotify/webplayer'
import { TRACK_ID, useTrack } from '../tracks'
import { MOODS } from './Recommendations'

function NoSong() {
  return (
    <>
      <h1 tabIndex={-1}>Brano non trovato</h1>
      <Back to="/discover">Cerca una canzone</Back>
    </>
  )
}

export function Song() {
  const { track: id = '' } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  if (!TRACK_ID.test(id)) return <NoSong />
  return (
    <>
      <button className="text" onClick={() => navigate(-1)}>
        Indietro
      </button>
      <SongDetails id={id} />
      <Link className="button" to={`/brano/${id}/consiglia`}>
        Consiglia a un amico
      </Link>
      <Link className="button secondary" to={`/brano/${id}/condividi${search}`}>
        Condividi
      </Link>
    </>
  )
}

function SongDetails({ id }: { id: string }) {
  const track = useTrack(id)
  return (
    <>
      <Cover track={track} large />
      <div>
        <h1 tabIndex={-1}>{trackTitle(track)}</h1>
        {track && (
          <>
            <p>{track.artist}</p>
            <p className="small">{track.album}</p>
          </>
        )}
      </div>
      <Listen key={id} id={id} />
    </>
  )
}

/** Con Spotify collegato si prova il brano intero; altrimenti resta l'anteprima di Spotify. */
export function Listen({ id }: { id: string }) {
  const [full, setFull] = useState(() => authorizedAt() !== null)
  return (
    <div className="box">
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

function Player({ trackId, giveUp }: { trackId: string; giveUp: () => void }) {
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
      {view.status === 'failed' ? (
        <button className="secondary" onClick={giveUp}>
          Usa l’anteprima
        </button>
      ) : (
        <button disabled={view.status !== 'ready'} onClick={() => void player.current?.toggle(trackId)}>
          {view.status !== 'ready' ? 'Preparo il player…' : playing ? 'Pausa' : 'Ascolta'}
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
      <div role="status" className="stack">
        {view.message && <p className="warning">{view.message}</p>}
      </div>
    </>
  )
}

type Audience = 'friends' | 'direct' | 'private' | `group:${string}`

export function Share() {
  const { track: id = '' } = useParams()
  const { search } = useLocation()
  const { friends, groups, reload } = useCircle()
  const navigate = useNavigate()
  const preset = groups.find((g) => g.id === new URLSearchParams(search).get('gruppo'))
  const [audience, setAudience] = useState<Audience>(preset ? `group:${preset.id}` : 'friends')
  const [to, setTo] = useState<string[]>([])
  if (!TRACK_ID.test(id)) return <NoSong />
  const options: [Audience, string][] = [
    ['friends', 'Tutti gli amici'],
    ...groups.map((g): [Audience, string] => [`group:${g.id}`, g.name]),
    ['direct', 'Scegli chi'],
    ['private', 'Solo io'],
  ]
  const group = audience.startsWith('group:') ? audience.slice(6) : null
  return (
    <>
      <h1 tabIndex={-1}>Condividi</h1>
      <SongRow id={id} />
      <Form
        action="Condividi"
        disabled={audience === 'direct' && to.length === 0}
        submit={async (values) => {
          const { data, error } = await supabase().rpc('share_song', {
            track: id,
            message: values.message,
            visibility: group ? 'group' : audience,
            in_group: group,
            recipients: audience === 'direct' ? to : null,
          })
          if (error) return errorText(error)
          await reload()
          navigate(group ? `/gruppi/${group}` : audience === 'private' ? `/canzoni/${data as string}` : '/', { replace: true })
          return null
        }}
      >
        <Area label="Perché proprio questa? (facoltativo)" name="message" maxLength={280} placeholder="Un ricordo, un pensiero…" />
        <h2>Chi può vederla</h2>
        <Chips label="Chi può vederla" options={options} chosen={(v) => v === audience} toggle={setAudience} />
        {audience === 'direct' && <FriendChips to={to} setTo={setTo} />}
        {audience === 'friends' && friends.length === 0 && <p className="small">Non hai ancora amici: per ora la vedi solo tu.</p>}
      </Form>
      <Back to={`/brano/${id}${search}`}>Annulla</Back>
    </>
  )
}

const flip = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

function FriendChips({ to, setTo }: { to: string[]; setTo: (to: string[]) => void }) {
  const { friends } = useCircle()
  if (friends.length === 0) {
    return (
      <p>
        Serve almeno un amico.{' '}
        <Link className="link-inline" to="/amici">
          Trova amici
        </Link>
      </p>
    )
  }
  return (
    <Chips label="A chi" options={friends.map((p) => [p.id, p.name])} chosen={(v) => to.includes(v)} toggle={(v) => setTo(flip(to, v))} />
  )
}

export function Advise() {
  const { track: id = '' } = useParams()
  const { reload } = useCircle()
  const navigate = useNavigate()
  const [to, setTo] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  if (!TRACK_ID.test(id)) return <NoSong />
  return (
    <>
      <h1 tabIndex={-1}>Consiglia</h1>
      <SongRow id={id} />
      <Form
        action="Invia il consiglio"
        disabled={to.length === 0 || tags.length === 0}
        submit={async (values) => {
          const { data, error } = await supabase().rpc('recommend_song', { track: id, message: values.message, tags, recipients: to })
          if (error) return errorText(error)
          await reload()
          navigate(`/consigli/${data as string}`, { replace: true })
          return null
        }}
      >
        <h2>A chi</h2>
        <FriendChips to={to} setTo={setTo} />
        <div>
          <h2>Che mood ha</h2>
          <p className="small" role="status">
            Da 1 a 3 tag{tags.length > 0 && `, ${tags.length} ${tags.length === 1 ? 'scelto' : 'scelti'}`}
          </p>
        </div>
        <Chips
          label="Mood"
          options={MOODS.map((mood) => [mood, mood])}
          chosen={(v) => tags.includes(v)}
          toggle={(v) => (tags.includes(v) || tags.length < 3) && setTags(flip(tags, v))}
        />
        <Area label="Perché proprio questa? (facoltativo)" name="message" maxLength={280} placeholder="Un ricordo, un pensiero…" />
      </Form>
      <Back to={`/brano/${id}`}>Annulla</Back>
    </>
  )
}
