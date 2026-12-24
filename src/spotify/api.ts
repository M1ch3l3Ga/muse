import { getAccessToken, ReconnectError } from './auth'

/** Una richiesta a Spotify a nome di chi usa MUSE, con errori da mostrare così come sono. */
export async function spotify(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: object): Promise<Response> {
  const send = async (force: boolean) =>
    fetch(`https://api.spotify.com/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${await getAccessToken(force)}`, ...(body && { 'Content-Type': 'application/json' }) },
      cache: 'no-store',
      body: body && JSON.stringify(body),
    })
  let response = await send(false)
  if (response.status === 401) response = await send(true)
  if (response.status === 401) throw new ReconnectError()
  if (response.status === 403) throw new Error('Spotify non lo permette a questo account.')
  if (response.status === 404) throw new Error('Su Spotify non c’è più.')
  if (response.status === 429) throw new Error('Troppe richieste a Spotify. Riprova tra poco.')
  if (!response.ok) throw new Error('Spotify non risponde. Riprova.')
  return response
}

export const spotifyMessage = (error: unknown) =>
  error instanceof ReconnectError ? 'Collega di nuovo Spotify dal profilo.' : (error as Error).message
