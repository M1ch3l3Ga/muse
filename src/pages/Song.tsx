import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Form } from '../account/form'
import { flip, FriendChips, useAudience } from '../audience'
import { useCircle } from '../circle'
import { Listen } from '../listen'
import { Back, Chips, Cover, SongRow, trackTitle } from '../parts'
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

export function Share() {
  const { track: id = '' } = useParams()
  const { search } = useLocation()
  const { groups, reload } = useCircle()
  const navigate = useNavigate()
  const preset = groups.find((g) => g.id === new URLSearchParams(search).get('gruppo'))
  const { value, ready, picker } = useAudience(preset ? { visibility: 'group', group_id: preset.id } : { visibility: 'friends' })
  if (!TRACK_ID.test(id)) return <NoSong />
  return (
    <>
      <h1 tabIndex={-1}>Condividi</h1>
      <SongRow id={id} />
      <Form
        action="Condividi"
        disabled={!ready}
        submit={async (values) => {
          const { data, error } = await supabase().rpc('share_song', {
            track: id,
            message: values.message,
            ...value,
          })
          if (error) return errorText(error)
          await reload()
          navigate(value.in_group ? `/gruppi/${value.in_group}` : value.visibility === 'private' ? `/canzoni/${data as string}` : '/', { replace: true })
          return null
        }}
      >
        <Area label="Perché proprio questa? (facoltativo)" name="message" maxLength={280} placeholder="Un ricordo, un pensiero…" />
        <h2>Chi può vederla</h2>
        {picker}
      </Form>
      <Back to={`/brano/${id}${search}`}>Annulla</Back>
    </>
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
