const cachePrefix = 'mini-office-lite-';
const cacheName = cachePrefix + 'v82-1';
const appUrl = new URL('./', self.location);
const shell = ['./', './index.html', './manifest.webmanifest', './icon-192.png',
  './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
const appPaths = new Set([appUrl.pathname, new URL('./index.html', appUrl).pathname]);
const shellUrls = new Set(shell.map(path => new URL(path, appUrl).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    Array.from(shellUrls, url => new Request(url, { cache: 'reload' }))
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== appUrl.origin) return;

  if (request.mode === 'navigate' && appPaths.has(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) return response;
      } catch {
        // A cached copy keeps the editor available offline.
      }
      const cache = await caches.open(cacheName);
      return (await cache.match(appUrl)) || Response.error();
    })());
  } else if (shellUrls.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(request)) || fetch(request)
    ));
  }
});