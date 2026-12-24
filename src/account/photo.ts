import type { Profile } from './account'
import { supabase } from './client'

const SIDE = 512

/** Ritaglia al centro e riduce. Ridisegnare la foto elimina anche i dati nascosti, come il luogo dello scatto. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file)
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(side, SIDE)
  canvas
    .getContext('2d')!
    .drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Foto non leggibile'))), 'image/jpeg', 0.85),
  )
}

export async function changePhoto(profile: Profile, file: File): Promise<string | null> {
  let photo: Blob
  try {
    photo = await shrink(file)
  } catch {
    return 'Questa foto non si può leggere. Provane un’altra.'
  }
  const failed = 'La foto non è stata salvata. Riprova.'
  const storage = supabase().storage.from('avatars')
  const path = `${profile.id}/${crypto.randomUUID()}.jpg`
  if ((await storage.upload(path, photo, { contentType: 'image/jpeg' })).error) return failed
  const { error } = await supabase().from('profiles').update({ avatar_path: path }).eq('id', profile.id)
  // Resta un solo file per persona, qualunque sia l'esito.
  const unused = error ? path : profile.avatar_path
  if (unused) await storage.remove([unused])
  return error ? failed : null
}
