try { importScripts('./sw-shell.js'); } catch (e) { /* dev build */ }
/* GIE Pulse — Service Worker for PWA installability & background Web Push (iPhone iOS 16.4+ & Desktop/Android web) */
// App-shell cache: the build writes the file list and a hash of their contents, so every deploy gets a fresh cache
// and the app opens from the phone instantly instead of downloading ~1 MB on every launch.
const SHELL = self.PULSE_SHELL || { v: 'dev', files: [] };
const CACHE = 'pulse-shell-' + SHELL.v;
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.files.map((f) => c.add(new Request(f, { cache: 'reload' })).catch(() => {})))));
});
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pulse-shell-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.endsWith('/sw.js')) return;
  const key = r.mode === 'navigate' ? new URL('./index.html', self.registration.scope).href : r;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(r);
    if (res && res.ok && res.type === 'basic') c.put(key, res.clone()).catch(() => {});
    return res;
  }).catch(() => fetch(r)));
});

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
