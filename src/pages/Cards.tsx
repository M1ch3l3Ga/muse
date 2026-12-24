import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useCircle } from '../circle'
import { audience, card, type Item } from '../contents'
import { SongCover } from '../parts'
import { Photo } from '../photos'

export function Lock() {
  return (
    <svg className="cover lock" viewBox="0 0 56 56" aria-hidden="true">
      <path d="M21 27v-6a7 7 0 0 1 14 0v6" />
      <rect x="17" y="26" width="22" height="17" rx="4" />
    </svg>
  )
}

/** Foto scelta, altrimenti la copertina intera della canzone. */
export function Thumb({ photo, track, locked, large }: { photo: string | null; track: string | null; locked?: boolean; large?: boolean }) {
  if (locked) return <Lock />
  if (photo) return <span className={large ? 'thumb large' : 'thumb'}><Photo path={photo} /></span>
  return track ? <SongCover id={track} large={large} /> : <span className={large ? 'cover large' : 'cover'} />
}

export function ItemCard({ item }: { item: Item }) {
  const { me, name, groups } = useCircle()
  const view = card(item)
  if (!view) return null
  return (
    <Link className="track" to={view.to}>
      <Thumb photo={view.photo} track={view.track} locked={view.locked} />
      <span>
        <b>{view.title}</b>
        <span className="small">{view.note}</span>
        <span className="small">{item.owner === me ? `Tua, ${audience(item, groups)}` : `Di ${name(item.owner)}`}</span>
      </span>
    </Link>
  )
}

export function Cards({ items, failed, empty }: { items: Item[] | null | undefined; failed: boolean; empty: ReactNode }) {
  if (!items) return <p role="status">{failed ? 'Non si è caricato. Controlla la connessione.' : 'Un momento…'}</p>
  if (items.length === 0) return <p className="small">{empty}</p>
  return items.map((item) => <ItemCard key={item.id} item={item} />)
}

export function Gone({ title, to, back }: { title: string; to: string; back: string }) {
  return (
    <>
      <h1 tabIndex={-1}>{title}</h1>
      <p>È stata eliminata, oppure non fai più parte di chi può vederla.</p>
      <Link className="text" to={to}>
        {back}
      </Link>
    </>
  )
}
export const Loading = ({ failed }: { failed: boolean }) => (
  <p role="status">{failed ? 'Non si è caricato. Controlla la connessione.' : 'Un momento…'}</p>
)
