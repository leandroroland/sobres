// Estrategia: primero la red, la caché solo como respaldo sin conexión.
// Así cada vez que se abre la app con internet se cargan los archivos nuevos,
// sin tener que cambiar el nombre de la caché en cada versión.
const CACHE = 'sobres-offline';
const FILES = ['./', './index.html', './design.css', './ui.js', './app.js', './deudas.js', './sobres.js', './cuentas.js', './enlaces.js', './historial.js', './recurrentes.js', './edicion.js', './cloud.js', './cortly-hist.js', './reparto.js', './pulido.js', './hoy.js', './stats.js', './saldo.js', './iconos.js', './iconos.json', './vendor/supabase.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon.svg'];
const TIMEOUT_MS = 1500; // con señal mala en el local, a los 1,5 s se usa la copia guardada (la nueva queda para la próxima)

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(r => {
    if (r) return r;
    if (req.mode === 'navigate') return caches.match('./index.html');
    return undefined;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // 'no-cache' pide al servidor que confirme que el archivo sigue igual
  // (evita la caché HTTP de 10 minutos de GitHub Pages).
  const network = fetch(req, { cache: 'no-cache' });

  // Guardar la versión nueva para usarla sin conexión.
  e.waitUntil(
    network
      .then(res => {
        if (!res || !res.ok) return;
        const copy = res.clone(); // clonar ya, antes de que la página lea la respuesta
        return caches.open(CACHE).then(c => c.put(req, copy));
      })
      .catch(() => {})
  );

  e.respondWith((async () => {
    // Si la red tarda, se muestra la copia guardada; la descarga sigue
    // en segundo plano y deja la caché al día para la próxima vez.
    const timeout = new Promise(resolve => setTimeout(resolve, TIMEOUT_MS)).then(() => fromCache(req));
    try {
      const res = await Promise.race([network, timeout]);
      if (res) return res;
      return await network;
    } catch (err) {
      const cached = await fromCache(req);
      if (cached) return cached;
      throw err;
    }
  })());
});
