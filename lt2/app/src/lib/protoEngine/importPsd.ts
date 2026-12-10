/**
 * Impor PSD ke dokumen frame (port importPsdFromBuffer prototipe).
 *
 * readPsd (ag-psd) → objek Fabric; font dipetakan ke registry aplikasi
 * (bukan 5 family prototipe); frame raster → frameImg; grup di-flatten;
 * efek/adjustment layer dilewati + dilaporkan (batas yang sudah terbukti
 * di IMPORT-PSD.md). Struktur export prototipe (Latar, Frame & dekorasi,
 * Foto, Foto_clip, Judul/Subjudul/Teks pita/Nama peserta/Keterangan)
 * dikenali kembali; PSD umum dibuka sebagai objek-objek biasa.
 */
import { fabric } from 'fabric'
import { readPsd, type Layer } from 'ag-psd'
import {
  FRAME_H, FRAME_W, applyDecor, applyFrameVisibility, applyPhotoFilters,
  fitFramePhoto, setFramePhoto, syncCanvasBg,
  type ProtoFrameHandle, type ProtoObject,
} from './frameDesign'
import {
  mergeOrder, reorderStack, rowKeyFor,
  sanitizeOrder, syncUserStack, type ProtoTextProps,
} from './layerModel'
import { psdFontFamily } from './fonts'

export interface ImportPsdResult {
  layers: number
  substitutedFonts: string[]
}

const psdColor = (c: unknown): string => {
  const hx = (v: number): string => {
    const n = Math.max(0, Math.min(255, Math.round(v)))
    return (n < 16 ? '0' : '') + n.toString(16)
  }
  if (!c || typeof c !== 'object') return '#2b1418'
  const col = c as { r?: number; g?: number; b?: number; fr?: number; fg?: number; fb?: number; k?: number; h?: number; s?: number; b2?: number }
  if (typeof col.r === 'number') return `#${hx(col.r)}${hx(col.g ?? 0)}${hx(col.b ?? 0)}`
  if (typeof col.fr === 'number') return `#${hx(col.fr * 255)}${hx((col.fg ?? 0) * 255)}${hx((col.fb ?? 0) * 255)}`
  if (typeof col.k === 'number') {
    const g = Math.round((1 - col.k) * 255)
    return `#${hx(g)}${hx(g)}${hx(g)}`
  }
  if (typeof col.h === 'number') {
    const h = col.h, s = col.s || 0, b = col.b || 0
    const i = Math.floor(h * 6), f = h * 6 - i
    const p = b * (1 - s), q = b * (1 - f * s), t = b * (1 - (1 - f) * s)
    let r: number, gg: number, bb: number
    if (i % 6 === 0) { r = b; gg = t; bb = p } else if (i % 6 === 1) { r = q; gg = b; bb = p }
    else if (i % 6 === 2) { r = p; gg = b; bb = t } else if (i % 6 === 3) { r = p; gg = q; bb = b }
    else if (i % 6 === 4) { r = t; gg = p; bb = b } else { r = b; gg = p; bb = q }
    return `#${hx(r * 255)}${hx(gg * 255)}${hx(bb * 255)}`
  }
  return '#2b1418'
}

/** Warna solid dari canvas layer (piksel tengah) — null bila transparan. */
const solidColorOf = (canvasEl: HTMLCanvasElement | null | undefined): string | null => {
  if (!canvasEl) return null
  const w = canvasEl.width, h = canvasEl.height
  if (!w || !h) return null
  const ctx = canvasEl.getContext('2d')
  if (!ctx) return null
  const d = ctx.getImageData(Math.floor(w / 2), Math.floor(h / 2), 1, 1).data
  if (d[3] < 10) return null
  const hx = (v: number): string => (v < 16 ? '0' : '') + v.toString(16)
  return `#${hx(d[0])}${hx(d[1])}${hx(d[2])}`
}

/**
 * Posisikan objek teks hasil import di anchor baseline-nya.
 * Invers PERSIS rumus anchor di textDataFor (export).
 */
const placeImportedText = (
  o: fabric.Textbox, t: NonNullable<Layer['text']>, s: number, ox: number, oy: number, expandSingleLine: boolean,
): void => {
  const tr = (t.transform && t.transform.length >= 6) ? t.transform : [1, 0, 0, 1, 0, 0]
  const lenX = Math.hypot(tr[0], tr[1]) || 1
  const cos = tr[0] / lenX, sin = tr[1] / lenX
  const angle = Math.round((Math.atan2(tr[1], tr[0]) * 180) / Math.PI)
  const vScale = o.scaleY || 1
  const hScale = o.scaleX || 1
  const fontSize = (((t.style && t.style.fontSize) || 48) * s) / vScale
  o.set({ fontSize, angle })
  if (typeof (o as unknown as { initDimensions?: () => void }).initDimensions === 'function') {
    (o as unknown as { initDimensions: () => void }).initDimensions()
  }
  if (expandSingleLine && String(o.text || '').indexOf('\n') < 0) {
    let guard = 0
    while (o.textLines && o.textLines.length > 1 && (o.width ?? 0) < FRAME_W && guard++ < 8) {
      o.set('width', (o.width ?? 0) * 1.3 + 20)
      if (typeof (o as unknown as { initDimensions?: () => void }).initDimensions === 'function') {
        (o as unknown as { initDimensions: () => void }).initDimensions()
      }
    }
  }
  const dispSize = fontSize * vScale
  const lines = Math.max((o.textLines && o.textLines.length) || 1, String(o.text || '').split('\n').length)
  const dy = lines > 1
    ? (-((o.height ?? 0) * vScale) / 2 + dispSize * 0.85)
    : dispSize * 0.36
  const cx = tr[4] * s + ox + sin * dy
  const cy = tr[5] * s + oy - cos * dy
  const left = o.originX === 'center' ? cx
    : o.originX === 'right' ? cx + ((o.width ?? 0) * hScale) / 2 : cx - ((o.width ?? 0) * hScale) / 2
  const top = o.originY === 'center' ? cy
    : o.originY === 'bottom' ? cy + ((o.height ?? 0) * vScale) / 2 : cy - ((o.height ?? 0) * vScale) / 2
  o.set({ left, top })
  o.setCoords()
}

interface ImportTextParams extends ProtoTextProps {
  align: string
  stroke: string | null
  strokeWidth: number
  lineHeight: number
}

export const importPsdToFrame = async (
  h: ProtoFrameHandle, buffer: ArrayBuffer,
): Promise<ImportPsdResult> => {
  let psd
  try {
    psd = readPsd(buffer)
  } catch {
    throw new Error('File PSD tidak bisa dibaca.')
  }
  if (!psd || !psd.width || !psd.height || !psd.children || !psd.children.length) {
    throw new Error('File PSD tidak punya layer.')
  }
  // Flatten grup (children bersarang) — urutan tetap bawah → atas.
  const layers: Layer[] = []
  const walk = (list: Layer[] | undefined) => {
    for (const l of list ?? []) {
      if (l.children && l.children.length) walk(l.children)
      else layers.push(l)
    }
  }
  walk(psd.children)
  if (!layers.length) throw new Error('File PSD tidak punya layer.')

  const s = Math.min(FRAME_W / psd.width, FRAME_H / psd.height)
  const ox = (FRAME_W - psd.width * s) / 2
  const oy = (FRAME_H - psd.height * s) / 2
  const X = (v: number): number => v * s + ox
  const Y = (v: number): number => v * s + oy

  // ---- Bersihkan desain lama ----
  for (const o of h.userStack.slice()) {
    if (o !== h.nameText && o !== h.subText) h.canvas.remove(o)
  }
  if (h.photo) { h.canvas.remove(h.photo); h.photo = null }
  if (h.frameImg) { h.canvas.remove(h.frameImg); h.frameImg = null }
  h.userStack = []
  h.filterState = { preset: 'asli', brightness: 0, contrast: 0, saturation: 0, mode: 'none' }
  ;[h.title, h.titleSub, h.bandText].forEach((o) => { o.visible = false })
  // Panel info ikut disembunyikan dulu; hanya yang ada di PSD yang tampil lagi.
  ;[h.temaHeader, h.temaValue, h.hadiahHeader, h.hadiahList, h.biayaHeader, h.biayaValue, h.igHeader, h.igValue, h.dataHeader, h.dataNameLabel, h.dataUsia, h.dataDomisili, h.nomorHeader].forEach((o) => { o.visible = false })
  h.band.visible = false
  h.vectorDecor = false
  ;[h.outerStroke, h.innerStroke, h.photoStroke].forEach((o) => { o.visible = false })
  h.stars.forEach((o) => { o.visible = false })
  h.nameText.visible = false
  h.subText.visible = false
  ;(h.nameText as ProtoObject).__maskFrame = (h.nameText as ProtoObject).__clipBelow = false
  ;(h.subText as ProtoObject).__maskFrame = (h.subText as ProtoObject).__clipBelow = false
  const subs: string[] = []
  const newStack: fabric.Object[] = []
  const importOrder: string[] = []
  let importCounter = 0

  const textFromLayer = (l: Layer): ImportTextParams => {
    const t = l.text!
    const st = t.style || {}
    const fm = psdFontFamily(st.font && st.font.name)
    if (fm.substituted && st.font && st.font.name && !subs.includes(st.font.name)) subs.push(st.font.name)
    if (st.fauxBold) fm.weight = Math.max(fm.weight, 700)
    if (st.fauxItalic) fm.style = 'italic'
    const tr = (t.transform && t.transform.length >= 6) ? t.transform : [1, 0, 0, 1, 0, 0]
    const lenX = Math.hypot(tr[0], tr[1]) || 1
    const lenY = Math.hypot(tr[2], tr[3]) || 1
    let hScale = lenX, vScale = lenY
    if (Math.abs(lenX - 1) < 0.001 && Math.abs(lenY - 1) < 0.001) {
      if (st.horizontalScale) hScale = st.horizontalScale
      if (st.verticalScale) vScale = st.verticalScale
    }
    let dispW: number | null = null
    if (t.shapeType === 'box' && t.boxBounds && isFinite(t.boxBounds[0]) && isFinite(t.boxBounds[2]) && t.boxBounds[2] > t.boxBounds[0]) {
      dispW = (t.boxBounds[2] - t.boxBounds[0]) * s
    } else if (isFinite(l.right ?? NaN) && isFinite(l.left ?? NaN) && (l.right ?? 0) > (l.left ?? 0)) {
      dispW = ((l.right ?? 0) - (l.left ?? 0)) * s
    } else dispW = 640
    return {
      text: String(t.text == null ? '' : t.text).replace(/\r\n?/g, '\n') || ' ',
      fontFamily: fm.family, fontWeight: fm.weight, fontStyle: fm.style,
      fill: psdColor(st.fillColor),
      lineHeight: st.leading && st.fontSize ? st.leading / st.fontSize : 1.16,
      align: (t.paragraphStyle && t.paragraphStyle.justification) || 'center',
      stroke: st.strokeFlag ? psdColor(st.strokeColor) : null,
      // outlineWidth tersimpan dalam piksel PSD (× skala ekspor penulis);
      // × s mengembalikannya ke unit desain (pola yang sama dengan fontSize
      // di placeImportedText). PSD lama 1600×2000 (skala 2) ikut benar
      // karena s-nya 0,627 di kanvas 1254×1254.
      strokeWidth: st.strokeFlag ? ((st.outlineWidth || 2) * s) : 0,
      scaleX: hScale, scaleY: vScale,
      width: Math.max(40, (dispW ?? 640) / hScale),
      left: 0, top: 0, shadow: false, outline: !!st.strokeFlag,
      angle: 0, fontSize: 48, charSpacing: st.tracking || 0,
    }
  }

  const applyTextTo = (o: fabric.Textbox, p: ImportTextParams): void => {
    o.set({
      text: p.text, fontFamily: p.fontFamily, fontWeight: p.fontWeight,
      fontStyle: p.fontStyle as 'normal' | 'italic', fill: p.fill, charSpacing: p.charSpacing,
      lineHeight: p.lineHeight, textAlign: p.align === 'right' ? 'right' : p.align === 'left' ? 'left' : 'center',
      scaleX: p.scaleX, scaleY: p.scaleY, width: p.width,
    })
    if (p.stroke) o.set({ stroke: p.stroke, strokeWidth: p.strokeWidth, paintFirst: 'stroke' })
    else o.set({ stroke: undefined, strokeWidth: 0 })
    o.setCoords()
  }

  for (const l of layers) {
    const name = l.name || ''
    const isText = !!l.text
    if (/^(latar|background|bg)$/i.test(name)) {
      const bg = l.canvas ? solidColorOf(l.canvas) : null
      if (bg) h.bgRect.set('fill', bg)
      h.bgRect.visible = !l.hidden
      ;(h.bgRect as ProtoObject).__hiddenByMenu = !!l.hidden
      syncCanvasBg(h)
      importOrder.push('bg')
      continue
    }
    if (name === 'Foto_clip') continue
    if (name === 'Foto' && l.canvas && l.canvas.width && l.canvas.height) {
      const img = new fabric.Image(l.canvas)
      img.set({
        left: X(l.left || 0), top: Y(l.top || 0),
        scaleX: (((l.right ?? 0) - (l.left ?? 0)) * s) / l.canvas.width,
        scaleY: (((l.bottom ?? 0) - (l.top ?? 0)) * s) / l.canvas.height,
        angle: 0, opacity: typeof l.opacity === 'number' ? l.opacity : 1,
        visible: !l.hidden,
      })
      const pid = `imported${++importCounter}`
      try { h.photoSources[pid] = l.canvas.toDataURL('image/png') } catch { /* abaikan */ }
      setFramePhoto(h, img, pid)
      newStack.push(img)
      importOrder.push('photo')
      continue
    }
    if (name === 'Frame & dekorasi' && l.canvas && l.canvas.width && l.canvas.height) {
      const fimg = new fabric.Image(l.canvas)
      fimg.set({
        left: X(l.left || 0), top: Y(l.top || 0),
        scaleX: (((l.right ?? 0) - (l.left ?? 0)) * s) / l.canvas.width,
        scaleY: (((l.bottom ?? 0) - (l.top ?? 0)) * s) / l.canvas.height,
        angle: 0, opacity: typeof l.opacity === 'number' ? l.opacity : 1,
        visible: !l.hidden, selectable: false, evented: false,
      })
      const imageId = `frame${++importCounter}`
      ;(fimg as ProtoObject).__imageId = imageId
      h.importedImages[imageId] = l.canvas
      h.frameImg = fimg
      h.canvas.add(fimg)
      ;[h.outerStroke, h.innerStroke, h.photoStroke].forEach((o) => { o.visible = false })
      h.stars.forEach((o) => { o.visible = false })
      importOrder.push('frame')
      continue
    }
    if (name === 'Pita bawah') {
      const bc = l.canvas ? solidColorOf(l.canvas) : null
      if (bc) h.band.set('fill', bc)
      h.band.visible = !l.hidden
      importOrder.push('band')
      continue
    }
    if (isText) {
      const p = textFromLayer(l)
      let target: fabric.Textbox | null = null
      if (name === 'Judul') target = h.title as unknown as fabric.Textbox
      else if (name === 'Subjudul') target = h.titleSub as unknown as fabric.Textbox
      else if (name === 'Teks pita') target = h.bandText as unknown as fabric.Textbox
      else if (name === 'Nama peserta') target = h.nameText
      else if (name === 'Nomor peserta' || name === 'Keterangan') target = h.subText
      // Kartu data/nomor (§B7); 'Keterangan' = nama lama layer nomor.
      else if (name === 'Usia') target = h.dataUsia
      else if (name === 'Domisili') target = h.dataDomisili
      else if (name === 'Judul data peserta') target = h.dataHeader
      else if (name === 'Label nama') target = h.dataNameLabel
      else if (name === 'Judul nomor peserta') target = h.nomorHeader
      // Panel info (nama layer dari psdWriter layerLabel).
      else if (name === 'Tema lomba') target = h.temaValue
      else if (name === 'Tema lomba (judul)') target = h.temaHeader
      else if (name === 'Hadiah pemenang') target = h.hadiahList
      else if (name === 'Hadiah pemenang (judul)') target = h.hadiahHeader
      else if (name === 'Biaya daftar') target = h.biayaValue
      else if (name === 'Biaya daftar (judul)') target = h.biayaHeader
      else if (name === 'Info IG') target = h.igValue
      else if (name === 'Info IG (judul)') target = h.igHeader
      if (target) {
        applyTextTo(target, p)
        target.visible = !l.hidden
        target.opacity = typeof l.opacity === 'number' ? l.opacity : 1
        ;(target as ProtoObject).__maskFrame = !!l.mask
        ;(target as ProtoObject).__clipBelow = !!l.clipping
        placeImportedText(target, l.text!, s, ox, oy, target === h.nameText || target === h.subText)
        if (target === h.nameText || target === h.subText) newStack.push(target)
        importOrder.push(rowKeyFor(h, target))
      } else {
        const o = new fabric.Textbox(p.text, {
          left: FRAME_W / 2, top: FRAME_H / 2, width: p.width,
          fontFamily: p.fontFamily, fontSize: 48, fill: p.fill,
          originX: 'center', textAlign: 'center', padding: 6, lockScalingFlip: true,
        })
        applyTextTo(o, p)
        ;(o as ProtoObject).__kind = 'text'
        ;(o as ProtoObject).__label = name
        o.visible = !l.hidden
        o.opacity = typeof l.opacity === 'number' ? l.opacity : 1
        ;(o as ProtoObject).__maskFrame = !!l.mask
        ;(o as ProtoObject).__clipBelow = !!l.clipping
        placeImportedText(o, l.text!, s, ox, oy, /^Teks:/.test(name))
        h.canvas.add(o)
        newStack.push(o)
        importOrder.push(rowKeyFor(h, o))
      }
      continue
    }
    if (l.canvas && l.canvas.width && l.canvas.height) {
      const rim = new fabric.Image(l.canvas)
      rim.set({
        left: X(l.left || 0), top: Y(l.top || 0),
        scaleX: (((l.right ?? 0) - (l.left ?? 0)) * s) / l.canvas.width,
        scaleY: (((l.bottom ?? 0) - (l.top ?? 0)) * s) / l.canvas.height,
        angle: 0, opacity: typeof l.opacity === 'number' ? l.opacity : 1,
        visible: !l.hidden,
      })
      ;(rim as ProtoObject).__maskFrame = !!l.mask
      ;(rim as ProtoObject).__clipBelow = !!l.clipping
      ;(rim as ProtoObject).__kind = 'image'
      ;(rim as ProtoObject).__label = name
      const imageId = `img${++importCounter}`
      ;(rim as ProtoObject).__imageId = imageId
      h.importedImages[imageId] = l.canvas
      // Gaya ekstra (handle) — tanpa memanggil addExtraToHandle supaya
      // posisi di userStack mengikuti urutan PSD, bukan disisipkan.
      rim.set({
        lockScalingFlip: true, borderColor: '#c39a3b', cornerColor: '#6d1220',
        cornerStrokeColor: '#f3d98b', cornerSize: 34, borderScaleFactor: 2.5,
        cornerStyle: 'circle', transparentCorners: false,
      })
      h.canvas.add(rim)
      newStack.push(rim)
      importOrder.push(rowKeyFor(h, rim))
    }
    // Layer tanpa canvas & tanpa teks (mis. adjustment) dilewati diam-diam.
  }

  h.userStack = newStack
  h.layerOrder = mergeOrder(importOrder.slice())
  sanitizeOrder(h)
  reorderStack(h)
  h.canvas.discardActiveObject()
  if (h.photo) h.canvas.setActiveObject(h.photo)
  else if (h.nameText.visible) h.canvas.setActiveObject(h.nameText)
  if (h.photo) fitFramePhoto(h)
  applyPhotoFilters(h)
  applyFrameVisibility(h)
  applyDecor(h)
  syncUserStack(h)
  h.canvas.requestRenderAll()
  return { layers: layers.length, substitutedFonts: subs }
}
