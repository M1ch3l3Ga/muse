import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { FriendChips } from '../audience'
import { useCircle } from '../circle'
import { useItem, useRows } from '../contents'
import { Listen } from '../listen'
import { ago, Avatar, Back, Message, SongCover, SongRow, trackTitle } from '../parts'
import { PickerPage } from '../search'
import { authorizedAt } from '../spotify/auth'
import { fetchNowPlaying, type NowPlaying } from '../spotify/player'
import { useTrack } from '../tracks'

interface Heart {
  id: string
  owner: string
  created_at: string
  hearts: { track_id: string }
  content_recipients: { user_id: string }[]
}
const FIELDS = 'id, owner, created_at, hearts(track_id), content_recipients(user_id)'

function why(now: NowPlaying | undefined, connected: boolean): string {
  if (!connected) return 'Spotify non è collegato. Scegli tu una canzone.'
  switch (now?.kind) {
    case undefined:
      return 'Guardo che cosa stai ascoltando…'
    case 'unsupported':
      return `Stai ascoltando ${now.what === 'pubblicità' ? 'una pubblicità' : `un ${now.what}`}: scegli tu una canzone.`
    case 'reconnect':
      return 'Il collegamento con Spotify è scaduto: rifallo dal profilo, oppure scegli tu una canzone.'
    case 'forbidden':
      return 'Spotify non permette a questo account di leggere il brano in ascolto. Scegli tu una canzone.'
    case 'nothing':
      return 'Nessun brano in ascolto su Spotify. Scegli tu una canzone.'
    default:
      return 'Spotify non risponde. Riprova tra poco, oppure scegli tu una canzone.'
  }
}

export function Hearts() {
  const { friends, stamp, reload } = useCircle()
  const [params, setParams] = useSearchParams()
  const reply = params.get('risposta')
  const [to, setTo] = useState(() => friends.map((p) => p.id).filter((id) => id === params.get('a')))
  const [chosen, setChosen] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [now, setNow] = useState<NowPlaying>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const connected = authorizedAt() !== null

  // Si rilegge anche quando si torna in MUSE dopo aver cambiato canzone.
  useEffect(() => {
    if (connected) void fetchNowPlaying().then(setNow)
  }, [connected, stamp])

  const playing = now?.kind === 'track' ? now.track : null
  const track = chosen ?? playing?.id ?? null

  const send = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const { error } = await supabase().rpc('send_heart', { track, recipients: to, reply_to: reply })
      if (error) setMessage(errorText(error))
      else {
        setMessage('❤️ Inviato')
        setTo([])
        setChosen(null)
        setParams({}, { replace: true })
      }
    } catch {
      setMessage('Connessione non riuscita. Riprova.')
    }
    await reload()
    setBusy(false)
  }

  return (
    <PickerPage
      open={picking}
      close={() => setPicking(false)}
      pick={(id) => {
        setChosen(id)
        setPicking(false)
      }}
    >
      <h1 className="heart-title" tabIndex={-1}>
        💌
      </h1>
      {track ? (
        <>
          <p className="small">{chosen ? 'Scelta da te' : playing?.playing ? 'In ascolto su Spotify' : 'In pausa su Spotify'}</p>
          <SongRow id={track} />
        </>
      ) : (
        <p className="box" role="status">
          {why(now, connected)}
        </p>
      )}
      <button className="secondary" onClick={() => setPicking(true)}>
        {track ? 'Scegli un’altra canzone' : 'Cerca una canzone'}
      </button>
      {chosen && playing && (
        <button className="text" onClick={() => setChosen(null)}>
          Usa quella in ascolto
        </button>
      )}
      <h2>A chi</h2>
      <FriendChips to={to} setTo={setTo} />
      <button className="heart" aria-label="Invia ❤️" disabled={busy || !track || to.length === 0} onClick={() => void send()}>
        ❤️
      </button>
      <Message>{message}</Message>
      <History />
    </PickerPage>
  )
}

function History() {
  const { me } = useCircle()
  return (
    <>
      <h2>Ricevuti</h2>
      <HeartList mine={false} />
      <h2>Inviati</h2>
      <HeartList mine key={me} />
    </>
  )
}

/** Mandati oppure ricevuti, dal più recente. */
export function HeartList({ mine }: { mine: boolean }) {
  const { me, name } = useCircle()
  const { data, failed } = useRows<Heart[]>(`hearts/${mine}`, () => {
    const query = supabase().from('contents').select(FIELDS).eq('kind', 'heart')
    return (mine ? query.eq('owner', me) : query.neq('owner', me)).order('created_at', { ascending: false }).limit(100).returns<Heart[]>()
  })
  useSeen(!mine)
  if (!data) return <p role="status">{failed ? 'Non si è caricato. Controlla la connessione.' : 'Un momento…'}</p>
  if (data.length === 0) return <p className="small">Ancora nessuno.</p>
  return data.map((heart) => (
    <SongRow
      key={heart.id}
      id={heart.hearts.track_id}
      to={`/cuori/${heart.id}`}
      note={
        <span className="small">
          {mine ? `A ${heart.content_recipients.map((r) => name(r.user_id)).join(', ')}` : `Da ${name(heart.owner)}`}, {ago(heart.created_at)}
        </span>
      }
    />
  ))
}

/** Aprendo l'elenco, i cuori nuovi risultano visti. */
function useSeen(on: boolean) {
  const { unreadHearts, reload } = useCircle()
  useEffect(() => {
    if (!on || unreadHearts === 0) return
    void supabase()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .eq('kind', 'heart')
      .then(({ error }) => {
        if (!error) void reload()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, unreadHearts > 0])
}

export function HeartPage() {
  const { id = '' } = useParams()
  const { data, failed } = useItem<Heart>(id, 'heart', FIELDS)
  useSeen(Boolean(data))
  if (data === undefined) return <p role="status">{failed ? 'Non si è caricato. Controlla la connessione.' : 'Un momento…'}</p>
  if (data === null) {
    return (
      <>
        <h1 tabIndex={-1}>Non è disponibile</h1>
        <Back to="/cuori">💌</Back>
      </>
    )
  }
  return <HeartView heart={data} />
}

function HeartView({ heart }: { heart: Heart }) {
  const { me, name, person, friends } = useCircle()
  const mine = heart.owner === me
  const id = heart.hearts.track_id
  const track = useTrack(id)
  return (
    <>
      <div className="row">
        <div className="person">
          <Avatar person={person(heart.owner)} />
          <span>
            <b>{mine ? `A ${heart.content_recipients.map((r) => name(r.user_id)).join(', ')}` : name(heart.owner)}</b>
            <span className="small">{ago(heart.created_at)}</span>
          </span>
        </div>
        <span className="heart-title" aria-hidden="true">
          ❤️
        </span>
      </div>
      <SongCover id={id} large />
      <div>
        <h1 tabIndex={-1}>{trackTitle(track)}</h1>
        {track && <p>{track.artist}</p>}
      </div>
      <Listen key={id} id={id} />
      {!mine && friends.some((p) => p.id === heart.owner) && (
        <Link className="button" to={`/cuori?a=${heart.owner}&risposta=${heart.id}`}>
          Rispondi con ❤️
        </Link>
      )}
      <Back to="/cuori">Torna a 💌</Back>
    </>
  )
}
