import { useEffect, useRef, useState } from 'react'
import { fetchPhotoDataUrl } from '../lib/gasPhoto'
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
 * dan di-cache per sesi (lib/gasPhoto.ts). Gagal muat → placeholder
 * "Foto tidak tersedia" (sama seperti handleImgError).
 */
export function PhotoImg({ photoId, src, alt, className, eager = false, onClick }: PhotoImgProps) {
  const [url, setUrl] = useState<string | null>(src ?? null)
  const [failed, setFailed] = useState(false)
  const [inView, setInView] = useState(eager)
  const ref = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    setUrl(src ?? null)
    setFailed(false)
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
    fetchPhotoDataUrl(photoId).then((u) => {
      if (cancelled) return
      if (u) setUrl(u)
      else setFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [inView, photoId, src])

  if (failed || (!src && !photoId)) {
    return <img ref={ref} src={IMG_FALLBACK_SRC} alt={alt} className={className} onClick={onClick} />
  }
  return (
    <img
      ref={ref}
      src={url ?? TRANSPARENT}
      alt={alt}
      className={className}
      onClick={onClick}
      onError={(e) => {
        const img = e.currentTarget
        if (img.dataset.fallbackApplied) return
        img.dataset.fallbackApplied = '1'
        img.src = IMG_FALLBACK_SRC
      }}
    />
  )
}
