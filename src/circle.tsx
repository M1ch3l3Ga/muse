import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PROFILE_FIELDS, useProfile, type Profile } from './account/account'
import { errorText, supabase } from './account/client'

export type Role = 'creator' | 'admin' | 'member'
export interface Group {
  id: string
  name: string
  description: string
  photo_path: string | null
  group_members: { user_id: string; role: Role }[]
  group_invites: { user_id: string; invited_by: string }[]
}
export interface Friendship {
  a: string
  b: string
  requester: string
  accepted_at: string | null
}
export interface Review {
  author: string
  stars: number
  body: string
}
export interface Recommendation {
  id: string
  owner: string
  created_at: string
  recommendations: { track_id: string; message: string; tags: string[]; reviews: Review[] }
  content_recipients: { user_id: string }[]
}
export interface Notice {
  id: string
  actor: string
  kind:
    | 'friend_request'
    | 'friend_accepted'
    | 'group_invite'
    | 'group_joined'
    | 'comment'
    | 'review'
    | 'heart'
    | 'playlist_track'
    | 'chain_link'
    | 'capsule'
    | 'capsule_opened'
  content_id: string | null
  group_id: string | null
  created_at: string
  read_at: string | null
  /** Il titolo di playlist, catena o capsula. */
  contents: Partial<Record<'playlists' | 'song_chains' | 'capsules', { title: string } | null>> | null
}
export interface CircleData {
  people: Profile[]
  friendships: Friendship[]
  groups: Group[]
  recommendations: Recommendation[]
  notices: Notice[]
}

export const GROUP_FIELDS = 'id, name, description, photo_path, group_members(user_id, role), group_invites(user_id, invited_by)'
export const RECOMMENDATION_FIELDS =
  'id, owner, created_at, recommendations(track_id, message, tags, reviews(author, stars, body)), content_recipients(user_id)'
export const NOTICE_FIELDS = 
  'id, actor, kind, content_id, group_id, created_at, read_at, contents(playlists(title), song_chains(title), capsules(title))'

async function fetchCircle(): Promise<CircleData> {
  const db = supabase()
  const [people, friendships, groups, recommendations, notices] = await Promise.all([
    db.from('profiles').select(PROFILE_FIELDS).order('name').returns<Profile[]>(),
    db.from('friendships').select('a, b, requester, accepted_at').order('created_at').returns<Friendship[]>(),
    db.from('groups').select(GROUP_FIELDS).order('name').returns<Group[]>(),
    db
      .from('contents')
      .select(RECOMMENDATION_FIELDS)
      .eq('kind', 'recommendation')
      .order('created_at', { ascending: false })
      .limit(200)
      .returns<Recommendation[]>(),
    // I consigli hanno già il loro elenco: qui sarebbero doppi.
    db
      .from('notifications')
      .select(NOTICE_FIELDS)
      .neq('kind', 'recommendation')
      .order('created_at', { ascending: false })
      .limit(60)
      .returns<Notice[]>(),
  ])
  const error = people.error ?? friendships.error ?? groups.error ?? recommendations.error ?? notices.error
  if (error) throw error
  return {
    people: people.data!,
    friendships: friendships.data!,
    groups: groups.data!,
    recommendations: recommendations.data!,
    notices: notices.data!,
  }
}

/** Ciò che le pagine ricavano dai dati: chi è amico, quali gruppi, che cosa aspetta una risposta. */
export function describe(me: string, data: CircleData) {
  const person = (id: string) => data.people.find((p) => p.id === id)
  const others = data.friendships.map((f) => ({ ...f, other: f.a === me ? f.b : f.a }))
  const pick = (list: typeof others) => list.map((f) => person(f.other)).filter((p) => p !== undefined)
  const isHeart = (n: Notice) => n.kind === 'heart'
  return {
    ...data,
    // I cuori hanno il loro spazio.
    notices: data.notices.filter((n) => !isHeart(n)),
    unreadHearts: data.notices.filter((n) => isHeart(n) && !n.read_at).length,
    me,
    person,
    name: (id: string) => (id === me ? 'Tu' : (person(id)?.name ?? 'Una persona')),
    friends: pick(others.filter((f) => f.accepted_at)),
    incoming: pick(others.filter((f) => !f.accepted_at && f.requester !== me)),
    outgoing: pick(others.filter((f) => !f.accepted_at && f.requester === me)),
    groups: data.groups.filter((g) => g.group_members.some((m) => m.user_id === me)),
    invitedTo: data.groups.filter((g) => g.group_invites.some((i) => i.user_id === me)),
    toReview: data.recommendations.filter((r) => r.owner !== me && !r.recommendations.reviews.some((v) => v.author === me)),
    unread: data.notices.filter((n) => !isHeart(n) && !n.read_at).length,
  }
}

export interface Circle extends ReturnType<typeof describe> {
  /** Cambia a ogni rilettura: chi mostra altri dati li rilegge insieme. */
  stamp: number
  reload: () => Promise<void>
}

export const CircleContext = createContext<Circle | null>(null)
export function useCircle(): Circle {
  const circle = useContext(CircleContext)
  if (!circle) throw new Error('Pagina aperta fuori da CircleProvider')
  return circle
}

/** `frame` contiene l'attesa e gli errori del primo caricamento. */
export function CircleProvider({ frame, children }: { frame: (content: ReactNode) => ReactNode; children: ReactNode }) {
  const { profile } = useProfile()
  const [data, setData] = useState<{ circle: CircleData; stamp: number }>()
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const stamp = ++latest.current
    try {
      const circle = await fetchCircle()
      // Una risposta più vecchia non deve coprirne una più nuova.
      if (stamp !== latest.current) return
      setData({ circle, stamp })
      setError(null)
    } catch (reason) {
      if (stamp === latest.current) setError(errorText(reason as { code?: string }))
    }
  }, [])

  useEffect(() => {
    void reload()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload, profile])

  const value = useMemo(() => data && { ...describe(profile.id, data.circle), stamp: data.stamp, reload }, [data, profile.id, reload])
  if (value) return <CircleContext value={value}>{children}</CircleContext>
  return frame(
    error ? (
      <>
        <h1 tabIndex={-1}>MUSE non risponde</h1>
        <p>{error}</p>
        <button onClick={() => void reload()}>Riprova</button>
      </>
    ) : (
      <p role="status">Un momento…</p>
    ),
  )
}

/** Un'azione alla volta, con il messaggio da mostrare; alla fine rilegge i dati. */
export function useAction() {
  const { reload } = useCircle()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const run = async (action: () => PromiseLike<{ error: { code?: string; message?: string } | null }>, done?: () => void) => {
    setBusy(true)
    setMessage(null)
    try {
      const { error } = await action()
      if (error) setMessage(errorText(error))
      else done?.()
    } catch {
      setMessage('Connessione non riuscita. Riprova.')
    }
    await reload()
    setBusy(false)
  }
  return { busy, message, setMessage, run }
}
