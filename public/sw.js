// Service worker della prova tecnica: solo notifiche, nessuna cache.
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
    self.registration.showNotification(data.title || 'Senti questa', {
      body: data.body || 'Hai una novità',
      icon: 'icon-192.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => client.url.startsWith(scope))
      return open ? open.focus() : self.clients.openWindow(scope)
    })(),
  )
})
