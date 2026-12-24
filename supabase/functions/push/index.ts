// Funzione server "push": consegna ai telefoni le notifiche in attesa.
// La sveglia il database e non accetta dati: chi la chiamasse da fuori anticiperebbe solo un invio già dovuto.
// Nessuna dipendenza: si pubblica anche incollandola nel pannello.
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void }

interface Row {
  kind: string
  actor: string
  actor_name: string
  content_id: string | null
  group_id: string | null
  title: string | null
  track_id: string | null
  endpoint: string
  p256dh: string
  auth: string
}

const TTL_S = 24 * 60 * 60
const env = (name: string) => Deno.env.get(name) ?? ''
const key = (dictionary: string, legacy: string): string => {
  const value = env(dictionary)
  return value ? (JSON.parse(value) as Record<string, string>).default : env(legacy)
}

function database(path: string, options: RequestInit = {}): Promise<Response> {
  const secret = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
  // Le chiavi nuove vanno solo in "apikey"; quelle vecchie sono JWT e servono anche come autorizzazione.
  const legacy: Record<string, string> = secret.startsWith('eyJ') ? { Authorization: `Bearer ${secret}` } : {}
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...options,
    headers: { apikey: secret, ...legacy, 'Content-Type': 'application/json' },
  })
}

// Titolo e artista ---------------------------------------------------------

async function askSpotify(id: string): Promise<string> {
  const login = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env('SPOTIFY_CLIENT_ID')}:${env('SPOTIFY_CLIENT_SECRET')}`)}` },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  })
  if (!login.ok) return ''
  const { access_token } = (await login.json()) as { access_token: string }
  const response = await fetch(`https://api.spotify.com/v1/tracks/${id}?market=IT`, { headers: { Authorization: `Bearer ${access_token}` } })
  if (!response.ok) return ''
  const track = (await response.json()) as { name: string; artists: { name: string }[] }
  return `${track.name} — ${track.artists.map((artist) => artist.name).join(', ')}`
}

/** Di solito il brano è appena passato dalla cache; se manca si chiede a Spotify, se non risponde resta il solo cuore. */
async function songText(id: string): Promise<string> {
  try {
    const cached = await database(`track_cache?track_id=eq.${id}&expires_at=gt.${new Date().toISOString()}&select=title,artist`)
    const [track] = cached.ok ? ((await cached.json()) as { title: string; artist: string }[]) : []
    return track ? `${track.title} — ${track.artist}` : await askSpotify(id)
  } catch {
    return ''
  }
}

async function message(row: Row): Promise<{ title: string; body: string; path: string }> {
  const { actor_name: who, title, content_id: id } = row
  const say = (body: string, path: string) => ({ title: who, body, path })
  switch (row.kind) {
    // Solo il cuore, il titolo e l'artista: nessun'altra parola.
    case 'heart':
      return { title: '❤️', body: await songText(row.track_id!), path: `/cuori/${id}` }
    case 'recommendation':
      return say('ti consiglia una canzone', `/consigli/${id}`)
    case 'review':
      return say('ha recensito il tuo consiglio', `/consigli/${id}`)
    case 'comment':
      return say('ha commentato la tua canzone', `/canzoni/${id}`)
    case 'group_invite':
      return say(`ti invita nel gruppo ${title}`, '/gruppi')
    case 'group_joined':
      return say(`ora fa parte del gruppo ${title}`, `/gruppi/${row.group_id}`)
    case 'playlist_track':
      return say(`ha aggiunto un brano a ${title}`, `/playlist/${id}`)
    case 'chain_link':
      return say(`ha aggiunto un anello a ${title}`, `/catene/${id}`)
    case 'capsule':
      return say(`ti ha mandato una capsula: ${title}`, `/capsule/${id}`)
    default:
      return { title: title ?? 'MUSE', body: 'La capsula si è aperta', path: `/capsule/${id}` }
  }
}

// Web Push: RFC 8291 (cifratura) e RFC 8292 (firma VAPID) -------------------

const bytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
const text64 = (data: Uint8Array) =>
  btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const utf8 = (text: string) => new TextEncoder().encode(text)
const join = (...parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}
const P256 = { name: 'ECDH', namedCurve: 'P-256' }

async function derive(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, material, length * 8))
}

async function encrypt(text: string, p256dh: string, auth: string): Promise<Uint8Array<ArrayBuffer>> {
  const theirs = bytes(p256dh)
  const own = await crypto.subtle.generateKey(P256, true, ['deriveBits'])
  const ownPublic = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey))
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, P256, false, []) },
      own.privateKey,
      256,
    ),
  )
  const material = await derive(shared, bytes(auth), join(utf8('WebPush: info\0'), theirs, ownPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const contentKey = await derive(material, salt, utf8('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await derive(material, salt, utf8('Content-Encoding: nonce\0'), 12)
  const aes = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt'])
  // Il 2 finale dice che è l'unico blocco.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(utf8(text), new Uint8Array([2])))
  return join(salt, new Uint8Array([0, 0, 16, 0, ownPublic.length]), ownPublic, new Uint8Array(sealed))
}

async function vapid(endpoint: string): Promise<string> {
  const publicKey = env('VAPID_PUBLIC_KEY')
  const point = bytes(publicKey)
  const signer = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: text64(point.slice(1, 33)), y: text64(point.slice(33)), d: env('VAPID_PRIVATE_KEY') },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const part = (value: object) => text64(utf8(JSON.stringify(value)))
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: env('VAPID_SUBJECT') }
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, utf8(unsigned))
  return `vapid t=${unsigned}.${text64(new Uint8Array(signature))}, k=${publicKey}`
}

async function deliver(row: Row): Promise<boolean> {
  const response = await fetch(row.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapid(row.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(TTL_S),
      Urgency: 'high',
    },
    body: await encrypt(JSON.stringify(await message(row)), row.p256dh, row.auth),
  })
  // Il telefono non è più iscritto: l'indirizzo non tornerà valido.
  if (response.status === 404 || response.status === 410) {
    await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(row.endpoint)}`, { method: 'DELETE' })
  } else if (!response.ok) {
    console.error('notifica rifiutata', new URL(row.endpoint).host, response.status, (await response.text()).slice(0, 200))
  }
  return response.ok
}

const reply = (body: unknown, status = 200) => Response.json(body, { status })

Deno.serve(async () => {
  // Prima di prendere in carico le notifiche: altrimenti andrebbero perse.
  if (!env('VAPID_PUBLIC_KEY') || !env('VAPID_PRIVATE_KEY') || !env('VAPID_SUBJECT')) return reply({ error: 'not_configured' }, 503)
  const claimed = await database('rpc/claim_push', { method: 'POST', body: '{}' })
  if (!claimed.ok) {
    console.error('notifiche non lette', claimed.status)
    return reply({ error: 'unexpected' }, 500)
  }
  const results = await Promise.allSettled(((await claimed.json()) as Row[]).map(deliver))
  for (const result of results) if (result.status === 'rejected') console.error('invio non riuscito', String(result.reason))
  return reply({ sent: results.filter((result) => result.status === 'fulfilled' && result.value).length })
})

export {}
