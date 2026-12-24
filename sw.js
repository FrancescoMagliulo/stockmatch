const CACHE = 'stockmatch-v10';
const FILES = ['./','./index.html','./style.css','./app.js','./manifest.json',
  './lib/jszip.min.js','./lib/sheet-reader.js','./lib/xlsx-writer.js','./lib/db.js','./lib/erp.js','./lib/recon.js',
  './icons/icon-180.png','./icons/icon-192.png','./icons/icon-512.png','./icons/logo-full.png','./icons/logo-mark.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
