// Service worker: solo notifiche, nessuna cache.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    // Contenuto non leggibile: si mostra comunque una notifica, iOS lo pretende.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'MUSE', {
      body: data.body ?? 'Hai una novità',
      icon: 'icon-192.png',
      data: { path: typeof data.path === 'string' && data.path.startsWith('/') ? data.path : '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = event.notification.data?.path ?? '/'
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => client.url.startsWith(scope))
      if (!open) return self.clients.openWindow(`${scope}#${path}`)
      open.postMessage({ open: path })
      return open.focus()
    })(),
  )
})
