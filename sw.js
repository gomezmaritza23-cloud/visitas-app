// Service worker: guarda la app en el dispositivo para que abra y funcione sin internet.
// IMPORTANTE: cada vez que cambies un archivo de la app, sube el número de VERSION
// para que los celulares descarguen la versión nueva (la app muestra "Hay una versión nueva").

const VERSION = 'visitas-1.0.0';
const ARCHIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/clientes.js', 'js/config.js', 'js/db.js', 'js/excel.js', 'js/icons.js', 'js/modelo.js',
  'js/secciones.js', 'js/sugerencias.js', 'js/sync.js', 'js/ui.js', 'js/util.js', 'js/visita.js',
  'vendor/read-excel-file.min.js', 'vendor/write-excel-file.min.js', 'vendor/msal-browser.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'actualizar') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Solo archivos de la propia app. Microsoft (inicio de sesión y Graph) va directo a internet.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // config.js: primero internet (para que un cambio de configuración llegue sin cambiar VERSION).
  if (url.pathname.endsWith('/js/config.js')) {
    e.respondWith(fetch(req).then((r) => {
      const copia = r.clone(); caches.open(VERSION).then((c) => c.put('js/config.js', copia)); return r;
    }).catch(() => caches.match('js/config.js')));
    return;
  }

  // Páginas: la app guardada (abre sin señal).
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then((r) => r || fetch(req)));
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
