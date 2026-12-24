// Prova la funzione server vera: il messaggio cifrato si apre con la libreria usata dai browser di prova.
import { createECDH, createPublicKey, randomBytes, verify } from 'node:crypto'
import { createRequire } from 'node:module'
import { beforeEach, expect, test, vi } from 'vitest'

const ece = createRequire(createRequire(import.meta.url).resolve('web-push'))('http_ece') as {
  decrypt(data: Buffer, options: object): Buffer
}
const TRACK = 'a'.repeat(22)
const ENDPOINT = 'https://web.push.apple.com/abc'

const phone = createECDH('prime256v1')
const p256dh = phone.generateKeys('base64url')
const auth = randomBytes(16)
const server = createECDH('prime256v1')
const publicKey = server.generateKeys('base64url')

const row = (kind: string, more: object = {}) => ({
  kind, actor: 'x', actor_name: 'Nora', content_id: 'c1', group_id: null, title: 'Binari', track_id: null,
  endpoint: ENDPOINT, p256dh, auth: auth.toString('base64url'), ...more,
})

let handler: () => Promise<Response>
let env: Record<string, string>
let pending: object[]
let cache: object[]
let pushStatus: number
let calls: { method: string; url: string; headers: Headers; body: unknown }[]

const run = async () => {
  const response = await handler()
  return { status: response.status, ...(await response.json()) }
}
const sent = () =>
  calls
    .filter((call) => call.url === ENDPOINT)
    .map((call) =>
      JSON.parse(ece.decrypt(Buffer.from(call.body as Uint8Array), { version: 'aes128gcm', privateKey: phone, authSecret: auth }).toString()),
    )

beforeEach(async () => {
  env = {
    SUPABASE_URL: 'https://db', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', SPOTIFY_CLIENT_ID: 'i', SPOTIFY_CLIENT_SECRET: 's',
    VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: server.getPrivateKey('base64url'), VAPID_SUBJECT: 'https://muse.test/',
  }
  pending = []
  cache = [{ title: 'Yellow', artist: 'Coldplay' }]
  pushStatus = 201
  calls = []
  vi.stubGlobal('Deno', { env: { get: (name: string) => env[name] }, serve: (h: typeof handler) => (handler = h) })
  vi.stubGlobal('fetch', async (url: string, options: RequestInit = {}) => {
    calls.push({ method: options.method ?? 'GET', url, headers: new Headers(options.headers), body: options.body })
    if (url.endsWith('/rpc/claim_push')) return Response.json(pending)
    if (url.includes('/track_cache')) return Response.json(cache)
    if (url.includes('/api/token')) return Response.json({ access_token: 't' })
    if (url.includes('/v1/tracks/')) return Response.json({ name: 'Titolo', artists: [{ name: 'Uno' }, { name: 'Due' }] })
    return new Response(null, { status: url === ENDPOINT ? pushStatus : 204 })
  })
  vi.resetModules()
  await import('../functions/push/index')
})

test('💌: solo cuore, titolo e artista, cifrati per quel telefono', async () => {
  pending = [row('heart', { track_id: TRACK })]
  expect(await run()).toEqual({ status: 200, sent: 1 })
  expect(sent()).toEqual([{ title: '❤️', body: 'Yellow — Coldplay', path: '/cuori/c1' }])
  cache = []
  await run()
  expect(sent()[1].body).toBe('Titolo — Uno, Due')
})

test('firma VAPID valida, per il servizio giusto e a scadenza', async () => {
  pending = [row('comment')]
  await run()
  const header = calls.find((call) => call.url === ENDPOINT)!.headers.get('Authorization')!
  const [, token, k] = header.match(/^vapid t=(.+), k=(.+)$/)!
  expect(k).toBe(publicKey)
  const [head, claims, signature] = token.split('.')
  const point = Buffer.from(publicKey, 'base64url')
  const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }
  const publicObject = createPublicKey({ key: jwk, format: 'jwk' })
  expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicObject, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
  const { aud, exp } = JSON.parse(Buffer.from(claims, 'base64url').toString())
  expect(aud).toBe('https://web.push.apple.com')
  expect(exp - Date.now() / 1000).toBeLessThan(24 * 3600)
})

test('gli altri avvisi dicono chi, che cosa e dove', async () => {
  pending = [row('playlist_track'), row('group_joined', { group_id: 'g1', title: 'Treno' }), row('capsule_opened', { title: 'Porto' })]
  await run()
  // Partono insieme: l'ordine di arrivo non conta.
  const byPath = (list: { title: string; body: string; path: string }[]) => list.sort((a, b) => a.path.localeCompare(b.path))
  expect(byPath(sent())).toEqual(byPath([
    { title: 'Nora', body: 'ha aggiunto un brano a Binari', path: '/playlist/c1' },
    { title: 'Nora', body: 'ora fa parte del gruppo Treno', path: '/gruppi/g1' },
    { title: 'Porto', body: 'La capsula si è aperta', path: '/capsule/c1' },
  ]))
})

test('un telefono non più iscritto viene dimenticato', async () => {
  pending = [row('comment')]
  pushStatus = 410
  expect(await run()).toEqual({ status: 200, sent: 0 })
  expect(calls.some((call) => call.method === 'DELETE' && call.url.endsWith(encodeURIComponent(ENDPOINT)))).toBe(true)
})

test('senza chiavi non prende in carico nulla', async () => {
  env.VAPID_PRIVATE_KEY = ''
  expect(await run()).toMatchObject({ status: 503 })
  expect(calls).toEqual([])
})
