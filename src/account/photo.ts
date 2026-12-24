import { supabase } from './client'

const SIDE = 512
const LONG_SIDE = 1280
export type Bucket = 'avatars' | 'groups' | 'photos'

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
  return toJpeg(canvas)
}

/** Riduce senza ritagliare. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, LONG_SIDE / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return toJpeg(canvas)
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Foto non leggibile'))), 'image/jpeg', 0.85),
  )
}

/** Carica la foto di un profilo o di un gruppo e toglie quella precedente. */
export async function changePhoto(bucket: 'avatars' | 'groups', id: string, previous: string | null, file: File): Promise<string | null> {
  let photo: Blob
  try {
    photo = await shrink(file)
  } catch {
    return 'Questa foto non si può leggere. Provane un’altra.'
  }
  const failed = 'La foto non è stata salvata. Riprova.'
  const storage = supabase().storage.from(bucket)
  const path = `${id}/${crypto.randomUUID()}.jpg`
  if ((await storage.upload(path, photo, { contentType: 'image/jpeg' })).error) return failed
  const { error } =
    bucket === 'avatars'
      ? await supabase().from('profiles').update({ avatar_path: path }).eq('id', id)
      : await supabase().from('groups').update({ photo_path: path }).eq('id', id)
  // Resta un solo file, qualunque sia l'esito.
  const unused = error ? path : previous
  if (unused) await storage.remove([unused])
  return error ? failed : null
}
