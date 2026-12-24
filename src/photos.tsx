import { useEffect, useState } from 'react'
import { supabase } from './account/client'
import { shrinkPhoto } from './account/photo'
import { Message, usePhoto } from './parts'

/** Una foto già salvata, oppure scelta adesso e non ancora caricata. */
export type Shot = { path: string } | { blob: Blob; url: string }
const isNew = (shot: Shot): shot is { blob: Blob; url: string } => 'blob' in shot

export function Photo({ path, alt = '' }: { path: string; alt?: string }) {
  const url = usePhoto('photos', path)
  return url ? <img className="photo" src={url} alt={alt} /> : <span className="photo" />
}

function Preview({ shot }: { shot: Shot }) {
  return isNew(shot) ? <img className="photo" src={shot.url} alt="" /> : <Photo path={shot.path} />
}

export function PhotoField({ shots, set, most }: { shots: Shot[]; set: (shots: Shot[]) => void; most: number }) {
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Le anteprime occupano memoria finché non si rilasciano.
  const [urls] = useState<string[]>([])
  useEffect(() => () => urls.forEach((url) => URL.revokeObjectURL(url)), [urls])

  const add = async (files: File[]) => {
    setBusy(true)
    setMessage(null)
    const added: Shot[] = []
    for (const file of files.slice(0, most - shots.length)) {
      try {
        const blob = await shrinkPhoto(file)
        const url = URL.createObjectURL(blob)
        urls.push(url)
        added.push({ blob, url })
      } catch {
        setMessage('Una foto non si può leggere. Provane un’altra.')
      }
    }
    if (files.length > most - shots.length) setMessage(`Al massimo ${most} foto: le altre non sono state aggiunte.`)
    set([...shots, ...added])
    setBusy(false)
  }

  return (
    <>
      {shots.length > 0 && (
        <div className="shots">
          {shots.map((shot, i) => (
            <div key={isNew(shot) ? shot.url : shot.path}>
              <Preview shot={shot} />
              <button type="button" className="text" aria-label={`Togli la foto ${i + 1}`} onClick={() => set(shots.filter((s) => s !== shot))}>
                Togli
              </button>
            </div>
          ))}
        </div>
      )}
      {shots.length < most && (
        <label className="button secondary">
          {busy ? 'Un momento…' : most === 1 ? 'Aggiungi una foto' : 'Aggiungi foto'}
          <input
            className="hidden"
            type="file"
            accept="image/*"
            multiple={most > 1}
            disabled={busy}
            onChange={(event) => {
              const input = event.currentTarget
              void add([...(input.files ?? [])]).then(() => {
                input.value = ''
              })
            }}
          />
        </label>
      )}
      <Message>{message}</Message>
    </>
  )
}

type Saved = { data: unknown; error: { code?: string; message?: string } | null }

/** Toglie dall'archivio le proprie foto che nessun contenuto usa più. */
export async function tidyPhotos(): Promise<void> {
  const { data, error } = await supabase().rpc('unused_files')
  if (error) throw error
  const files = data as { bucket: string; path: string }[]
  for (const bucket of new Set(files.map((file) => file.bucket))) {
    await supabase().storage.from(bucket).remove(files.filter((file) => file.bucket === bucket).map((file) => file.path))
  }
}

/** Carica le foto nuove, salva il contenuto che le usa e toglie i file rimasti senza uso, comunque vada. */
export async function saveWithPhotos(me: string, shots: Shot[], before: string[], save: (paths: string[]) => PromiseLike<Saved>): Promise<Saved> {
  const storage = supabase().storage.from('photos')
  const uploaded: string[] = []
  const paths: string[] = []
  const undo = () => (uploaded.length ? storage.remove(uploaded) : null)
  for (const shot of shots) {
    if (!isNew(shot)) {
      paths.push(shot.path)
      continue
    }
    const path = `${me}/${crypto.randomUUID()}.jpg`
    const { error } = await storage.upload(path, shot.blob, { contentType: 'image/jpeg' })
    if (error) {
      await undo()
      return { data: null, error: { message: 'photo_failed' } }
    }
    uploaded.push(path)
    paths.push(path)
  }
  const result = await save(paths)
  if (result.error) await undo()
  else {
    const unused = before.filter((path) => !paths.includes(path))
    if (unused.length) await storage.remove(unused)
  }
  return result
}
