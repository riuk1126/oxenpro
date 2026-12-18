// OXEN — funciona sin internet y se actualiza solo
const C = 'oxen-1.16.0-36e39f7';
const BASE = ['./', 'index.html', 'estilos.css?v=1.16.0-36e39f7', 'texturas.js?v=1.16.0-36e39f7', 'simbolos.js?v=1.16.0-36e39f7', 'muros.js?v=1.16.0-36e39f7', 'senales.js?v=1.16.0-36e39f7', 'indeci.js?v=1.16.0-36e39f7', 'exportar.js?v=1.16.0-36e39f7', 'app.js?v=1.16.0-36e39f7', 'oxen-auth.js?v=1.16.0-36e39f7', 'acceso.js?v=1.16.0-36e39f7', 'equipo.js?v=1.16.0-36e39f7', 'nube.js?v=1.16.0-36e39f7', 'raiki-invitar.js?v=1.16.0-36e39f7', 'aviso-arkipro.js?v=1.16.0-36e39f7', 'manifest.json', 'icono.png', 'icono-192.png', 'flexio.svg'];
// se guardan aparte (sin frenar la instalación) para abrir PDF de fondo sin internet
const EXTRA = ['lib/pdf.min.js', 'lib/pdf.worker.min.js'];
// ArkiPro (y su levantamiento de escaleras) también queda guardado para abrir sin internet
const ARKIPRO = ['arkipro/', 'arkipro/index.html', 'arkipro/escaleras.js?v=1.16.0-36e39f7', 'senales.js?v=1.16.0-36e39f7', 'arkipro/manifest.json', 'arkipro/icono.png?v=2', 'arkipro/icono-192.png?v=2', 'arkipro/icono-mask.png?v=2', 'oxen-auth.js'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(BASE).then(() => Promise.all([c.addAll(EXTRA).catch(() => {}), c.addAll(ARKIPRO).catch(() => {})]))).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('oxen-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // primero internet (para recibir mejoras al instante); si no hay, la copia guardada
  e.respondWith(new Promise(res => {
    let listo = false;
    const desdeCache = () => caches.match(r, { ignoreSearch: r.mode === 'navigate' }).then(m => m || caches.match('index.html'));
    const t = setTimeout(() => desdeCache().then(m => { if (m && !listo) { listo = true; res(m); } }), 3500);
    const red = r.mode === 'navigate' ? fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(r);
    red.then(resp => {
      clearTimeout(t);
      if (resp.ok) { const cp = resp.clone(); caches.open(C).then(c => c.put(r, cp)); }
      if (!listo) { listo = true; res(resp); }
    }).catch(() => { clearTimeout(t); desdeCache().then(m => { if (!listo) { listo = true; res(m || Response.error()); } }); });
  }));
});
