const CACHE = 'laksha-tuah-v32'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-v2.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy))
          return response
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
    )
    return
  }

  // Master PSD + artwork proto (public/templates/) TIDAK ber-hash di nama berkas:
  // cache-first membuat master lama terus disajikan walau berkas di situs
  // sudah diganti (redesign 2026-12-05: browser live merender master lama
  // padahal berkas baru sudah live, terbukti dari piksel statis yang
  // identik dengan komposit master lama). Untuk PSD, pakai network-first —
  // ambil dari server saat online (dan simpan salinan segarnya), cache
  // hanya sebagai fallback saat offline.
  if (url.pathname.includes('/templates/') && (url.pathname.endsWith('.psd') || url.pathname.includes('/templates/proto/'))) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
          return response
        })
        .catch(() => caches.match(event.request)),
    )
    return
  }

  // Font upload-an (public/fonts/*) juga TIDAK ber-hash di nama berkas:
  // font baru diunggah Owner bisa memakai nama file yang sama dengan font
  // lama, dan font yang baru di-deploy harus langsung terambil — pakai
  // network-first seperti master PSD (cache hanya fallback offline).
  // CATATAN: pemeriksaan status "Menunggu deploy" memakai HEAD (bukan GET)
  // sehingga tidak pernah melewati service worker ini (hanya GET yang
  // dicegat di atas).
  if (url.pathname.includes('/fonts/')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(event.request, copy))
          return response
        })
        .catch(() => caches.match(event.request)),
    )
    return
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request)
      .then((response) => {
        const copy = response.clone()
        caches.open(CACHE).then((cache) => cache.put(event.request, copy))
        return response
      })),
  )
})
