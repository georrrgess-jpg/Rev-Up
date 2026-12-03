/* Rev Up service worker — generated at build time from src/sw/sw-template.js.
 * Precaches one immutable revision of the app. Updates wait until the page asks
 * (after saving, on a safe screen), so HTML and hashed assets never mix versions. */
const VERSION = 'e31cd6a1b53f';
const SCOPE = '/Rev-Up/';
const PREFIX = 'revup:' + SCOPE + ':';
const CACHE = PREFIX + VERSION;
const ASSETS = ["./","assets/index-DC70nziq.js","assets/index-DSHtXVFM.css","assets/intro-1LpLwKDc.css","assets/intro-ByOH4tiy.js","assets/saira-semi-condensed-latin-400-normal-DBFPQfhT.woff2","assets/saira-semi-condensed-latin-600-normal-BlCmTINa.woff2","assets/saira-semi-condensed-latin-800-normal-B46voXx8.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon.svg","manifest.webmanifest","media/music/garage/00.mp3","media/music/garage/01.mp3","media/music/garage/02.mp3","media/music/garage/03.mp3","media/music/garage/04.mp3","media/music/garage/05.mp3","media/music/garage/06.mp3","media/music/garage/07.mp3","media/music/garage/08.mp3","media/music/garage/09.mp3","media/music/garage/10.mp3","media/music/garage/11.mp3","media/music/garage/12.mp3","media/music/garage/13.mp3","media/music/garage/14.mp3","media/music/race/00.mp3","media/music/race/01.mp3","media/music/race/02.mp3","media/music/race/03.mp3","media/music/race/04.mp3","media/music/race/05.mp3","media/music/race/06.mp3","media/music/race/07.mp3","media/music/race/08.mp3","media/music/race/09.mp3","media/music/race/10.mp3","media/music/race/11.mp3","media/music/race/12.mp3","media/music/race/13.mp3","media/music/race/14.mp3","media/music/show/00.mp3","media/music/show/01.mp3","media/music/show/02.mp3","media/music/show/03.mp3","media/music/show/04.mp3","media/music/show/05.mp3","media/music/show/06.mp3","media/music/show/07.mp3","media/music/show/08.mp3","media/music/show/09.mp3","media/music/show/10.mp3","media/music/show/11.mp3","media/reveal-stage.jpg","media/reveal-stage.mp4","media/reveal-stage.webm","index.html"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Only ever touch Rev Up caches for this scope.
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((c) => c.postMessage({ type: 'READY', version: VERSION }));
    })(),
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION, ready: true });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;
  if (url.pathname.endsWith('/version.json')) return; // always network, used to check for updates
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (req.mode === 'navigate') {
        const hit = await cache.match('index.html');
        if (hit) return hit;
        return fetch(req);
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch (e) {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })(),
  );
});
