const CACHE_NAME = 'bar-sergios-iphone-pwa-v11';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=11',
  './app.js?v=11',
  './manifest.json',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/logo.png',
  './assets/bg.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network-first sin caché HTTP intermedia para que iOS PWA reciba cambios al instante
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isCodeFile = /\.(html|js|css|json)$/i.test(url.pathname) || url.pathname.endsWith('/');
  const fetchOpts = isCodeFile ? { cache: 'no-store' } : {};

  event.respondWith(
    fetch(event.request, fetchOpts)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
