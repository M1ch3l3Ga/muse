import { spotify } from './api'

export const playlistUrl = (id: string) => `https://open.spotify.com/playlist/${encodeURIComponent(id)}`

/** Sostituisce i brani della copia. Spotify ne accetta 100 per volta, quanti ne può avere una playlist di MUSE. */
export async function fillCopy(id: string, tracks: string[]): Promise<void> {
  await spotify('PUT', `/playlists/${id}/items`, { uris: tracks.map((track) => `spotify:track:${track}`) })
}

/** Crea una playlist vuota nell'account di chi trasferisce. `isPublic`: apribile da chiunque abbia il link. */
export async function createCopy(name: string, isPublic: boolean): Promise<string> {
  const response = await spotify('POST', '/me/playlists', { name, public: isPublic, description: 'Creata con MUSE' })
  return ((await response.json()) as { id: string }).id
}
