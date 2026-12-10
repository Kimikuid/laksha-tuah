/**
 * Render mesin prototipe: ekspor PNG + muat foto + pemetaan PhotoFit.
 *
 * PNG = komposit Fabric dinormalisasi tepat 1254×1254 (exactExportCanvas).
 * PhotoFit ↔ transform foto Fabric: scale = cover × zoom, posisi dari
 * dx/dy (rumus yang sama dengan fittedPhotoRect psdEngine, dengan kotak
 * foto Pink 130,281,525×657 dalam unit 1254×1254); lantai minZoomForFit
 * dipertahankan.
 */
import { fabric } from 'fabric'
import type { PhotoFit } from '../../types'
import { clampPhotoFit, defaultPhotoFit, minZoomForFit } from '../psdEngine'
import {
  FRAME_EXPORT_SCALE, FRAME_H, FRAME_PHOTO, FRAME_W, applyPhotoFilters, buildProtoFrame, clampFramePhoto,
  fitFramePhoto, setFramePhoto, type FrameInput, type ProtoFrameHandle,
} from './frameDesign'
import { restoreFrameDoc, reorderStack, type ProtoFrameDoc } from './layerModel'
import { exactExportCanvas, type CanvasLike, type CreateCanvas } from './psdWriter'

export { exactExportCanvas }

/** Ekspor PNG tepat 1254×1254 dari kanvas frame (port exactExportCanvas). */
export const exportProtoPng = (h: ProtoFrameHandle, createCanvas?: CreateCanvas): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(FRAME_EXPORT_SCALE / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}

export type PhotoSource = string | HTMLImageElement | HTMLCanvasElement

/**
 * Muat foto sebagai fabric.Image (cover-fit + clipPath rounded-rect).
 * Terima data URL (fromURL) atau elemen gambar/kanvas yang sudah dimuat
 * (dipakai harness Node + impor PSD).
 */
export const loadPhotoImage = (source: PhotoSource): Promise<fabric.Image> => {
  if (typeof source !== 'string') {
    return Promise.resolve(new fabric.Image(source as HTMLImageElement))
  }
  return new Promise((resolve, reject) => {
    fabric.Image.fromURL(source, (img) => {
      if (img) resolve(img)
      else reject(new Error('Foto tidak bisa dimuat.'))
    })
  })
}

/**
 * PhotoFit → transform foto Fabric (skala + posisi kiri-atas dalam unit
 * desain). Rumus sama dengan fittedPhotoRect (psdEngine) untuk kotak
 * FRAME_PHOTO.
 */
export const photoFitToTransform = (
  fit: PhotoFit, imgWidth: number, imgHeight: number,
): { scale: number; left: number; top: number } => {
  const f = clampPhotoFit(fit ?? defaultPhotoFit(), 0.05)
  const cover = Math.max(FRAME_PHOTO.w / imgWidth, FRAME_PHOTO.h / imgHeight)
  const scale = cover * f.zoom
  const iw = imgWidth * scale
  const ih = imgHeight * scale
  return {
    scale,
    left: FRAME_PHOTO.x + (FRAME_PHOTO.w - iw) / 2 + f.dx * FRAME_PHOTO.w,
    top: FRAME_PHOTO.y + (FRAME_PHOTO.h - ih) / 2 + f.dy * FRAME_PHOTO.h,
  }
}

/** Transform foto Fabric → PhotoFit (invers photoFitToTransform). */
export const transformToPhotoFit = (
  photo: fabric.Image, minZoom = 1,
): PhotoFit => {
  const imgWidth = photo.width ?? 0
  const imgHeight = photo.height ?? 0
  if (!imgWidth || !imgHeight) return defaultPhotoFit()
  const cover = Math.max(FRAME_PHOTO.w / imgWidth, FRAME_PHOTO.h / imgHeight)
  const scale = photo.scaleX ?? 1
  const cx = (photo.left ?? 0) + (imgWidth * scale) / 2
  const cy = (photo.top ?? 0) + (imgHeight * scale) / 2
  return clampPhotoFit({
    dx: (cx - (FRAME_PHOTO.x + FRAME_PHOTO.w / 2)) / FRAME_PHOTO.w,
    dy: (cy - (FRAME_PHOTO.y + FRAME_PHOTO.h / 2)) / FRAME_PHOTO.h,
    // Bulatkan zoom ke 3 desimal: skala/cover ber-noise float (mis.
    // 1,9999… untuk slider 200%) — 0,1% sudah jauh di bawah presisi
    // yang terlihat, dan simpan ↔ buka ulang jadi konsisten.
    zoom: Math.round((scale / cover) * 1000) / 1000,
  }, minZoom)
}

/** Lantai zoom foto (seluruh foto terlihat utuh di dalam kotak). */
export const minZoomForPhoto = (imgWidth: number, imgHeight: number): number =>
  minZoomForFit(imgWidth, imgHeight, { width: FRAME_PHOTO.w, height: FRAME_PHOTO.h })

export interface CreateProtoFrameOpts {
  /** Loader gambar (default loadPhotoImage) — bisa di-inject di test. */
  loadImage?: (source: PhotoSource) => Promise<fabric.Image>
  /** Dokumen tersimpan yang dipulihkan setelah foto dimuat. */
  doc?: ProtoFrameDoc
}

/**
 * Bangun satu dokumen frame lengkap di kanvas baru (atau kanvas yang
 * diberikan): objek desain + foto (cover-fit / PhotoFit) + doc tersimpan.
 * Pemanggil yang memiliki kanvas bertanggung jawab dispose-nya; bila
 * kanvas dibuat di sini, handle.dispose() yang menutupnya.
 */
export const createProtoFrame = async (
  canvasEl: HTMLCanvasElement | fabric.Canvas,
  input: FrameInput,
  opts: CreateProtoFrameOpts = {},
): Promise<ProtoFrameHandle> => {
  const loadImage = opts.loadImage ?? loadPhotoImage
  const canvas = (canvasEl as fabric.Canvas).getObjects
    ? (canvasEl as fabric.Canvas)
    : new fabric.Canvas(canvasEl as HTMLCanvasElement, {
      width: FRAME_W, height: FRAME_H,
      preserveObjectStacking: true, selection: false,
      stopContextMenu: true, targetFindTolerance: 14,
    })
  const handle = buildProtoFrame(canvas, input)
  const doc = opts.doc
  if (input.photoDataUrl) {
    const id = input.photoId ?? 'foto'
    handle.photoSources[id] = input.photoDataUrl
    const img = await loadImage(input.photoDataUrl)
    setFramePhoto(handle, img, id)
    if (input.photoFit) {
      const t = photoFitToTransform(input.photoFit, img.width ?? 0, img.height ?? 0)
      img.set({ scaleX: t.scale, scaleY: t.scale, left: t.left, top: t.top })
      img.setCoords()
      clampFramePhoto(handle)
    } else {
      fitFramePhoto(handle)
    }
    applyPhotoFilters(handle)
  }
  if (doc) {
    await restoreFrameDoc(handle, doc, {
      loadPhoto: async (pid) => {
        const url = handle.photoSources[pid]
        if (!url) return null
        const img = await loadImage(url)
        return img
      },
    })
  }
  // Urutan kanvas HARUS mengikuti layerOrder: buildProtoFrame menambah
  // kartu info SETELAH name/sub, jadi tanpa reorder kartu menutupi nama +
  // nomor di PNG (ditemukan 2026-12-10 saat verifikasi layout Pink:
  // nameText/subText z=14/15 di bawah nomorCard/dataCard z=19/21).
  // restoreFrameDoc sudah reorder sendiri; jalur fresh-build tidak.
  reorderStack(handle)
  canvas.requestRenderAll()
  return handle
}

/**
 * Render PNG satu frame tanpa menampilkan kanvas (dipakai pratinjau
 * Template Designer + unduhan per foto AsetPeserta). Kanvas dibuat +
 * dibuang di dalam.
 */
export const renderFramePng = async (
  input: FrameInput, opts: CreateProtoFrameOpts = {},
): Promise<string> => {
  const el = document.createElement('canvas')
  const handle = await createProtoFrame(el, input, opts)
  try {
    return exportProtoPng(handle)
  } finally {
    handle.dispose()
  }
}
