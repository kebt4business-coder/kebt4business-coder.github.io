/* KEBT app service worker.
   Network-first for the page and the code so every publish lands on its own,
   cache-first only for images, icons and fonts. */
const CACHE = 'kebt-20261230-1655';
const SHELL = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/kebt-logo.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isCode = (req) => {
  if (req.destination === 'script' || req.destination === 'style' || req.destination === 'worker') return true;
  const url = new URL(req.url);
  return url.pathname.startsWith('/assets/') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css');
};

const isStatic = (req) => {
  if (req.destination === 'image' || req.destination === 'font') return true;
  return /\.(png|jpg|jpeg|webp|svg|ico|gif|woff2?)$/i.test(new URL(req.url).pathname);
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 1. The page itself: always ask the network, and bust any HTTP or CDN cache
  //    with a throwaway query string so a publish is never hidden by a cached copy.
  if (req.mode === 'navigate') {
    // Only the site's own page is ours to answer. Every other path on this
    // origin (for example /kebt-management/) belongs to another app and must
    // go straight to the network.
    const path = url.pathname;
    if (path !== '/' && path !== '/index.html' && path !== '/index.htm') return;
    event.respondWith(
      fetch('/index.html?_sw=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html').then((hit) => hit || caches.match('/')))
    );
    return;
  }

  // 2. Code: network first, cache only as an offline fallback.
  if (isCode(req)) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // 3. Images, icons and fonts: cache first.
  if (isStatic(req)) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // 4. Anything else: network, then cache.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
