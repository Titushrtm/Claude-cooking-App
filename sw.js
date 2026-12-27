// Service Worker: immer zuerst das Netz fragen (am HTTP-Cache vorbei), offline aus dem Cache.
// Die Versionsnummer kommt aus js/version.js – ändert sie sich, installiert sich der neue Worker sofort.
importScripts('js/version.js');
const CACHE = 'kochen-' + self.APP_VERSION;
const SDK_CACHE = 'firebase-sdk';
const SHELL = ['./', 'index.html', 'styles.css', 'js/version.js', 'js/catalog.js', 'js/core.js', 'js/recipes-family.js', 'js/recipes-fotos-1.js', 'js/recipes-fotos-2.js', 'js/recipes-fotos-3.js', 'js/images.js', 'js/ai.js', 'js/sync-config.js', 'js/sync.js', 'js/vendor/qrcode.js', 'js/app.js', 'manifest.json', 'icon-180.png', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== SDK_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Firebase-Bibliothek (Synchronisierung): Adressen enthalten die Version, ändern sich also nie.
  if (e.request.method === 'GET' && url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(caches.open(SDK_CACHE).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // cache: 'no-cache' = beim Server nachfragen, ob es eine neuere Datei gibt (GitHub Pages cacht sonst 10 Minuten).
  const fresh = e.request.mode === 'navigate' ? new Request(url.href, { cache: 'no-cache' }) : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(fetch(fresh).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
