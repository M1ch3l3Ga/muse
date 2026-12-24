import { useEffect, useState } from 'react'
import { supabase } from './account/client'

export interface Track {
  id: string
  title: string
  artist: string
  album: string
  cover: string | null
}

const MAX_IDS = 50
export const TRACK_ID = /^[A-Za-z0-9]{22}$/

const MESSAGES: Record<string, string> = {
  busy: 'Troppe richieste a Spotify. Aspetta qualche secondo e riprova.',
  not_configured: 'La ricerca non è ancora attiva: manca la configurazione di Spotify.',
}

async function call(body: object): Promise<Track[]> {
  const { data, error } = await supabase().functions.invoke<{ tracks: Track[] }>('spotify', { body })
  if (!error && data) return data.tracks
  const answer = error?.context instanceof Response ? await error.context.json().catch(() => null) : null
  throw new Error(MESSAGES[answer?.error] ?? 'Spotify non risponde. Controlla la connessione e riprova.')
}

// Solo in memoria: sul telefono non resta nessun dato di Spotify.
const known = new Map<string, Track | null>()
let queue: { ids: Set<string>; result: Promise<void> } | null = null

/** Le richieste nate insieme, come quelle di un elenco, partono con una sola chiamata. */
function load(id: string): Promise<void> {
  if (!queue || queue.ids.size >= MAX_IDS) {
    const ids = new Set<string>()
    const result = new Promise((resolve) => setTimeout(resolve, 0)).then(async () => {
      if (queue?.ids === ids) queue = null
      const tracks = await call({ ids: [...ids] })
      for (const key of ids) known.set(key, tracks.find((track) => track.id === key) ?? null)
    })
    queue = { ids, result }
  }
  queue.ids.add(id)
  return queue.result
}

export async function searchTracks(query: string, offset = 0): Promise<Track[]> {
  const tracks = await call({ query, offset })
  for (const track of tracks) known.set(track.id, track)
  return tracks
}

/** undefined: in arrivo. null: non disponibile. */
export function useTrack(id: string): Track | null | undefined {
  const [, refresh] = useState(0)
  const [failed, setFailed] = useState<string>()
  useEffect(() => {
    if (known.has(id)) return
    let current = true
    load(id).then(
      () => current && refresh((n) => n + 1),
      () => current && setFailed(id),
    )
    return () => {
      current = false
    }
  }, [id])
  return known.has(id) ? known.get(id) : failed === id ? null : undefined
}
