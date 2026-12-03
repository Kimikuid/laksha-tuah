import type { SyntheticEvent } from 'react'

/** Placeholder foto publik saat gambar gagal dimuat (m7/m8): URL foto
 *  Telegram rapuh terhadap rotasi token / hapus pesan — daripada frame
 *  rusak atau ikon patah, tampilkan kartu "Foto tidak tersedia". Satu
 *  data-URI SVG (tanpa aset tambahan) agar placeholder-nya sendiri tidak
 *  pernah gagal dimuat. */
export const IMG_FALLBACK_SRC =
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750" viewBox="0 0 600 750"><rect width="600" height="750" fill="#f1f5f9"/><g fill="none" stroke="#94a3b8" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><rect x="150" y="240" width="300" height="220" rx="24"/><circle cx="240" cy="320" r="28"/><path d="M170 430 L280 330 L360 400 L420 350 L450 380"/></g><text x="300" y="520" font-family="Arial, sans-serif" font-size="30" fill="#64748b" text-anchor="middle">Foto tidak tersedia</text></svg>`,
  )

/** Pasang sebagai onError pada <img> publik: ganti src sekali ke
 *  placeholder, lalu tandai supaya tidak berulang bila placeholder pun
 *  gagal (tidak ada loop error). */
export const handleImgError = (e: SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget
  if (img.dataset.fallbackApplied) return
  img.dataset.fallbackApplied = '1'
  img.src = IMG_FALLBACK_SRC
}
