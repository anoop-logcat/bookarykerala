// Minimal Bookary service worker.
// Handles notification clicks and web-push events.
// Includes caching strategies for true offline PWA support.

const CACHE_NAME = 'bookary-static-v3';
const ASSETS_TO_CACHE = [
  '/',
  '/manifest.json',
  '/logo.png',
  '/pwa-192.png',
  '/pwa-512.png',
  '/favicon.ico',
  '/apple-touch-icon.png'
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // Tolerate individual failures so one missing file can't abort install.
      Promise.all(
        ASSETS_TO_CACHE.map((asset) => cache.add(asset).catch(() => undefined)),
      ),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      // Clear old caches
      caches.keys().then((keys) => {
        return Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        );
      })
    ])
  );
});

// Network-first for page navigations, cache-first for hashed static assets.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Skip cross-origin and non-GET requests
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // Never intercept API, auth or OAuth traffic
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.startsWith('/~oauth') ||
    url.pathname.startsWith('/.mcp') ||
    url.pathname.startsWith('/.well-known')
  ) {
    return;
  }

  const isNavigation =
    event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    // Always try the network first so freshly deployed HTML (and its new
    // asset hashes) is used; fall back to cache only when offline.
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          return cached || (await caches.match('/')) || Response.error();
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request).then((networkResponse) => {
        // Cache static assets (JS, CSS, Images from our origin)
        if (
          networkResponse.status === 200 &&
          (url.pathname.match(/\.(js|css|png|jpg|jpeg|svg|woff2)$/) || ASSETS_TO_CACHE.includes(url.pathname))
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      });
    }),
  );
});


self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only open Bookary pages: a notification link can never point at another site or a script URL.
  let targetUrl = "/";
  try {
    const raw = (event.notification.data && event.notification.data.url) || "/";
    const parsed = new URL(raw, self.location.origin);
    if (parsed.origin === self.location.origin) targetUrl = parsed.pathname + parsed.search + parsed.hash;
  } catch { /* keep "/" */ }
  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of allClients) {
        try {
          const url = new URL(client.url);
          if (url.origin === self.location.origin) {
            await client.focus();
            if ("navigate" in client) {
              try { await client.navigate(targetUrl); } catch { /* ignore */ }
            }
            return;
          }
        } catch { /* ignore */ }
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { /* ignore */ }
  const title = payload.title || "Bookary";
  const tag = payload.tag || "bookary-push";
  const urgent = payload.urgent === true;
  event.waitUntil(
    (async () => {
      // The open app may already have shown this alert; replace it quietly instead of buzzing twice.
      let already = false;
      try { already = (await self.registration.getNotifications({ tag })).length > 0; } catch { /* ignore */ }
      await self.registration.showNotification(title, {
        body: payload.body,
        icon: "/pwa-192.png",
        badge: "/pwa-192.png",
        data: { url: payload.url || "/" },
        tag,
        // Each alert sounds on its own; staff alerts also vibrate and stay until opened.
        renotify: !already,
        requireInteraction: urgent,
        vibrate: urgent ? [300, 120, 300, 120, 300] : [200, 100, 200],
      });
    })(),
  );
});
