import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Form } from '../account/form'
import { useAction, useCircle } from '../circle'
import { audience, card, ITEM_FIELDS, type Item, type Kind } from '../contents'
import { ago, Avatar, Back, Confirm, Message, SongRow } from '../parts'
import { Thumb } from './Cards'

type Song = Item & { song_shares: NonNullable<Item['song_shares']> }
const KINDS: Kind[] = ['song', 'playlist', 'chain', 'month', 'capsule']
const PAGE = 20

/** Ciò che si condivide: tutto quello che si può vedere, oppure di una persona o di un gruppo. */
export function Posts({ owner, group, empty }: { owner?: string; group?: string; empty: React.ReactNode }) {
  const { stamp } = useCircle()
  const [limit, setLimit] = useState(PAGE)
  const [posts, setPosts] = useState<Item[]>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    let query = supabase().from('contents').select(ITEM_FIELDS).in('kind', KINDS)
    if (owner) query = query.eq('owner', owner)
    if (group) query = query.eq('group_id', group)
    // Ciò che si tiene per sé sta solo nel proprio profilo.
    if (!owner && !group) query = query.neq('visibility', 'private')
    void query
      .order('created_at', { ascending: false })
      .range(0, limit)
      .returns<Item[]>()
      .then(({ data, error }) => {
        if (!current) return
        setFailed(Boolean(error))
        if (data) setPosts(data)
      })
    return () => {
      current = false
    }
  }, [owner, group, limit, stamp])

  if (!posts) return <p role="status">{failed ? 'Non si è caricato. Controlla la connessione.' : 'Un momento…'}</p>
  if (posts.length === 0) return typeof empty === 'string' ? <p className="small">{empty}</p> : empty
  return (
    <>
      {posts.slice(0, limit).map((post) => (
        <Activity key={post.id} item={post} />
      ))}
      {posts.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + PAGE)}>
          Mostra altro
        </button>
      )}
    </>
  )
}

function Author({ item, did }: { item: Item; did?: string }) {
  const { groups, name, person } = useCircle()
  return (
    <Link className="person" to={`/persone/${item.owner}`}>
      <Avatar person={person(item.owner)} />
      <span>
        <span>
          <b>{name(item.owner)}</b> {did}
        </span>
        <span className="small">
          {audience(item, groups)}, {ago(item.created_at)}
        </span>
      </span>
    </Link>
  )
}

function Activity({ item }: { item: Item }) {
  const { me } = useCircle()
  if (item.song_shares) return <PostCard post={item as Song} />
  const view = card(item)
  if (!view) return null
  return (
    <article className="box">
      <Author item={item} did={item.owner === me ? view.did.replace(/^ha/, 'hai') : view.did} />
      <Link className="track" to={view.to}>
        <Thumb photo={view.photo} track={view.track} locked={view.locked} />
        <span>
          <b>{view.title}</b>
          <span className="small">{view.note}</span>
        </span>
      </Link>
    </article>
  )
}

function PostCard({ post, alone }: { post: Song; alone?: boolean }) {
  const { track_id, message, comments } = post.song_shares
  const count = comments[0]?.count ?? 0
  return (
    <article className="box">
      <Author item={post} />
      {message && <p className="say">{message}</p>}
      <SongRow id={track_id} to={`/brano/${track_id}`} />
      {!alone && (
        <Link className="text" to={`/canzoni/${post.id}`}>
          {count === 0 ? 'Commenta' : count === 1 ? '1 commento' : `${count} commenti`}
        </Link>
      )}
    </article>
  )
}

interface Comment {
  id: string
  author: string
  body: string
  created_at: string
}

export function PostPage() {
  const { id = '' } = useParams()
  const { me, name, person, stamp } = useCircle()
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  const [post, setPost] = useState<Song | null>()
  const [comments, setComments] = useState<Comment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(0)

  const load = useCallback(async () => {
    const [found, list] = await Promise.all([
      supabase().from('contents').select(ITEM_FIELDS).eq('id', id).eq('kind', 'song').maybeSingle<Song>(),
      supabase().from('comments').select('id, author, body, created_at').eq('content_id', id).order('created_at').returns<Comment[]>(),
    ])
    const failure = found.error ?? list.error
    setError(failure ? errorText(failure) : null)
    if (failure) return
    setPost(found.data)
    setComments(list.data ?? [])
  }, [id])
  useEffect(() => void load(), [load, stamp])

  if (post === undefined) return error ? <Message>{error}</Message> : <p role="status">Un momento…</p>
  if (post === null) {
    return (
      <>
        <h1 tabIndex={-1}>Questa canzone non è disponibile</h1>
        <p>È stata eliminata, oppure non fai più parte di chi può vederla.</p>
        <Back to="/">Torna alla Home</Back>
      </>
    )
  }
  return (
    <>
      <h1 tabIndex={-1}>Commenti</h1>
      <PostCard post={post} alone />
      <Message>{message ?? error}</Message>
      {comments.length === 0 && <p className="small">Ancora nessun commento.</p>}
      {comments.map((comment) => (
        <div className="comment" key={comment.id}>
          <Avatar person={person(comment.author)} />
          <div>
            <b>{name(comment.author)}</b>
            <p className="text-block">{comment.body}</p>
            <p className="small">{ago(comment.created_at)}</p>
            {(comment.author === me || post.owner === me) && (
              <Confirm
                label="Elimina"
                sure="Tocca ancora per eliminare"
                disabled={busy}
                act={() => void run(() => supabase().from('comments').delete().eq('id', comment.id))}
              />
            )}
          </div>
        </div>
      ))}
      <Form
        key={sent}
        action="Commenta"
        submit={async (values) => {
          const body = values.body.trim()
          if (!body) return 'Scrivi qualcosa.'
          const result = await supabase().from('comments').insert({ content_id: id, body })
          if (result.error) return errorText(result.error)
          await load()
          setSent(sent + 1)
          return null
        }}
      >
        <Area label="Il tuo commento" name="body" required maxLength={500} />
      </Form>
      {post.owner === me && (
        <Confirm
          label="Elimina questa condivisione"
          sure="Tocca ancora: spariscono anche i commenti"
          disabled={busy}
          act={() => void run(() => supabase().from('contents').delete().eq('id', id), () => navigate('/', { replace: true }))}
        />
      )}
      <Back to="/">Torna alla Home</Back>
    </>
  )
}
