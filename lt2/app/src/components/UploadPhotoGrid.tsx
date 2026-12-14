import { useState } from 'react'
import { ChevronLeft, ChevronRight, ImagePlus, X } from 'lucide-react'
import { Lightbox } from './ui'
import { handleImgError } from '../features/public/imgFallback'

export interface UploadPhotoItem {
  id: string
  src: string
  name: string
}

/**
 * Grid thumbnail foto unggahan (Daftar langkah Foto + Manual Admin).
 * Perbaikan 2026-12-14: thumbnail lama memakai `w-13` (bukan kelas
 * Tailwind valid) sehingga lebarnya menyusut jadi sempit memanjang dan
 * tombol X/panah menutupi hampir seluruh foto — ketukan untuk pratinjau
 * praktis tidak punya area. Sekarang grid 3 kolom di HP (4 di ≥sm),
 * aspek 3/4 tetap, kontrol kecil di sudut, dan ketuk foto membuka
 * pratinjau besar (Lightbox: tutup + geser antar foto).
 */
export function UploadPhotoGrid({
  photos,
  quota,
  onRemove,
  onMove,
  onAdd,
}: {
  photos: UploadPhotoItem[]
  quota: number
  onRemove: (index: number) => void
  onMove?: (index: number, dir: -1 | 1) => void
  onAdd: () => void
}) {
  const [preview, setPreview] = useState<number | null>(null)
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, i) => (
          <div key={p.id} className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <button
              type="button"
              onClick={() => setPreview(i)}
              aria-label={`Pratinjau foto ${i + 1}`}
              className="block h-full w-full"
            >
              <img src={p.src} alt={p.name} onError={handleImgError} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
            </button>
            <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold text-white">{i + 1}</span>
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Hapus foto ${i + 1}`}
              className="app-press absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600/90 text-white shadow transition hover:bg-rose-600"
            >
              <X size={13} />
            </button>
            {onMove && photos.length > 1 && (
              <span className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
                <button
                  type="button"
                  onClick={() => onMove(i, -1)}
                  disabled={i === 0}
                  aria-label={`Geser foto ${i + 1} ke depan`}
                  className="app-press flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/60 text-white transition hover:bg-slate-900/85 disabled:opacity-30"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onMove(i, 1)}
                  disabled={i === photos.length - 1}
                  aria-label={`Geser foto ${i + 1} ke belakang`}
                  className="app-press flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/60 text-white transition hover:bg-slate-900/85 disabled:opacity-30"
                >
                  <ChevronRight size={13} />
                </button>
              </span>
            )}
          </div>
        ))}
        {photos.length < quota && (
          <button
            type="button"
            onClick={onAdd}
            className="app-press flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 text-brand-500 transition hover:border-brand-400 hover:bg-brand-50"
          >
            <ImagePlus size={20} />
            <span className="text-[10px] font-bold">Tambah</span>
          </button>
        )}
      </div>
      <Lightbox
        images={photos.map((p, i) => ({ src: p.src, alt: p.name, caption: `Foto ke-${i + 1} dari ${photos.length} · ${p.name}` }))}
        index={preview}
        onClose={() => setPreview(null)}
        onIndex={setPreview}
      />
    </>
  )
}
