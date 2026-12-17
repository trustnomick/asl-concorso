// Cambia il numero di versione ogni volta che aggiorni i file o i quesiti.
const CACHE = 'aslquiz-v4';
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'data/questions.json', 'data/theory.json', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', e => {
  // Mette in cache anche tutti i testi delle norme elencati in data/norme/index.json
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(ASSETS);
    try {
      const r = await fetch('data/norme/index.json', { cache: 'no-cache' });
      if (r.ok) {
        await c.put('data/norme/index.json', r.clone());
        const idx = await r.json();
        await c.addAll(idx.norme.map(n => 'data/norme/' + n.id + '.json'));
      }
    } catch (err) { /* nessuna norma: si prosegue */ }
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache first, con aggiornamento in background.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      const net = fetch(e.request).then(r => {
        if (r && r.ok && new URL(e.request.url).origin === location.origin) {
          const copy = r.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return r;
      }).catch(() => hit || caches.match('index.html'));
      return hit || net;
    })
  );
});
