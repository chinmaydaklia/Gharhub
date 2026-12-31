// Keeps a copy of the app on the phone so it opens without internet.
// VERSION is written by "npm run stamp"; a new value makes phones fetch the new
// app, which takes over the next time it is closed and opened.
const VERSION = 'ea511c6fa466';
const FILES = [
  './', 'styles.css', 'manifest.webmanifest', 'fonts/barlow-condensed-600.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/calc.js', 'js/records.js', 'js/schema.js', 'js/share.js', 'js/store.js', 'js/sync.js', 'js/ui.js', 'js/views.js',
];
const CACHE = `ghar-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ghar-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
