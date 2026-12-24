import { useEffect, useState } from 'react'
import { supabase } from './account/client'
import { useCircle, type Circle } from './circle'

export type Visibility = 'private' | 'friends' | 'group' | 'direct'
export type Kind = 'song' | 'playlist' | 'chain' | 'month' | 'capsule'
interface Placed {
  track_id: string
  position: number
}
export interface Item {
  id: string
  kind: Kind
  owner: string
  visibility: Visibility
  group_id: string | null
  created_at: string
  song_shares: { track_id: string; message: string; comments: { count: number }[] } | null
  playlists: { title: string; collaborative: boolean; playlist_tracks: Placed[] } | null
  song_chains: { title: string; chain_links: Placed[] } | null
  soundtrack_months: { title: string; year: number; month: number; month_tracks: Placed[] } | null
  capsules: { title: string; open_on: string | null; capsule_tracks: Placed[] } | null
  photos: { path: string; position: number }[]
}
export const ITEM_FIELDS =
  'id, kind, owner, visibility, group_id, created_at, song_shares(track_id, message, comments(count)), ' +
  'playlists(title, collaborative, playlist_tracks(track_id, position)), song_chains(title, chain_links(track_id, position)), ' +
  'soundtrack_months(title, year, month, month_tracks(track_id, position)), capsules(title, open_on, capsule_tracks(track_id, position)), ' +
  'photos(path, position)'

export const MONTHS = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
]
export const inOrder = <T extends { position: number }>(list: T[]) => [...list].sort((a, b) => a.position - b.position)
export const songs = (n: number) => `${n} ${n === 1 ? 'canzone' : 'canzoni'}`

/** Una data senza ora, come "2027-03-14", nel calendario di chi legge. */
export const longDay = (day: string) =>
  new Date(`${day}T00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function audience(item: Pick<Item, 'visibility' | 'group_id'>, groups: Circle['groups']): string {
  switch (item.visibility) {
    case 'private':
      return 'Solo io'
    case 'friends':
      return 'Amici'
    case 'direct':
      return 'Destinatari scelti'
    case 'group':
      return groups.find((g) => g.id === item.group_id)?.name ?? 'Un gruppo di cui non fai più parte'
  }
}

/** Una capsula ha sempre almeno una canzone: se il server non ne dà nessuna è ancora chiusa. */
export const isLocked = (capsule: { capsule_tracks: unknown[] }) => capsule.capsule_tracks.length === 0

/** Ciò che serve a un riquadro, per ogni tipo di contenuto. */
export function card(item: Item) {
  const photo = inOrder(item.photos)[0]?.path ?? null
  const first = (list: Placed[]) => inOrder(list)[0]?.track_id ?? null
  if (item.playlists) {
    const { title, collaborative, playlist_tracks: list } = item.playlists
    return { title, photo, track: first(list), to: `/playlist/${item.id}`, did: 'ha creato una playlist', note: `${songs(list.length)}${collaborative ? ', collaborativa' : ''}` }
  }
  if (item.song_chains) {
    const { title, chain_links: list } = item.song_chains
    return { title, photo, track: inOrder(list).at(-1)?.track_id ?? null, to: `/catene/${item.id}`, did: 'ha iniziato una Song Chain', note: `${list.length} ${list.length === 1 ? 'anello' : 'anelli'}` }
  }
  if (item.soundtrack_months) {
    const { title, year, month, month_tracks: list } = item.soundtrack_months
    return { title, photo, track: first(list), to: `/mesi/${item.id}`, did: 'ha condiviso un mese di The Soundtrack', note: `${MONTHS[month - 1]} ${year}` }
  }
  if (item.capsules) {
    const { title, open_on } = item.capsules
    const locked = isLocked(item.capsules)
    return { title, photo, track: first(item.capsules.capsule_tracks), locked, to: `/capsule/${item.id}`, did: 'ha condiviso una capsula', note: locked && open_on ? `Si apre il ${longDay(open_on)}` : 'Aperta' }
  }
  return null
}

type Answer<T> = PromiseLike<{ data: T | null; error: unknown }>

/** Legge dal server e rilegge insieme al resto dell'app. `key` dice quando la domanda cambia. */
export function useRows<T>(key: string, ask: () => Answer<T>): { data: T | null | undefined; failed: boolean } {
  const { stamp } = useCircle()
  const [found, setFound] = useState<{ key: string; data: T | null }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    void ask().then(({ data, error }) => {
      if (!current) return
      setFailed(Boolean(error))
      if (!error) setFound({ key, data })
    })
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stamp])
  return { data: found?.key === key ? found.data : undefined, failed }
}

/** Un solo contenuto con i campi chiesti. null: non esiste o non si può vedere. */
export const useItem = <T>(id: string, kind: Kind | 'heart', fields: string) =>
  useRows<T>(`${kind}/${id}`, () =>
    supabase().from('contents').select(fields).eq('id', id).eq('kind', kind).maybeSingle() as unknown as Answer<T>,
  )
export const useItems = (kinds: Kind[], owner?: string) =>
  useRows<Item[]>(`${kinds}/${owner}`, () => {
    let query = supabase().from('contents').select(ITEM_FIELDS).in('kind', kinds)
    if (owner) query = query.eq('owner', owner)
    return query.order('created_at', { ascending: false }).limit(500).returns<Item[]>() as Answer<Item[]>
  })

/** Elimina il contenuto, poi i file delle sue foto. */
export async function removeContent(cid: string) {
  const { data, error } = await supabase().rpc('delete_content', { cid })
  const files = data as string[] | null
  if (!error && files?.length) await supabase().storage.from('photos').remove(files)
  return { error }
}
