/* Milestone service worker: keeps the app working without signal.
   - The app page and our own code: network first, always checking with the server rather than the
     browser's short-term cache (so a new version shows up straight away), saved copy offline.
   - Libraries, fonts, icons: cached after first use.
   - Map tiles: cached as you view them (no bulk downloading, per OpenStreetMap's tile policy), capped in size.
   - Routing, search, trains, pubs: always live (they need signal). */
const VERSION = 'milestone-v79';
const SHELL = VERSION + '-shell';
const TILES = 'milestone-tiles';
const MAX_TILES = 1500;
const CODE = [
  './css/app.css',
  './js/errors.js',
  './js/core.js',
  './js/record.js',
  './js/planner.js',
  './js/stops.js',
  './js/home.js',
  './js/check.js',
  './js/to.js',
  './js/weather.js',
  './js/form.js',
  './js/plan.js',
  './js/go.js',
  './js/export.js',
  './js/saved.js',
  './js/search.js',
  './js/startup.js',
  './js/ai.js',
  './js/activity.js',
  './js/phone.js',
  './js/where.js',
  './js/car.js',
  './js/pubs.js',
  './js/trip.js',
  './js/pocket.js',
  './js/stay.js',
  './js/fold.js',
  './js/tips.js'
];
const CORE = [
  './',
  './index.html',
  ...CODE,
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then(c => c.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys.filter(k => k.startsWith('milestone-') && k !== SHELL && k !== TILES).map(k => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

const isTile = u => /tile\.openstreetmap\.org|tile\.opentopomap\.org|tile-cyclosm\.openstreetmap\.fr/.test(u.hostname);
const isStatic = u =>
  /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u.hostname);

async function trimTiles() {
  const c = await caches.open(TILES);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  // The app page itself: network first, offline fallback
  if (req.mode === 'navigate' || (u.origin === location.origin && /\/(index\.html)?$/.test(u.pathname))) {
    e.respondWith(
      fetch(req, {cache: 'no-cache'})
        .then(r => {
          const copy = r.clone();
          caches.open(SHELL).then(c => c.put('./index.html', copy));
          return r;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Our own code and styles: network first (so updates arrive straight away), saved copy offline
  if (u.origin === location.origin && /\.(js|css)$/.test(u.pathname)) {
    e.respondWith(
      fetch(req, {cache: 'no-cache'})
        .then(r => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(SHELL).then(c => c.put(req, copy));
          }
          return r;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Icons, libraries and fonts: cache first
  if (u.origin === location.origin || isStatic(u)) {
    e.respondWith(
      caches.match(req).then(
        hit =>
          hit ||
          fetch(req).then(r => {
            if (r.ok || r.type === 'opaque') {
              const copy = r.clone();
              caches.open(SHELL).then(c => c.put(req, copy));
            }
            return r;
          })
      )
    );
    return;
  }

  // Map tiles: use the network when possible, keep what you've seen for offline
  if (isTile(u)) {
    e.respondWith(
      fetch(req)
        .then(r => {
          if (r.ok || r.type === 'opaque') {
            const copy = r.clone();
            caches
              .open(TILES)
              .then(c => c.put(req, copy))
              .then(trimTiles);
          }
          return r;
        })
        .catch(() => caches.match(req))
    );
    return;
  }
  // Everything else (routing, search, trains, places) goes straight to the network.
});
