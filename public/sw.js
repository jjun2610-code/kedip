// Service worker KEDIP: jaringan dulu untuk halaman & manifest versi; cache hanya aset ber-hash.
const CACHE = 'kedip-assets-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req)
        if (hit) return hit
        const res = await fetch(req)
        if (res.ok) c.put(req, res.clone())
        return res
      })
    )
    return
  }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => new Response('<meta charset="utf-8"><body style="font-family:sans-serif;padding:2rem"><h2>Tidak ada koneksi internet</h2><p>KEDIP memerlukan internet agar presensi tersimpan. Periksa koneksi lalu muat ulang.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })))
  }
})
