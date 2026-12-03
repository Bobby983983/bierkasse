const CACHE = 'bk-v4';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => null)))));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'bk-auth').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let title = '🍺 Bierkasse', body = 'Wie viel hast du heute getrunken? Kurz eintragen – auch wenn es 0 war.';
    try {
      const c = await caches.open('bk-auth'); const r = await c.match('auth');
      if (r) {
        const a = await r.json();
        const res = await fetch(a.api, { method: 'POST', body: JSON.stringify({ fn: 'pushText', args: [a.name, a.token] }) });
        const j = await res.json(); if (j.ok && j.data) { title = j.data.title || title; body = j.data.body || body; }
      }
    } catch (err) {}
    await self.registration.showNotification(title, { body: body, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'bierkasse', renotify: true });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if ('focus' in w) { w.navigate('./'); return w.focus(); } }
    return clients.openWindow('./');
  }));
});
