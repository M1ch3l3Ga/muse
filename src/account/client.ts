import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url: string = import.meta.env.VITE_SUPABASE_URL ?? ''
const key: string = import.meta.env.VITE_SUPABASE_KEY ?? ''

export const isConfigured = Boolean(url && key)

let client: SupabaseClient | undefined
export function supabase(): SupabaseClient {
  // L'indirizzo non va letto da Supabase: anche Spotify torna con "?code=".
  client ??= createClient(url, key, { auth: { detectSessionInUrl: false } })
  return client
}

export const MAX_MEMBERS = 6
export const USERNAME = /^[a-z0-9_.]{3,24}$/
export const cleanUsername = (text: string) => text.trim().toLowerCase().replace(/^@/, '')

export const inviteLink = (code: string) =>
  `${location.origin}${import.meta.env.BASE_URL}#/invito/${code}`

const MESSAGES: Record<string, string> = {
  '42501': 'Non è più possibile: l’amicizia, il gruppo o i permessi sono cambiati.',
  invalid_credentials: 'Email o password non corrette.',
  user_already_exists: 'Esiste già un account con questa email. Prova ad accedere.',
  email_exists: 'Esiste già un account con questa email. Prova ad accedere.',
  email_address_invalid: 'Controlla l’indirizzo email.',
  validation_failed: 'Controlla l’indirizzo email.',
  weak_password: 'Password troppo debole: scegline una più lunga.',
  same_password: 'Scegli una password diversa da quella attuale.',
  otp_expired: 'Questo link è scaduto o è già stato usato. Chiedine uno nuovo.',
  over_request_rate_limit: 'Troppi tentativi. Riprova tra qualche minuto.',
  over_email_send_rate_limit: 'Troppe email richieste. Riprova più tardi.',
  '23505': 'Questo username è già in uso.',
}

const REASONS: Record<string, string> = {
  playlist_full: 'La playlist ha già 100 canzoni, il massimo.',
  date_passed: 'Scegli un giorno a partire da domani.',
  chain_moved: 'Nel frattempo è arrivato un altro anello. Guardalo, poi riprova.',
  not_your_turn: 'L’ultimo anello è tuo: ora tocca a qualcun altro.',
  photo_failed: 'Una foto non è stata caricata. Riprova.',
}

/** Trasforma un errore di Supabase in una frase comprensibile. */
export function errorText(error: { code?: string; message?: string }): string {
  if (error.message?.includes('members_limit')) {
    return `Tra persone e inviti aperti siete già in ${MAX_MEMBERS}. Annulla un invito per crearne un altro.`
  }
  const known = Object.entries(REASONS).find(([reason]) => error.message?.includes(reason))
  if (known) return known[1]
  if (error.code === '23505' && error.message?.includes('track_id')) return 'Questa canzone c’è già.'
  if (error.message?.includes('request_gone')) return 'Questa richiesta non c’è più.'
  return MESSAGES[error.code ?? ''] ?? 'Qualcosa non ha funzionato. Controlla la connessione e riprova.'
}
