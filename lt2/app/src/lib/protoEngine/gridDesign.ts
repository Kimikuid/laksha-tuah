/**
 * Desain mesin prototipe Fase 3 Tahap B: Grid 20 Golden Ticket +
 * Grid 20 Voucher (1080×1350, 4×5 sel foto). Geometri, artwork, dan
 * teks dicerminkan dari master PSD lama (audit ag-psd 2026-12-11,
 * tools/fase3-grid20/INVENTARIS.md). Artwork raster diekstrak ke
 * public/templates/proto/grid-{golden,voucher}-*.png; grid_frames di
 * bawah foto, grid_badges (nomor 1–20 + hairline) di atas foto —
 * z-order master, memperbaiki badge yang tertutup foto di mesin lama.
 *
 * Perbedaan sadar dari master/mesin lama:
 * - sel kosong menampilkan kartu + badge saja, BUKAN foto contoh master.
 * - foto persegi siku-siku seperti master (tanpa rim/radius tambahan
 *   warisan drawPsdPhoto mesin lama).
 * - subjudul menyebut event nyata ("EVENT KE-{n}"), tidak membeku
 *   "EVENT KE-1" untuk semua event.
 */
import { fabric } from 'fabric'
import type { PhotoFit, TemplateType } from '../../types'
import type { ProtoObject } from './frameDesign'
import { fontStackForFamily } from './fonts'
import {
  awardTextLayout, type AwardArtworkDef, type AwardTextDef,
} from './awardDesign'

export type GridType = 'GRID_20_GOLDEN_TICKET' | 'GRID_20_VOUCHER'
export const GRID_TYPES: GridType[] = ['GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER']
export const isGridType = (type: TemplateType): type is GridType => (GRID_TYPES as string[]).includes(type)

export interface GridInput {
  /** Foto per sel (maks 20); string kosong = sel kosong. */
  photoDataUrls?: string[]
  photoIds?: (string | null)[]
  /** Judul grid — nilai predikat_juara baris ("20 GOLDEN TICKET" / "20 JUARA TAMBAHAN"). */
  title: string
  tema?: string
  /** Label event subjudul, mis. "Event Ke-3". */
  eventLabel?: string
  layerFonts?: Record<string, string>
  photoFits?: PhotoFit[]
}

export interface ProtoGridDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
  /** Foto pilihan per sel (id foto pendaftaran pemenang sel itu). */
  photoIds?: (string | null)[]
  /** Fit foto per sel. */
  photoFits?: PhotoFit[]
}

export interface GridCell { x: number; y: number; w: number; h: number }

export interface GridDef {
  type: GridType
  width: number
  height: number
  bg: string
  defaultTitle: string
  cells: GridCell[]
  artwork: AwardArtworkDef[]
  texts: AwardTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

const MAROON = '#7c1d3e'
const INK = '#221b42'
const CINZEL = 'Cinzel, serif'
const GARAMOND = '"EB Garamond", serif'
const MONTS = 'Montserrat, sans-serif'

const art = (prefix: string, key: string, left: number, top: number, width: number, height: number, unit: string): AwardArtworkDef =>
  ({ key, file: `${prefix}-${key}.png`, left, top, width, height, unit })

const cellsFor = (y0: number, stepY: number, h: number): GridCell[] =>
  Array.from({ length: 20 }, (_, i) => ({
    x: [70, 315, 560, 805][i % 4],
    y: y0 + Math.floor(i / 4) * stepY,
    w: 205, h,
  }))

export const gridCellRect = (type: GridType, index: number): GridCell =>
  GRID_DEFS[type].cells[Math.max(0, Math.min(19, index))]

/** Nama layer foto master per sel: foto, foto_2, …, foto_20. */
export const gridPhotoLayerName = (index: number): string =>
  index === 0 ? 'foto' : `foto_${index + 1}`

const subjudul = (jenis: string) => (i: GridInput): string => {
  const label = (i.eventLabel ?? '').trim()
  const n = /(\d+)\s*$/.exec(label)?.[1]
  return `PEMENANG ${jenis} — EVENT KE-${n ?? '1'}`
}

export const GRID_DEFS: Record<GridType, GridDef> = {
  GRID_20_GOLDEN_TICKET: {
    type: 'GRID_20_GOLDEN_TICKET', width: 1080, height: 1350, bg: '#fffdf8', defaultTitle: '20 GOLDEN TICKET',
    cells: cellsFor(280, 214, 178),
    artwork: [
      art('grid-golden', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('grid-golden', 'logo_lt', 508, 6, 63, 50, 'logo_lt'),
      art('grid-golden', 'leaves_tl', 0, 0, 340, 300, 'leaves'),
      art('grid-golden', 'leaves_tr', 740, 0, 340, 300, 'leaves'),
      art('grid-golden', 'deco_stars', 20, 60, 1040, 1290, 'deco_stars'),
      art('grid-golden', 'grid_frames', 60, 270, 960, 1054, 'grid_frames'),
      art('grid-golden', 'deco_judul', 340, 122, 400, 20, 'deco'),
      art('grid-golden', 'grid_badges', 60, 270, 960, 1054, 'grid_badges'),
    ],
    texts: [
      { key: 'judul_grid', unit: 'judul', value: (i: GridInput) => i.title || '20 GOLDEN TICKET', x: 540, top: 62, align: 'center', family: CINZEL, size: 64, color: MAROON, maxWidth: 880, minSize: 34 },
      { key: 'tema_event', unit: 'tema', value: (i: GridInput) => i.tema || 'Sadar Kamera', x: 540, top: 148, align: 'center', family: GARAMOND, size: 64, color: MAROON, maxWidth: 820, minSize: 34 },
      { key: 'subjudul_grid', unit: 'subjudul', value: subjudul('GOLDEN TICKET'), x: 540, top: 222, align: 'center', family: MONTS, weight: 700, size: 22, color: INK, maxWidth: 900, minSize: 14 },
    ] as unknown as AwardTextDef[],
    order: ['bg_base', 'logo_lt', 'leaves', 'deco_stars', 'grid_frames', 'deco', 'photo', 'grid_badges', 'judul', 'tema', 'subjudul'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', leaves: 'Daun emas', deco_stars: 'Bintang emas',
      grid_frames: 'Kartu sel', deco: 'Dekorasi judul', photo: 'Foto pemenang',
      grid_badges: 'Badge nomor', judul: 'Judul', tema: 'Tema', subjudul: 'Subjudul',
    },
  },
  GRID_20_VOUCHER: {
    type: 'GRID_20_VOUCHER', width: 1080, height: 1350, bg: '#fffdf8', defaultTitle: '20 JUARA TAMBAHAN',
    cells: cellsFor(310, 206, 170),
    artwork: [
      art('grid-voucher', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('grid-voucher', 'logo_lt', 508, 6, 63, 50, 'logo_lt'),
      art('grid-voucher', 'leaves_tl', 0, 0, 340, 300, 'leaves'),
      art('grid-voucher', 'leaves_tr', 740, 0, 340, 300, 'leaves'),
      art('grid-voucher', 'deco_stars', 20, 60, 1040, 1290, 'deco_stars'),
      art('grid-voucher', 'grid_frames', 60, 300, 960, 1014, 'grid_frames'),
      art('grid-voucher', 'pill_voucher', 420, 120, 240, 40, 'pill'),
      art('grid-voucher', 'deco_sub', 340, 276, 400, 16, 'deco'),
      art('grid-voucher', 'grid_badges', 60, 300, 960, 1014, 'grid_badges'),
    ],
    texts: [
      { key: 'judul_grid', unit: 'judul', value: (i: GridInput) => i.title || '20 JUARA TAMBAHAN', x: 540, top: 62, align: 'center', family: CINZEL, size: 64, color: MAROON, maxWidth: 880, minSize: 34 },
      { key: 'label_voucher', unit: 'judul', value: () => 'VOUCHER', x: 540, top: 129, align: 'center', family: CINZEL, size: 30, color: '#ffffff', maxWidth: 220, minSize: 18 },
      { key: 'tema_event', unit: 'tema', value: (i: GridInput) => i.tema || 'Sadar Kamera', x: 540, top: 188, align: 'center', family: GARAMOND, size: 64, color: MAROON, maxWidth: 820, minSize: 34 },
      { key: 'subjudul_grid', unit: 'subjudul', value: subjudul('VOUCHER'), x: 540, top: 256, align: 'center', family: MONTS, weight: 700, size: 22, color: INK, maxWidth: 900, minSize: 14 },
    ] as unknown as AwardTextDef[],
    order: ['bg_base', 'logo_lt', 'leaves', 'deco_stars', 'grid_frames', 'pill', 'deco', 'photo', 'grid_badges', 'judul', 'tema', 'subjudul'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', leaves: 'Daun emas', deco_stars: 'Bintang emas',
      grid_frames: 'Kartu sel', pill: 'Pill voucher', deco: 'Dekorasi subjudul', photo: 'Foto pemenang',
      grid_badges: 'Badge nomor', judul: 'Judul', tema: 'Tema', subjudul: 'Subjudul',
    },
  },
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const gridTextUnits = (type: GridType): string[] =>
  [...new Set(GRID_DEFS[type].texts.map((t) => t.key))]

const canvasMeasure = (family: string, weight: number) => (text: string, fontSize: number): number => {
  try {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    if (!ctx) return text.length * fontSize * 0.46
    ctx.font = `${weight} ${fontSize}px ${family}`
    return ctx.measureText(text).width
  } catch {
    return text.length * fontSize * 0.46
  }
}

const deco = <T extends fabric.Object>(obj: T): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  return obj
}

export interface ProtoGridHandle {
  canvas: fabric.Canvas
  def: GridDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  /** Foto per sel (null = sel kosong). */
  photos: (fabric.Image | null)[]
  photoIds: (string | null)[]
  texts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: GridInput
  dispose: () => void
}

const makeText = (def: AwardTextDef, input: GridInput): fabric.Text => {
  const override = input.layerFonts?.[def.key]
  const family = override ? fontStackForFamily(override) : def.family
  const value = (def.value as unknown as (i: GridInput) => string)(input)
  const layout = awardTextLayout(def, value, canvasMeasure(family, def.weight ?? 400))
  const t = new fabric.Text(layout.lines.join('\n'), {
    left: def.x, top: def.top,
    originX: def.align === 'center' ? 'center' : 'left',
    textAlign: def.align,
    fontFamily: family, fontSize: layout.fontSize, fontWeight: def.weight ?? 400,
    fill: def.color, lineHeight: def.lineHeight ?? 1.16,
    selectable: false, evented: false,
  })
  ;(t as ProtoObject).__kind = def.key
  return t
}

export const buildProtoGrid = (
  canvas: fabric.Canvas,
  type: GridType,
  input: GridInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoGridDoc,
): ProtoGridHandle => {
  const def = GRID_DEFS[type]
  canvas.backgroundColor = def.bg
  const bgRect = deco(new fabric.Rect({ left: 0, top: 0, width: def.width, height: def.height, fill: def.bg }))
  ;(bgRect as ProtoObject).__kind = 'bg'
  canvas.add(bgRect)
  if (artwork.bg_base) bgRect.visible = false
  const artworkObjs: Record<string, fabric.Image> = {}
  for (const a of def.artwork) {
    const img = artwork[a.key]
    if (!img) continue
    img.set({
      left: a.left, top: a.top,
      scaleX: a.width / (img.width || a.width),
      scaleY: a.height / (img.height || a.height),
      selectable: false, evented: false,
    })
    ;(img as ProtoObject).__kind = a.key
    artworkObjs[a.key] = img
    canvas.add(img)
  }
  const texts: Record<string, fabric.Text> = {}
  for (const t of def.texts) {
    texts[t.key] = makeText(t, input)
    canvas.add(texts[t.key])
  }
  const handle: ProtoGridHandle = {
    canvas, def, bgRect, artwork: artworkObjs,
    photos: Array.from({ length: 20 }, () => null),
    photoIds: Array.from({ length: 20 }, (_, i) => input.photoIds?.[i] ?? null),
    texts, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyGridLayerOrder(handle)
  return handle
}

export const gridUnitObjs = (h: ProtoGridHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  if (key === 'photo') return h.photos.filter((p): p is fabric.Image => !!p)
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const texts = h.def.texts.filter((t) => t.unit === key).map((t) => h.texts[t.key])
  return [...arts, ...texts]
}

export const applyGridLayerOrder = (h: ProtoGridHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of gridUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti nilai teks live di editor (judul/tema): bangun ulang objeknya. */
export const setGridText = (h: ProtoGridHandle, key: string, value: string): void => {
  const def = h.def.texts.find((t) => t.key === key)
  if (!def) return
  const nextInput = key === 'judul_grid' ? { ...h.input, title: value }
    : key === 'tema_event' ? { ...h.input, tema: value }
    : h.input
  h.input = nextInput
  const old = h.texts[key]
  const obj = makeText(def, nextInput)
  h.canvas.remove(old)
  h.texts[key] = obj
  h.canvas.add(obj)
  applyGridLayerOrder(h)
}

// ---- Foto per sel (persegi siku-siku seperti master) ----

export const GRID_MAX_ZOOM_PCT = 350

export const makeGridClip = (cell: GridCell): fabric.Object =>
  new fabric.Rect({
    left: cell.x, top: cell.y, width: cell.w, height: cell.h,
    absolutePositioned: true,
  })

export const styleGridPhoto = (h: ProtoGridHandle, index: number, img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: makeGridClip(h.def.cells[index]),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = gridPhotoLayerName(index)
  return img
}

const extents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}
export const gridCoverScale = (h: ProtoGridHandle, index: number, photo: fabric.Image): number => {
  const cell = h.def.cells[index]
  const e = extents(photo)
  return Math.max(cell.w / e.w, cell.h / e.h)
}
const gridMinScale = (h: ProtoGridHandle, index: number, photo: fabric.Image): number => {
  const cell = h.def.cells[index]
  const e = extents(photo)
  return Math.min(cell.w / e.w, cell.h / e.h)
}
export const gridMinZoomPct = (h: ProtoGridHandle, index: number): number => {
  const photo = h.photos[index]
  return photo ? Math.max(10, Math.floor((gridMinScale(h, index, photo) / gridCoverScale(h, index, photo)) * 100)) : 100
}
export const gridZoomPct = (h: ProtoGridHandle, index: number): number => {
  const photo = h.photos[index]
  return photo ? Math.round(((photo.scaleX ?? 1) / gridCoverScale(h, index, photo)) * 100) : 100
}

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

export const clampGridPhoto = (h: ProtoGridHandle, index: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const lo = gridMinScale(h, index, photo)
  const hi = (gridCoverScale(h, index, photo) * GRID_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const cell = h.def.cells[index]
  const dx = clampAxis(bb.left, bb.width, cell.x, cell.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, cell.y, cell.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const fitGridPhoto = (h: ProtoGridHandle, index: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const cell = h.def.cells[index]
  const scale = gridCoverScale(h, index, photo)
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(new fabric.Point(cell.x + cell.w / 2, cell.y + cell.h / 2), 'center', 'center')
  photo.setCoords()
}

export const setGridPhoto = (h: ProtoGridHandle, index: number, img: fabric.Image, id: string): void => {
  const old = h.photos[index]
  if (old) h.canvas.remove(old)
  h.photos[index] = img
  h.photoIds[index] = id
  styleGridPhoto(h, index, img)
  h.canvas.add(img)
  applyGridLayerOrder(h)
}

export const setGridZoomPct = (h: ProtoGridHandle, index: number, pct: number): void => {
  const photo = h.photos[index]
  if (!photo) return
  const clamped = Math.min(GRID_MAX_ZOOM_PCT, Math.max(gridMinZoomPct(h, index), pct))
  const center = photo.getCenterPoint()
  const newScale = (gridCoverScale(h, index, photo) * clamped) / 100
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  clampGridPhoto(h, index)
  h.canvas.requestRenderAll()
}
