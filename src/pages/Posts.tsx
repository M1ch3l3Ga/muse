import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Form } from '../account/form'
import { useAction, useCircle, type Circle } from '../circle'
import { ago, Avatar, Back, Confirm, Message, SongRow } from '../parts'

export interface Post {
  id: string
  owner: string
  visibility: 'private' | 'friends' | 'group' | 'direct'
  group_id: string | null
  created_at: string
  song_shares: { track_id: string; message: string; comments: { count: number }[] }
}
export const POST_FIELDS =
  'id, owner, visibility, group_id, created_at, song_shares(track_id, message, comments(count))'
const PAGE = 20

export function audience(post: Pick<Post, 'visibility' | 'group_id'>, groups: Circle['groups']): string {
  switch (post.visibility) {
    case 'private':
      return 'Solo io'
    case 'friends':
      return 'Amici'
    case 'direct':
      return 'Destinatari scelti'
    case 'group':
      return groups.find((g) => g.id === post.group_id)?.name ?? 'Un gruppo di cui non fai più parte'
  }
}

/** Canzoni condivise: tutte quelle visibili, oppure di una persona o di un gruppo. */
export function Posts({ owner, group, empty }: { owner?: string; group?: string; empty: React.ReactNode }) {
  const { stamp } = useCircle()
  const [limit, setLimit] = useState(PAGE)
  const [posts, setPosts] = useState<Post[]>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    let query = supabase().from('contents').select(POST_FIELDS).eq('kind', 'song')
    if (owner) query = query.eq('owner', owner)
    if (group) query = query.eq('group_id', group)
    // Le canzoni salvate per sé stanno solo nel proprio profilo.
    if (!owner && !group) query = query.neq('visibility', 'private')
    void query
      .order('created_at', { ascending: false })
      .range(0, limit)
      .returns<Post[]>()
      .then(({ data, error }) => {
        if (!current) return
        setFailed(Boolean(error))
        if (data) setPosts(data)
      })
    return () => {
      current = false
    }
  }, [owner, group, limit, stamp])

  if (!posts) return <p role="status">{failed ? 'Le canzoni non si sono caricate. Controlla la connessione.' : 'Un momento…'}</p>
  if (posts.length === 0) return typeof empty === 'string' ? <p className="small">{empty}</p> : empty
  return (
    <>
      {posts.slice(0, limit).map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      {posts.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + PAGE)}>
          Mostra altre
        </button>
      )}
    </>
  )
}

function PostCard({ post, alone }: { post: Post; alone?: boolean }) {
  const { groups, name, person } = useCircle()
  const { track_id, message, comments } = post.song_shares
  const count = comments[0]?.count ?? 0
  return (
    <article className="box">
      <Link className="person" to={`/persone/${post.owner}`}>
        <Avatar person={person(post.owner)} />
        <span>
          <b>{name(post.owner)}</b>
          <span className="small">
            {audience(post, groups)}, {ago(post.created_at)}
          </span>
        </span>
      </Link>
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
  const [post, setPost] = useState<Post | null>()
  const [comments, setComments] = useState<Comment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(0)

  const load = useCallback(async () => {
    const [found, list] = await Promise.all([
      supabase().from('contents').select(POST_FIELDS).eq('id', id).eq('kind', 'song').maybeSingle<Post>(),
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
