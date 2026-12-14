/* 홀덤, 한 수씩 — service worker (오프라인 캐시)
   자산 URL에 버전 쿼리가 붙어 있으므로, 배포할 때 index.html의 ?v= 값과
   아래 VERSION·ASSETS를 함께 올립니다. */
const VERSION = 'holdem-bible-v32-2026-12-14-review';
const CACHE = VERSION;
const QUERY = '20261214f';
const ASSETS = [
  './',
  './index.html',
  './academy.html',
  `./academy.html?v=${QUERY}`,
  `./assets/hand-review.js?v=${QUERY}`,
  `./assets/table-sound.js?v=${QUERY}`,
  `./assets/table-foley.wav?v=${QUERY}`,
  `./assets/app.css?v=${QUERY}`,
  `./assets/app.js?v=${QUERY}`,
  `./assets/card-suits.css?v=${QUERY}`,
  `./assets/card-suits.js?v=${QUERY}`,
  `./assets/poker.js?v=${QUERY}`,
  `./assets/cash.js?v=${QUERY}`,
  `./assets/tables.js?v=${QUERY}`,
  `./assets/heads-up.js?v=${QUERY}`,
  `./assets/hand-history.js?v=${QUERY}`,
  `./data/book-data.json?v=${QUERY}`,
  './manifest.webmanifest',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // addAll commits once. A failed response leaves the active worker intact.
    await cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('holdem-bible-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      // Keep the offline shell paired with its own scripts, even when a
      // newer HTML page is already live but one of its assets is missing.
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh.ok) return fresh;
      } catch { /* offline */ }
      return (await cache.match(url.pathname, { ignoreSearch:true, ignoreVary:true }))
        || (await cache.match('./index.html', { ignoreVary:true })) || Response.error();
    }
    return (await cache.match(req, { ignoreVary:true })) || fetch(req);
  })());
});
