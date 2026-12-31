/* VOID STRIKES X service worker — v2.8.1
   App-shell cache for installable/offline play.
   Resilient install: each shell file cached individually so one
   failure can never block SW activation / Chrome install prompt. */
var CACHE = 'void-strikes-v2.8.1';
var SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/style.css?v=2.8.1',
  '/js/audio.js?v=2.8.1',
  '/js/characters.js?v=2.8.1',
  '/js/game.js?v=2.8.1',
  '/js/app.js?v=2.8.1',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () { /* one miss never kills install */ });
      }));
    }).then(function () { return self.skipWaiting(); })
      .catch(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* Live data / sockets: always network, never cached. */
  if (url.origin === self.location.origin &&
      (url.pathname === '/health' || url.pathname === '/ws' || url.pathname === '/stats' || url.pathname === '/visit' || url.pathname === '/leaderboard')) return;

  /* Page navigations: network-first, offline fallback to cached shell. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put('/', copy); });
        return res;
      }).catch(function () {
        return caches.match('/').then(function (hit) {
          return hit || caches.match('/index.html');
        });
      })
    );
    return;
  }

  /* Static assets (same-origin + Three.js CDN): cache-first. */
  var isStatic = url.origin === self.location.origin ||
    url.href.indexOf('cdnjs.cloudflare.com/ajax/libs/three.js/') !== -1;
  if (!isStatic) return;
  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});
