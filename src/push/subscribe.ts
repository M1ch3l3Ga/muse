export const vapidPublicKey: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''

export type PushResult =
  | { kind: 'subscribed'; json: string }
  | { kind: 'unsupported' }
  | { kind: 'denied' }
  | { kind: 'failed'; detail: string }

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
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
}

/** Va chiamata direttamente da un tocco, altrimenti iOS nega il permesso. */
export async function subscribe(): Promise<PushResult> {
  if (!isPushSupported()) return { kind: 'unsupported' }
  try {
    if ((await Notification.requestPermission()) !== 'granted') return { kind: 'denied' }
    const { pushManager } = await navigator.serviceWorker.ready
    // Un'iscrizione vecchia può essere legata a un'altra chiave: si riparte da zero.
    await (await pushManager.getSubscription())?.unsubscribe()
    const subscription = await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(vapidPublicKey),
    })
    return { kind: 'subscribed', json: JSON.stringify(subscription) }
  } catch (error) {
    return { kind: 'failed', detail: error instanceof Error ? error.message : 'sconosciuto' }
  }
}
