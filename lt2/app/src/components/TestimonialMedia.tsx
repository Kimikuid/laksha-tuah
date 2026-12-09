import { useEffect, useRef, useState } from 'react'
import { fetchTestimonialMediaDataUrl } from '../lib/gasPhoto'

interface TestimonialMediaProps {
  /** Id baris Testimonials — konten diambil lewat proksi getTestimonialMedia. */
  testimonialId: string
  /** 'photo' → <img> utuh; 'video' → <video controls>. */
  mediaType: 'photo' | 'video'
  alt: string
  className?: string
  /** true = ambil segera; false = ambil hanya saat terlihat di layar. */
  eager?: boolean
  /** true = preview moderasi item PENDING (Owner saja). */
  withSession?: boolean
}

/**
 * Media testimoni pemenang via proksi getTestimonialMedia: foto ditampilkan
 * utuh (`object-contain`), video diputar dari blob URL dengan kontrol
 * native. Tidak pernah memakai URL Telegram bertoken. Gagal muat / GAS
 * mati → placeholder teks (bukan player rusak).
 */
export function TestimonialMedia({ testimonialId, mediaType, alt, className, eager = false, withSession = false }: TestimonialMediaProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(!eager)
  const [failed, setFailed] = useState(false)
  const [inView, setInView] = useState(eager)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setUrl(null)
    setFailed(false)
    setLoading(!eager)
    setInView(eager)
  }, [testimonialId, mediaType, eager])

  useEffect(() => {
    if (inView) return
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
  }, [inView])

  useEffect(() => {
    if (!inView) return
    let cancelled = false
    setLoading(true)
    fetchTestimonialMediaDataUrl(testimonialId, { withSession }).then((u) => {
      if (cancelled) return
      setLoading(false)
      if (u) setUrl(u)
      else setFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [inView, testimonialId, withSession])

  if (failed) {
    return (
      <div ref={ref} className={className} role="img" aria-label={alt}>
        <p className="text-center text-xs text-[var(--muted)]">Media testimoni tidak bisa dimuat.</p>
      </div>
    )
  }
  if (loading || !url) {
    return <div ref={ref} className={className} aria-label="Memuat media testimoni…" />
  }
  if (mediaType === 'video') {
    return (
      <div ref={ref} className={className}>
        <video src={url} controls preload="metadata" playsInline className="h-full w-full object-contain">
          Browser Anda tidak mendukung pemutaran video.
        </video>
      </div>
    )
  }
  return (
    <div ref={ref} className={className}>
      <img src={url} alt={alt} className="h-full w-full object-contain" />
    </div>
  )
}
