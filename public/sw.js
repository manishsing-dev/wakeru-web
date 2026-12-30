/* Public-only offline shell. Authenticated HTML, API requests, and RSC never enter this cache. */
const CACHE_VERSION = 'wakeru-public-shell-v6';
const LEGACY_PREFIX = 'tripsplit-pwa-';
const SHELL_PREFIX = 'wakeru-public-shell-';
const OPTIONAL_PUBLIC_ASSETS = [
  '/manifest.webmanifest', '/brand/wakeru-favicon-v1.ico', '/brand/wakeru-icon-v1-192.png', '/brand/wakeru-icon-v1-512.png',
  '/brand/wakeru-maskable-v1-512.png', '/brand/wakeru-apple-v1-180.png', '/brand/wakeru-mark-v1.webp',
  '/heroImg-480.avif', '/heroImg-768.avif', '/heroImg-1100.avif', '/heroImg-1672.avif',
  '/heroImg-480.webp', '/heroImg-768.webp', '/heroImg-1100.webp', '/heroImg-1672.webp',
  '/landing-cta-480.webp', '/landing-cta-768.webp', '/landing-cta-1260.webp',
];
// Avoid downloading desktop-sized art again on a low-end phone.
const PRECACHE_PUBLIC_ASSETS = OPTIONAL_PUBLIC_ASSETS.filter(path => !/-(?:1100|1260|1672)\.(?:webp|avif)$/.test(path) && path !== '/landing-cta-768.webp');
const PUBLIC_STATIC_LIMIT = 80;
const MAX_SHELL_HTML = 2_000_000;

function isOwnedCache(key) {
  return key.startsWith(LEGACY_PREFIX) || key.startsWith(SHELL_PREFIX);
}
function isBuildAsset(pathname) {
  return /^\/_next\/static\/[A-Za-z0-9._~%/-]+\.(?:js|css|woff2?)$/.test(pathname) && !pathname.includes('..');
}
function anonymousRequest(pathname) {
  return new Request(new URL(pathname, self.location.origin), {
    credentials: 'omit', cache: pathname === '/' ? 'no-cache' : 'force-cache', redirect: 'error',
  });
}
function isExactPublicResponse(response, pathname) {
  if (!response.ok || response.redirected || !response.url) return false;
  const url = new URL(response.url);
  return url.origin === self.location.origin && url.pathname === pathname && !url.search;
}
async function cachePublicAsset(cache, pathname) {
  const request = anonymousRequest(pathname);
  const response = await fetch(request);
  if (!isExactPublicResponse(response, pathname)) throw Error('Public asset unavailable');
  await cache.put(request, response);
}
function readBuildAssets(html) {
  return [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#\s]+\.(?:js|css|woff2?))"/g)]
    .map(match => match[1]).filter(isBuildAsset))];
}
async function cacheInBatches(cache, assets, optional = false) {
  for (let index = 0; index < assets.length; index += 4) {
    const batch = assets.slice(index, index + 4).map(pathname => cachePublicAsset(cache, pathname));
    if (optional) await Promise.allSettled(batch);
    else await Promise.all(batch);
  }
}
let shellRefresh = null;
async function primePublicShell() {
  const cache = await caches.open(CACHE_VERSION);
  // Fetch public HTML without cookies; never save the response to an account navigation.
  const home = anonymousRequest('/');
  const response = await fetch(home);
  if (!isExactPublicResponse(response, '/') || !response.headers.get('content-type')?.includes('text/html')) return;
  const html = await response.clone().text();
  if (html.length > MAX_SHELL_HTML) return;
  const assets = readBuildAssets(html);
  if (!assets.length || assets.length > PUBLIC_STATIC_LIMIT) return;
  // A coherent public HTML snapshot must have its exact referenced JS/CSS.
  const previous = await cache.match(home);
  const previousAssets = previous ? readBuildAssets(await previous.text()) : [];
  await cacheInBatches(cache, assets);
  await cache.put(home, response);
  // Retain both coherent snapshots for tabs crossing a deployment, prune older build assets.
  const retained = new Set([...assets, ...previousAssets]);
  for (const request of await cache.keys()) {
    const pathname = new URL(request.url).pathname;
    if (isBuildAsset(pathname) && !retained.has(pathname)) await cache.delete(request);
  }
  // Images/icons are optional. A blocked or full cache never prevents the app from opening.
  await cacheInBatches(cache, PRECACHE_PUBLIC_ASSETS, true);
}
async function refreshPublicShellIfChanged(response) {
  // The account-navigation response is used only as a public version hint. Its
  // body is never cached; the replacement is always fetched anonymously.
  if (!isExactPublicResponse(response, '/')) return;
  const etag = response.headers.get('etag');
  if (!etag) return;
  const cache = await caches.open(CACHE_VERSION);
  const previous = await cache.match(anonymousRequest('/'));
  if (previous?.headers.get('etag') === etag) return;
  if (!shellRefresh) shellRefresh = primePublicShell().finally(() => { shellRefresh = null; });
  await shellRefresh;
}
function offlineResponse() {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wakeru · Offline</title><style>body{font-family:system-ui,sans-serif;max-width:38rem;margin:12vh auto;padding:1.5rem;color:#173b35;background:#fafbf8}a{display:inline-block;margin:1rem 1rem 0 0;padding:.75rem 1rem;color:#fff;background:#087f70;border-radius:.5rem;text-decoration:none}a:focus-visible{outline:3px solid #173b35;outline-offset:3px}</style><main><h1>You’re offline</h1><p>Wakeru can’t reach the server. Your private trip, booking and financial information has not been loaded or changed. Reconnect and try again.</p><a href="">Try again</a><a href="/">Public home</a></main></html>`, {
    status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

self.addEventListener('install', event => {
  // Do not skipWaiting: an existing controlled tab must finish with its older asset set.
  event.waitUntil(primePublicShell().catch(() => {}));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => isOwnedCache(key) && key !== CACHE_VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'WAKERU_LOGOUT') {
    // The current cache has only cookie-free public bytes. Remove earlier app caches,
    // but do not delete unrelated origin caches or turn private pages into offline HTML.
    event.waitUntil(caches.keys().then(keys => Promise.all(keys
      .filter(key => isOwnedCache(key) && key !== CACHE_VERSION).map(key => caches.delete(key)))));
  }
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // API data, RSC, query-bearing requests, and non-static resources stay on the network.
  if (url.pathname.startsWith('/api/') || request.headers.get('RSC') === '1' ||
      request.headers.has('Next-Router-State-Tree')) return;

  if (request.mode === 'navigate') {
    const network = fetch(request);
    if (url.pathname === '/' && !url.search) event.waitUntil(network.then(refreshPublicShellIfChanged).catch(() => {}));
    event.respondWith(network.catch(async () => {
      if (url.pathname === '/' && !url.search) {
        try {
          const cached = await (await caches.open(CACHE_VERSION)).match(anonymousRequest('/'));
          if (cached) return cached;
        } catch { /* Full/blocked storage falls through to explicit offline screen. */ }
      }
      return offlineResponse();
    }));
    return;
  }
  if (!url.search && (isBuildAsset(url.pathname) || OPTIONAL_PUBLIC_ASSETS.includes(url.pathname))) {
    // Only the exact public snapshot's allowlisted, cookie-free assets are cached.
    // Never cache a response from another route, arbitrary query, or personalized request.
    event.respondWith((async () => {
      try {
        const cached = await (await caches.open(CACHE_VERSION)).match(anonymousRequest(url.pathname));
        if (cached) return cached;
      } catch { /* Cache access is optional. */ }
      try { return await fetch(request); } catch (error) {
        // Same decorative artwork at a smaller resolution is preferable offline.
        const fallback = /^\/heroImg-\d+\.avif$/.test(url.pathname) ? '/heroImg-768.avif'
          : /^\/heroImg-\d+\.webp$/.test(url.pathname) ? '/heroImg-768.webp'
          : /^\/landing-cta-\d+\.webp$/.test(url.pathname) ? '/landing-cta-480.webp' : null;
        if (fallback) {
          try {
            const cached = await (await caches.open(CACHE_VERSION)).match(anonymousRequest(fallback));
            if (cached) return cached;
          } catch { /* Offline asset is optional. */ }
        }
        throw error;
      }
    })());
  }
});
