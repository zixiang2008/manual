const CACHE = 'cm-life-v46';
const ASSETS = ['/', '/styles.css?v=46', '/app.js?v=46', '/place-search.js?v=46', '/google-photo.js?v=46', '/recent-places.js?v=39', '/home-recommendations.js?v=46', '/vector-map.js?v=33', '/flat-map-config.js?v=33', '/guide-config.js?v=33', '/manifest.webmanifest', '/icon.svg'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(key => key.startsWith('cm-life-') && key !== CACHE).map(key => caches.delete(key)))
)));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !ASSETS.includes(url.pathname + url.search)) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.open(CACHE)).match(event.request).then(response => response || Response.error())
  ));
});
