import { getAccessToken, ReconnectError } from './auth'

const URL_LIBRARY = 'https://api.spotify.com/v1/me/library'

async function call(method: 'GET' | 'PUT' | 'DELETE', path: string, id: string): Promise<Response> {
  const send = async (force: boolean) =>
    fetch(`${URL_LIBRARY}${path}?uris=${encodeURIComponent(`spotify:track:${id}`)}`, {
      method,
      headers: { Authorization: `Bearer ${await getAccessToken(force)}` },
      cache: 'no-store',
    })
  let response = await send(false)
  if (response.status === 401) response = await send(true)
  if (response.status === 401) throw new ReconnectError()
  if (response.status === 403) throw new Error('Spotify non lo permette a questo account.')
  if (response.status === 429) throw new Error('Troppe richieste a Spotify. Riprova tra poco.')
  if (!response.ok) throw new Error('Spotify non risponde. Riprova.')
  return response
}

export async function isSaved(id: string): Promise<boolean> {
  const answer = (await (await call('GET', '/contains', id)).json()) as boolean[]
  return answer[0] === true
}

export async function setSaved(id: string, saved: boolean): Promise<void> {
  await call(saved ? 'PUT' : 'DELETE', '', id)
}
