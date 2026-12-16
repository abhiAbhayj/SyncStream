// SyncStream Service Worker for PWA & Fast Asset Caching
const CACHE_NAME = 'syncstream-v54-live-lyrics-fast';

self.addEventListener('install', () => {
  // Activate updated service worker immediately without waiting for tabs to close
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Delete only previous cache versions, keeping the active cache intact
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

const putInCache = async (request, response) => {
  if (!response || !response.ok) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  } catch {
    // Ignore quota or transient storage errors
  }
};

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // Never intercept API calls or websockets
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) {
    return;
  }

  const isFontOrigin =
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com';

  // Let third-party embeds, media streams, and external APIs pass straight through
  if (!isSameOrigin && !isFontOrigin) {
    return;
  }

  // Strategy 1: Cache-First for content-hashed Vite bundles (/assets/*)
  if (isSameOrigin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          event.waitUntil(putInCache(event.request, response.clone()));
          return response;
        });
      })
    );
    return;
  }

  // Strategy 2: Stale-While-Revalidate for fonts and static public files
  if (isFontOrigin || /\.(png|jpg|jpeg|webp|svg|ico|woff2?|json)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request)
          .then((response) => {
            if (response && response.ok) {
              event.waitUntil(putInCache(event.request, response.clone()));
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise;
      })
    );
    return;
  }

  // Strategy 3: Network-First for HTML / SPA navigation with offline fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (isSameOrigin && response && response.ok) {
          event.waitUntil(putInCache(event.request, response.clone()));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return new Response('Network offline', { status: 503, statusText: 'Offline' });
      })
  );
});
