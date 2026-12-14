/* 홀덤, 한 수씩 — service worker (오프라인 캐시)
   자산 URL에 버전 쿼리가 붙어 있으므로, 배포할 때 index.html의 ?v= 값과
   아래 VERSION·ASSETS를 함께 올립니다. */
const VERSION = 'holdem-bible-v31-2026-12-14-pace';
const CACHE = VERSION;
const QUERY = '20261214e';
const ASSETS = [
  './',
  './index.html',
  './academy.html',
  `./academy.html?v=${QUERY}`,
  `./assets/hand-review.js?v=${QUERY}`,
  `./assets/table-sound.js?v=${QUERY}`,
  `./assets/table-foley.wav?v=${QUERY}`,
  './academy.html?v=20261214d',
  './academy.html?v=20261214c',
  './academy.html?v=20261214b',
  './academy.html?v=20261214a',
  './academy.html?v=20261213a',
  './academy.html?v=20261206b',
  './academy.html?v=20261206a',
  './academy.html?v=20261205b',
  './academy.html?v=20261204-center',
  './academy.html?v=20261204-next',
  './academy.html?v=20261204-cardfix',
  './academy.html?v=20261204-center2',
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
    // HTTP 캐시를 건너뛰고 원본에서 받아, 배포 직후에도 최신 파일을 담습니다.
    await Promise.all(ASSETS.map(url =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    self.skipWaiting();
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

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        const cache = await caches.open(CACHE);
        cache.put(new URL(req.url).pathname.replace(/\/$/, '/index.html'), fresh.clone());
        return fresh;
      } catch (err) {
        return (await caches.match(req)) ||
          (await caches.match(new URL(req.url).pathname)) ||
          (await caches.match('./index.html')) ||
          Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreVary: true });
    if (cached) {
      // 백그라운드에서 조용히 갱신
      fetch(req).then(res => {
        if (res && res.ok) caches.open(CACHE).then(c => c.put(req, res));
      }).catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
      }
      return res;
    } catch (err) {
      return Response.error();
    }
  })());
});
