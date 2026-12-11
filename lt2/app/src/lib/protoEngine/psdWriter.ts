/**
 * Writer PSD mesin prototipe (port buildPsd Space `prototipe-editor-fabric`).
 *
 * Teks ditulis sebagai layer teks hidup + blok Txt2 (disintesis dari objek
 * teks yang sama via txt2.ts), jadi Photopea/Photoshop/Procraft
 * mengenalinya sebagai teks yang bisa diedit. JANGAN pakai
 * `invalidateTextLayers` — flag itu membuang Txt2 yang baru dibuat.
 *
 * Foto ditulis UTUH (clipPath dilepas sementara saat render layer);
 * yang membatasi tampilan hanyalah mask + clipping ke Foto_clip tepat di
 * bawah Foto, jadi foto bisa digeser di editor eksternal tanpa kehilangan
 * piksel.
 */
import { fabric } from 'fabric'
import { writePsd, type Layer } from 'ag-psd'
import { FRAME_EXPORT_SCALE, FRAME_H, FRAME_PHOTO, FRAME_W, frameObjs, type ProtoFrameHandle, type ProtoObject } from './frameDesign'
import { layerLabel, layerName, reorderStack, unitObjs } from './layerModel'
import { isTextObj } from './layerModel'
import { synthesizeTxt2 } from './txt2'
import { psdFontFor } from './fonts'
import type { FontEntry } from '../fonts'
import { POSTER_W, POSTER_H, POSTER_PHOTO, POSTER_BG, posterUnitObjs, type ProtoPosterHandle } from './posterDesign'
import { awardUnitObjs, type ProtoAwardHandle } from './awardDesign'
import { gridPhotoLayerName, gridUnitObjs, type ProtoGridHandle } from './gridDesign'
import { bannerUnitObjs, type ProtoBannerHandle } from './bannerDesign'

/** Kanvas 2D minimal yang dipakai writer (HTMLCanvasElement / stub test). */
export interface CanvasLike {
  width: number
  height: number
  getContext: (kind: '2d') => {
    getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray | number[]; width: number; height: number }
    drawImage: (...args: unknown[]) => void
    fillRect: (x: number, y: number, w: number, h: number) => void
    fill: () => void
    beginPath: () => void
    moveTo: (x: number, y: number) => void
    arcTo: (x1: number, y1: number, x2: number, y2: number, r: number) => void
    arc: (x: number, y: number, r: number, start: number, end: number, ccw?: boolean) => void
    lineTo: (x: number, y: number) => void
    closePath: () => void
  } | null
  toDataURL?: (type?: string) => string
}

export type CreateCanvas = (width: number, height: number) => CanvasLike

export const defaultCreateCanvas: CreateCanvas = (width, height) => {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c as unknown as CanvasLike
}

export interface BuildProtoPsdOpts {
  createCanvas?: CreateCanvas
  /** Entri font registry untuk pemetaan PostScript (default bawaan). */
  fontEntries?: FontEntry[]
}

export const parseColor = (hex: unknown): { r: number; g: number; b: number } => {
  if (typeof hex !== 'string') return { r: 0, g: 0, b: 0 }
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return { r: 0, g: 0, b: 0 }
  let h = m[1]
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  }
}

/**
 * Objek teks ag-psd untuk satu objek teks Fabric (port textDataFor).
 * `trimBox` = kotak tinta hasil trimLayer (dalam piksel PSD 2x).
 */
export const textDataFor = (
  o: fabric.Object, trimBox: { left: number; top: number; width: number; height: number } | null,
  index: number, fontEntries?: FontEntry[],
): Record<string, unknown> => {
  const t = o as fabric.Textbox
  const angle = ((o.angle || 0) * Math.PI) / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const center = o.getCenterPoint()
  const scaleY = o.scaleY || 1
  const fontSize = (t.fontSize ?? 12) * scaleY
  const lines = (t.textLines && t.textLines.length) || 1
  // Titik jangkar = baseline baris pertama. Perataan ikut textAlign:
  // teks tengah berjangkar di tengah kotak; teks kiri di tepi kiri kotak
  // (dan kanan di tepi kanan) — kalau tidak, editor PSD menggeser teks
  // sejauh setengah lebar kotak saat membukanya.
  const dy = lines > 1
    ? (-((t.height ?? 0) * scaleY) / 2 + fontSize * 0.85)
    : fontSize * 0.36
  const bw = (t.width || 0) * (o.scaleX || 1)
  // Perataan: Textbox memakai textAlign-nya; fabric.Text (judul/pita)
  // tidak punya kotak wrap — perataannya ikut originX (default textAlign
  // 'left' di fabric TIDAK mencerminkan layout-nya yang terpusat).
  const justification = (o as { type?: string }).type === 'textbox'
    ? (t.textAlign === 'left' ? 'left' : t.textAlign === 'right' ? 'right' : 'center')
    : (o.originX === 'center' ? 'center' : o.originX === 'right' ? 'right' : 'left')
  const jx = justification === 'left' ? -bw / 2 : justification === 'right' ? bw / 2 : 0
  const anchorX = center.x - sin * dy + cos * jx
  const anchorY = center.y + cos * dy + sin * jx
  const font = psdFontFor(t as unknown as { fontFamily?: string; fontWeight?: number | string; fontStyle?: string }, fontEntries)
  // Kotak teks (wrap box) dalam koordinat desain (× skala ekspor ke PSD).
  // JANGAN pakai getBoundingRect(): hasilnya ikut zoom tampilan kanvas.
  const bh = (t.height || 0) * scaleY
  const box = {
    left: (center.x - bw / 2) * FRAME_EXPORT_SCALE, top: (center.y - bh / 2) * FRAME_EXPORT_SCALE,
    right: (center.x + bw / 2) * FRAME_EXPORT_SCALE, bottom: (center.y + bh / 2) * FRAME_EXPORT_SCALE,
  }
  // bounds = kotak tinta relatif terhadap anchor baseline (pola master
  // Laksha: top negatif di atas baseline, left/right relatif anchor).
  const b = trimBox
    ? {
      top: { value: trimBox.top - anchorY * FRAME_EXPORT_SCALE, units: 'Points' },
      left: { value: trimBox.left - anchorX * FRAME_EXPORT_SCALE, units: 'Points' },
      right: { value: (trimBox.left + trimBox.width) - anchorX * FRAME_EXPORT_SCALE, units: 'Points' },
      bottom: { value: (trimBox.top + trimBox.height) - anchorY * FRAME_EXPORT_SCALE, units: 'Points' },
    }
    : {
      top: { value: box.top - anchorY * FRAME_EXPORT_SCALE, units: 'Points' },
      left: { value: box.left - anchorX * FRAME_EXPORT_SCALE, units: 'Points' },
      right: { value: box.right - anchorX * FRAME_EXPORT_SCALE, units: 'Points' },
      bottom: { value: box.bottom - anchorY * FRAME_EXPORT_SCALE, units: 'Points' },
    }
  return {
    text: t.text || '',
    transform: [cos, sin, -sin, cos, anchorX * FRAME_EXPORT_SCALE, anchorY * FRAME_EXPORT_SCALE],
    antiAlias: 'sharp',
    orientation: 'horizontal',
    shapeType: 'box',
    boxBounds: [box.left, box.top, box.right, box.bottom],
    bounds: b,
    index: index || 0,
    verticalAlignment: 0,
    paragraphStyle: { justification },
    style: {
      font: { name: font.name, type: 1 },
      fontSize: fontSize * FRAME_EXPORT_SCALE,
      fauxBold: false,
      fauxItalic: font.fauxItalic,
      autoLeading: false,
      leading: fontSize * FRAME_EXPORT_SCALE * (t.lineHeight || 1.16),
      horizontalScale: (o.scaleX || 1) / scaleY,
      verticalScale: 1,
      tracking: t.charSpacing || 0,
      fillColor: parseColor(t.fill),
      fillFlag: true,
      strokeFlag: !!t.stroke,
      strokeColor: parseColor((t.stroke as string) || '#c39a3b'),
      outlineWidth: t.stroke ? ((t.strokeWidth || 1) * FRAME_EXPORT_SCALE) : 1,
    },
  }
}

/**
 * Normalkan kanvas export ke tepat 1254×1254. Ukuran kanvas tampil
 * dibulatkan ke piksel layar, jadi toCanvasElement(1/zoom) bisa 1254×1256
 * dan writePsd menolaknya ("Document canvas must have the same size").
 */
export const exactExportCanvas = (
  el: CanvasLike, createCanvas: CreateCanvas,
  width: number = FRAME_W * FRAME_EXPORT_SCALE, height: number = FRAME_H * FRAME_EXPORT_SCALE,
): CanvasLike => {
  if (el.width === width && el.height === height) return el
  const c = createCanvas(width, height)
  c.getContext('2d')?.drawImage(el, 0, 0, c.width, c.height)
  return c
}

/**
 * Render hanya objek-objek tertentu ke kanvas skala ekspor (port renderLayerCanvas).
 * `outScale` dipakai thumbnail (skala relatif terhadap skala ekspor).
 */
export const renderLayerCanvas = (
  h: { canvas: fabric.Canvas }, objs: fabric.Object[], outScale?: number, createCanvas?: CreateCanvas,
  dims?: { width: number; height: number },
): CanvasLike => {
  const canvas = h.canvas
  const all = canvas.getObjects()
  const prevVisible = all.map((o) => o.visible)
  const prevBg = canvas.backgroundColor
  canvas.backgroundColor = null as unknown as string
  all.forEach((o, i) => {
    o.visible = prevVisible[i] !== false && objs.includes(o)
  })
  canvas.renderAll()
  const el = (outScale
    ? (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement((FRAME_EXPORT_SCALE / (canvas.getZoom() || 1)) * outScale)
    : exactExportCanvas(
      (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement((dims ? 1 : FRAME_EXPORT_SCALE) / (canvas.getZoom() || 1)),
      createCanvas ?? defaultCreateCanvas,
      dims?.width, dims?.height,
    )) as CanvasLike
  all.forEach((o, i) => { o.visible = prevVisible[i] })
  canvas.backgroundColor = prevBg
  canvas.renderAll()
  return el
}

/** Pangkas kanvas ke kotak piksel tak-transparan (port trimLayer). */
export const trimLayer = (
  el: CanvasLike, createCanvas: CreateCanvas,
): { canvas: CanvasLike; left: number; top: number } | null => {
  const w = el.width, h = el.height
  const ctx = el.getContext('2d')
  if (!ctx) return null
  const data = ctx.getImageData(0, 0, w, h).data
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    const row = y * w * 4
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 0) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        maxY = y
      }
    }
  }
  if (maxX < 0) return null
  if (minX === 0 && minY === 0 && maxX === w - 1 && maxY === h - 1) {
    return { canvas: el, left: 0, top: 0 }
  }
  const c = createCanvas(maxX - minX + 1, maxY - minY + 1)
  c.getContext('2d')?.drawImage(el, minX, minY, c.width, c.height, 0, 0, c.width, c.height)
  return { canvas: c, left: minX, top: minY }
}

const roundRectPath = (ctx: NonNullable<ReturnType<CanvasLike['getContext']>>, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/**
 * Mask siluet kotak foto membulat (port makeFrameMask). Mask dibaca ag-psd
 * dari kanal merah: hitam = sembunyi, putih = tampil.
 */
export const makeFrameMask = (createCanvas: CreateCanvas): Layer['mask'] => {
  const maskCanvas = createCanvas(FRAME_PHOTO.w * FRAME_EXPORT_SCALE, FRAME_PHOTO.h * FRAME_EXPORT_SCALE)
  const mctx = maskCanvas.getContext('2d')
  if (mctx) {
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#000000'
    mctx.fillRect(0, 0, FRAME_PHOTO.w * FRAME_EXPORT_SCALE, FRAME_PHOTO.h * FRAME_EXPORT_SCALE)
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#ffffff'
    roundRectPath(mctx, 0, 0, FRAME_PHOTO.w * FRAME_EXPORT_SCALE, FRAME_PHOTO.h * FRAME_EXPORT_SCALE, FRAME_PHOTO.r * FRAME_EXPORT_SCALE)
    mctx.fill()
  }
  return {
    canvas: maskCanvas as unknown as HTMLCanvasElement,
    top: FRAME_PHOTO.y * FRAME_EXPORT_SCALE, left: FRAME_PHOTO.x * FRAME_EXPORT_SCALE,
    bottom: (FRAME_PHOTO.y + FRAME_PHOTO.h) * FRAME_EXPORT_SCALE, right: (FRAME_PHOTO.x + FRAME_PHOTO.w) * FRAME_EXPORT_SCALE,
    defaultColor: 0,
  }
}

/**
 * Bangun PSD editable dari satu dokumen frame (port buildPsd prototipe).
 * Urutan children = layerOrder (bawah → atas); teks mendapat Txt2 setelah
 * semua mutasi selesai; writePsd TANPA invalidateTextLayers.
 */
export const buildProtoPsd = (h: ProtoFrameHandle, opts: BuildProtoPsdOpts = {}): ArrayBuffer => {
  const createCanvas = opts.createCanvas ?? defaultCreateCanvas
  const canvas = h.canvas
  const active = canvas.getActiveObject()
  canvas.discardActiveObject()
  canvas.renderAll()
  const composite = exactExportCanvas(
    (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(FRAME_EXPORT_SCALE / (canvas.getZoom() || 1)),
    createCanvas,
  )
  const layers: Layer[] = []
  const bgCanvas = createCanvas(FRAME_W * FRAME_EXPORT_SCALE, FRAME_H * FRAME_EXPORT_SCALE)
  const bgCtx = bgCanvas.getContext('2d')
  if (bgCtx) {
    ;(bgCtx as unknown as { fillStyle: string }).fillStyle = ((h.bgRect.fill as string) || '')
    bgCtx.fillRect(0, 0, bgCanvas.width, bgCanvas.height)
  }
  const pushBgLayer = () => {
    layers.push({
      name: layerName(h, 'bg', 'Latar'), left: 0, top: 0,
      canvas: bgCanvas as unknown as HTMLCanvasElement,
      hidden: h.bgRect.visible === false,
    } as Layer)
  }
  const pushLayer = (name: string, objs: fabric.Object[], textObj: fabric.Object | null) => {
    const isPhoto = objs.length === 1 && objs[0] === h.photo
    const single = objs.length === 1 ? objs[0] : null
    const releaseClip = !!single && (isPhoto || !!(single as ProtoObject).__maskFrame || !!(single as ProtoObject).__clipBelow)
    let savedClip: fabric.Object['clipPath'] = undefined
    // Layer menu-hidden tetap ditulis ke PSD (dengan isi) tapi bertanda hidden.
    const menuHidden = objs.filter((o) => (o as ProtoObject).__hiddenByMenu)
    const savedVis = menuHidden.map((o) => o.visible)
    menuHidden.forEach((o) => { o.visible = true })
    let el: CanvasLike
    try {
      if (releaseClip && single) {
        savedClip = single.clipPath
        single.clipPath = undefined
      }
      el = renderLayerCanvas(h, objs, undefined, createCanvas)
    } finally {
      if (releaseClip && single) single.clipPath = savedClip
      menuHidden.forEach((o, i) => { o.visible = savedVis[i] })
    }
    const t = trimLayer(el, createCanvas)
    if (!t) return
    const layer = { name, left: t.left, top: t.top, canvas: t.canvas } as Layer
    if (menuHidden.length) layer.hidden = true
    if (single && (single as ProtoObject).__maskFrame && !isPhoto) layer.mask = makeFrameMask(createCanvas)
    if (single && (single as ProtoObject).__clipBelow) layer.clipping = true
    if (textObj) {
      layer.text = textDataFor(
        textObj,
        { left: t.left, top: t.top, width: t.canvas.width, height: t.canvas.height },
        0, opts.fontEntries,
      ) as unknown as Layer['text']
    }
    layers.push(layer)
  }
  let fotoLayerIdx = -1
  if (!h.layerOrder.includes('bg')) pushBgLayer()
  for (const key of h.layerOrder) {
    if (key === 'bg') { pushBgLayer(); continue }
    if (key === 'frame') {
      if (h.frameImg) pushLayer(layerName(h, 'frame', 'Frame & dekorasi'), [h.frameImg], null)
      else if (h.vectorDecor) pushLayer(layerName(h, 'frame', 'Frame & dekorasi'), frameObjs(h), null)
      continue
    }
    for (const o of unitObjs(h, key)) {
      if (o === h.photo) fotoLayerIdx = layers.length
      let nm: string
      let tx: fabric.Object | null = null
      if (key === 'title') { nm = layerName(h, 'title', 'Judul'); tx = h.title }
      else if (key === 'titleSub') { nm = layerName(h, 'titleSub', 'Subjudul'); tx = h.titleSub }
      else if (key === 'band') { nm = layerName(h, 'band', 'Pita bawah') }
      else if (key === 'bandText') { nm = layerName(h, 'bandText', 'Teks pita'); tx = h.bandText }
      else { nm = layerLabel(h, o); tx = isTextObj(o) ? o : null }
      pushLayer(nm, [o], tx)
    }
  }
  // --- Mask & clip foto (pola psdEngine.ts generatePsd) ---
  // Foto_clip = rounded rect warna latar: HARUS visible agar grup clip tampil.
  if (h.photo) {
    const fotoIdx = fotoLayerIdx
    if (fotoIdx >= 0) {
      const baseCanvas = createCanvas(FRAME_PHOTO.w * FRAME_EXPORT_SCALE, FRAME_PHOTO.h * FRAME_EXPORT_SCALE)
      const bctx = baseCanvas.getContext('2d')
      if (bctx) {
        ;(bctx as unknown as { fillStyle: string }).fillStyle = ((h.bgRect.fill as string) || '')
        roundRectPath(bctx, 0, 0, FRAME_PHOTO.w * FRAME_EXPORT_SCALE, FRAME_PHOTO.h * FRAME_EXPORT_SCALE, FRAME_PHOTO.r * FRAME_EXPORT_SCALE)
        bctx.fill()
      }
      layers.splice(fotoIdx, 0, {
        name: layerName(h, 'photoclip', 'Foto_clip'),
        left: FRAME_PHOTO.x * FRAME_EXPORT_SCALE, top: FRAME_PHOTO.y * FRAME_EXPORT_SCALE,
        canvas: baseCanvas as unknown as HTMLCanvasElement,
        hidden: h.photo.visible === false,
      } as Layer)
      const fotoLayer = layers[fotoIdx + 1]
      fotoLayer.mask = makeFrameMask(createCanvas)
      fotoLayer.clipping = true
    }
  }
  if (active) canvas.setActiveObject(active)
  canvas.requestRenderAll()
  // JANGAN di-reverse: children ag-psd urut BAWAH -> ATAS.
  const children = layers
  children.forEach((l, i) => { if (l.text) l.text.index = i })
  // Sintesis Txt2 SETELAH semua mutasi teks selesai.
  children.forEach((l) => {
    if (l.text) l.engineData = synthesizeTxt2(l.text)
  })
  return writePsd({
    width: FRAME_W * FRAME_EXPORT_SCALE, height: FRAME_H * FRAME_EXPORT_SCALE,
    canvas: composite as unknown as HTMLCanvasElement, children,
  }, {}) as ArrayBuffer
}


/** Path arch di ctx (kotak foto poster): sisi lurus + setengah lingkaran atas. */
const archPath = (ctx: NonNullable<ReturnType<CanvasLike['getContext']>>, x: number, y: number, w: number, h: number): void => {
  const r = w / 2
  const cy = y + r
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, cy)
  ctx.arc(x + r, cy, r, Math.PI, 0)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
}

/**
 * Mask siluet arch foto poster (generalisasi makeFrameMask ke bentuk arch,
 * Fase 2 §C1). Mask dibaca ag-psd dari kanal merah.
 */
export const makePosterMask = (createCanvas: CreateCanvas): Layer['mask'] => {
  const maskCanvas = createCanvas(POSTER_PHOTO.w, POSTER_PHOTO.h)
  const mctx = maskCanvas.getContext('2d')
  if (mctx) {
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#000000'
    mctx.fillRect(0, 0, POSTER_PHOTO.w, POSTER_PHOTO.h)
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#ffffff'
    archPath(mctx, 0, 0, POSTER_PHOTO.w, POSTER_PHOTO.h)
    mctx.fill()
  }
  return {
    canvas: maskCanvas as unknown as HTMLCanvasElement,
    top: POSTER_PHOTO.y, left: POSTER_PHOTO.x,
    bottom: POSTER_PHOTO.y + POSTER_PHOTO.h, right: POSTER_PHOTO.x + POSTER_PHOTO.w,
    defaultColor: 0,
  }
}

/**
 * Bangun PSD Poster Pemenang mesin prototipe (Fase 2): urutan children =
 * layerOrder poster (cermin master), nama layer = nama master
 * (bg_base, leaves, foto, foto_clip_arch, arc_predikat_juara, nama_anak +
 * data hidden), teks hidup + Txt2, foto utuh + mask arch + clipping ke
 * foto_clip_arch tepat di bawahnya. JANGAN klaim editable di
 * Photopea/Procraft dari read-back — hanya terbukti di HP user.
 */
export const buildPosterPsd = (h: ProtoPosterHandle, opts: BuildProtoPsdOpts = {}): ArrayBuffer => {
  const createCanvas = opts.createCanvas ?? defaultCreateCanvas
  const canvas = h.canvas
  const active = canvas.getActiveObject()
  canvas.discardActiveObject()
  canvas.renderAll()
  const composite = exactExportCanvas(
    (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(1 / (canvas.getZoom() || 1)),
    createCanvas, POSTER_W, POSTER_H,
  )
  const layers: Layer[] = []
  const pushLayer = (name: string, objs: fabric.Object[], textObj: fabric.Object | null, hidden = false) => {
    const single = objs.length === 1 ? objs[0] : null
    const isPhoto = !!single && single === h.photo
    // Layer hidden (data + unit disembunyikan editor) tetap ditulis ber-isi.
    const menuHidden = objs.filter((o) => (o as ProtoObject).__hiddenByMenu || o.visible === false)
    const savedVis = menuHidden.map((o) => o.visible)
    menuHidden.forEach((o) => { o.visible = true })
    let savedClip: fabric.Object['clipPath'] = undefined
    let el: CanvasLike
    try {
      if (isPhoto && single) {
        savedClip = single.clipPath
        single.clipPath = undefined
      }
      el = renderLayerCanvas(h, objs, undefined, createCanvas, { width: POSTER_W, height: POSTER_H })
    } finally {
      if (isPhoto && single) single.clipPath = savedClip
      menuHidden.forEach((o, i) => { o.visible = savedVis[i] })
    }
    const t = trimLayer(el, createCanvas)
    if (!t) return
    const layer = { name, left: t.left, top: t.top, canvas: t.canvas } as Layer
    if (hidden) layer.hidden = true
    if (textObj) {
      layer.text = textDataFor(
        textObj,
        { left: t.left, top: t.top, width: t.canvas.width, height: t.canvas.height },
        0, opts.fontEntries,
      ) as unknown as Layer['text']
    }
    layers.push(layer)
  }
  const bgCanvas = createCanvas(POSTER_W, POSTER_H)
  const bgCtx = bgCanvas.getContext('2d')
  if (bgCtx) {
    ;(bgCtx as unknown as { fillStyle: string }).fillStyle = POSTER_BG
    bgCtx.fillRect(0, 0, POSTER_W, POSTER_H)
  }
  let fotoIdx = -1
  for (const key of h.layerOrder) {
    const unitHidden = h.hiddenUnits.has(key)
    if (key === 'bg_base' && !h.artwork.bg_base) {
      layers.push({ name: 'bg_base', left: 0, top: 0, canvas: bgCanvas as unknown as HTMLCanvasElement, hidden: unitHidden } as Layer)
      continue
    }
    if (key === 'photo') {
      if (h.photo) { fotoIdx = layers.length; pushLayer('foto', [h.photo], null, unitHidden) }
      continue
    }
    if (key === 'arc') {
      h.arcTexts.forEach((t, i) => pushLayer(`arc_predikat_juara_${String(i + 1).padStart(2, '0')}`, [t], t, unitHidden))
      continue
    }
    if (key === 'judul') {
      pushLayer('judul_laksha', [h.judulLaksha], h.judulLaksha, unitHidden)
      pushLayer('judul_tuah', [h.judulTuah], h.judulTuah, unitHidden)
      pushLayer('subjudul', [h.subjudul], h.subjudul, unitHidden)
      continue
    }
    if (key === 'nama') { pushLayer('nama_anak', [h.nameText], h.nameText, unitHidden); continue }
    if (key === 'data') {
      for (const [name, obj] of Object.entries(h.hiddenTexts)) pushLayer(name, [obj], obj, true)
      continue
    }
    // Artwork raster: satu layer per berkas, nama = nama master.
    for (const o of posterUnitObjs(h, key)) {
      pushLayer((o as ProtoObject).__kind ?? key, [o], null, unitHidden)
    }
  }
  if (h.photo && fotoIdx >= 0) {
    const baseCanvas = createCanvas(POSTER_PHOTO.w, POSTER_PHOTO.h)
    const bctx = baseCanvas.getContext('2d')
    if (bctx) {
      ;(bctx as unknown as { fillStyle: string }).fillStyle = POSTER_BG
      archPath(bctx, 0, 0, POSTER_PHOTO.w, POSTER_PHOTO.h)
      bctx.fill()
    }
    layers.splice(fotoIdx, 0, {
      name: 'foto_clip_arch', left: POSTER_PHOTO.x, top: POSTER_PHOTO.y,
      canvas: baseCanvas as unknown as HTMLCanvasElement,
      hidden: h.hiddenUnits.has('photo'),
    } as Layer)
    const fotoLayer = layers[fotoIdx + 1]
    fotoLayer.mask = makePosterMask(createCanvas)
    fotoLayer.clipping = true
  }
  if (active) canvas.setActiveObject(active)
  canvas.requestRenderAll()
  const children = layers
  children.forEach((l, i) => { if (l.text) l.text.index = i })
  children.forEach((l) => { if (l.text) l.engineData = synthesizeTxt2(l.text) })
  return writePsd({
    width: POSTER_W, height: POSTER_H,
    canvas: composite as unknown as HTMLCanvasElement, children,
  }, {}) as ArrayBuffer
}


/** Path bentuk foto award (lingkaran stiker / rounded-rect sertifikat). */
const awardPhotoPath = (
  ctx: NonNullable<ReturnType<CanvasLike['getContext']>>,
  shape: 'circle' | 'roundedRect', x: number, y: number, w: number, h: number, radius = 0,
): void => {
  ctx.beginPath()
  if (shape === 'circle') {
    ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2)
  } else {
    const r = Math.min(radius, w / 2, h / 2)
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r)
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r)
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r)
  }
  ctx.closePath()
}

export const makeAwardMask = (h: ProtoAwardHandle, createCanvas: CreateCanvas): Layer['mask'] => {
  const p = h.def.photo
  const maskCanvas = createCanvas(p.w, p.h)
  const mctx = maskCanvas.getContext('2d')
  if (mctx) {
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#000000'
    mctx.fillRect(0, 0, p.w, p.h)
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#ffffff'
    awardPhotoPath(mctx, p.shape, 0, 0, p.w, p.h, p.radius ?? 0)
    mctx.fill()
  }
  return {
    canvas: maskCanvas as unknown as HTMLCanvasElement,
    top: p.y, left: p.x, bottom: p.y + p.h, right: p.x + p.w,
    defaultColor: 0,
  }
}

/**
 * Bangun PSD award mesin prototipe (Fase 3 Tahap A): children mengikuti
 * layerOrder (cermin master), nama layer = nama master, teks hidup +
 * Txt2, foto utuh + mask bentuk foto + clipping ke foto_clip tepat di
 * bawahnya. JANGAN klaim editable di Photopea/Procraft dari read-back.
 */
export const buildAwardPsd = (h: ProtoAwardHandle, opts: BuildProtoPsdOpts = {}): ArrayBuffer => {
  const createCanvas = opts.createCanvas ?? defaultCreateCanvas
  const { width: W, height: H } = h.def
  const canvas = h.canvas
  const active = canvas.getActiveObject()
  canvas.discardActiveObject()
  canvas.renderAll()
  const composite = exactExportCanvas(
    (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(1 / (canvas.getZoom() || 1)),
    createCanvas, W, H,
  )
  const layers: Layer[] = []
  const pushLayer = (name: string, objs: fabric.Object[], textObj: fabric.Object | null, hidden = false) => {
    const single = objs.length === 1 ? objs[0] : null
    const isPhoto = !!single && single === h.photo
    const menuHidden = objs.filter((o) => (o as ProtoObject).__hiddenByMenu || o.visible === false)
    const savedVis = menuHidden.map((o) => o.visible)
    menuHidden.forEach((o) => { o.visible = true })
    let savedClip: fabric.Object['clipPath'] = undefined
    let el: CanvasLike
    try {
      if (isPhoto && single) {
        savedClip = single.clipPath
        single.clipPath = undefined
      }
      el = renderLayerCanvas(h, objs, undefined, createCanvas, { width: W, height: H })
    } finally {
      if (isPhoto && single) single.clipPath = savedClip
      menuHidden.forEach((o, i) => { o.visible = savedVis[i] })
    }
    const t = trimLayer(el, createCanvas)
    if (!t) return
    const layer = { name, left: t.left, top: t.top, canvas: t.canvas } as Layer
    if (hidden) layer.hidden = true
    if (textObj) {
      layer.text = textDataFor(
        textObj,
        { left: t.left, top: t.top, width: t.canvas.width, height: t.canvas.height },
        0, opts.fontEntries,
      ) as unknown as Layer['text']
    }
    layers.push(layer)
  }
  const bgCanvas = createCanvas(W, H)
  const bgCtx = bgCanvas.getContext('2d')
  if (bgCtx) {
    ;(bgCtx as unknown as { fillStyle: string }).fillStyle = h.def.bg
    bgCtx.fillRect(0, 0, W, H)
  }
  let fotoIdx = -1
  for (const key of h.layerOrder) {
    const unitHidden = h.hiddenUnits.has(key)
    if (key === 'bg_base' && !h.artwork.bg_base) {
      layers.push({ name: 'bg_base', left: 0, top: 0, canvas: bgCanvas as unknown as HTMLCanvasElement, hidden: unitHidden } as Layer)
      continue
    }
    if (key === 'photo') {
      if (h.photo) { fotoIdx = layers.length; pushLayer('foto', [h.photo], null, unitHidden) }
      continue
    }
    for (const o of awardUnitObjs(h, key)) {
      const name = (o as ProtoObject).__kind ?? key
      const isText = h.def.texts.some((t) => t.key === name)
      // Teks kosong (mis. tanggal/usia belum ada) tidak ditulis sebagai
      // layer kosong — trimLayer memang membuangnya.
      pushLayer(name, [o], isText ? o : null, unitHidden)
    }
  }
  if (h.photo && fotoIdx >= 0) {
    const p = h.def.photo
    const baseCanvas = createCanvas(p.w, p.h)
    const bctx = baseCanvas.getContext('2d')
    if (bctx) {
      ;(bctx as unknown as { fillStyle: string }).fillStyle = h.def.bg
      awardPhotoPath(bctx, p.shape, 0, 0, p.w, p.h, p.radius ?? 0)
      bctx.fill()
    }
    layers.splice(fotoIdx, 0, {
      name: 'foto_clip', left: p.x, top: p.y,
      canvas: baseCanvas as unknown as HTMLCanvasElement,
      hidden: h.hiddenUnits.has('photo'),
    } as Layer)
    const fotoLayer = layers[fotoIdx + 1]
    fotoLayer.mask = makeAwardMask(h, createCanvas)
    fotoLayer.clipping = true
  }
  if (active) canvas.setActiveObject(active)
  canvas.requestRenderAll()
  const children = layers
  children.forEach((l, i) => { if (l.text) l.text.index = i })
  children.forEach((l) => { if (l.text) l.engineData = synthesizeTxt2(l.text) })
  return writePsd({
    width: W, height: H,
    canvas: composite as unknown as HTMLCanvasElement, children,
  }, {}) as ArrayBuffer
}

/** Mask persegi sel grid (foto siku-siku seperti master). */
export const makeGridMask = (h: ProtoGridHandle, index: number, createCanvas: CreateCanvas): Layer['mask'] => {
  const cell = h.def.cells[index]
  const maskCanvas = createCanvas(cell.w, cell.h)
  const mctx = maskCanvas.getContext('2d')
  if (mctx) {
    ;(mctx as unknown as { fillStyle: string }).fillStyle = '#ffffff'
    mctx.fillRect(0, 0, cell.w, cell.h)
  }
  return {
    canvas: maskCanvas as unknown as HTMLCanvasElement,
    top: cell.y, left: cell.x, bottom: cell.y + cell.h, right: cell.x + cell.w,
    defaultColor: 0,
  }
}

/**
 * Bangun PSD Grid 20 mesin prototipe (Fase 3 Tahap B): children mengikuti
 * layerOrder (cermin master), teks hidup + Txt2, tiap foto sel utuh
 * bernama master (foto, foto_2..foto_20) + mask persegi sel + clipping
 * ke foto_N_clip tepat di bawahnya. Sel kosong tanpa layer foto.
 * JANGAN klaim editable di Photopea/Procraft dari read-back.
 */
export const buildGridPsd = (h: ProtoGridHandle, opts: BuildProtoPsdOpts = {}): ArrayBuffer => {
  const createCanvas = opts.createCanvas ?? defaultCreateCanvas
  const { width: W, height: H } = h.def
  const canvas = h.canvas
  const active = canvas.getActiveObject()
  canvas.discardActiveObject()
  canvas.renderAll()
  const composite = exactExportCanvas(
    (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(1 / (canvas.getZoom() || 1)),
    createCanvas, W, H,
  )
  const layers: Layer[] = []
  const pushLayer = (name: string, objs: fabric.Object[], textObj: fabric.Object | null, hidden = false): number => {
    const single = objs.length === 1 ? objs[0] : null
    const isPhoto = !!single && h.photos.includes(single as fabric.Image)
    const menuHidden = objs.filter((o) => (o as ProtoObject).__hiddenByMenu || o.visible === false)
    const savedVis = menuHidden.map((o) => o.visible)
    menuHidden.forEach((o) => { o.visible = true })
    let savedClip: fabric.Object['clipPath'] = undefined
    let el: CanvasLike
    try {
      if (isPhoto && single) {
        savedClip = single.clipPath
        single.clipPath = undefined
      }
      el = renderLayerCanvas(h, objs, undefined, createCanvas, { width: W, height: H })
    } finally {
      if (isPhoto && single) single.clipPath = savedClip
      menuHidden.forEach((o, i) => { o.visible = savedVis[i] })
    }
    const t = trimLayer(el, createCanvas)
    if (!t) return -1
    const layer = { name, left: t.left, top: t.top, canvas: t.canvas } as Layer
    if (hidden) layer.hidden = true
    if (textObj) {
      layer.text = textDataFor(
        textObj,
        { left: t.left, top: t.top, width: t.canvas.width, height: t.canvas.height },
        0, opts.fontEntries,
      ) as unknown as Layer['text']
    }
    layers.push(layer)
    return layers.length - 1
  }
  const bgCanvas = createCanvas(W, H)
  const bgCtx = bgCanvas.getContext('2d')
  if (bgCtx) {
    ;(bgCtx as unknown as { fillStyle: string }).fillStyle = h.def.bg
    bgCtx.fillRect(0, 0, W, H)
  }
  for (const key of h.layerOrder) {
    const unitHidden = h.hiddenUnits.has(key)
    if (key === 'bg_base' && !h.artwork.bg_base) {
      layers.push({ name: 'bg_base', left: 0, top: 0, canvas: bgCanvas as unknown as HTMLCanvasElement, hidden: unitHidden } as Layer)
      continue
    }
    if (key === 'photo') {
      h.photos.forEach((photo, index) => {
        if (!photo) return
        const cell = h.def.cells[index]
        const baseCanvas = createCanvas(cell.w, cell.h)
        const bctx = baseCanvas.getContext('2d')
        if (bctx) {
          ;(bctx as unknown as { fillStyle: string }).fillStyle = h.def.bg
          bctx.fillRect(0, 0, cell.w, cell.h)
        }
        layers.push({
          name: `${gridPhotoLayerName(index)}_clip`, left: cell.x, top: cell.y,
          canvas: baseCanvas as unknown as HTMLCanvasElement, hidden: unitHidden,
        } as Layer)
        const fotoIdx = pushLayer(gridPhotoLayerName(index), [photo], null, unitHidden)
        if (fotoIdx >= 0) {
          layers[fotoIdx].mask = makeGridMask(h, index, createCanvas)
          layers[fotoIdx].clipping = true
        }
      })
      continue
    }
    for (const o of gridUnitObjs(h, key)) {
      const name = (o as ProtoObject).__kind ?? key
      const isText = h.def.texts.some((t) => t.key === name)
      pushLayer(name, [o], isText ? o : null, unitHidden)
    }
  }
  if (active) canvas.setActiveObject(active)
  canvas.requestRenderAll()
  const children = layers
  children.forEach((l, i) => { if (l.text) l.text.index = i })
  children.forEach((l) => { if (l.text) l.engineData = synthesizeTxt2(l.text) })
  return writePsd({
    width: W, height: H,
    canvas: composite as unknown as HTMLCanvasElement, children,
  }, {}) as ArrayBuffer
}

/** Susun ulang kanvas mengikuti layerOrder (dipakai impor + editor). */
export const applyLayerOrder = (h: ProtoFrameHandle): void => {
  reorderStack(h)
}

/**
 * Bangun PSD banner/slide mesin prototipe (Fase 3 Tahap C): children
 * mengikuti layerOrder (cermin master), teks hidup + Txt2, tanpa foto.
 * JANGAN klaim editable di Photopea/Procraft dari read-back.
 */
export const buildBannerPsd = (h: ProtoBannerHandle, opts: BuildProtoPsdOpts = {}): ArrayBuffer => {
  const createCanvas = opts.createCanvas ?? defaultCreateCanvas
  const { width: W, height: H } = h.def
  const canvas = h.canvas
  const active = canvas.getActiveObject()
  canvas.discardActiveObject()
  canvas.renderAll()
  const composite = exactExportCanvas(
    (canvas as unknown as { toCanvasElement: (m: number) => CanvasLike }).toCanvasElement(1 / (canvas.getZoom() || 1)),
    createCanvas, W, H,
  )
  const layers: Layer[] = []
  const pushLayer = (name: string, objs: fabric.Object[], textObj: fabric.Object | null, hidden = false) => {
    const menuHidden = objs.filter((o) => (o as ProtoObject).__hiddenByMenu || o.visible === false)
    const savedVis = menuHidden.map((o) => o.visible)
    menuHidden.forEach((o) => { o.visible = true })
    let el: CanvasLike
    try {
      el = renderLayerCanvas(h, objs, undefined, createCanvas, { width: W, height: H })
    } finally {
      menuHidden.forEach((o, i) => { o.visible = savedVis[i] })
    }
    const t = trimLayer(el, createCanvas)
    if (!t) return
    const layer = { name, left: t.left, top: t.top, canvas: t.canvas } as Layer
    if (hidden) layer.hidden = true
    if (textObj) {
      layer.text = textDataFor(
        textObj,
        { left: t.left, top: t.top, width: t.canvas.width, height: t.canvas.height },
        0, opts.fontEntries,
      ) as unknown as Layer['text']
    }
    layers.push(layer)
  }
  const bgCanvas = createCanvas(W, H)
  const bgCtx = bgCanvas.getContext('2d')
  if (bgCtx) {
    ;(bgCtx as unknown as { fillStyle: string }).fillStyle = h.def.bg
    bgCtx.fillRect(0, 0, W, H)
  }
  for (const key of h.layerOrder) {
    const unitHidden = h.hiddenUnits.has(key)
    if (key === 'bg_base' && !h.artwork.bg_base) {
      layers.push({ name: 'bg_base', left: 0, top: 0, canvas: bgCanvas as unknown as HTMLCanvasElement, hidden: unitHidden } as Layer)
      continue
    }
    for (const o of bannerUnitObjs(h, key)) {
      const name = (o as ProtoObject).__kind ?? key
      const isText = h.def.texts.some((t) => t.key === name)
      // Teks kosong (mis. tanggal pengumuman belum ada) tidak ditulis.
      pushLayer(name, [o], isText ? o : null, unitHidden)
    }
  }
  if (active) canvas.setActiveObject(active)
  canvas.requestRenderAll()
  const children = layers
  children.forEach((l, i) => { if (l.text) l.text.index = i })
  children.forEach((l) => { if (l.text) l.engineData = synthesizeTxt2(l.text) })
  return writePsd({
    width: W, height: H,
    canvas: composite as unknown as HTMLCanvasElement, children,
  }, {}) as ArrayBuffer
}
