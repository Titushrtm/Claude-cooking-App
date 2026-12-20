// Netzwerk zuerst, offline aus dem Cache. So gibt es nach Updates nie veraltete Dateien.
const CACHE = 'kochen-v3';
const SHELL = ['./', 'index.html', 'styles.css', 'js/catalog.js', 'js/core.js', 'js/recipes-1.js', 'js/recipes-2.js', 'js/recipes-3.js', 'js/app.js', 'manifest.json', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
