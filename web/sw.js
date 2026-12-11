/* GIE Pulse — Service Worker for PWA installability & background Web Push (iPhone iOS 16.4+ & Desktop/Android web) */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pulse-shell-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(d.title || 'GIE Pulse', {
      body: d.body || 'New update in GIE Pulse',
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { ref: d.ref || 'tasks' }
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      if (list.length) return list[0].focus();
      return self.clients.openWindow('./');
    })
  );
});
