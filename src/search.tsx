import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Message, SongRow, TrackRow, trackTitle } from './parts'
import { searchTracks, useTrack, type Track } from './tracks'

const PAGE = 10
const LAST_OFFSET = 90
const PAUSE_MS = 450

/** Avvisa quando chi scrive si ferma. */
export function SearchBox({ value, change }: { value: string; change: (query: string) => void }) {
  const [text, setText] = useState(value)
  const latest = useRef(change)
  latest.current = change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text.trim() !== value) latest.current(text.trim())
    }, PAUSE_MS)
    return () => clearTimeout(timer)
  }, [text, value])
  return (
    <label className="field">
      Titolo o artista
      <input type="search" value={text} maxLength={100} autoComplete="off" onChange={(event) => setText(event.target.value)} />
    </label>
  )
}

export function Results({ query, to, pick }: { query: string; to?: (track: Track) => string; pick?: (id: string) => void }) {
  const [found, setFound] = useState<{ query: string; tracks: Track[]; more: boolean }>()
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const latest = useRef(0)

  const search = async (offset: number) => {
    const turn = ++latest.current
    setBusy(true)
    setMessage(null)
    try {
      const page = await searchTracks(query, offset)
      if (turn !== latest.current) return
      const before = offset > 0 ? (found?.tracks ?? []) : []
      const fresh = page.filter((track) => !before.some((other) => other.id === track.id))
      setFound({ query, tracks: [...before, ...fresh], more: page.length === PAGE && offset + PAGE <= LAST_OFFSET })
    } catch (error) {
      if (turn === latest.current) setMessage((error as Error).message)
    }
    if (turn === latest.current) setBusy(false)
  }

  useEffect(() => {
    if (query) void search(0)
    else {
      latest.current++
      setFound(undefined)
      setBusy(false)
      setMessage(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  return (
    <>
      <Message>{message}</Message>
      <div role="status">
        {busy && !found?.tracks.length && <p>Cerco…</p>}
        {!busy && found?.query === query && found.tracks.length === 0 && <p>Nessun risultato per “{query}”.</p>}
        {!busy && found && found.tracks.length > 0 && (
          <span className="unseen">{found.tracks.length === 1 ? 'Una canzone trovata' : `${found.tracks.length} canzoni trovate`}</span>
        )}
      </div>
      {found?.tracks.map((track) => (
        <TrackRow
          key={track.id}
          track={track}
          to={to?.(track)}
          pick={pick && (() => pick(track.id))}
          note={<span className="small">{track.album}</span>}
        />
      ))}
      {busy && found && found.tracks.length > 0 && <p>Cerco…</p>}
      {found?.more && !busy && (
        <button className="secondary" onClick={() => void search(Math.ceil(found.tracks.length / PAGE) * PAGE)}>
          Mostra altri risultati
        </button>
      )}
      <p className="small">Titoli e copertine arrivano da Spotify.</p>
    </>
  )
}

/** Una pagina che può aprire la ricerca al suo posto, senza perdere ciò che vi è già scritto. */
export function PickerPage({
  open,
  close,
  pick,
  taken = [],
  children,
}: {
  open: boolean
  close: () => void
  pick: (id: string) => void
  taken?: string[]
  children: ReactNode
}) {
  return (
    <>
      {open && <Picker close={close} pick={pick} taken={taken} />}
      <div className="page" hidden={open}>
        {children}
      </div>
    </>
  )
}

function Picker({ close, pick, taken }: { close: () => void; pick: (id: string) => void; taken: string[] }) {
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const before = scrollY
    scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
    return () => scrollTo(0, before)
  }, [])
  return (
    <>
      <button className="text" onClick={close}>
        Indietro
      </button>
      <h1 tabIndex={-1} ref={title}>
        Scegli una canzone
      </h1>
      <SearchBox value={query} change={setQuery} />
      <Message>{message}</Message>
      <Results query={query} pick={(id) => (taken.includes(id) ? setMessage('Questa canzone c’è già.') : pick(id))} />
    </>
  )
}

function RemoveSong({ id, act }: { id: string; act: () => void }) {
  const title = trackTitle(useTrack(id))
  return (
    <button type="button" className="text" aria-label={`Togli ${title}`} onClick={act}>
      Togli
    </button>
  )
}

/** Le canzoni scelte in un modulo. */
export function ChosenSongs({ ids, set, most, open }: { ids: string[]; set: (ids: string[]) => void; most: number; open: () => void }) {
  return (
    <>
      {ids.map((id) => (
        <div className="row" key={id}>
          <SongRow id={id} />
          <RemoveSong id={id} act={() => set(ids.filter((other) => other !== id))} />
        </div>
      ))}
      {ids.length < most && (
        <button type="button" className="secondary" onClick={open}>
          {ids.length ? 'Aggiungi un’altra canzone' : 'Scegli una canzone'}
        </button>
      )}
    </>
  )
}
