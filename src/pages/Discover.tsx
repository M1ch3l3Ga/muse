import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useCircle } from '../circle'
import { Message, TrackRow } from '../parts'
import { searchTracks, type Track } from '../tracks'

const PAGE = 10
const LAST_OFFSET = 90
const PAUSE_MS = 450

export function Discover() {
  const { groups } = useCircle()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const group = groups.find((g) => g.id === params.get('gruppo'))
  const [text, setText] = useState(query)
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

  // La ricerca sta nell'indirizzo: tornando indietro da un brano si ritrovano i risultati.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = text.trim()
      if (next === query) return
      setParams(
        (old) => {
          if (next) old.set('q', next)
          else old.delete('q')
          return old
        },
        { replace: true },
      )
    }, PAUSE_MS)
    return () => clearTimeout(timer)
  }, [text, query, setParams])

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

  const suffix = group ? `?gruppo=${group.id}` : ''
  return (
    <>
      <h1 tabIndex={-1}>Discover</h1>
      {group && <p>Scegli una canzone per {group.name}.</p>}
      <label className="field">
        Titolo o artista
        <input type="search" value={text} maxLength={100} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      </label>
      <Message>{message}</Message>
      {found?.query === query && found.tracks.length === 0 && <p role="status">Nessun risultato per “{query}”.</p>}
      {found?.tracks.map((track) => (
        <TrackRow
          key={track.id}
          track={track}
          to={`/brano/${track.id}${suffix}`}
          note={<span className="small">{track.album}</span>}
        />
      ))}
      {busy && <p role="status">Cerco…</p>}
      {found?.more && !busy && (
        <button className="secondary" onClick={() => void search(found.tracks.length === 0 ? 0 : Math.ceil(found.tracks.length / PAGE) * PAGE)}>
          Mostra altri risultati
        </button>
      )}
      <p className="small">Titoli e copertine arrivano da Spotify.</p>
    </>
  )
}
