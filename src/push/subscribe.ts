import { supabase } from '../account/client'

export const vapidPublicKey: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''

export type PushResult = { kind: 'on' } | { kind: 'unsupported' } | { kind: 'denied' } | { kind: 'failed'; detail: string }

export function isInstalled(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export async function registerWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  // Toccando una notifica con MUSE già aperta, il service worker dice quale pagina mostrare.
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent<{ open?: unknown }>) => {
    const path = event.data?.open
    if (typeof path === 'string' && path.startsWith('/')) location.hash = path
  })
  navigator.serviceWorker.startMessages()
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
}

/** L'iscrizione di questo telefono, se c'è. Non attende il service worker, che in alcuni browser non parte. */
async function current(): Promise<PushSubscription | null> {
  if (!isPushSupported() || Notification.permission !== 'granted') return null
  return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null
}
export const isPushOn = async () => (await current()) !== null

async function save(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase().rpc('save_push', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth })
  if (error) throw new Error('iscrizione non salvata')
}

/** Va chiamata direttamente da un tocco, altrimenti iOS nega il permesso. */
export async function turnPushOn(): Promise<PushResult> {
  if (!isPushSupported()) return { kind: 'unsupported' }
  try {
    if ((await Notification.requestPermission()) !== 'granted') return { kind: 'denied' }
    const { pushManager } = await navigator.serviceWorker.ready
    // Un'iscrizione vecchia può essere legata a un'altra chiave: si riparte da zero.
    await (await pushManager.getSubscription())?.unsubscribe()
    const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(vapidPublicKey) })
    try {
      await save(subscription)
    } catch (error) {
      await subscription.unsubscribe()
      throw error
    }
    return { kind: 'on' }
  } catch (error) {
    return { kind: 'failed', detail: error instanceof Error ? error.message : 'sconosciuto' }
  }
}

/** Anche all'uscita: chi entra dopo sullo stesso telefono non deve ricevere gli avvisi di un'altra persona. */
export async function turnPushOff(): Promise<void> {
  const subscription = await current().catch(() => null)
  if (!subscription) return
  // Basta togliere l'iscrizione dal telefono perché gli avvisi non arrivino più; il server se ne accorge al primo invio.
  await Promise.allSettled([supabase().rpc('remove_push', { endpoint: subscription.endpoint }), subscription.unsubscribe()])
}

/** A ogni apertura: il telefono può aver cambiato indirizzo, o essere passato a un'altra persona. */
export async function refreshPush(): Promise<void> {
  const subscription = await current()
  if (subscription) await save(subscription)
}
