import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export interface LightboxPhoto {
  src: string
  alt: string
  caption?: string
}

interface LightboxProps {
  photos: LightboxPhoto[]
  index: number
  onClose: () => void
  onIndexChange?: (index: number) => void
}

/**
 * Lightbox fullscreen yang bisa di-swipe (sentuh / keyboard / tombol).
 * Dipakai Galeri, Cek Status, dan langkah Foto di wizard Daftar — komponen
 * reusable untuk halaman lain (mis. detail verifikasi Admin).
 */
export function Lightbox({ photos, index, onClose, onIndexChange }: LightboxProps) {
  const [current, setCurrent] = useState(index)
  const touchX = useRef<number | null>(null)

  useEffect(() => { setCurrent(index) }, [index])

  const go = useCallback((next: number) => {
    if (photos.length === 0) return
    const wrapped = ((next % photos.length) + photos.length) % photos.length
    setCurrent(wrapped)
    onIndexChange?.(wrapped)
  }, [photos.length, onIndexChange])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') go(current - 1)
      if (e.key === 'ArrowRight') go(current + 1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [current, go, onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  if (photos.length === 0) return null
  const photo = photos[current]
  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current === null) return
    const dx = e.changedTouches[0].clientX - touchX.current
    if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1))
    touchX.current = null
  }

  // Portal ke <body>: Lightbox dirender dari dalam <main> yang punya
  // konteks tumpuk sendiri (animasi halaman .animate-page di Layout),
  // sehingga tanpa portal bilah navigasi bawah — sibling setelah <main> —
  // ikut ter-gambar di atas overlay dan menumpuk caption. Di level body,
  // lapisan ini menutupi seluruh layar termasuk navbar (pola yang sama
  // dengan Modal di ui.tsx).
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={photo.alt}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <span className="text-sm font-semibold tabular-nums">{`${current + 1} / ${photos.length}`}</span>
        <button onClick={onClose} aria-label="Tutup" className="rounded-full bg-white/10 p-2 hover:bg-white/20">
          <X size={20} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-2">
        <img src={photo.src} alt={photo.alt} className="max-h-full max-w-full rounded-xl object-contain" />
        {photos.length > 1 && (
          <>
            <button
              onClick={() => go(current - 1)}
              aria-label="Foto sebelumnya"
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-900/60 p-2.5 hover:bg-slate-900/90"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              onClick={() => go(current + 1)}
              aria-label="Foto berikutnya"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-900/60 p-2.5 hover:bg-slate-900/90"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
      <div className="px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] pt-1 text-center">
        <p className="truncate text-sm font-semibold">{photo.alt}</p>
        {photo.caption && <p className="mt-0.5 text-xs text-slate-300">{photo.caption}</p>}
        {photos.length > 1 && (
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {photos.map((p, i) => (
              <button
                key={p.src + i}
                onClick={() => go(i)}
                aria-label={`Ke foto ${i + 1}`}
                className={`h-1.5 rounded-full transition-all ${i === current ? 'w-6 bg-white' : 'w-2.5 bg-white/40'}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
