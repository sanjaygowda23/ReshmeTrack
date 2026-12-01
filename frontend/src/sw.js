// Service worker: lets the installed app open without internet. The build fills in the version and file list.
// It never touches staff pages, sign-in, alerts or anything that is not a plain read of public prices.
const VERSION = '__VERSION__', FILES = __FILES__;
const SHELL = 'shell-' + VERSION, DATA = 'prices-1';
const PRICES = /^\/api\/v1\/(rates\/latest|rates\/history|status)$/;

self.addEventListener('install', e => e.waitUntil(
  caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== SHELL && name !== DATA) await caches.delete(name);
  await self.clients.claim();
})()));

// A new version waits until the person agrees, so the page never changes under them.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

function timed(request, ms) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  return fetch(request, { signal: stop.signal }).finally(() => clearTimeout(timer));
}

// Prices: always ask the server first. A saved copy is marked with when it was saved, and the page must say so.
async function prices(request) {
  const cache = await caches.open(DATA);
  let failure;
  try {
    const r = await timed(request, 8000);
    if (r.ok) {
      const headers = new Headers(r.headers);
      headers.set('X-Saved-At', new Date().toISOString());
      const body = await r.clone().arrayBuffer();
      await cache.put(request.url, new Response(body, { headers }));
      return r;
    }
    failure = r;
  } catch { /* No connection. */ }
  const saved = await cache.match(request.url);
  if (!saved) return failure || Response.error();
  const headers = new Headers(saved.headers);
  headers.set('X-From-Saved', '1');
  return new Response(await saved.arrayBuffer(), { headers });
}

async function page(request) {
  try {
    const r = await timed(request, 5000);
    if (r.ok) return r;
  } catch { /* No connection. */ }
  return (await caches.match('/', { cacheName: SHELL })) || Response.error();
}

async function asset(request) {
  const saved = await caches.match(request, { cacheName: SHELL });
  if (saved) return saved;
  const r = await fetch(request);
  if (r.ok && r.type === 'basic') (await caches.open(SHELL)).put(request, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (PRICES.test(url.pathname)) e.respondWith(prices(e.request));
  else if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;
  else if (e.request.mode === 'navigate') e.respondWith(page(e.request));
  else if (url.pathname.startsWith('/assets/') || FILES.includes(url.pathname)) e.respondWith(asset(e.request));
});
