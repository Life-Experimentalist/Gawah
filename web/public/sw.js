// Lets Gawah be installed to a phone's home screen and open without a network.
// What it keeps: the page and its built files. What it never keeps: anything under /api, recordings, or
// a person's deals. A deal needs the network; this only makes the app open and say so plainly.
const CACHE = 'gawah-shell-v1';

self.addEventListener('install', (event) => {
  // Install the document, its built JS/CSS and CSS fonts so the first offline launch has a shell.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const response = await fetch('/app');
    if (!response.ok) throw new Error('Could not cache app shell');
    const html = await response.clone().text();
    await cache.put('/app', response);
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map((m) => m[1]);
    await Promise.all(assets.map(async (url) => {
      const asset = await fetch(url);
      if (!asset.ok) return;
      const type = asset.headers.get('content-type') ?? '';
      const body = type.includes('text/css') ? await asset.clone().text() : '';
      await cache.put(url, asset);
      if (type.includes('text/css')) {
        const fonts = [...body.matchAll(/url\(["']?(\/assets\/[^)"']+)["']?\)/g)].map((m) => m[1]);
        await Promise.all(fonts.map(async (font) => {
          const fontResponse = await fetch(font);
          if (fontResponse.ok) await cache.put(font, fontResponse);
        }));
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz' || url.pathname.startsWith('/demo-audio/')) return; // network only

  // Built files have a content hash in the name, so a cached copy is never stale.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Pages: the network first, so a new release shows up at once; the last good copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok) cache.put('/app', res.clone()); // every page is the same single-page shell
        return res;
      } catch {
        return (await cache.match('/app')) ?? Response.error();
      }
    })());
  }
});
