// Keeps the large files of the app in the browser. Their names change when they do, so a kept one is never out of date.
// Only what is under /app/ comes through here, not the rest of the website.
const CACHE = 'momdyn-app';
const KEEP = [/* the build writes the list here */];
const scope = new URL(self.registration.scope);
const kept = new Set(KEEP.map((path) => new URL(path, scope).href));

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const request of await cache.keys()) if (!kept.has(request.url)) await cache.delete(request);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !kept.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const found = await cache.match(request.url);
    if (found) return found;
    const response = await fetch(request);
    if (response.ok) event.waitUntil(cache.put(request.url, response.clone()).catch(() => {})); // (the storage may be full)
    return response;
  })());
});
