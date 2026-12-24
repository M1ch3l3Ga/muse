// Verifica se la ricerca nel catalogo funziona dal server, senza login di un utente.
// Mostra solo esiti e conteggi. Uso: npm run spotify:prova -- "titolo o artista"
const { VITE_SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = process.env
if (!id || !secret) {
  console.error('In .env.local mancano VITE_SPOTIFY_CLIENT_ID o SPOTIFY_CLIENT_SECRET.')
  process.exit(1)
}
const query = process.argv.slice(2).join(' ') || 'yellow'

async function read(step, url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15_000) })
  if (response.ok) return response.json()
  const wait = response.headers.get('Retry-After')
  const body = (await response.text()).slice(0, 300)
  throw new Error(`${step}: HTTP ${response.status}${wait ? `, riprova tra ${wait} s` : ''} ${body}`)
}

try {
  const { access_token } = await read('Token', 'https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  })
  console.log('Token senza utente: ok')
  const search = async (offset) => {
    const params = new URLSearchParams({ q: query, type: 'track', market: 'IT', limit: '10', offset: String(offset) })
    const { tracks } = await read('Ricerca', `https://api.spotify.com/v1/search?${params}`, {
      headers: { Authorization: `Bearer ${access_token}` },
    })
    return tracks.items
  }
  const items = await search(0)
  const complete = items.filter((t) => t.id && t.name && t.artists?.length && t.album?.name && t.album.images?.length)
  console.log(`Ricerca: ok, ${items.length} risultati, ${complete.length} con tutti i dati che servono`)
  console.log(`Pagina successiva: ok, ${(await search(10)).length} risultati`)
} catch (error) {
  console.error(`Prova fallita. ${error.message}`)
  process.exitCode = 1
}
