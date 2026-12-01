/* NivelBar · service worker
   - La app (index.html) se pide SIEMPRE primero a GitHub: si hay conexión, siempre la última versión.
     Sin conexión se usa la última copia guardada.
   - Las librerías y modelos (OpenCV, TensorFlow, detector, OCR, 3D) se guardan la primera vez
     y se reutilizan: la app funciona en el bar aunque no haya cobertura.
   - Los envíos de datos (POST) no pasan por la caché. */
const SHELL = 'nivelbar-shell-v1';
const LIBS = 'nivelbar-libs-v1';
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png'];
const LIB_HOSTS = ['docs.opencv.org', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'storage.googleapis.com', 'tfhub.dev', 'www.kaggle.com', 'unpkg.com'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(SHELL_FILES.map(u => c.add(u).catch(() => null)))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, LIBS].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 1) La app: red primero (siempre la versión de GitHub), copia local si no hay red
  if (req.mode === 'navigate' || (url.origin === location.origin && /(\/|index\.html)$/.test(url.pathname))) {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        const c = await caches.open(SHELL); c.put('./index.html', fresh.clone());
        return fresh;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }
  // 2) Otros archivos propios (iconos, manifest): caché y se refresca en segundo plano
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(SHELL), hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
    return;
  }
  // 3) Librerías y modelos: caché primero (son versiones fijas)
  if (LIB_HOSTS.some(hn => url.hostname === hn || url.hostname.endsWith('.' + hn))) {
    e.respondWith((async () => {
      const c = await caches.open(LIBS), hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }
      catch (_) { return Response.error(); }
    })());
  }
});
