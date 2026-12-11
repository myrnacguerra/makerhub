// Offline support: keeps a copy of the app on the iPad so the booth opens and
// works without internet (AirDrop does not need internet). Files are served
// from the copy right away and refreshed in the background when online, so
// updates show up the next time the app is opened.
const CACHE = 'pick-a-pic-v4';
const CORE = [
  './', 'index.html', 'app.css', 'app.js', 'frames.js', 'logo.js', 'gallery.js',
  'vendor/gifenc.esm.js', 'vendor/qrcode.mjs', 'manifest.webmanifest',
  'assets/logo-icon.svg', 'assets/apple-touch-icon.png', 'assets/icon-192.png', 'assets/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const scope = new URL(self.registration.scope).pathname;
  const rel = url.pathname.slice(scope.length);
  if (/^(api|p|f)\//.test(rel)) return; // sharing-server routes: always live
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fresh = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => cached || Response.error());
      if (cached) { e.waitUntil(fresh.catch(() => {})); return cached; }
      return fresh;
    }),
  );
});
