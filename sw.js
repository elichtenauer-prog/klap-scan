/* Klap Scan - fonctionne sans connexion après la première utilisation. Changer V à chaque mise en ligne. */
const V = 'klap-scan-1.5.0', OWN = ['./', 'index.html', 'scan-core.js', 'doc-text.js', 'doc-export.js', 'cloud.js', 'local.js', 'app.js', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(OWN))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('klap-scan-') && k !== V && k !== 'klap-scan-libs' && k !== 'klap-scan-lib-1').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin && u.pathname.includes('/lib/')) e.respondWith(caches.open('klap-scan-lib-1').then(c => c.match(e.request.url).then(r => r || fetch(e.request.url).then(n => { if (n.ok) c.put(e.request.url, n.clone()); return n; }))));
  else if (u.origin === location.origin) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  else if (/^(cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)$/.test(u.hostname)) e.respondWith(caches.open('klap-scan-libs').then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok || n.type === 'opaque') c.put(e.request, n.clone()); return n; }))));
});
