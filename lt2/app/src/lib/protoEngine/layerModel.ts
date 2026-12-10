/**
 * Model layer mesin prototipe — satu sumber kebenaran urutan adalah
 * `layerOrder` (bawah → atas). Logika murni sebisa mungkin, dipisah dari
 * DOM; kanvas Fabric hanya dipakai untuk susun ulang + clipPath.
 *
 * Port dari Space `prototipe-editor-fabric` (layerOrder, syncUserStack,
 * sanitizeOrder, mergeOrder, moveUnit, reorderStack, capture/restore,
 * createExtra, duplicateObject, refreshClips).
 */
import { fabric } from 'fabric'
import {
  FRAME_DEFAULT_ORDER, FRAME_PHOTO, applyDecor, applyFrameVariant, applyFrameVisibility, applyPhotoFilters,
  clampFramePhoto, frameObjs, protoShadow, setFramePhoto, syncCanvasBg, type FilterState, type FrameVariantKey,
  type ProtoFrameHandle, type ProtoObject,
} from './frameDesign'

// ---------------------------------------------------------------------------
// Dokumen frame (JSON-serializable) — disimpan di DesignEdit.protoDoc supaya
// edit bertahan lewat saveGeneratedDesignMeta. Foto TIDAK ikut (foto
// dimuat ulang dari pendaftaran); gambar raster hasil impor (frameImg /
// ekstra image) hanya tersimpan imageId-nya — bila byte-nya tidak ada di
// sesi restore, dekor kembali ke vektor (batas yang didokumentasikan).
// ---------------------------------------------------------------------------

export interface ProtoTextProps {
  text: string
  fontFamily: string
  fontSize: number
  fill: string
  fontWeight: number | string
  fontStyle: string
  shadow: boolean
  outline: boolean
  left: number
  top: number
  scaleX: number
  scaleY: number
  angle: number
  width: number
  charSpacing: number
}

export interface ProtoExtraState {
  kind: string
  label: string | null
  shape: string | null
  rowId: string | null
  left: number
  top: number
  scaleX: number
  scaleY: number
  angle: number
  fill: string
  text?: string
  fontFamily?: string
  fontSize?: number
  fontWeight?: number | string
  fontStyle?: string
  shadow?: boolean
  outline?: boolean
  width?: number
  charSpacing?: number
  imageId?: string
  opacity: number
  visible: boolean
  mask: boolean
  clipBelow: boolean
  customName?: string
}

export interface ProtoFrameDoc {
  variant: FrameVariantKey
  decor: { stars: boolean; inner: boolean }
  filters: FilterState
  photo: {
    id: string
    left: number
    top: number
    scale: number
    angle: number
    flipX: boolean
    flipY: boolean
    opacity: number
    visible: boolean
  } | null
  vectorDecor: boolean
  bgVisible: boolean
  frameHidden: boolean
  names: Record<string, string>
  visible: { name: boolean; sub: boolean; title: boolean; titleSub: boolean; band: boolean; bandText: boolean }
  opacity: { name: number; sub: number; title: number; titleSub: number; bandText: number }
  name: ProtoTextProps
  sub: ProtoTextProps
  clipFlags: { name: { mask: boolean; clip: boolean }; sub: { mask: boolean; clip: boolean } }
  title: ProtoTextProps
  titleSub: ProtoTextProps
  bandText: ProtoTextProps
  bandFill: string
  bgFill: string
  frame: { imageId: string; left: number; top: number; scaleX: number; scaleY: number; opacity: number } | null
  stack: Array<'photo' | 'name' | 'sub' | { extra: ProtoExtraState }>
  order: string[]
  /** Panel info — opsional supaya dokumen lama (tanpa info) tetap pulih.
   * Kartu data/nomor (§B7) ikut info: baris kartu data + pita nomor. */
  info?: {
    temaHeader: ProtoTextProps; temaValue: ProtoTextProps
    hadiahHeader: ProtoTextProps; hadiahList: ProtoTextProps
    biayaHeader: ProtoTextProps; biayaValue: ProtoTextProps
    igHeader: ProtoTextProps; igValue: ProtoTextProps
    dataHeader: ProtoTextProps; dataNameLabel: ProtoTextProps
    dataUsia: ProtoTextProps; dataDomisili: ProtoTextProps
    nomorHeader: ProtoTextProps
  }
  infoVisible?: { tema: boolean; hadiah: boolean; biaya: boolean; infoIg: boolean }
  infoOpacity?: { tema: number; hadiah: number; biaya: number; infoIg: number }
}

// Penghitung kunci baris stabil per handle (rename tidak bocor ke duplikat).
const rowIdCounters = new WeakMap<ProtoFrameHandle, number>()
const nextRowId = (h: ProtoFrameHandle): string => {
  const n = (rowIdCounters.get(h) ?? 0) + 1
  rowIdCounters.set(h, n)
  return `u${n}`
}

export const rowKeyFor = (h: ProtoFrameHandle, o: fabric.Object): string => {
  const p = o as ProtoObject
  if (o === h.nameText) return 'name'
  if (o === h.subText) return 'sub'
  if (o === h.photo) return 'photo'
  if (o === h.title) return 'title'
  if (o === h.titleSub) return 'titleSub'
  if (o === h.band) return 'band'
  if (o === h.bandText) return 'bandText'
  if (o === h.bgRect) return 'bg'
  // Panel info: judul + nilai satu unit (kunci = unit, bukan objek).
  if (o === h.temaHeader || o === h.temaValue) return 'tema'
  if (o === h.hadiahHeader || o === h.hadiahList) return 'hadiah'
  if (o === h.biayaHeader || o === h.biayaValue) return 'biaya'
  if (o === h.igHeader || o === h.igValue) return 'infoIg'
  // Kartu data/nomor (§B7): baris kartu ikut unit nama/nomor.
  if (o === h.dataHeader || o === h.dataNameLabel || o === h.dataUsia || o === h.dataDomisili) return 'name'
  if (o === h.nomorHeader) return 'sub'
  if (!p.__rowId) p.__rowId = nextRowId(h)
  return p.__rowId
}

export const layerName = (h: ProtoFrameHandle, key: string, fallback: string): string =>
  h.customNames[key] || fallback

export const isTextObj = (o: fabric.Object | null | undefined): boolean => {
  if (!o) return false
  const k = (o as ProtoObject).__kind
  return k === 'name' || k === 'sub' || k === 'text' || k === 'title' || k === 'titleSub' || k === 'bandText'
}

export const layerLabel = (h: ProtoFrameHandle, o: fabric.Object): string => {
  const k = rowKeyFor(h, o)
  if (h.customNames[k]) return h.customNames[k]
  if (o === h.photo) return 'Foto'
  if (o === h.nameText) return 'Nama peserta'
  if (o === h.subText) return 'Nomor peserta'
  if (o === h.title) return 'Judul'
  if (o === h.titleSub) return 'Subjudul'
  if (o === h.bandText) return 'Teks pita'
  if (o === h.band) return 'Pita bawah'
  if (o === h.bgRect) return 'Latar'
  // Panel info (sebelum fallback "Teks: …" generik).
  if (o === h.temaValue) return 'Tema lomba'
  if (o === h.temaHeader) return 'Tema lomba (judul)'
  if (o === h.hadiahList) return 'Hadiah pemenang'
  if (o === h.hadiahHeader) return 'Hadiah pemenang (judul)'
  if (o === h.biayaValue) return 'Biaya daftar'
  if (o === h.biayaHeader) return 'Biaya daftar (judul)'
  if (o === h.igValue) return 'Info IG'
  if (o === h.igHeader) return 'Info IG (judul)'
  // Kartu data/nomor (§B7).
  if (o === h.dataUsia) return 'Usia'
  if (o === h.dataDomisili) return 'Domisili'
  if (o === h.dataHeader) return 'Judul data peserta'
  if (o === h.dataNameLabel) return 'Label nama'
  if (o === h.nomorHeader) return 'Judul nomor peserta'
  const p = o as ProtoObject
  if (p.__kind === 'text') return `Teks: ${((o as fabric.Text).text || '').slice(0, 24)}`
  return p.__label || 'Stiker'
}

/** Objek-objek satu unit kunci (port unitObjs prototipe). */
export const unitObjs = (h: ProtoFrameHandle, key: string): fabric.Object[] => {
  switch (key) {
    case 'bg': return [h.bgRect]
    case 'frame': return frameObjs(h)
    case 'photo': return h.photo ? [h.photo] : []
    // Nama = nilai + baris kartu data (§B7); nomor = nilai + pita.
    // Objek pertama = objek utama unit (target pilih/edit panel teks).
    case 'name': return [h.nameText, h.dataNameLabel, h.dataUsia, h.dataDomisili, h.dataHeader]
    case 'sub': return [h.subText, h.nomorHeader]
    case 'title': return [h.title]
    case 'titleSub': return [h.titleSub]
    case 'band': return [h.band]
    case 'bandText': return [h.bandText]
    // Panel info: nilai dulu (objek utama unit), judul sesudahnya.
    case 'tema': return [h.temaValue, h.temaHeader]
    case 'hadiah': return [h.hadiahList, h.hadiahHeader]
    case 'biaya': return [h.biayaValue, h.biayaHeader]
    case 'infoIg': return [h.igValue, h.igHeader]
    default: {
      for (const o of h.userStack) {
        if (rowKeyFor(h, o) === key) return [o]
      }
      return []
    }
  }
}

export const unitKeyForObj = (h: ProtoFrameHandle, o: fabric.Object): string => {
  if (o === h.bgRect) return 'bg'
  if (o === h.photo) return 'photo'
  if (o === h.nameText) return 'name'
  if (o === h.subText) return 'sub'
  if (o === h.title) return 'title'
  if (o === h.titleSub) return 'titleSub'
  if (o === h.band) return 'band'
  if (o === h.bandText) return 'bandText'
  if (o === h.temaHeader || o === h.temaValue) return 'tema'
  if (o === h.hadiahHeader || o === h.hadiahList) return 'hadiah'
  if (o === h.biayaHeader || o === h.biayaValue) return 'biaya'
  if (o === h.igHeader || o === h.igValue) return 'infoIg'
  if (frameObjs(h).includes(o)) return 'frame'
  return rowKeyFor(h, o)
}

export const isUserObj = (h: ProtoFrameHandle, o: fabric.Object | null | undefined): boolean =>
  !!o && h.userStack.includes(o)

export const isExtraObj = (h: ProtoFrameHandle, o: fabric.Object | null | undefined): boolean =>
  isUserObj(h, o) && o !== h.photo && o !== h.nameText && o !== h.subText

/** Jaga userStack tetap sinkron dengan layerOrder. */
export const syncUserStack = (h: ProtoFrameHandle): void => {
  const next: fabric.Object[] = []
  for (const k of h.layerOrder) {
    if (k === 'photo') { if (h.photo) next.push(h.photo); continue }
    if (k === 'name') { next.push(h.nameText); continue }
    if (k === 'sub') { next.push(h.subText); continue }
    const objs = unitObjs(h, k)
    if (objs.length === 1 && h.userStack.includes(objs[0])) next.push(objs[0])
  }
  for (const o of h.userStack) if (!next.includes(o)) next.push(o)
  h.userStack = next
}

/** Buang kunci yang objeknya sudah tidak ada. */
export const sanitizeOrder = (h: ProtoFrameHandle): void => {
  h.layerOrder = h.layerOrder.filter((k) => {
    if (k === 'photo') return !!h.photo
    if (FRAME_DEFAULT_ORDER.includes(k)) return true
    return unitObjs(h, k).length > 0
  })
}

/**
 * Sisipkan kembali kunci yang tidak punya baris pada posisi default
 * relatifnya (dipakai rebuild urutan dari drag + impor PSD).
 */
export const mergeOrder = (visible: string[]): string[] => {
  const out = visible.slice()
  for (const k of FRAME_DEFAULT_ORDER) {
    if (out.includes(k)) continue
    const di = FRAME_DEFAULT_ORDER.indexOf(k)
    let placed = false
    for (let j = di - 1; j >= 0; j--) {
      const prev = out.indexOf(FRAME_DEFAULT_ORDER[j])
      if (prev >= 0) { out.splice(prev + 1, 0, k); placed = true; break }
    }
    if (!placed) {
      for (let j2 = di + 1; j2 < FRAME_DEFAULT_ORDER.length; j2++) {
        const nxt = out.indexOf(FRAME_DEFAULT_ORDER[j2])
        if (nxt >= 0) { out.splice(nxt, 0, k); placed = true; break }
      }
    }
    if (!placed) out.push(k)
  }
  return out
}

/** Unit yang tidak punya baris di menu dilewati saat pindah. */
export const unitHasRow = (h: ProtoFrameHandle, key: string): boolean => {
  if (key === 'frame') return !!(h.frameImg || h.vectorDecor)
  if (key === 'photo') return !!h.photo
  return true
}

export const canMoveUnit = (h: ProtoFrameHandle, key: string, dir: 1 | -1): boolean => {
  const i = h.layerOrder.indexOf(key)
  if (i < 0) return false
  for (let j = i + dir; j >= 0 && j < h.layerOrder.length; j += dir) {
    if (unitHasRow(h, h.layerOrder[j])) return true
  }
  return false
}

/** Pindah satu unit di layerOrder; dir=+1 naik (menuju atas menu). */
export const moveUnit = (h: ProtoFrameHandle, key: string, dir: 1 | -1): boolean => {
  const i = h.layerOrder.indexOf(key)
  if (i < 0) return false
  let j = i + dir
  while (j >= 0 && j < h.layerOrder.length && !unitHasRow(h, h.layerOrder[j])) j += dir
  if (j < 0 || j >= h.layerOrder.length) return false
  h.layerOrder.splice(i, 1)
  h.layerOrder.splice(j, 0, key)
  syncUserStack(h)
  reorderStack(h)
  return true
}

/** Rect clip kotak foto (mask/clipping). */
export const frameClipRect = (): fabric.Rect =>
  new fabric.Rect({
    left: FRAME_PHOTO.x, top: FRAME_PHOTO.y, width: FRAME_PHOTO.w, height: FRAME_PHOTO.h,
    rx: FRAME_PHOTO.r, ry: FRAME_PHOTO.r, absolutePositioned: true,
  })

/**
 * Mask = layer hanya tampil di dalam kotak bingkai foto; Clipping Mask =
 * layer hanya tampil di dalam bentuk layer di bawahnya. Fabric hanya
 * punya satu clipPath per objek, jadi keduanya eksklusif.
 */
export const refreshClips = (h: ProtoFrameHandle): void => {
  if (!h.userStack) return
  const units: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of unitObjs(h, key)) units.push(o)
  }
  for (const o of h.userStack) {
    if (o === h.photo) continue
    const p = o as ProtoObject
    const i = units.indexOf(o)
    const token = (p.__clipToken || 0) + 1
    p.__clipToken = token
    if (p.__clipBelow && i > 0) {
      const below = units[i - 1]
      if (below === h.photo) {
        o.clipPath = frameClipRect()
        continue
      }
      below.clone((cl: fabric.Object) => {
        if (p.__clipToken !== token) return
        cl.set({ absolutePositioned: true, selectable: false, evented: false })
        cl.clipPath = undefined
        o.clipPath = cl
        o.dirty = true
        h.canvas.requestRenderAll()
      })
    } else if (p.__maskFrame) {
      o.clipPath = frameClipRect()
    } else if (o.clipPath) {
      o.clipPath = undefined
      o.dirty = true
    }
  }
  h.canvas.requestRenderAll()
}

/** Satu urutan untuk kanvas: susun semua objek mengikuti layerOrder. */
export const reorderStack = (h: ProtoFrameHandle): void => {
  const flat: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of unitObjs(h, key)) {
      // photoStroke dipin tepat di atas foto (lihat prototipe).
      if (o === h.photoStroke && h.photo && h.vectorDecor) continue
      flat.push(o)
    }
    if (key === 'photo' && h.photo && h.vectorDecor) flat.push(h.photoStroke)
  }
  for (const o of h.canvas.getObjects()) if (!flat.includes(o)) flat.push(o)
  flat.forEach((o, i) => { h.canvas.moveTo(o, i) })
  refreshClips(h)
  h.canvas.requestRenderAll()
}

// ---- Teks ----

export const textProps = (o: fabric.Object): ProtoTextProps => {
  const t = o as fabric.Textbox
  return {
    text: t.text ?? '', fontFamily: t.fontFamily ?? '', fontSize: t.fontSize ?? 0, fill: (t.fill as string) ?? '',
    fontWeight: t.fontWeight ?? 400, fontStyle: t.fontStyle || 'normal',
    shadow: !!t.shadow, outline: !!t.stroke,
    left: t.left ?? 0, top: t.top ?? 0, scaleX: t.scaleX ?? 1, scaleY: t.scaleY ?? 1,
    angle: t.angle || 0, width: t.width ?? 0, charSpacing: t.charSpacing || 0,
  }
}

export const applyTextProps = (o: fabric.Object, p: ProtoTextProps): void => {
  const t = o as fabric.Textbox
  t.set({
    text: p.text, fontFamily: p.fontFamily, fontSize: p.fontSize, fill: p.fill,
    fontWeight: p.fontWeight, fontStyle: p.fontStyle as 'normal' | 'italic',
    left: p.left, top: p.top, scaleX: p.scaleX, scaleY: p.scaleY,
    angle: p.angle, width: p.width, charSpacing: p.charSpacing || 0,
    shadow: p.shadow ? protoShadow() : undefined,
    stroke: p.outline ? '#c39a3b' : undefined,
    strokeWidth: p.outline ? 1.2 : 0, paintFirst: 'stroke',
  })
  t.setCoords()
}

// ---- Ekstra (teks bebas / stiker / bentuk / gambar) ----

const HEART_PATH = 'M50 88 C20 62 4 44 4 27 C4 12 15 4 27 4 C38 4 47 11 50 20 ' +
  'C53 11 62 4 73 4 C85 4 96 12 96 27 C96 44 80 62 50 88 Z'

const starPoints = (R: number, r: number): { x: number; y: number }[] => {
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : r
    const a = (-Math.PI / 2) + (i * Math.PI) / 5
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad })
  }
  return pts
}

const styleExtra = (o: fabric.Object): fabric.Object => {
  o.set({
    lockScalingFlip: true, borderColor: '#c39a3b', cornerColor: '#6d1220', cornerStrokeColor: '#f3d98b',
    cornerSize: 22, borderScaleFactor: 2.5, cornerStyle: 'circle', transparentCorners: false,
  })
  // touchCornerSize tidak ada di @types/fabric 5.3.11 — di-set langsung.
  ;(o as unknown as { touchCornerSize: number }).touchCornerSize = 52
  o.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: true })
  return o
}

export const extraState = (o: fabric.Object): ProtoExtraState => {
  const p = o as ProtoObject
  const st: ProtoExtraState = {
    kind: p.__kind ?? '', label: p.__label || null, shape: p.__shape || null,
    rowId: p.__rowId || null,
    left: o.left ?? 0, top: o.top ?? 0, scaleX: o.scaleX ?? 1, scaleY: o.scaleY ?? 1,
    angle: o.angle || 0, fill: (o.fill as string) ?? '',
    opacity: 1, visible: true, mask: false, clipBelow: false,
  }
  if (p.__kind === 'text') Object.assign(st, textProps(o))
  if (p.__kind === 'glyph') { st.text = (o as fabric.Text).text; st.fontSize = (o as fabric.Text).fontSize }
  if (p.__kind === 'image') st.imageId = p.__imageId
  st.opacity = typeof o.opacity === 'number' ? o.opacity : 1
  st.visible = o.visible !== false
  st.mask = !!p.__maskFrame
  st.clipBelow = !!p.__clipBelow
  return st
}

/** Buat objek ekstra dari state (dipakai undo/redo, impor, gandakan). */
export const createExtra = (h: ProtoFrameHandle, st: ProtoExtraState): fabric.Object => {
  let o: fabric.Object
  if (st.kind === 'image') {
    const el = h.importedImages[st.imageId ?? ''] as HTMLCanvasElement | HTMLImageElement | undefined
    o = new fabric.Image(el as HTMLImageElement, { left: st.left, top: st.top })
    ;(o as ProtoObject).__kind = 'image'
    ;(o as ProtoObject).__imageId = st.imageId
    ;(o as ProtoObject).__label = st.label ?? undefined
  } else if (st.kind === 'text') {
    o = new fabric.Textbox(st.text ?? 'Teks baru', {
      left: st.left, top: st.top, width: st.width || 440,
      originX: 'center', textAlign: 'center', padding: 6, lockScalingFlip: true,
    })
    applyTextProps(o, st as unknown as ProtoTextProps)
    ;(o as ProtoObject).__kind = 'text'
  } else if (st.kind === 'glyph') {
    o = new fabric.Text(st.text ?? '★', {
      left: st.left, top: st.top, originX: 'center', originY: 'center',
      fontSize: st.fontSize || 96, fill: st.fill,
      fontFamily: '"Segoe UI Symbol","Noto Sans Symbols 2",sans-serif',
    })
    ;(o as ProtoObject).__kind = 'glyph'
    ;(o as ProtoObject).__label = st.label ?? undefined
  } else {
    const base = { left: st.left, top: st.top, originX: 'center' as const, originY: 'center' as const, fill: st.fill }
    // Ukuran default diskalakan ke kanvas 1254×1254 (dulu 800×1000:
    // lingkaran r48, kotak 112×84, segitiga 104×92, bintang 56/24).
    if (st.shape === 'lingkaran') o = new fabric.Circle({ radius: 60, ...base })
    else if (st.shape === 'kotak') o = new fabric.Rect({ width: 176, height: 105, rx: 22, ry: 22, ...base })
    else if (st.shape === 'segitiga') o = new fabric.Triangle({ width: 163, height: 115, ...base })
    else if (st.shape === 'bintang') o = new fabric.Polygon(starPoints(70, 30), base)
    else o = new fabric.Path(HEART_PATH, base)
    ;(o as ProtoObject).__kind = 'shape'
    ;(o as ProtoObject).__shape = st.shape ?? undefined
    ;(o as ProtoObject).__label = st.label ?? undefined
  }
  styleExtra(o)
  const p = o as ProtoObject
  p.__maskFrame = !!st.mask
  p.__clipBelow = !!st.clipBelow
  if (st.rowId) p.__rowId = st.rowId
  if (st.customName) h.customNames[rowKeyFor(h, o)] = st.customName
  o.set({
    scaleX: st.scaleX || 1, scaleY: st.scaleY || 1, angle: st.angle || 0,
    opacity: typeof st.opacity === 'number' ? st.opacity : 1,
    visible: st.visible !== false,
  })
  p.__hiddenByMenu = st.visible === false
  o.setCoords()
  return o
}

/**
 * Tambah objek ekstra ke kanvas + userStack + layerOrder (tanpa riwayat —
 * pemanggil (editor) yang mencatat history + me-render ulang daftar).
 */
export const addExtraToHandle = (h: ProtoFrameHandle, st: ProtoExtraState, insertAt?: number): fabric.Object => {
  const o = createExtra(h, st)
  h.canvas.add(o)
  if (typeof insertAt === 'number' && insertAt >= 0 && insertAt <= h.userStack.length) {
    h.userStack.splice(insertAt, 0, o)
  } else {
    h.userStack.push(o)
  }
  const ekey = rowKeyFor(h, o)
  if (!h.layerOrder.includes(ekey)) {
    const uIdx = h.userStack.indexOf(o)
    let anchor = -1, after = true
    if (uIdx > 0) {
      anchor = h.layerOrder.indexOf(rowKeyFor(h, h.userStack[uIdx - 1]))
      after = true
    } else if (h.userStack.length > 1) {
      anchor = h.layerOrder.indexOf(rowKeyFor(h, h.userStack[1]))
      after = false
    }
    if (anchor >= 0) h.layerOrder.splice(after ? anchor + 1 : anchor, 0, ekey)
    else {
      const ffi = h.layerOrder.indexOf('frame')
      h.layerOrder.splice(ffi >= 0 ? ffi + 1 : 0, 0, ekey)
    }
  }
  reorderStack(h)
  return o
}

/** Gandakan objek (foto tidak bisa digandakan: hanya ada satu slot foto). */
export const duplicateObject = (h: ProtoFrameHandle, sel: fabric.Object | null): fabric.Object | null => {
  if (!sel || sel === h.photo) return null
  let st: ProtoExtraState
  if (isTextObj(sel)) {
    st = { kind: 'text', ...textProps(sel), label: null, shape: null, rowId: null, opacity: 1, visible: true, mask: false, clipBelow: false } as ProtoExtraState
  } else {
    st = extraState(sel)
  }
  st.left += 26
  st.top += 26
  st.rowId = null
  const srcName = h.customNames[rowKeyFor(h, sel)]
  if (srcName) st.customName = srcName
  const copy = addExtraToHandle(h, st)
  if (srcName && h.customNames[rowKeyFor(h, copy)] !== srcName) {
    h.customNames[rowKeyFor(h, copy)] = srcName
  }
  return copy
}

export const canMask = (h: ProtoFrameHandle, o: fabric.Object | null | undefined): boolean =>
  isUserObj(h, o) && o !== h.photo

export const canClip = (h: ProtoFrameHandle, o: fabric.Object | null | undefined): boolean =>
  canMask(h, o) && !!o && h.layerOrder.indexOf(unitKeyForObj(h, o)) > 0

export const toggleMask = (h: ProtoFrameHandle, o: fabric.Object): void => {
  const p = o as ProtoObject
  p.__maskFrame = !p.__maskFrame
  if (p.__maskFrame) p.__clipBelow = false
  refreshClips(h)
  h.canvas.requestRenderAll()
}

export const toggleClip = (h: ProtoFrameHandle, o: fabric.Object): void => {
  const p = o as ProtoObject
  p.__clipBelow = !p.__clipBelow
  if (p.__clipBelow) p.__maskFrame = false
  refreshClips(h)
  h.canvas.requestRenderAll()
}

export const canMergeDown = (h: ProtoFrameHandle, o: fabric.Object | null | undefined): boolean => {
  if (!isExtraObj(h, o)) return false
  const idx = h.userStack.indexOf(o as fabric.Object)
  if (idx <= 0) return false
  const below = h.userStack[idx - 1]
  return isExtraObj(h, below) && o?.visible !== false && below.visible !== false
}

// ---- Undo/redo: capture / restore ----

/** Snapshot dokumen (port capture prototipe). */
export const captureFrameDoc = (h: ProtoFrameHandle): ProtoFrameDoc => ({
  variant: h.variantKey,
  decor: { stars: h.decor.stars, inner: h.decor.inner },
  filters: { ...h.filterState },
  photo: h.photo ? {
    id: h.photoId ?? '', left: h.photo.left ?? 0, top: h.photo.top ?? 0, scale: h.photo.scaleX ?? 1,
    angle: h.photo.angle || 0, flipX: !!h.photo.flipX, flipY: !!h.photo.flipY,
    opacity: typeof h.photo.opacity === 'number' ? h.photo.opacity : 1,
    visible: h.photo.visible !== false,
  } : null,
  vectorDecor: h.vectorDecor,
  bgVisible: h.bgRect.visible !== false,
  frameHidden: h.frameHidden,
  names: { ...h.customNames },
  visible: {
    name: h.nameText.visible !== false, sub: h.subText.visible !== false,
    title: h.title.visible !== false, titleSub: h.titleSub.visible !== false,
    band: h.band.visible !== false, bandText: h.bandText.visible !== false,
  },
  opacity: {
    name: h.nameText.opacity ?? 1, sub: h.subText.opacity ?? 1, title: h.title.opacity ?? 1,
    titleSub: h.titleSub.opacity ?? 1, bandText: h.bandText.opacity ?? 1,
  },
  name: textProps(h.nameText),
  sub: textProps(h.subText),
  clipFlags: {
    name: { mask: !!(h.nameText as ProtoObject).__maskFrame, clip: !!(h.nameText as ProtoObject).__clipBelow },
    sub: { mask: !!(h.subText as ProtoObject).__maskFrame, clip: !!(h.subText as ProtoObject).__clipBelow },
  },
  title: textProps(h.title),
  titleSub: textProps(h.titleSub),
  bandText: textProps(h.bandText),
  bandFill: (h.band.fill as string) ?? '',
  bgFill: (h.bgRect.fill as string) ?? '',
  frame: h.frameImg ? {
    imageId: (h.frameImg as ProtoObject).__imageId ?? '', left: h.frameImg.left ?? 0, top: h.frameImg.top ?? 0,
    scaleX: h.frameImg.scaleX ?? 1, scaleY: h.frameImg.scaleY ?? 1, opacity: h.frameImg.opacity ?? 1,
  } : null,
  stack: h.userStack.map((o) => {
    if (o === h.photo) return 'photo' as const
    if (o === h.nameText) return 'name' as const
    if (o === h.subText) return 'sub' as const
    return { extra: extraState(o) }
  }),
  order: h.layerOrder.slice(),
  info: {
    temaHeader: textProps(h.temaHeader), temaValue: textProps(h.temaValue),
    hadiahHeader: textProps(h.hadiahHeader), hadiahList: textProps(h.hadiahList),
    biayaHeader: textProps(h.biayaHeader), biayaValue: textProps(h.biayaValue),
    igHeader: textProps(h.igHeader), igValue: textProps(h.igValue),
    dataHeader: textProps(h.dataHeader), dataNameLabel: textProps(h.dataNameLabel),
    dataUsia: textProps(h.dataUsia), dataDomisili: textProps(h.dataDomisili),
    nomorHeader: textProps(h.nomorHeader),
  },
  infoVisible: {
    tema: h.temaValue.visible !== false, hadiah: h.hadiahList.visible !== false,
    biaya: h.biayaValue.visible !== false, infoIg: h.igValue.visible !== false,
  },
  infoOpacity: {
    tema: h.temaValue.opacity ?? 1, hadiah: h.hadiahList.opacity ?? 1,
    biaya: h.biayaValue.opacity ?? 1, infoIg: h.igValue.opacity ?? 1,
  },
})

export interface RestoreFrameDocDeps {
  /** Muat gambar foto dari id (editor: dari photoSources; generate: null). */
  loadPhoto?: (id: string) => Promise<fabric.Image | null>
}

const applyPhotoState = (h: ProtoFrameHandle, p: NonNullable<ProtoFrameDoc['photo']>): void => {
  if (!h.photo) return
  h.photo.set({
    left: p.left, top: p.top, scaleX: p.scale, scaleY: p.scale,
    angle: p.angle, flipX: p.flipX, flipY: p.flipY,
    opacity: typeof p.opacity === 'number' ? p.opacity : 1,
    visible: p.visible !== false,
  })
  h.photo.setCoords()
  applyPhotoFilters(h)
  h.canvas.requestRenderAll()
}

const applyFrameState = (h: ProtoFrameHandle, f: ProtoFrameDoc['frame'], vector: boolean): void => {
  if (h.frameImg) { h.canvas.remove(h.frameImg); h.frameImg = null }
  if (f && h.importedImages[f.imageId]) {
    const frameImg = new fabric.Image(h.importedImages[f.imageId] as HTMLCanvasElement)
    frameImg.set({
      left: f.left, top: f.top, scaleX: f.scaleX, scaleY: f.scaleY,
      opacity: f.opacity, selectable: false, evented: false,
    })
    ;(frameImg as ProtoObject).__imageId = f.imageId
    h.frameImg = frameImg
    h.canvas.add(frameImg)
    h.vectorDecor = false
  } else {
    h.vectorDecor = vector !== false
  }
  ;[h.outerStroke, h.photoStroke].forEach((o) => { o.visible = h.vectorDecor })
  applyFrameVisibility(h)
  applyDecor(h)
  reorderStack(h)
}

/**
 * Pulihkan snapshot (port restore prototipe). Foto diganti hanya bila
 * loader tersedia dan id-nya berbeda; tanpa loader, foto yang ada tetap
 * dipakai dan hanya transform-nya diterapkan.
 */
export const restoreFrameDoc = async (
  h: ProtoFrameHandle, snap: ProtoFrameDoc, deps: RestoreFrameDocDeps = {},
): Promise<void> => {
  if (snap.clipFlags) {
    ;(h.nameText as ProtoObject).__maskFrame = !!snap.clipFlags.name.mask
    ;(h.nameText as ProtoObject).__clipBelow = !!snap.clipFlags.name.clip
    ;(h.subText as ProtoObject).__maskFrame = !!snap.clipFlags.sub.mask
    ;(h.subText as ProtoObject).__clipBelow = !!snap.clipFlags.sub.clip
  }
  if ('bgVisible' in snap) h.bgRect.visible = snap.bgVisible !== false
  if ('frameHidden' in snap) h.frameHidden = !!snap.frameHidden
  if (snap.names) h.customNames = { ...snap.names }
  applyFrameVariant(h, snap.variant)
  h.decor = { stars: snap.decor.stars, inner: snap.decor.inner }
  applyDecor(h)
  if ('frame' in snap) applyFrameState(h, snap.frame, snap.vectorDecor)
  if (snap.visible) {
    h.nameText.visible = snap.visible.name
    h.subText.visible = snap.visible.sub
    // Baris kartu data ikut visibilitas nama; pita nomor ikut nomor.
    for (const o of [h.dataNameLabel, h.dataUsia, h.dataDomisili, h.dataHeader]) o.visible = snap.visible.name
    h.nomorHeader.visible = snap.visible.sub
    h.title.visible = snap.visible.title
    h.titleSub.visible = snap.visible.titleSub
    h.band.visible = snap.visible.band
    h.bandText.visible = snap.visible.bandText
  }
  if (snap.opacity) {
    h.nameText.opacity = snap.opacity.name
    h.subText.opacity = snap.opacity.sub
    for (const o of [h.dataNameLabel, h.dataUsia, h.dataDomisili, h.dataHeader]) o.opacity = snap.opacity.name
    h.nomorHeader.opacity = snap.opacity.sub
    h.title.opacity = snap.opacity.title
    h.titleSub.opacity = snap.opacity.titleSub
    h.bandText.opacity = snap.opacity.bandText
  }
  if (snap.title) applyTextProps(h.title, snap.title)
  if (snap.titleSub) applyTextProps(h.titleSub, snap.titleSub)
  if (snap.bandText) applyTextProps(h.bandText, snap.bandText)
  // Panel info: dokumen lama tanpa info dilewati (objek baru tetap apa adanya).
  if (snap.info) {
    applyTextProps(h.temaHeader, snap.info.temaHeader)
    applyTextProps(h.temaValue, snap.info.temaValue)
    applyTextProps(h.hadiahHeader, snap.info.hadiahHeader)
    applyTextProps(h.hadiahList, snap.info.hadiahList)
    applyTextProps(h.biayaHeader, snap.info.biayaHeader)
    applyTextProps(h.biayaValue, snap.info.biayaValue)
    applyTextProps(h.igHeader, snap.info.igHeader)
    applyTextProps(h.igValue, snap.info.igValue)
    // Kartu data/nomor (§B7): dokumen lama tanpa ini dilewati.
    if (snap.info.dataHeader) applyTextProps(h.dataHeader, snap.info.dataHeader)
    if (snap.info.dataNameLabel) applyTextProps(h.dataNameLabel, snap.info.dataNameLabel)
    if (snap.info.dataUsia) applyTextProps(h.dataUsia, snap.info.dataUsia)
    if (snap.info.dataDomisili) applyTextProps(h.dataDomisili, snap.info.dataDomisili)
    if (snap.info.nomorHeader) applyTextProps(h.nomorHeader, snap.info.nomorHeader)
  }
  if (snap.infoVisible) {
    const setUnitVisible = (objs: fabric.Object[], v: boolean) => { objs.forEach((o) => { o.visible = v }) }
    setUnitVisible([h.temaHeader, h.temaValue], snap.infoVisible.tema)
    setUnitVisible([h.hadiahHeader, h.hadiahList], snap.infoVisible.hadiah)
    setUnitVisible([h.biayaHeader, h.biayaValue], snap.infoVisible.biaya)
    setUnitVisible([h.igHeader, h.igValue], snap.infoVisible.infoIg)
  }
  if (snap.infoOpacity) {
    const setUnitOpacity = (objs: fabric.Object[], v: number) => { objs.forEach((o) => { o.opacity = v }) }
    setUnitOpacity([h.temaHeader, h.temaValue], snap.infoOpacity.tema)
    setUnitOpacity([h.hadiahHeader, h.hadiahList], snap.infoOpacity.hadiah)
    setUnitOpacity([h.biayaHeader, h.biayaValue], snap.infoOpacity.biaya)
    setUnitOpacity([h.igHeader, h.igValue], snap.infoOpacity.infoIg)
  }
  if (snap.bandFill) h.band.set('fill', snap.bandFill)
  if (snap.bgFill) { h.bgRect.set('fill', snap.bgFill); syncCanvasBg(h) }
  h.filterState = { ...snap.filters }
  // Hapus ekstra lama, pertahankan foto/nama/keterangan.
  for (const o of h.userStack.slice()) {
    if (o !== h.photo && o !== h.nameText && o !== h.subText) h.canvas.remove(o)
  }
  applyTextProps(h.nameText, snap.name)
  applyTextProps(h.subText, snap.sub)
  const newStack: fabric.Object[] = []
  for (const entry of snap.stack) {
    if (entry === 'photo') { if (h.photo) newStack.push(h.photo) }
    else if (entry === 'name') newStack.push(h.nameText)
    else if (entry === 'sub') newStack.push(h.subText)
    else {
      // Ekstra image tanpa byte di sesi ini dilewati (batas restore).
      if (entry.extra.kind === 'image' && !h.importedImages[entry.extra.imageId ?? '']) continue
      const o = createExtra(h, entry.extra)
      h.canvas.add(o)
      newStack.push(o)
    }
  }
  h.userStack = newStack
  if (snap.order && snap.order.length) {
    h.layerOrder = snap.order.filter((k) => {
      if (k === 'photo') return !!h.photo
      if (FRAME_DEFAULT_ORDER.includes(k)) return true
      return h.userStack.some((o) => rowKeyFor(h, o) === k)
    })
  } else {
    const uk = h.userStack.map((o) => rowKeyFor(h, o))
    const nb = FRAME_DEFAULT_ORDER.filter((k) => !uk.includes(k))
    const at = nb.indexOf('frame') + 1
    nb.splice(at < 0 ? nb.length : at, 0, ...uk)
    h.layerOrder = nb
  }
  sanitizeOrder(h)
  reorderStack(h)
  h.canvas.discardActiveObject()
  if (!snap.photo && h.photo) {
    const gone = h.photo
    h.canvas.remove(gone)
    h.photo = null
    h.userStack = h.userStack.filter((o) => o !== gone)
    reorderStack(h)
  }
  if (snap.photo && (!h.photo || snap.photo.id !== h.photoId)) {
    const img = deps.loadPhoto ? await deps.loadPhoto(snap.photo.id) : null
    if (img && snap.photo.id) {
      setFramePhoto(h, img, snap.photo.id)
      syncUserStack(h)
      reorderStack(h)
      clampFramePhoto(h)
      applyPhotoState(h, snap.photo)
    }
  } else if (snap.photo) {
    applyPhotoState(h, snap.photo)
  }
  if (snap.visible) {
    ;(h.nameText as ProtoObject).__hiddenByMenu = !snap.visible.name
    ;(h.subText as ProtoObject).__hiddenByMenu = !snap.visible.sub
    ;(h.title as ProtoObject).__hiddenByMenu = !snap.visible.title
    ;(h.titleSub as ProtoObject).__hiddenByMenu = !snap.visible.titleSub
    ;(h.band as ProtoObject).__hiddenByMenu = !snap.visible.band
    ;(h.bandText as ProtoObject).__hiddenByMenu = !snap.visible.bandText
  }
  if (snap.infoVisible) {
    const setUnitHidden = (objs: fabric.Object[], v: boolean) => {
      objs.forEach((o) => { (o as ProtoObject).__hiddenByMenu = !v })
    }
    setUnitHidden([h.temaHeader, h.temaValue], snap.infoVisible.tema)
    setUnitHidden([h.hadiahHeader, h.hadiahList], snap.infoVisible.hadiah)
    setUnitHidden([h.biayaHeader, h.biayaValue], snap.infoVisible.biaya)
    setUnitHidden([h.igHeader, h.igValue], snap.infoVisible.infoIg)
  }
  if (snap.photo && h.photo) (h.photo as ProtoObject).__hiddenByMenu = !snap.photo.visible
  if ('bgVisible' in snap) (h.bgRect as ProtoObject).__hiddenByMenu = !snap.bgVisible
  if ('frameHidden' in snap) frameObjs(h).forEach((o) => { (o as ProtoObject).__hiddenByMenu = !!snap.frameHidden })
  h.canvas.requestRenderAll()
  syncCanvasBg(h)
}
