const CACHE_NAME = 'school-manager-pro-v20-network-first-auto-update';
const APP_CACHE_PREFIX = 'school-manager-pro-';

self.addEventListener('install', event => {
  // Activate the new worker as soon as installation succeeds.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(key => key.startsWith(APP_CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept Firebase or other external services.
  if (url.origin !== self.location.origin) return;

  // Always ask Vercel for the latest page first; use cache only offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' }).catch(async () => {
        const cached = await caches.match(request) || await caches.match('/');
        return cached || Response.error();
      })
    );
    return;
  }

  // Cache only static assets. Network-first prevents old same-URL files
  // (icons, styles, scripts, fonts) from remaining visible after deployment.
  const cacheableDestinations = ['script', 'style', 'image', 'font', 'manifest'];
  if (!cacheableDestinations.includes(request.destination)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request, { cache: 'no-cache' });
        if (response && response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        return cached || Response.error();
      }
    })()
  );
});
