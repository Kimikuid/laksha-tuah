import { useEffect, useRef, useState } from 'react'
import { fetchPhotoDataUrlTimed } from '../lib/gasPhoto'
import { IMG_FALLBACK_SRC } from '../features/public/imgFallback'

/** GIF transparan 1×1 — src sementara sebelum foto proksi selesai dimuat. */
const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

interface PhotoImgProps {
  /** Id foto di RegistrationPhotos — diambil lewat proksi getPhoto (C3). */
  photoId?: string | null
  /** Data URL lokal (mode lokal / foto baru yang belum dikirim) — dipakai
   *  langsung tanpa getPhoto. */
  src?: string
  alt: string
  className?: string
  /** true = ambil segera (foto tunggal / banner); false = ambil hanya saat
   *  terlihat di layar (galeri — hemat kuota GAS, rate limit 60/menit). */
  eager?: boolean
  onClick?: () => void
}

/**
 * `<img>` foto peserta via proksi getPhoto (C3): tidak pernah memakai URL
 * Telegram bertoken. Bila `src` (data URL lokal) tersedia, dipakai
 * langsung; bila hanya ada `photoId`, konten diambil lewat POST getPhoto
 * dan di-cache per sesi (lib/gasPhoto.ts). Selama memuat tampil skeleton
 * (bukan piksel transparan yang terlihat seperti foto hilang); bila
 * getPhoto gagal sesaat (GAS sibuk / timeout saat banyak foto dimuat
 * bersamaan — temuan review 2026-12-10), dicoba sekali lagi sebelum
 * jatuh ke placeholder "Foto tidak tersedia".
 */
export function PhotoImg({ photoId, src, alt, className, eager = false, onClick }: PhotoImgProps) {
  const [url, setUrl] = useState<string | null>(src ?? null)
  const [failed, setFailed] = useState(false)
  const [retryTick, setRetryTick] = useState(0)
  const [loading, setLoading] = useState(!src && !!photoId)
  const [inView, setInView] = useState(eager)
  const ref = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    setUrl(src ?? null)
    setFailed(false)
    setLoading(!src && !!photoId)
    setInView(eager)
  }, [photoId, src, eager])

  useEffect(() => {
    if (src || !photoId || inView) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setInView(true)
        obs.disconnect()
      }
    }, { rootMargin: '200px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [src, photoId, inView])

  useEffect(() => {
    if (!inView || src || !photoId) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    setLoading(true)
    setFailed(false)
    const load = async (attempt: number): Promise<void> => {
      const u = await fetchPhotoDataUrlTimed(photoId)
      if (cancelled) return
      if (u) {
        setUrl(u)
        setLoading(false)
        return
      }
      // Gagal sesaat → satu percobaan ulang (jeda 1,5 dtk, cukup untuk
      // antrean getPhoto mereda); baru sesudah itu placeholder.
      if (attempt === 0) {
        timer = setTimeout(() => { void load(1) }, 1500)
        return
      }
      setFailed(true)
      setLoading(false)
    }
    void load(0)
    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [inView, photoId, src, retryTick])

  if (failed || (!src && !photoId)) {
    return (
      <span className={`relative inline-flex items-center justify-center overflow-hidden bg-slate-100 ${className ?? ''}`}>
        <img ref={ref} src={IMG_FALLBACK_SRC} alt={alt} className="absolute inset-0 h-full w-full object-cover opacity-60" />
        {photoId && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setFailed(false); setRetryTick((x) => x + 1) }}
            className="relative z-10 rounded-full bg-white/90 px-2 py-1 text-[10px] font-bold text-brand-700 shadow">
            Foto gagal dimuat · Coba lagi
          </button>
        )}
      </span>
    )
  }
  return (
    <img
      ref={ref}
      src={url ?? TRANSPARENT}
      alt={alt}
      className={loading && !url ? `${className ?? ''} animate-pulse bg-slate-200` : className}
      onClick={onClick}
      onError={(e) => {
        // URL rusak: jangan tampilkan ikon gambar rusak — jatuh ke
        // placeholder + tombol Coba lagi (bila ada photoId untuk
        // diambil ulang lewat proksi), selain itu gambar cadangan.
        if (photoId) { setFailed(true); setLoading(false); return }
        const img = e.currentTarget
        if (img.dataset.fallbackApplied) return
        img.dataset.fallbackApplied = '1'
        img.src = IMG_FALLBACK_SRC
      }}
    />
  )
}
