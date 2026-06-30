var CACHE = 'notas-claude-v1';
var ASSETS = ['.', 'index.html', 'style.css', 'app.js', 'manifest.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }));
});
self.addEventListener('fetch', function (e) {
  // Solo cachea el shell; las llamadas al backend van siempre a la red.
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request); }));
});
