const CACHE_NAME = 'usy-fx-shell-v56';
const RUNTIME_CACHE_NAME = 'usy-fx-runtime-v56';
const FONT_CACHE_NAME = 'usy-fx-fonts-v1';

const STATIC_SHELL_ASSETS = [
  '/',
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/favicon-32x32.png',
];

const CACHEABLE_STATIC_PATHS = new Set(STATIC_SHELL_ASSETS);
const VALID_CACHES = new Set([
  CACHE_NAME,
  RUNTIME_CACHE_NAME,
  FONT_CACHE_NAME,
]);

const OFFLINE_FALLBACK_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>USY FX</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}main{max-width:360px}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#cbd5e1;line-height:1.5;margin:0 0 20px}button{background:#059669;color:#fff;border:0;border-radius:12px;padding:12px 20px;font-size:14px;font-weight:600;cursor:pointer}</style></head><body><main><h1>USY FX</h1><p>Babu haɗin yanar gizo a yanzu. Duba data/Wi-Fi ɗinka sannan ka sake gwadawa.<br><br>You appear to be offline. Check your connection and try again.</p><button onclick="location.reload()">Sake Gwadawa / Retry</button></main></body></html>';

function extractBundleAssetPaths(html) {
  const discovered = new Set();
  const regex = /(?:src|href)=["'](\/assets\/[^"'\s>]+)["']/g;
  let match = regex.exec(html);
  while (match) {
    discovered.add(match[1]);
    match = regex.exec(html);
  }
  return Array.from(discovered);
}

async function precacheShellAndBundles() {
  const cache = await caches.open(CACHE_NAME);

  await Promise.allSettled(
    STATIC_SHELL_ASSETS.map(async (assetUrl) => {
      const res = await fetch(assetUrl, { cache: 'no-cache' });
      if (res && res.ok) {
        await cache.put(assetUrl, res.clone());
        if (assetUrl === '/') {
          const html = await res.text();
          const bundleUrls = extractBundleAssetPaths(html);
          if (bundleUrls.length > 0) {
            await Promise.allSettled(
              bundleUrls.map(async (bundleUrl) => {
                const bundleRes = await fetch(bundleUrl);
                if (bundleRes && bundleRes.ok) {
                  await cache.put(bundleUrl, bundleRes);
                }
              }),
            );
          }
        }
      }
    }),
  );
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('NETWORK_TIMEOUT'));
      }
    }, timeoutMs);

    fetch(request)
      .then((res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

function isCacheableSameOriginPath(pathname) {
  if (pathname.startsWith('/assets/')) return true;
  if (CACHEABLE_STATIC_PATHS.has(pathname)) return true;
  return /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff|woff2|json)$/i.test(
    pathname,
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheShellAndBundles()
      .catch(() => {
        // Ignore precache failures in restricted environments
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !VALID_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST/PUT/DELETE/etc.)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle HTTP/HTTPS
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Cache Google Fonts stylesheets & font files for clean offline typography
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // CRITICAL: Never intercept or cache other cross-origin calls
  // (Google OAuth, Firebase Auth/IdentityToolkit/SecureToken, Cloud Firestore, Paystack, YouTube, TinyURL, etc.)
  if (url.origin !== self.location.origin) return;

  // CRITICAL: Never intercept or cache sw.js, Firebase reserved auth/config endpoints, .well-known verification, Vite dev modules, or backend /api/* routes
  if (
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/__/firebase/') ||
    url.pathname.startsWith('/.well-known/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  // Navigation requests (app shell):
  // - If explicitly offline and cached shell exists, open immediately in 0ms.
  // - Otherwise race network (2.2s timeout) and fall back to cached '/' so offline/weak-data opens the full app.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(CACHE_NAME);
        const cachedShell = await shellCache.match('/');

        const refreshFromNetwork = fetch(request, { cache: 'no-store' })
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              shellCache.put('/', res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        if (self.navigator && self.navigator.onLine === false && cachedShell) {
          return cachedShell;
        }

        if (cachedShell) {
          try {
            const networkRes = await fetchWithTimeout(
              new Request(request, { cache: 'no-store' }),
              8000,
            );
            if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
              const previewText = await networkRes.clone().text().catch(() => '');
              const isDevHtml =
                previewText.includes('/@vite/client') || previewText.includes('/src/main.tsx');
              if (isDevHtml) {
                event.waitUntil(
                  Promise.all([
                    caches.delete(CACHE_NAME).catch(() => {}),
                    caches.delete(RUNTIME_CACHE_NAME).catch(() => {}),
                  ]),
                );
                return networkRes;
              }
              event.waitUntil(
                shellCache.put('/', networkRes.clone()).catch(() => {}),
              );
              return networkRes;
            }
          } catch {
            // Fall through to cached app shell immediately on offline/slow network
          }
          event.waitUntil(refreshFromNetwork);
          return cachedShell;
        }

        const freshRes = await refreshFromNetwork;
        if (freshRes) return freshRes;

        return new Response(OFFLINE_FALLBACK_HTML, {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })(),
    );
    return;
  }

  // Static app icons and manifest: stale-while-revalidate
  if (CACHEABLE_STATIC_PATHS.has(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      }),
    );
    return;
  }

  // Hashed Vite production assets (/assets/...): cache-first with background fill
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        const contentType = res.headers.get('content-type') || '';
        const isMismatchHtml =
          /\.(?:js|mjs|css)$/i.test(url.pathname) &&
          contentType.includes('text/html');
        if (res && res.status === 200 && res.type === 'basic' && !isMismatchHtml) {
          const runtimeCache = await caches.open(RUNTIME_CACHE_NAME);
          event.waitUntil(
            runtimeCache.put(request, res.clone()).catch(() => {}),
          );
        }
        return res;
      })().catch(() => caches.match(request)),
    );
    return;
  }

  // Other same-origin JS/CSS/font/image assets (supports both production and dev preview offline):
  // Network-first with short timeout when cached, falling back cleanly to cached copy offline.
  if (isCacheableSameOriginPath(url.pathname)) {
    event.respondWith(
      (async () => {
        const runtimeCache = await caches.open(RUNTIME_CACHE_NAME);
        const cached = await runtimeCache.match(request);

        if (self.navigator && self.navigator.onLine === false && cached) {
          return cached;
        }

        try {
          const res = cached
            ? await fetchWithTimeout(request, 2200)
            : await fetch(request);
          if (res && res.status === 200 && res.type === 'basic') {
            event.waitUntil(
              runtimeCache.put(request, res.clone()).catch(() => {}),
            );
          }
          return res;
        } catch {
          if (cached) return cached;
          throw new Error('ASSET_OFFLINE_UNAVAILABLE');
        }
      })(),
    );
  }
});

let currentSwBadgeCount = 0;

async function applySwAppBadge(count) {
  const cleanCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  currentSwBadgeCount = cleanCount;
  try {
    const nav = self.navigator;
    if (!nav) return;
    if (cleanCount > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(cleanCount);
    } else if (cleanCount === 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    }
  } catch {
    // Badging API unavailable in this context
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'SYNC_APP_BADGE') {
    event.waitUntil(applySwAppBadge(Number(data.count ?? 0)));
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { body: event.data.text() };
  }
  const title = payload.title || 'USY FX';
  const body = payload.body || 'New message on USY FX';
  const chatTarget =
    payload.data && typeof payload.data.chatTarget === 'string'
      ? payload.data.chatTarget
      : '';
  const payloadBadge =
    typeof payload.badgeCount === 'number'
      ? payload.badgeCount
      : payload.data && typeof payload.data.badgeCount === 'number'
        ? payload.data.badgeCount
        : currentSwBadgeCount + 1;

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        vibrate: [160, 80, 160],
        tag: payload.tag || 'usy-fx-msg',
        renotify: true,
        data: { chatTarget },
      }),
      applySwAppBadge(payloadBadge),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const chatTarget =
    typeof data.chatTarget === 'string' ? data.chatTarget : '';
  const targetUrl = chatTarget
    ? `/?openChat=${encodeURIComponent(chatTarget)}`
    : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if (chatTarget) {
              client.postMessage({ type: 'OPEN_CHAT_TARGET', chatTarget });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
