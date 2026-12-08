// AST-Logs logo is integrated here: the offline shell caches logo.png, logo.jpg, maskable icons, and the lockup.
const CACHE = 'ast-logs-static-v10';
const STATIC = [
  './',
  './index.html',
  './taxi.mjs',
  './src/domain/ledger.mjs',
  './src/domain/validate.mjs',
  './src/domain/sha256.mjs',
  './src/domain/audit.mjs',
  './src/domain/money.mjs',
  './src/domain/revise.mjs',
  './src/security/sign.mjs',
  './src/export/documents.mjs',
  './manifest.webmanifest',
  './icon.svg',
  './logo.jpg',
  './logo.png',
  './lockup.jpg',
  './apple-touch-icon.png',
  './icons/icon-48.png',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './screenshots/wide.png',
  './screenshots/narrow.png',
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(STATIC)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok && response.type === 'basic') caches.open(CACHE).then(cache => cache.put(event.request, response.clone()));
    return response;
  }).catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html'))));
});
