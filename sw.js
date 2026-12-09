// AST-Logs logo is integrated here: the offline shell caches logo.png, logo.jpg, maskable icons, and the lockup.
// Revalidate with the network. Do not trust the HTTP cache, store only a complete 200,
// and never answer a failed script with the HTML page.
importScripts('./src/sw-policy.js');

const CACHE = 'ast-logs-static-v11';
const NETWORK_WAIT_MS = 3000;
const STATIC = [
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
  './src/sw-policy.js',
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

function fresh(url) {
  return new Request(url, { cache: 'no-cache', credentials: 'same-origin' });
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(STATIC.map(async (path) => {
    const response = await fetch(fresh(path));
    if (!shouldStore(response)) throw new Error(`Could not cache ${path}`);
    await cache.put(path, response);
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(handle(event, request));
});

async function handle(event, request) {
  const scope = self.registration.scope;
  const key = cacheKey(request.url, { navigate: request.mode === 'navigate', scope });
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key);
  const pending = fetch(fresh(request.url));
  const storeLater = pending.then((response) => {
    if (shouldStore(response)) return cache.put(key, response.clone());
  }).catch(() => {});
  try {
    const response = cached ? await withTimeout(pending, NETWORK_WAIT_MS) : await pending;
    event.waitUntil(storeLater);
    if (shouldStore(response)) return response;
    if (cached) return cached;
    if (shellFallback(request.mode)) {
      const shell = await cache.match(cacheKey(new URL('index.html', scope).href, { scope }));
      if (shell) return shell;
    }
    return response;
  } catch {
    event.waitUntil(storeLater);
    if (cached) return cached;
    if (shellFallback(request.mode)) {
      const shell = await cache.match(cacheKey(new URL('index.html', scope).href, { scope }));
      if (shell) return shell;
    }
    return Response.error();
  }
}
