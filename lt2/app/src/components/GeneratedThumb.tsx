import { useEffect, useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { getArtworkBlob, resolveArtwork } from '../lib/assetStore'
import { Lightbox } from './Lightbox'

interface GeneratedThumbProps {
  /** Kunci blob PNG di IndexedDB (`pngKey` desain). */
  pngKey: string
  alt: string
  className?: string
  /** true = muat segera; false = muat hanya saat terlihat di layar. */
  eager?: boolean
}

/**
 * Thumbnail hasil generate: blob PNG dimuat lazy dari IndexedDB
 * (object URL, dicabut saat unmount) dan ditampilkan kecil; ketuk untuk
 * melihat penuh di Lightbox. Blob hilang/rusak → placeholder yang jelas,
 * bukan baris kosong.
 */
export function GeneratedThumb({ pngKey, alt, className, eager = false }: GeneratedThumbProps) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [inView, setInView] = useState(eager)
  const [fullOpen, setFullOpen] = useState(false)
  const [retryTick, setRetryTick] = useState(0)
  const ref = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    setUrl(null)
    setFailed(false)
    setInView(eager)
  }, [pngKey, eager])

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
    let objectUrl: string | null = null
    void (async () => {
      // Jalur utama: blob asli → object URL (lebih hemat daripada base64).
      const blob = await getArtworkBlob(pngKey)
      if (cancelled) return
      if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try {
          objectUrl = URL.createObjectURL(blob)
          setUrl(objectUrl)
          return
        } catch {
          // Jatuh ke data URL di bawah.
        }
      }
      const dataUrl = await resolveArtwork(pngKey)
      if (cancelled) return
      if (dataUrl) setUrl(dataUrl)
      else setFailed(true)
    })()
    return () => {
      cancelled = true
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [inView, pngKey, retryTick])

  const placeholder = (
    <span className="flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1 text-center text-[10px] font-medium leading-tight text-slate-400">
      <ImageOff size={16} />
      Pratinjau tidak tersedia
      <button type="button" onClick={() => { setFailed(false); setUrl(null); setRetryTick((x) => x + 1) }}
        className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-brand-700 shadow-sm">
        Coba lagi
      </button>
    </span>
  )

  return (
    <span ref={ref} className="inline-flex shrink-0">
      {failed ? placeholder : !url ? (
        <span className="h-16 w-14 shrink-0 animate-pulse rounded-lg border border-slate-200 bg-slate-100" aria-label="Memuat pratinjau…" />
      ) : (
        <>
          <button
            type="button"
            onClick={() => setFullOpen(true)}
            title="Ketuk untuk melihat penuh"
            className="shrink-0 overflow-hidden rounded-lg border border-slate-200 transition hover:opacity-90"
          >
            <img data-testid="generated-thumb" src={url} alt={alt} onError={() => { setUrl(null); setFailed(true) }} className={className ?? 'h-16 w-14 object-cover'} />
          </button>
          {fullOpen && <Lightbox photos={[{ src: url, alt }]} index={0} onClose={() => setFullOpen(false)} />}
        </>
      )}
    </span>
  )
}
