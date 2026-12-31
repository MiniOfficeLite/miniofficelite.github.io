// Update this build and the office-lite-build meta tag together for each release.
const build = 'v159-1';
const cachePrefix = 'mini-office-lite-';
const cacheName = cachePrefix + build;
const appUrl = new URL('./', self.location);
const indexUrl = new URL('./index.html', appUrl);
const appPaths = new Set([appUrl.pathname, indexUrl.pathname]);
const assetUrls = ['./manifest.webmanifest', './icon-32-v141.png', './icon-48-v141.png', './icon-192-v141.png', './icon-512-v141.png',
  './icon-maskable-512-v141.png', './apple-touch-icon-v141.png', './officelite-v141.ico', './app-logo.png?v=93', './office-touch-v156.js', './office-fullview-v157.js', './office-order-v158.js', './office-flow-v159.js', './office-storage-v133.js', './office-autosave-v133.js', './office-print-v132.js', './office-linked-workbooks-v133.js', './office-drawing-v154.js', './image-editor-v154.js?v=154', './image-room-v154.js?v=154'].map(path => new URL(path, appUrl).href);
const shellUrls = new Set(assetUrls);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const releaseUrl = new URL(indexUrl);
    releaseUrl.searchParams.set('release', build);
    const response = await fetch(releaseUrl, { cache: 'reload' });
    const marker = '<meta name="office-lite-build" content="' + build + '">';
    if (!response.ok || !(await response.clone().text()).includes(marker)) {
      throw new Error('The OfficeLite release is not ready.');
    }

    const cache = await caches.open(cacheName);
    try {
      await cache.addAll(assetUrls.map(url => new Request(url, { cache: 'reload' })));
      await cache.put(indexUrl.href, response);
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'activate-office-lite') event.waitUntil(self.skipWaiting());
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
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(indexUrl.href)) || fetch(request, { cache: 'no-cache' })
    ));
  } else if (shellUrls.has(request.url)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(request)) || fetch(request)
    ));
  }
});
