import { challengeFor, randomToken } from './pkce'

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
// Gli ultimi quattro servono al player. Email e profilo li chiede la guida di Spotify: l'app non li legge.
const SCOPE = [
  'user-read-currently-playing',
  'streaming',
  'user-modify-playback-state',
  'user-read-email',
  'user-read-private',
].join(' ')
/** Chiesti solo quando si salva il primo brano. */
export const LIBRARY_SCOPES = ['user-library-read', 'user-library-modify']
/** Chiesti solo quando si trasferisce la prima playlist. */
export const playlistScopes = (isPublic: boolean) => [isPublic ? 'playlist-modify-public' : 'playlist-modify-private']
const PENDING_KEY = 'muse.spotify.login'
const TOKENS_KEY = 'muse.spotify.tokens'
const EXPIRY_MARGIN_MS = 60_000

interface Tokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
  /** Il refresh token scade 6 mesi dopo l'autorizzazione, anche se viene rinnovato. */
  authorizedAt: number
  scope?: string
}

interface Pending {
  verifier: string
  state: string
  /** Pagina di MUSE a cui tornare. */
  back?: string
}

interface TokenResponse {
  scope?: string
  access_token: string
  refresh_token?: string
  expires_in: number
}

export type LoginResult =
  | { kind: 'none' }
  | { kind: 'connected'; back?: string }
  | { kind: 'denied' }
  /** Il ritorno è arrivato in un contesto diverso da quello in cui è iniziato il login. */
  | { kind: 'lost-context' }
  | { kind: 'failed'; detail: string }

/** Serve ricollegare Spotify: token assenti, scaduti o revocati. */
export class ReconnectError extends Error {}

export const clientId: string = import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? ''

export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

function saveTokens(tokens: Tokens): void {
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens))
}

export function authorizedAt(): Date | null {
  const tokens = read<Tokens>(TOKENS_KEY)
  return tokens ? new Date(tokens.authorizedAt) : null
}

const granted = () => read<Tokens>(TOKENS_KEY)?.scope?.split(' ') ?? []
export function hasScopes(scopes: string[]): boolean {
  const have = granted()
  return scopes.every((scope) => have.includes(scope))
}

export function disconnect(): void {
  localStorage.removeItem(TOKENS_KEY)
}

export async function startLogin(back?: string, extra: string[] = []): Promise<void> {
  const verifier = randomToken()
  const state = randomToken(16)
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, back } satisfies Pending))
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    state,
    // Un nuovo permesso non deve far perdere quelli già dati.
    scope: [...new Set([...SCOPE.split(' '), ...granted(), ...extra])].join(' '),
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  })
  location.assign(`${AUTHORIZE_URL}?${params}`)
}

function requestToken(body: Record<string, string>): Promise<Response> {
  return fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, ...body }),
  })
}

export function isLoginReturn(): boolean {
  const query = new URLSearchParams(location.search)
  return query.has('code') || query.has('error')
}

/** Da chiamare all'avvio: conclude il login se Spotify ha appena riportato qui. */
export async function completeLogin(): Promise<LoginResult> {
  const query = new URLSearchParams(location.search)
  const code = query.get('code')
  const error = query.get('error')
  if (!code && !error) return { kind: 'none' }

  // Il codice vale una volta sola: via subito dall'indirizzo e dalla memoria.
  history.replaceState(null, '', location.pathname + location.hash)
  const pending = read<Pending>(PENDING_KEY)
  localStorage.removeItem(PENDING_KEY)

  if (!pending) return { kind: 'lost-context' }
  if (query.get('state') !== pending.state) return { kind: 'failed', detail: 'state non valido' }
  if (error === 'access_denied') return { kind: 'denied' }
  if (!code) return { kind: 'failed', detail: error ?? 'risposta senza codice' }

  try {
    const response = await requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      code_verifier: pending.verifier,
    })
    if (!response.ok) return { kind: 'failed', detail: `token, HTTP ${response.status}` }
    const data = (await response.json()) as TokenResponse
    if (!data.refresh_token) return { kind: 'failed', detail: 'refresh token assente' }
    saveTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
      authorizedAt: Date.now(),
      scope: data.scope,
    })
    return { kind: 'connected', back: pending.back }
  } catch {
    return { kind: 'failed', detail: 'rete non disponibile' }
  }
}

let refreshing: Promise<string> | null = null

async function refresh(current: Tokens): Promise<string> {
  const response = await requestToken({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken,
  })
  if (response.status === 400) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    if (body?.error === 'invalid_grant') {
      disconnect()
      throw new ReconnectError()
    }
  }
  // Gli altri errori sono temporanei o di configurazione: i token restano.
  if (!response.ok) throw new Error(`rinnovo token, HTTP ${response.status}`)
  const data = (await response.json()) as TokenResponse
  saveTokens({
    ...current,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? current.refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  })
  return data.access_token
}

export async function getAccessToken(force = false): Promise<string> {
  const tokens = read<Tokens>(TOKENS_KEY)
  if (!tokens) throw new ReconnectError()
  if (!force && Date.now() < tokens.expiresAt - EXPIRY_MARGIN_MS) return tokens.accessToken
  // Un solo rinnovo alla volta: il vecchio refresh token può smettere di valere.
  refreshing ??= refresh(tokens).finally(() => {
    refreshing = null
  })
  return refreshing
}
