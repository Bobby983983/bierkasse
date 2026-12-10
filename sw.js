const CACHE = 'bk-v11';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './badge-96.png', './tvn-192.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => null)))));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'bk-auth').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r && r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
  e.waitUntil(net.catch(() => null));
  // Schlechtes Netz: nach 2,5 s die gespeicherte Version zeigen statt ewig Startbild
  const slow = new Promise(res => setTimeout(res, 2500)).then(() => caches.match(e.request, { ignoreSearch: true }));
  e.respondWith(new Promise(resolve => {
    let done = false; const ok = r => { if (!done && r) { done = true; resolve(r); } };
    net.then(ok).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => ok(r || Response.error())));
    slow.then(ok);
  }));
});
const REMIND = 'Wie viel hast du heute getrunken? Kurz eintragen – auch wenn es 0 war.';
async function getAuth() { try { const c = await caches.open('bk-auth'); const r = await c.match('auth'); return r ? await r.json() : null; } catch (e) { return null; } }
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let title = '🍺 Bierkasse', body = REMIND;
    const a = await getAuth();
    try {
      if (a) {
        const res = await fetch(a.api, { method: 'POST', body: JSON.stringify({ fn: 'pushText', args: [a.name, a.token] }) });
        const j = await res.json(); if (j.ok && j.data) { title = j.data.title || title; body = j.data.body || body; }
      }
    } catch (err) {}
    const isReminder = body === REMIND;
    const opts = { body: body, icon: 'tvn-192.png', badge: 'badge-96.png', tag: 'bierkasse', renotify: true, data: { date: todayStr() } };
    if (isReminder && a) opts.actions = [{ action: 'n0', title: '0 – nichts getrunken' }, { action: 'n3', title: '3 🍺' }];
    await self.registration.showNotification(title, opts);
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const m = /^n(\d)$/.exec(e.action || '');
  if (m) {
    const n = Number(m[1]), date = (e.notification.data && e.notification.data.date) || todayStr();
    e.waitUntil((async () => {
      const a = await getAuth(); let msg = '⚠️ Eintragen hat nicht geklappt – bitte in der App eintragen.';
      try {
        if (a) {
          const res = await fetch(a.api, { method: 'POST', body: JSON.stringify({ fn: 'setDay', args: [a.name, a.token, date, n] }) });
          const j = await res.json();
          if (j.ok) { const d = new Date(date + 'T12:00:00'); msg = '✔︎ ' + n + (n ? ' 🍺' : '') + ' für ' + ['So','Mo','Di','Mi','Do','Fr','Sa'][d.getDay()] + ', ' + d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' eingetragen. Prost!'; }
        }
      } catch (err) {}
      await self.registration.showNotification('🍺 Bierkasse', { body: msg, icon: 'tvn-192.png', badge: 'badge-96.png', tag: 'bierkasse' });
    })());
    return;
  }
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if ('focus' in w) { w.navigate('./'); return w.focus(); } }
    return clients.openWindow('./');
  }));
});
