/* 오프라인에서도 열리도록 앱 파일을 캐시 */
const CACHE = 'mrprep-v4';
const FILES = ['./', 'index.html', 'licenses.html', 'style.css', 'icon.svg', 'manifest.webmanifest', 'vendor/lame.min.js',
  'js/names.js', 'js/id3.js', 'js/tags.js', 'js/zip.js', 'js/audio.js', 'js/mp3.js', 'js/app.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // 네트워크 우선, 안 되면 캐시 (업데이트가 바로 반영되도록)
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
