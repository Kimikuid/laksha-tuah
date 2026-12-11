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
export const exportProtoPng = (h: ProtoFrameHandle, createCanvas?: CreateCanvas, scale = 1): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement((FRAME_EXPORT_SCALE * scale) / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}


/**
 * Skala ekspor pratinjau: batasi sisi terpanjang ke ukuran tampil
 * (pratinjau Designer max-h-56 ≈ 224px CSS, 640 cukup untuk retina).
 * Generate/unduhan TIDAK memakai ini — tetap skala 1 (resolusi penuh).
 */
export const previewExportScale = (width: number, height: number, maxDim = 640): number =>
  Math.min(1, maxDim / Math.max(width, height))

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
  input: FrameInput, opts: CreateProtoFrameOpts & { exportScale?: number } = {},
): Promise<string> => {
  const el = document.createElement('canvas')
  const handle = await createProtoFrame(el, input, opts)
  try {
    return exportProtoPng(handle, undefined, opts.exportScale ?? 1)
  } finally {
    handle.dispose()
  }
}

// ---- Poster Pemenang (Fase 2) ----
import {
  POSTER_W, POSTER_H, POSTER_PHOTO, POSTER_ARTWORK, applyPosterLayerOrder, buildProtoPoster, clampPosterPhoto,
  fitPosterPhoto, setPosterPhoto, type PosterInput, type ProtoPosterDoc, type ProtoPosterHandle,
} from './posterDesign'

export type PosterArtworkLoader = (
  loadImage: (source: PhotoSource) => Promise<fabric.Image>,
) => Promise<Record<string, fabric.Image>>

const artworkDataUrlCache = new Map<string, string>()

/**
 * Muat artwork raster poster dari situs (public/templates/proto/).
 * Data URL di-cache per berkas; objek fabric dibuat baru tiap dokumen.
 * Gagal muat = error jujur (poster tanpa artwork adalah poster rusak).
 */
export const loadPosterArtwork: PosterArtworkLoader = async (loadImage) => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(POSTER_ARTWORK.map(async (def) => {
    let url = artworkDataUrlCache.get(def.file)
    if (!url) {
      const res = await fetch(`${base}templates/proto/${def.file}`)
      if (!res.ok) throw new Error(`Artwork poster ${def.file} tidak dapat dimuat (${res.status}).`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
      url = `data:image/png;base64,${btoa(bin)}`
      artworkDataUrlCache.set(def.file, url)
    }
    out[def.key] = await loadImage(url)
  }))
  return out
}

export interface CreateProtoPosterOpts {
  loadImage?: (source: PhotoSource) => Promise<fabric.Image>
  loadArtwork?: PosterArtworkLoader
  doc?: ProtoPosterDoc
}

/** PhotoFit → transform foto poster (kotak arch 140,195,800×834). */
export const posterPhotoFitToTransform = (
  fit: PhotoFit, imgWidth: number, imgHeight: number,
): { scale: number; left: number; top: number } => {
  const f = clampPhotoFit(fit ?? defaultPhotoFit(), 0.05)
  const cover = Math.max(POSTER_PHOTO.w / imgWidth, POSTER_PHOTO.h / imgHeight)
  const scale = cover * f.zoom
  const iw = imgWidth * scale
  const ih = imgHeight * scale
  return {
    scale,
    left: POSTER_PHOTO.x + (POSTER_PHOTO.w - iw) / 2 + f.dx * POSTER_PHOTO.w,
    top: POSTER_PHOTO.y + (POSTER_PHOTO.h - ih) / 2 + f.dy * POSTER_PHOTO.h,
  }
}

/** Transform foto poster → PhotoFit. */
export const posterTransformToPhotoFit = (photo: fabric.Image, minZoom = 1): PhotoFit => {
  const imgWidth = photo.width ?? 0
  const imgHeight = photo.height ?? 0
  if (!imgWidth || !imgHeight) return defaultPhotoFit()
  const cover = Math.max(POSTER_PHOTO.w / imgWidth, POSTER_PHOTO.h / imgHeight)
  const scale = photo.scaleX ?? 1
  const cx = (photo.left ?? 0) + (imgWidth * scale) / 2
  const cy = (photo.top ?? 0) + (imgHeight * scale) / 2
  return clampPhotoFit({
    dx: (cx - (POSTER_PHOTO.x + POSTER_PHOTO.w / 2)) / POSTER_PHOTO.w,
    dy: (cy - (POSTER_PHOTO.y + POSTER_PHOTO.h / 2)) / POSTER_PHOTO.h,
    zoom: Math.round((scale / cover) * 1000) / 1000,
  }, minZoom)
}

/** Bangun dokumen poster lengkap: artwork + objek + foto + doc tersimpan. */
export const createProtoPoster = async (
  canvasEl: HTMLCanvasElement | fabric.Canvas,
  input: PosterInput,
  opts: CreateProtoPosterOpts = {},
): Promise<ProtoPosterHandle> => {
  const loadImage = opts.loadImage ?? loadPhotoImage
  const canvas = (canvasEl as fabric.Canvas).getObjects
    ? (canvasEl as fabric.Canvas)
    : new fabric.Canvas(canvasEl as HTMLCanvasElement, {
      width: POSTER_W, height: POSTER_H,
      preserveObjectStacking: true, selection: false,
      stopContextMenu: true, targetFindTolerance: 14,
    })
  const artwork = await (opts.loadArtwork ?? loadPosterArtwork)(loadImage)
  const handle = buildProtoPoster(canvas, input, artwork, opts.doc)
  if (input.photoDataUrl) {
    const img = await loadImage(input.photoDataUrl)
    setPosterPhoto(handle, img, input.photoId ?? 'foto')
    if (input.photoFit) {
      const t = posterPhotoFitToTransform(input.photoFit, img.width ?? 0, img.height ?? 0)
      img.set({ scaleX: t.scale, scaleY: t.scale, left: t.left, top: t.top })
      img.setCoords()
      clampPosterPhoto(handle)
    } else {
      fitPosterPhoto(handle)
    }
    // Foto baru ditambah di atas semua objek — kembalikan urutan unit
    // (arc/judul/nama di atas foto, seperti master).
    applyPosterLayerOrder(handle)
  }
  canvas.requestRenderAll()
  return handle
}

/** Ekspor PNG poster tepat 1080×1350. */
export const exportPosterPng = (h: ProtoPosterHandle, createCanvas?: CreateCanvas, scale = 1): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(scale / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }), Math.round(POSTER_W * scale), Math.round(POSTER_H * scale))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}

/** Render PNG poster tanpa menampilkan kanvas (preview Designer). */
export const renderPosterPng = async (
  input: PosterInput, opts: CreateProtoPosterOpts & { exportScale?: number } = {},
): Promise<string> => {
  const el = document.createElement('canvas')
  const handle = await createProtoPoster(el, input, opts)
  try {
    return exportPosterPng(handle, undefined, opts.exportScale ?? 1)
  } finally {
    handle.dispose()
  }
}

// ---- E-Sertifikat + Stiker Piala (Fase 3 Tahap A) ----
import {
  AWARD_DEFS, applyAwardLayerOrder, buildProtoAward, clampAwardPhoto, fitAwardPhoto,
  setAwardPhoto, type AwardInput, type AwardType, type ProtoAwardDoc, type ProtoAwardHandle,
} from './awardDesign'

export type AwardArtworkLoader = (
  type: AwardType,
  loadImage: (source: PhotoSource) => Promise<fabric.Image>,
) => Promise<Record<string, fabric.Image>>

/** Muat artwork raster award dari situs (public/templates/proto/). */
export const loadAwardArtwork: AwardArtworkLoader = async (type, loadImage) => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(AWARD_DEFS[type].artwork.map(async (def) => {
    let url = artworkDataUrlCache.get(def.file)
    if (!url) {
      const res = await fetch(`${base}templates/proto/${def.file}`)
      if (!res.ok) throw new Error(`Artwork ${def.file} tidak dapat dimuat (${res.status}).`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
      url = `data:image/png;base64,${btoa(bin)}`
      artworkDataUrlCache.set(def.file, url)
    }
    out[def.key] = await loadImage(url)
  }))
  return out
}

export interface CreateProtoAwardOpts {
  loadImage?: (source: PhotoSource) => Promise<fabric.Image>
  loadArtwork?: AwardArtworkLoader
  doc?: ProtoAwardDoc
}

/** PhotoFit → transform foto award (kotak foto tipe tsb). */
export const awardPhotoFitToTransform = (
  type: AwardType, fit: PhotoFit, imgWidth: number, imgHeight: number,
): { scale: number; left: number; top: number } => {
  const box = AWARD_DEFS[type].photo
  const f = clampPhotoFit(fit ?? defaultPhotoFit(), 0.05)
  const cover = Math.max(box.w / imgWidth, box.h / imgHeight)
  const scale = cover * f.zoom
  const iw = imgWidth * scale
  const ih = imgHeight * scale
  return {
    scale,
    left: box.x + (box.w - iw) / 2 + f.dx * box.w,
    top: box.y + (box.h - ih) / 2 + f.dy * box.h,
  }
}

/** Transform foto award → PhotoFit. */
export const awardTransformToPhotoFit = (type: AwardType, photo: fabric.Image, minZoom = 1): PhotoFit => {
  const box = AWARD_DEFS[type].photo
  const imgWidth = photo.width ?? 0
  const imgHeight = photo.height ?? 0
  if (!imgWidth || !imgHeight) return defaultPhotoFit()
  const cover = Math.max(box.w / imgWidth, box.h / imgHeight)
  const scale = photo.scaleX ?? 1
  const cx = (photo.left ?? 0) + (imgWidth * scale) / 2
  const cy = (photo.top ?? 0) + (imgHeight * scale) / 2
  return clampPhotoFit({
    dx: (cx - (box.x + box.w / 2)) / box.w,
    dy: (cy - (box.y + box.h / 2)) / box.h,
    zoom: Math.round((scale / cover) * 1000) / 1000,
  }, minZoom)
}

/** Bangun dokumen award lengkap: artwork + objek + foto + doc tersimpan. */
export const createProtoAward = async (
  canvasEl: HTMLCanvasElement | fabric.Canvas,
  type: AwardType,
  input: AwardInput,
  opts: CreateProtoAwardOpts = {},
): Promise<ProtoAwardHandle> => {
  const def = AWARD_DEFS[type]
  const loadImage = opts.loadImage ?? loadPhotoImage
  const canvas = (canvasEl as fabric.Canvas).getObjects
    ? (canvasEl as fabric.Canvas)
    : new fabric.Canvas(canvasEl as HTMLCanvasElement, {
      width: def.width, height: def.height,
      preserveObjectStacking: true, selection: false,
      stopContextMenu: true, targetFindTolerance: 14,
    })
  const artwork = await (opts.loadArtwork ?? loadAwardArtwork)(type, loadImage)
  const handle = buildProtoAward(canvas, type, input, artwork, opts.doc)
  if (input.photoDataUrl) {
    const img = await loadImage(input.photoDataUrl)
    setAwardPhoto(handle, img, input.photoId ?? 'foto')
    if (input.photoFit) {
      const t = awardPhotoFitToTransform(type, input.photoFit, img.width ?? 0, img.height ?? 0)
      img.set({ scaleX: t.scale, scaleY: t.scale, left: t.left, top: t.top })
      img.setCoords()
      clampAwardPhoto(handle)
    } else {
      fitAwardPhoto(handle)
    }
    applyAwardLayerOrder(handle)
  }
  canvas.requestRenderAll()
  return handle
}

/** Ekspor PNG award tepat ukuran master tipe tsb. */
export const exportAwardPng = (h: ProtoAwardHandle, createCanvas?: CreateCanvas, scale = 1): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(scale / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }), Math.round(h.def.width * scale), Math.round(h.def.height * scale))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}

/** Render PNG award tanpa menampilkan kanvas (preview/ZIP/sertifikat publik). */
export const renderAwardPng = async (
  type: AwardType, input: AwardInput, opts: CreateProtoAwardOpts & { exportScale?: number } = {},
): Promise<string> => {
  const el = document.createElement('canvas')
  const handle = await createProtoAward(el, type, input, opts)
  try {
    return exportAwardPng(handle, undefined, opts.exportScale ?? 1)
  } finally {
    handle.dispose()
  }
}

// ---- Grid 20 Golden Ticket + Voucher (Fase 3 Tahap B) ----
import {
  GRID_DEFS, applyGridLayerOrder, buildProtoGrid, clampGridPhoto, fitGridPhoto,
  setGridPhoto, type GridInput, type GridType, type ProtoGridDoc, type ProtoGridHandle,
} from './gridDesign'

export type GridArtworkLoader = (
  type: GridType,
  loadImage: (source: PhotoSource) => Promise<fabric.Image>,
) => Promise<Record<string, fabric.Image>>

/** Muat artwork raster grid dari situs (public/templates/proto/). */
export const loadGridArtwork: GridArtworkLoader = async (type, loadImage) => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(GRID_DEFS[type].artwork.map(async (def) => {
    let url = artworkDataUrlCache.get(def.file)
    if (!url) {
      const res = await fetch(`${base}templates/proto/${def.file}`)
      if (!res.ok) throw new Error(`Artwork ${def.file} tidak dapat dimuat (${res.status}).`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
      url = `data:image/png;base64,${btoa(bin)}`
      artworkDataUrlCache.set(def.file, url)
    }
    out[def.key] = await loadImage(url)
  }))
  return out
}

export interface CreateProtoGridOpts {
  loadImage?: (source: PhotoSource) => Promise<fabric.Image>
  loadArtwork?: GridArtworkLoader
  doc?: ProtoGridDoc
}

/** PhotoFit → transform foto satu sel grid. */
export const gridPhotoFitToTransform = (
  type: GridType, index: number, fit: PhotoFit, imgWidth: number, imgHeight: number,
): { scale: number; left: number; top: number } => {
  const box = GRID_DEFS[type].cells[index]
  const f = clampPhotoFit(fit ?? defaultPhotoFit(), 0.05)
  const cover = Math.max(box.w / imgWidth, box.h / imgHeight)
  const scale = cover * f.zoom
  const iw = imgWidth * scale
  const ih = imgHeight * scale
  return {
    scale,
    left: box.x + (box.w - iw) / 2 + f.dx * box.w,
    top: box.y + (box.h - ih) / 2 + f.dy * box.h,
  }
}

/** Transform foto satu sel grid → PhotoFit. */
export const gridTransformToPhotoFit = (
  type: GridType, index: number, photo: fabric.Image, minZoom = 1,
): PhotoFit => {
  const box = GRID_DEFS[type].cells[index]
  const imgWidth = photo.width ?? 0
  const imgHeight = photo.height ?? 0
  if (!imgWidth || !imgHeight) return defaultPhotoFit()
  const cover = Math.max(box.w / imgWidth, box.h / imgHeight)
  const scale = photo.scaleX ?? 1
  const cx = (photo.left ?? 0) + (imgWidth * scale) / 2
  const cy = (photo.top ?? 0) + (imgHeight * scale) / 2
  return clampPhotoFit({
    dx: (cx - (box.x + box.w / 2)) / box.w,
    dy: (cy - (box.y + box.h / 2)) / box.h,
    zoom: Math.round((scale / cover) * 1000) / 1000,
  }, minZoom)
}

export interface CreateProtoGridResult {
  handle: ProtoGridHandle
  /** Indeks sel (0-based) yang fotonya gagal dimuat / URL kosong. */
  failedCells: number[]
}

/**
 * Bangun dokumen grid lengkap: artwork + objek + foto per sel + doc.
 * Foto sel yang gagal dimuat TIDAK menggagalkan grid — selnya kosong
 * dan indeksnya dilaporkan (pola failedIndexes mesin lama).
 */
export const createProtoGrid = async (
  canvasEl: HTMLCanvasElement | fabric.Canvas,
  type: GridType,
  input: GridInput,
  opts: CreateProtoGridOpts = {},
): Promise<CreateProtoGridResult> => {
  const def = GRID_DEFS[type]
  const loadImage = opts.loadImage ?? loadPhotoImage
  const canvas = (canvasEl as fabric.Canvas).getObjects
    ? (canvasEl as fabric.Canvas)
    : new fabric.Canvas(canvasEl as HTMLCanvasElement, {
      width: def.width, height: def.height,
      preserveObjectStacking: true, selection: false,
      stopContextMenu: true, targetFindTolerance: 14,
    })
  const artwork = await (opts.loadArtwork ?? loadGridArtwork)(type, loadImage)
  const handle = buildProtoGrid(canvas, type, input, artwork, opts.doc)
  const failedCells: number[] = []
  const urls = input.photoDataUrls ?? []
  await Promise.all(urls.slice(0, 20).map(async (url, index) => {
    if (!url) { failedCells.push(index); return }
    try {
      const img = await loadImage(url)
      setGridPhoto(handle, index, img, input.photoIds?.[index] ?? `sel-${index + 1}`)
      const fit = input.photoFits?.[index] ?? opts.doc?.photoFits?.[index]
      if (fit) {
        const t = gridPhotoFitToTransform(type, index, fit, img.width ?? 0, img.height ?? 0)
        img.set({ scaleX: t.scale, scaleY: t.scale, left: t.left, top: t.top })
        img.setCoords()
        clampGridPhoto(handle, index)
      } else {
        fitGridPhoto(handle, index)
      }
    } catch {
      failedCells.push(index)
    }
  }))
  failedCells.sort((a, b) => a - b)
  applyGridLayerOrder(handle)
  canvas.requestRenderAll()
  return { handle, failedCells }
}

/** Ekspor PNG grid tepat 1080×1350. */
export const exportGridPng = (h: ProtoGridHandle, createCanvas?: CreateCanvas, scale = 1): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(scale / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }), Math.round(h.def.width * scale), Math.round(h.def.height * scale))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}

/** Render PNG grid tanpa menampilkan kanvas (preview/unduh AsetPemenang). */
export const renderGridPng = async (
  type: GridType, input: GridInput, opts: CreateProtoGridOpts & { exportScale?: number } = {},
): Promise<{ dataUrl: string; failedCells: number[] }> => {
  const el = document.createElement('canvas')
  const { handle, failedCells } = await createProtoGrid(el, type, input, opts)
  try {
    return { dataUrl: exportGridPng(handle, undefined, opts.exportScale ?? 1), failedCells }
  } finally {
    handle.dispose()
  }
}

// ---- Banner/slide 7 tipe (Fase 3 Tahap C) ----
import {
  BANNER_DEFS, applyBannerLayerOrder, buildProtoBanner,
  type BannerInput, type BannerType, type ProtoBannerDoc, type ProtoBannerHandle,
} from './bannerDesign'

export type BannerArtworkLoader = (
  type: BannerType,
  loadImage: (source: PhotoSource) => Promise<fabric.Image>,
) => Promise<Record<string, fabric.Image>>

/** Muat artwork raster banner/slide dari situs (public/templates/proto/). */
export const loadBannerArtwork: BannerArtworkLoader = async (type, loadImage) => {
  let base = '/'
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) base = env.BASE_URL
  } catch { /* bukan Vite */ }
  const out: Record<string, fabric.Image> = {}
  await Promise.all(BANNER_DEFS[type].artwork.map(async (def) => {
    let url = artworkDataUrlCache.get(def.file)
    if (!url) {
      const res = await fetch(`${base}templates/proto/${def.file}`)
      if (!res.ok) throw new Error(`Artwork ${def.file} tidak dapat dimuat (${res.status}).`)
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      const CHUNK = 0x8000
      for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
      url = `data:image/png;base64,${btoa(bin)}`
      artworkDataUrlCache.set(def.file, url)
    }
    out[def.key] = await loadImage(url)
  }))
  return out
}

export interface CreateProtoBannerOpts {
  loadImage?: (source: PhotoSource) => Promise<fabric.Image>
  loadArtwork?: BannerArtworkLoader
  doc?: ProtoBannerDoc
}

/** Bangun dokumen banner/slide lengkap: artwork + teks + doc. */
export const createProtoBanner = async (
  canvasEl: HTMLCanvasElement | fabric.Canvas,
  type: BannerType,
  input: BannerInput,
  opts: CreateProtoBannerOpts = {},
): Promise<ProtoBannerHandle> => {
  const def = BANNER_DEFS[type]
  const loadImage = opts.loadImage ?? loadPhotoImage
  const canvas = (canvasEl as fabric.Canvas).getObjects
    ? (canvasEl as fabric.Canvas)
    : new fabric.Canvas(canvasEl as HTMLCanvasElement, {
      width: def.width, height: def.height,
      preserveObjectStacking: true, selection: false,
      stopContextMenu: true, targetFindTolerance: 14,
    })
  const artwork = await (opts.loadArtwork ?? loadBannerArtwork)(type, loadImage)
  const handle = buildProtoBanner(canvas, type, input, artwork, opts.doc)
  applyBannerLayerOrder(handle)
  canvas.requestRenderAll()
  return handle
}

/** Ekspor PNG banner/slide tepat 1080×1350. */
export const exportBannerPng = (h: ProtoBannerHandle, createCanvas?: CreateCanvas, scale = 1): string => {
  h.canvas.discardActiveObject()
  h.canvas.requestRenderAll()
  const zoom = h.canvas.getZoom() || 1
  const el = (h.canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(scale / zoom)
  const exact = exactExportCanvas(el, createCanvas ?? ((w, hh) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = hh
    return c as unknown as CanvasLike
  }), Math.round(h.def.width * scale), Math.round(h.def.height * scale))
  return (exact as unknown as { toDataURL: (type?: string) => string }).toDataURL('image/png')
}

/** Render PNG banner/slide tanpa menampilkan kanvas (preview Designer). */
export const renderBannerPng = async (
  type: BannerType, input: BannerInput, opts: CreateProtoBannerOpts & { exportScale?: number } = {},
): Promise<string> => {
  const el = document.createElement('canvas')
  const handle = await createProtoBanner(el, type, input, opts)
  try {
    return exportBannerPng(handle, undefined, opts.exportScale ?? 1)
  } finally {
    handle.dispose()
  }
}
