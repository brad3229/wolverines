self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request)))

self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'ATLAS', {
      body: data.body ?? '',
      icon: '/wolverines/favicon.svg',
      badge: '/wolverines/favicon.svg',
      data: { url: data.url ?? '/wolverines/' },
      tag: data.tag ?? 'drill-reminder',
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.url ?? '/wolverines/'
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const win of wins) {
        if (win.url.includes('/wolverines/') && 'focus' in win) {
          // navigate() rejects for windows this worker doesn't control yet.
          return win.focus().then((w) => w.navigate(target)).catch(() => clients.openWindow(target))
        }
      }
      return clients.openWindow(target)
    })
  )
})
