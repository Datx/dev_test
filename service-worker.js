var CACHE = 'notas-claude-v2';
var ASSETS = ['.', 'index.html', 'style.css', 'app.js', 'manifest.json'];

self.addEventListener('install', function (e) {
  self.skipWaiting(); // la versión nueva toma el control sin esperar a cerrar la app
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }));
});

self.addEventListener('activate', function (e) {
  // Borra las cachés de versiones anteriores (si no, caches.match podría seguir sirviéndolas).
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
                             .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  // Solo el shell (GET del mismo origen); las llamadas al backend van siempre a la red.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  // Red primero, para que los cambios publicados lleguen; la caché queda de respaldo sin conexión.
  e.respondWith(
    fetch(e.request).then(function (r) {
      if (r.ok) {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return r;
    }).catch(function () { return caches.match(e.request); })
  );
});
