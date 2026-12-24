import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Profile } from './account/account'
import { supabase } from './account/client'
import type { Bucket } from './account/photo'
import { useTrack, type Track } from './tracks'

const SIGNED_S = 3600
const signed = new Map<string, { url: string; until: number }>()

/** Indirizzo temporaneo di una foto privata, riusato finché vale. */
export function usePhoto(bucket: Bucket, path: string | null): string | null {
  const key = `${bucket}/${path}`
  const [, refresh] = useState(0)
  useEffect(() => {
    if (!path || (signed.get(key)?.until ?? 0) > Date.now()) return
    let current = true
    void supabase()
      .storage.from(bucket)
      .createSignedUrl(path, SIGNED_S)
      .then(({ data }) => {
        if (!data) return
        signed.set(key, { url: data.signedUrl, until: Date.now() + (SIGNED_S - 300) * 1000 })
        if (current) refresh((n) => n + 1)
      })
    return () => {
      current = false
    }
  }, [bucket, path, key])
  return path ? (signed.get(key)?.url ?? null) : null
}

export function Picture({ bucket, path, name, large }: { bucket: Bucket; path: string | null; name: string; large?: boolean }) {
  const url = usePhoto(bucket, path)
  return (
    <span className={`avatar${large ? ' large' : ''}${bucket === 'groups' ? ' square' : ''}`}>
      {url ? <img src={url} alt="" /> : <span aria-hidden="true">{([...name][0] ?? '?').toUpperCase()}</span>}
    </span>
  )
}

export function Avatar({ person, large }: { person?: Pick<Profile, 'avatar_path' | 'name'>; large?: boolean }) {
  return <Picture bucket="avatars" path={person?.avatar_path ?? null} name={person?.name ?? ''} large={large} />
}

export function PersonRow({ person, note, children }: { person: Profile; note?: string; children?: ReactNode }) {
  return (
    <div className="row">
      <Link className="person" to={`/persone/${person.id}`}>
        <Avatar person={person} />
        <span>
          <b>{person.name}</b>
          <span className="small">{note ?? `@${person.username}`}</span>
        </span>
      </Link>
      {children}
    </div>
  )
}

export function Message({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="stack">
      {children && <p className="warning">{children}</p>}
    </div>
  )
}

export function Back({ to, children = 'Indietro' }: { to: string; children?: ReactNode }) {
  return (
    <Link className="text" to={to}>
      {children}
    </Link>
  )
}

/** Il primo tocco chiede conferma, il secondo esegue. */
export function Confirm({ label, sure, disabled, act }: { label: string; sure: string; disabled?: boolean; act: () => void }) {
  const [asked, setAsked] = useState(false)
  return (
    <>
      <button type="button" className="text" disabled={disabled} onBlur={() => setAsked(false)} onClick={() => (asked ? act() : setAsked(true))}>
        {asked ? sure : label}
      </button>
      {/* Il cambio di etichetta di un pulsante non viene letto da solo. */}
      <span role="status" className="unseen">
        {asked && sure}
      </span>
    </>
  )
}

export function Chips<T extends string>({
  label,
  options,
  chosen,
  toggle,
}: {
  label: string
  options: [T, string][]
  chosen: (value: T) => boolean
  toggle: (value: T) => void
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([value, text]) => (
        <button type="button" key={value} aria-pressed={chosen(value)} onClick={() => toggle(value)}>
          {text}
        </button>
      ))}
    </div>
  )
}

const RELATIVE = new Intl.RelativeTimeFormat('it', { numeric: 'auto' })
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000)
  if (minutes > -1) return 'adesso'
  if (minutes > -60) return RELATIVE.format(minutes, 'minute')
  if (minutes > -60 * 24) return RELATIVE.format(Math.round(minutes / 60), 'hour')
  const days = Math.round(minutes / 60 / 24)
  if (days > -7) return RELATIVE.format(days, 'day')
  return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Regole Spotify: copertina intera, senza ritagli né testo sopra. */
export function Cover({ track, large }: { track?: Track | null; large?: boolean }) {
  return track?.cover ? (
    <img className={large ? 'cover large' : 'cover'} src={track.cover} alt="" />
  ) : (
    <span className={large ? 'cover large' : 'cover'} />
  )
}

export function trackTitle(track: Track | null | undefined): string {
  return track ? track.title : track === null ? 'Brano non disponibile' : 'Un momento…'
}

export function TrackRow({
  track,
  to,
  pick,
  note,
}: {
  track: Track | null | undefined
  to?: string
  pick?: () => void
  note?: ReactNode
}) {
  const body = (
    <>
      <Cover track={track} />
      <span>
        <b>{trackTitle(track)}</b>
        {track && <span className="small">{track.artist}</span>}
        {note}
      </span>
    </>
  )
  if (pick) {
    return (
      <button type="button" className="track plain" onClick={pick}>
        {body}
      </button>
    )
  }
  return to ? (
    <Link className="track" to={to}>
      {body}
    </Link>
  ) : (
    <div className="track">{body}</div>
  )
}

export function SongRow({ id, to, note }: { id: string; to?: string; note?: ReactNode }) {
  return <TrackRow track={useTrack(id)} to={to} note={note} />
}

export function SongCover({ id, large }: { id: string; large?: boolean }) {
  return <Cover track={useTrack(id)} large={large} />
}

export function Switch({ label, note, on, disabled, flip }: { label: string; note?: string; on: boolean; disabled?: boolean; flip: () => void }) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={on} disabled={disabled} onClick={flip}>
      <span>
        <b>{label}</b>
        {note && <span className="small">{note}</span>}
      </span>
      <i />
    </button>
  )
}

function Star({ on }: { on: boolean }) {
  return (
    <svg className={on ? 'star on' : 'star'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z" />
    </svg>
  )
}
const starText = (n: number) => `${n} ${n === 1 ? 'stella' : 'stelle'}`

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" role="img" aria-label={`${starText(value)} su 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} on={n <= value} />
      ))}
    </span>
  )
}

export function StarPicker({ label, value, pick }: { label: string; value: number; pick: (stars: number) => void }) {
  return (
    <div className="stars pick" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} aria-pressed={n === value} aria-label={starText(n)} onClick={() => pick(n)}>
          <Star on={n <= value} />
        </button>
      ))}
    </div>
  )
}
