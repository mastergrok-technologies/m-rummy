// Only an offline explanation is cached. Hands, API responses, and the live
// application shell always use the network so no stale game state is replayed.
const CACHE = 'm-rummy-offline-v39';
// The screen styles, in load order (public/styles/), then the shared design tokens.
const STYLES = ['/styles/01-shell-cards-landing-table.css', '/styles/02-results-hand-sidebar-dialogs.css', '/styles/03-panels-responsive.css', '/styles/04-phones.css', '/styles/05-figma-table.css', '/styles/06-figma-table-upright.css', '/styles/07-voice-home.css', '/styles/08-sheets-account-pages.css', '/styles/09-features.css', '/styles/10-brand.css', '/styles/11-play-zones.css', '/styles/12-games.css'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(['/offline.html', '/offline.js', ...STYLES, '/design-system.css'])));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('m-rummy-offline-') && key !== CACHE).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
  } else if (event.request.method === 'GET' && new URL(event.request.url).origin === self.location.origin && [...STYLES, '/design-system.css', '/offline.js'].includes(new URL(event.request.url).pathname)) {
    event.respondWith(fetch(event.request).catch(() => caches.match(new URL(event.request.url).pathname)));
  }
});
