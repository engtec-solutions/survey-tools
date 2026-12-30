// Keeps a copy of the site, so that it opens without a connection after the first visit.
// The network is tried first, so a new version is used as soon as it is available.

// Change the name when files are removed or moved. The copies under other names are deleted.
const CACHE = "engtec-survey-tools-2";
const FILES = [/* build.sh writes the list of files here */];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(event.request);
      if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
      return response;
    } catch {
      const [address] = event.request.url.split(/[?#]/);
      return (await cache.match(address.endsWith("/") ? `${address}index.html` : address, { ignoreSearch: true })) ?? Response.error();
    }
  })());
});
