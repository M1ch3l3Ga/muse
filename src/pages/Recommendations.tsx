import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Form } from '../account/form'
import { useAction, useCircle, type Notice, type Recommendation, type Review } from '../circle'
import { ago, Avatar, Back, Chips, Confirm, Cover, Message, SongRow, StarPicker, Stars, trackTitle } from '../parts'
import { HeartList } from './Hearts'
import { SaveToSpotify } from './Spotify'
import { useTrack } from '../tracks'

/** Lo stesso elenco è nel database, che rifiuta ogni altro valore. */
export const MOODS = [
  'Rilassante',
  'Felice',
  'Malinconica',
  'Romantica',
  'Energica',
  'Nostalgica',
  'Sognante',
  'Grintosa',
  'Da festa',
  'Da viaggio',
  'Per concentrarsi',
  'Per allenarsi',
  'Per dormire',
]

function Tags({ tags }: { tags: string[] }) {
  return (
    <ul className="tags" aria-label="Mood">
      {tags.map((tag) => (
        <li key={tag}>{tag}</li>
      ))}
    </ul>
  )
}

/** Stelle e, dopo la scelta, recensione facoltativa. */
function ReviewForm({ item, previous, done }: { item: Recommendation; previous?: Review; done?: () => void }) {
  const { name, reload } = useCircle()
  const [stars, setStars] = useState(previous?.stars ?? 0)
  return (
    <>
      <StarPicker label="Voto da 1 a 5 stelle" value={stars} pick={setStars} />
      {stars > 0 && (
        <Form
          action={`Invia a ${name(item.owner)}`}
          submit={async (values) => {
            const { error } = await supabase().rpc('review_song', { cid: item.id, stars, body: values.body })
            if (error) return errorText(error)
            await reload()
            done?.()
            return null
          }}
        >
          <Area
            label="La tua recensione (facoltativa)"
            name="body"
            maxLength={500}
            defaultValue={previous?.body}
            placeholder="Che cosa ti ha lasciato?"
          />
        </Form>
      )}
      {stars > 0 && (
        <button className="text" onClick={() => (done ? done() : setStars(0))}>
          Annulla
        </button>
      )}
    </>
  )
}

/** Un consiglio da valutare direttamente in Home. */
export function ToReview({ item }: { item: Recommendation }) {
  const { name } = useCircle()
  const { track_id, message } = item.recommendations
  return (
    <article className="box">
      <SongRow
        id={track_id}
        to={`/consigli/${item.id}`}
        note={
          <span className="small">
            Da {name(item.owner)}, {ago(item.created_at)}
          </span>
        }
      />
      {message && <p className="say">{message}</p>}
      <SaveToSpotify id={track_id} />
      <ReviewForm item={item} />
    </article>
  )
}

function ReviewView({ review }: { review: Review }) {
  const { name, person } = useCircle()
  return (
    <div className="stack">
      <div className="person">
        <Avatar person={person(review.author)} />
        <span>
          <b>{name(review.author)}</b>
          <Stars value={review.stars} />
        </span>
      </div>
      {review.body && <p className="say">{review.body}</p>}
    </div>
  )
}

export function RecommendationPage() {
  const { id } = useParams()
  const item = useCircle().recommendations.find((r) => r.id === id)
  if (!item) {
    return (
      <>
        <h1 tabIndex={-1}>Questo consiglio non è disponibile</h1>
        <Back to="/inbox">Vai a Inbox</Back>
      </>
    )
  }
  return <Details item={item} />
}

function Details({ item }: { item: Recommendation }) {
  const { me, name, person } = useCircle()
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const { track_id, message: words, tags, reviews } = item.recommendations
  const track = useTrack(track_id)
  const mine = item.owner === me
  const own = reviews.find((r) => r.author === me)
  const to = item.content_recipients.map((r) => r.user_id)
  return (
    <>
      <div className="person">
        <Avatar person={person(item.owner)} />
        <span>
          <b>{mine ? 'Consigliata da te' : `${name(item.owner)} ti consiglia`}</b>
          <span className="small">
            {mine && `A ${to.map(name).join(', ')}, `}
            {ago(item.created_at)}
          </span>
        </span>
      </div>
      {words && <p className="say">{words}</p>}
      <Cover track={track} large />
      <div>
        <h1 tabIndex={-1}>{trackTitle(track)}</h1>
        {track && <p>{track.artist}</p>}
      </div>
      <Tags tags={tags} />
      <Link className="button secondary" to={`/brano/${track_id}`}>
        Ascolta
      </Link>
      <Message>{message}</Message>
      {mine ? (
        <>
          <h2>Recensioni ricevute</h2>
          {reviews.map((review) => (
            <ReviewView key={review.author} review={review} />
          ))}
          {to
            .filter((user) => !reviews.some((r) => r.author === user))
            .map((user) => (
              <p className="small" key={user}>
                {name(user)} non ha ancora risposto.
              </p>
            ))}
          <Confirm
            label="Elimina questo consiglio"
            sure="Tocca ancora: sparisce per tutti"
            disabled={busy}
            act={() =>
              void run(() => supabase().from('contents').delete().eq('id', item.id), () => navigate('/inbox', { replace: true }))
            }
          />
        </>
      ) : (
        <>
          <SaveToSpotify id={track_id} explain />
          {own && !editing ? (
            <>
              <h2>La tua recensione</h2>
              <ReviewView review={own} />
              <p className="small">Inviata a {name(item.owner)}.</p>
              <button className="text" onClick={() => setEditing(true)}>
                Modifica
              </button>
            </>
          ) : (
            <>
              <h2>Quanto ti piace</h2>
              <ReviewForm item={item} previous={own} done={own && (() => setEditing(false))} />
            </>
          )}
        </>
      )}
      <Back to="/inbox">Torna a Inbox</Back>
    </>
  )
}

const NOTICES: Record<Notice['kind'], { text: string; to: (notice: Notice) => string }> = {
  friend_request: { text: 'vuole aggiungerti agli amici', to: () => '/amici' },
  friend_accepted: { text: 'ha accettato la tua amicizia', to: (n) => `/persone/${n.actor}` },
  group_invite: { text: 'ti invita in un gruppo', to: () => '/gruppi' },
  group_joined: { text: 'ora fa parte del gruppo', to: (n) => `/gruppi/${n.group_id}` },
  comment: { text: 'ha commentato la tua canzone', to: (n) => `/canzoni/${n.content_id}` },
  review: { text: 'ha recensito il tuo consiglio', to: (n) => `/consigli/${n.content_id}` },
  heart: { text: '❤️', to: (n) => `/cuori/${n.content_id}` },
  playlist_track: { text: 'ha aggiunto un brano a', to: (n) => `/playlist/${n.content_id}` },
  chain_link: { text: 'ha aggiunto un anello a', to: (n) => `/catene/${n.content_id}` },
  capsule: { text: 'ti ha mandato una capsula:', to: (n) => `/capsule/${n.content_id}` },
  capsule_opened: { text: 'ha una capsula che si è aperta:', to: (n) => `/capsule/${n.content_id}` },
}

type Tab = 'consigli' | 'cuori' | 'novita'

export function Inbox() {
  const { me, recommendations, toReview, unread, unreadHearts } = useCircle()
  const [tab, setTab] = useState<Tab>(() => (toReview.length ? 'consigli' : unreadHearts ? 'cuori' : unread ? 'novita' : 'consigli'))
  return (
    <>
      <h1 tabIndex={-1}>Inbox</h1>
      <Chips<Tab>
        label="Che cosa vedere"
        options={[
          ['consigli', toReview.length ? `Consigli (${toReview.length})` : 'Consigli'],
          ['cuori', unreadHearts ? `💌 (${unreadHearts})` : '💌'],
          ['novita', unread ? `Novità (${unread})` : 'Novità'],
        ]}
        chosen={(v) => v === tab}
        toggle={setTab}
      />
      {tab === 'novita' && <News />}
      {tab === 'cuori' && (
        <>
          <HeartList mine={false} />
          <Link className="button" to="/cuori">
            Apri 💌
          </Link>
        </>
      )}
      {tab === 'consigli' && (
        <>
          <h2>Consigliate a te</h2>
          <List items={recommendations.filter((r) => r.owner !== me)} />
          <h2>Consigliate da te</h2>
          <List items={recommendations.filter((r) => r.owner === me)} />
        </>
      )}
    </>
  )
}

function List({ items }: { items: Recommendation[] }) {
  const { me, name } = useCircle()
  if (items.length === 0) return <p className="small">Ancora nessuna.</p>
  return items.map((item) => {
    const { track_id, reviews } = item.recommendations
    const mine = item.owner === me
    const who = mine ? `A ${item.content_recipients.map((r) => name(r.user_id)).join(', ')}` : `Da ${name(item.owner)}`
    return (
      <SongRow
        key={item.id}
        id={track_id}
        to={`/consigli/${item.id}`}
        note={
          <>
            <span className="small">
              {who}, {ago(item.created_at)}
            </span>
            {reviews.map((review) => (
              <span className="person" key={review.author}>
                <Stars value={review.stars} />
                {mine && <span className="small">{name(review.author)}</span>}
              </span>
            ))}
            {reviews.length === 0 && <span className="small todo">{mine ? 'In attesa di risposta' : 'Da valutare'}</span>}
          </>
        }
      />
    )
  })
}

function News() {
  const { me, notices, name, person, groups, unread, reload } = useCircle()
  // Ciò che era nuovo all'apertura resta evidenziato anche dopo essere stato segnato come letto.
  const [fresh] = useState(() => new Set(notices.filter((n) => !n.read_at).map((n) => n.id)))
  useEffect(() => {
    if (unread === 0) return
    void supabase()
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .is('read_at', null)
      .neq('kind', 'recommendation')
      .neq('kind', 'heart')
      .then(({ error }) => {
        if (!error) void reload()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (notices.length === 0) return <p className="small">Ancora nessuna novità.</p>
  return notices.map((notice) => {
    const about =
      groups.find((g) => g.id === notice.group_id)?.name ??
      (notice.contents?.playlists ?? notice.contents?.song_chains ?? notice.contents?.capsules)?.title
    return (
      <Link className="person" key={notice.id} to={NOTICES[notice.kind].to(notice)}>
        <Avatar person={person(notice.actor)} />
        <span>
          <span>
            <b>{name(notice.actor)}</b> {notice.actor === me ? NOTICES[notice.kind].text.replace(/^ha /, 'hai ') : NOTICES[notice.kind].text}
            {about && ` ${about}`}
          </span>
          <span className="small">
            {fresh.has(notice.id) && 'Nuovo, '}
            {ago(notice.created_at)}
          </span>
        </span>
      </Link>
    )
  })
}
