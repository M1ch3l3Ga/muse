import { spotify } from './api'

const path = (id: string, end = '') => `/me/library${end}?uris=${encodeURIComponent(`spotify:track:${id}`)}`

export async function isSaved(id: string): Promise<boolean> {
  const answer = (await (await spotify('GET', path(id, '/contains'))).json()) as boolean[]
  return answer[0] === true
}

export async function setSaved(id: string, saved: boolean): Promise<void> {
  await spotify(saved ? 'PUT' : 'DELETE', path(id))
}
