/* Praca bez internetu (tylko przez HTTPS albo localhost).
 * Najpierw sieć (Jacek, 28.11.2026: nowa wersja ma wchodzić przy pierwszym otwarciu): plik z sieci, gdy odpowie w 3,5 s,
 * i od razu do pamięci. Bez sieci albo przy wolnej sieci kopia z pamięci. „no-cache” omija pamięć przeglądarki
 * (GitHub Pages trzyma pliki 10 minut), ale pyta tylko, czy plik się zmienił. */
const WERSJA = 'tabliczka-2'; // podbija opublikuj.ps1 sumą plików
const LIMIT_MS = 3500;
const PLIKI = ['./', 'index.html', 'jezyk.css', 'styl.css', 'silnik.js', 'baza.js', 'kanal.js', 'wspolne.js', 'przestawiane.js', 'jezyk.js', 'app.js',
  'manifest.webmanifest', 'ikona.svg', 'ikona-180.png', 'ikona-192.png', 'ikona-512.png', 'ikona-maskowalna.png', 'inter.woff2'];
self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(WERSJA).then(c => c.addAll(PLIKI.map(p => new Request(p, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== WERSJA).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const zSieci = caches.open(WERSJA).then(c => fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then(async r => { if (r.ok) await c.put(req, r.clone()); return r; }));
  ev.waitUntil(zSieci.catch(() => null)); // spóźniona odpowiedź z sieci i tak trafi do pamięci na następny raz
  ev.respondWith((async () => {
    const r = await Promise.race([zSieci.catch(() => null), new Promise(ok => setTimeout(ok, LIMIT_MS, null))]);
    if (r && r.ok) return r;
    const zPamieci = await caches.match(req, { ignoreSearch: true, cacheName: WERSJA });
    if (zPamieci) return zPamieci;
    return r || (await zSieci.catch(() => null)) || new Response('Brak sieci, a tego pliku nie ma w pamięci.', { status: 503 });
  })());
});