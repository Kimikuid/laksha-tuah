/**
 * Definisi desain Poster Pemenang mesin prototipe (Fase 2, ENGINE-REPLACE
 * §C): kanvas 1080×1350 (sama master lama), foto dalam bingkai ARCH
 * (hanya poster pemenang — Frame Peserta tetap rounded-rectangle), teks
 * predikat melengkung per huruf (arc Cinzel, definisi + metrik tinta dari
 * arcdef master lama, ditanam di kode), plakat nama maroon, artwork raster
 * hasil ekstraksi master (public/templates/proto/poster-*.png).
 *
 * Geometri terukur dari master-winner-single-frame.psd (36 layer):
 * foto_clip_arch/foto 140,195 800×834 (arch: pusat 540,595 r=400),
 * frame_arch 118,173 844×858, plaque_nama 94,1029 891×240,
 * logo_lt 498,6 84×56, arcdef center [540,595] radius 462 span 122
 * fontSize 80 Cinzel #7c1d3e, nama_anak EB Garamond 82 #f2c94c,
 * judul Laksha/Tuah EB Garamond 36, subjudul Montserrat-Bold 12.
 */
import { fabric } from 'fabric'
import type { PhotoFit } from '../../types'
import { computeArcLetters, type ArcDef, type ArcLetter } from '../psdEngine'
import { fontStackForFamily } from './fonts'
import type { ProtoObject } from './frameDesign'

export const POSTER_W = 1080
export const POSTER_H = 1350
export const POSTER_PHOTO = { x: 140, y: 195, w: 800, h: 834 }
/** Arch foto: setengah lingkaran atas (pusat = pusat arc predikat). */
export const POSTER_ARCH = { cx: 540, cy: 595, r: 400 }
export const POSTER_BG = '#fffdf8'
export const POSTER_MAX_ZOOM_PCT = 350

/** Definisi arc predikat — persis arcdef_predikat_juara master lama. */
export const POSTER_ARC_DEF: ArcDef = {
  key: 'predikat_juara', center: [540, 595], radius: 462, span: 122,
  fontSize: 80, font: 'Cinzel', psdFont: 'Cinzel-Regular', weight: 400,
  color: '#7c1d3e', spaceWidth: 0.55,
  metrics: {"0":{"ix0":5,"iy0":-57,"w":38,"h":58},"1":{"ix0":4,"iy0":-58,"w":19,"h":58},"2":{"ix0":4,"iy0":-57,"w":38,"h":57},"3":{"ix0":4,"iy0":-58,"w":31,"h":61},"4":{"ix0":3,"iy0":-58,"w":39,"h":58},"5":{"ix0":4,"iy0":-58,"w":30,"h":61},"6":{"ix0":5,"iy0":-59,"w":36,"h":60},"7":{"ix0":2,"iy0":-56,"w":35,"h":57},"8":{"ix0":4,"iy0":-57,"w":36,"h":58},"9":{"ix0":4,"iy0":-57,"w":36,"h":61},"A":{"ix0":-1,"iy0":-58,"w":59,"h":58},"B":{"ix0":4,"iy0":-56,"w":39,"h":56},"C":{"ix0":4,"iy0":-57,"w":53,"h":58},"D":{"ix0":4,"iy0":-56,"w":57,"h":56},"E":{"ix0":4,"iy0":-58,"w":39,"h":58},"F":{"ix0":4,"iy0":-58,"w":34,"h":58},"G":{"ix0":4,"iy0":-57,"w":58,"h":58},"H":{"ix0":4,"iy0":-56,"w":57,"h":56},"I":{"ix0":4,"iy0":-56,"w":19,"h":56},"J":{"ix0":1,"iy0":-56,"w":22,"h":72},"K":{"ix0":4,"iy0":-56,"w":50,"h":56},"L":{"ix0":4,"iy0":-56,"w":39,"h":56},"M":{"ix0":1,"iy0":-58,"w":73,"h":59},"N":{"ix0":3,"iy0":-58,"w":61,"h":59},"O":{"ix0":5,"iy0":-57,"w":59,"h":58},"P":{"ix0":4,"iy0":-56,"w":39,"h":56},"Q":{"ix0":4,"iy0":-57,"w":103,"h":76},"R":{"ix0":4,"iy0":-56,"w":51,"h":56},"S":{"ix0":4,"iy0":-57,"w":30,"h":58},"T":{"ix0":1,"iy0":-58,"w":47,"h":58},"U":{"ix0":4,"iy0":-56,"w":55,"h":57},"V":{"ix0":-1,"iy0":-56,"w":61,"h":58},"W":{"ix0":-1,"iy0":-57,"w":81,"h":58},"X":{"ix0":-1,"iy0":-56,"w":55,"h":56},"Y":{"ix0":-1,"iy0":-56,"w":55,"h":56},"Z":{"ix0":4,"iy0":-58,"w":46,"h":58},"-":{"ix0":2,"iy0":-25,"w":26,"h":4},"'":{"ix0":2,"iy0":-57,"w":8,"h":17},"&":{"ix0":2,"iy0":-57,"w":57,"h":58},".":{"ix0":3,"iy0":-8,"w":8,"h":8},",":{"ix0":3,"iy0":-7,"w":9,"h":14},"/":{"ix0":0,"iy0":-57,"w":32,"h":58},"(":{"ix0":7,"iy0":-59,"w":18,"h":67},")":{"ix0":2,"iy0":-59,"w":18,"h":67}},
}

export interface PosterArcLetter extends ArcLetter { fontSize: number }

/**
 * Huruf arc untuk satu predikat. Busur sama seperti master (span 122°);
 * predikat lebih panjang dari "BEST OF THE BEST" (bobot 14,65) font-nya
 * mengecil sebanding supaya huruf tidak saling menabrak — master lama
 * membiarkannya bertumpuk. Metrik tinta diskala mengikuti font.
 */
export const posterArcLetters = (predicate: string): PosterArcLetter[] => {
  const clean = (predicate || '').trim().toUpperCase() || 'PEMENANG'
  const spaceW = POSTER_ARC_DEF.spaceWidth ?? 0.55
  let totalW = 0
  for (const ch of clean) totalW += ch === ' ' ? spaceW : 1
  const scale = totalW > 14.65 ? Math.max(0.5, 14.65 / totalW) : 1
  const fontSize = Math.round(POSTER_ARC_DEF.fontSize * scale)
  const letters = computeArcLetters(POSTER_ARC_DEF, clean, (ch) => {
    const m = POSTER_ARC_DEF.metrics?.[ch]
    if (!m) return null
    return { ix0: m.ix0 * scale, iy0: m.iy0 * scale, w: m.w * scale, h: m.h * scale }
  })
  return letters.map((l) => ({ ...l, fontSize }))
}

/** Titik di dalam bentuk arch foto? (kotak foto + setengah lingkaran atas) */
export const pointInPosterArch = (x: number, y: number): boolean => {
  const { x: bx, y: by, w, h } = POSTER_PHOTO
  if (x < bx || x > bx + w || y < by || y > by + h) return false
  if (y >= POSTER_ARCH.cy) return true
  const dx = x - POSTER_ARCH.cx
  const dy = y - POSTER_ARCH.cy
  return dx * dx + dy * dy <= POSTER_ARCH.r * POSTER_ARCH.r
}

/** Path SVG arch (koordinat kanvas) untuk clipPath Fabric + mask PSD. */
export const posterArchPath = (): string => {
  const { x, y, w, h } = POSTER_PHOTO
  const { cy, r } = POSTER_ARCH
  return `M ${x} ${y + h} L ${x} ${cy} A ${r} ${r} 0 0 1 ${x + w} ${cy} L ${x + w} ${y + h} Z`
}

export const makePosterArchClip = (): fabric.Path => {
  const p = new fabric.Path(posterArchPath(), { absolutePositioned: true })
  // Stub test + objectRects membaca left/top/width/height clip.
  p.set({ left: POSTER_PHOTO.x, top: POSTER_PHOTO.y, width: POSTER_PHOTO.w, height: POSTER_PHOTO.h })
  return p
}

/** Artwork raster ekstraksi master (urutan bawah → atas mengikuti master). */
export interface PosterArtworkDef { key: string; file: string; left: number; top: number; width: number; height: number }
export const POSTER_ARTWORK: PosterArtworkDef[] = [
  { key: 'bg_base', file: 'poster-bg_base.png', left: 0, top: 0, width: 1080, height: 1350 },
  { key: 'leaves_tl', file: 'poster-leaves_tl.png', left: 0, top: 0, width: 340, height: 300 },
  { key: 'leaves_tr', file: 'poster-leaves_tr.png', left: 740, top: 0, width: 340, height: 300 },
  { key: 'leaves_bl', file: 'poster-leaves_bl.png', left: 0, top: 1050, width: 340, height: 300 },
  { key: 'leaves_br', file: 'poster-leaves_br.png', left: 740, top: 1050, width: 340, height: 300 },
  { key: 'deco_stars', file: 'poster-deco_stars.png', left: 40, top: 60, width: 1000, height: 420 },
  { key: 'deco_chevron', file: 'poster-deco_chevron.png', left: 60, top: 640, width: 960, height: 280 },
  { key: 'frame_arch', file: 'poster-frame_arch.png', left: 118, top: 173, width: 844, height: 858 },
  { key: 'logo_lt', file: 'poster-logo_lt.png', left: 498, top: 6, width: 84, height: 56 },
  { key: 'plaque_nama', file: 'poster-plaque_nama.png', left: 94, top: 1029, width: 891, height: 240 },
]
/** Unit layer poster (bawah → atas) — cermin urutan master. */
export const POSTER_DEFAULT_ORDER = [
  'bg_base', 'leaves', 'deco', 'photo', 'frame_arch', 'logo_lt', 'plaque_nama',
  'arc', 'judul', 'nama', 'data',
]
export const POSTER_UNIT_LABELS: Record<string, string> = {
  bg_base: 'Latar', leaves: 'Daun emas', deco: 'Dekorasi bintang',
  photo: 'Foto', frame_arch: 'Bingkai arch', logo_lt: 'Logo LT',
  plaque_nama: 'Plakat nama', arc: 'Predikat melengkung', judul: 'Judul',
  nama: 'Nama pemenang', data: 'Data tersembunyi',
}
/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const POSTER_TEXT_UNITS = ['nama_anak', 'predikat_juara', 'judul', 'subjudul'] as const

export interface PosterInput {
  photoDataUrl?: string
  photoId?: string
  name: string
  predicate: string
  nomor?: string
  kategori?: string
  tema?: string
  usia?: string
  domisili?: string
  layerFonts?: Record<string, string>
  photoFit?: PhotoFit
}

/** Dokumen edit poster tersimpan (urutan + unit tersembunyi). */
export interface ProtoPosterDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
}

export interface ProtoPosterHandle {
  canvas: fabric.Canvas
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  photo: fabric.Image | null
  photoId: string | null
  arcTexts: fabric.Text[]
  judulLaksha: fabric.Text
  judulTuah: fabric.Text
  subjudul: fabric.Text
  nameText: fabric.Textbox
  hiddenTexts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: PosterInput
  dispose: () => void
}

/**
 * Objek Fabric satu huruf arc. computeArcLetters memberi (tx,ty) = origin
 * baseline PSD; Fabric menempatkan teks dari kiri-atas kotak (tinta huruf
 * Cinzel 80px mulai ~6px dari kiri, ~15px dari atas kotak — terukur di
 * harness napi). Origin Fabric digeser agar kotak tinta jatuh persis di
 * posisi master; tanpa geser ini huruf turun ~64px menabrak bingkai arch.
 */
export const arcTextObject = (l: PosterArcLetter, family: string): fabric.Text => {
  const scale = l.fontSize / 80
  const dx = l.ink.ix0 - 6 * scale
  const dy = l.ink.iy0 - 15 * scale
  const t = new fabric.Text(l.ch, {
    left: l.tx + l.cos * dx - l.sin * dy,
    top: l.ty + l.sin * dx + l.cos * dy,
    angle: (l.angle * 180) / Math.PI,
    fontFamily: family, fontSize: l.fontSize, fontWeight: 400,
    fill: POSTER_ARC_DEF.color, selectable: false, evented: false,
  })
  ;(t as ProtoObject).__kind = 'arc'
  return t
}

const deco = <T extends fabric.Object>(obj: T): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  return obj
}

const posterFont = (unit: string, fallback: string, layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[unit]
  return override ? fontStackForFamily(override) : fallback
}

/**
 * Tata nama di plakat: maks 2 baris, font mengecil dari 82 sampai tiap
 * baris muat lebar plakat (700px, bebas hati di tepi). `measure` di-inject supaya logika
 * murni bisa diuji tanpa canvas; default perkiraan EB Garamond.
 */
export const posterNameLayout = (
  name: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.46,
): { lines: string[]; fontSize: number } => {
  const clean = (name || 'Nama Pemenang').trim().replace(/\s+/g, ' ')
  const maxW = 700
  for (let size = 82; size >= 34; size -= 4) {
    if (measure(clean, size) <= maxW) return { lines: [clean], fontSize: size }
    // Coba pecah 2 baris di spasi terdekat tengah.
    const words = clean.split(' ')
    if (words.length > 1) {
      let best: [string, string] | null = null
      let bestDiff = Infinity
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' ')
        const b = words.slice(i).join(' ')
        const diff = Math.abs(measure(a, size) - measure(b, size))
        if (diff < bestDiff) { bestDiff = diff; best = [a, b] }
      }
      if (best && measure(best[0], size) <= maxW && measure(best[1], size) <= maxW) {
        return { lines: best, fontSize: size }
      }
    }
  }
  return { lines: [clean], fontSize: 34 }
}

/** Ukur teks dengan canvas 2D browser bila ada (font asli termuat). */
const canvasMeasure = (family: string) => (text: string, fontSize: number): number => {
  try {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    if (!ctx) return text.length * fontSize * 0.46
    ctx.font = `${fontSize}px ${family}`
    return ctx.measureText(text).width
  } catch {
    return text.length * fontSize * 0.46
  }
}

const hiddenText = (text: string, left: number, top: number, fontFamily: string, fontSize: number, fontWeight = 400): fabric.Text => {
  const t = new fabric.Text(text || '-', {
    left, top, fontFamily, fontSize, fontWeight, fill: '#7c1d3e',
    selectable: false, evented: false, visible: false,
  })
  ;(t as ProtoObject).__hiddenByMenu = true
  return t
}

/**
 * Bangun objek poster di kanvas. Artwork raster dipasang bila diberikan
 * (createProtoPoster memuatnya dari situs); tanpa artwork, latar krem +
 * teks + foto tetap terbentuk (dipakai test).
 */
export const buildProtoPoster = (
  canvas: fabric.Canvas,
  input: PosterInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoPosterDoc,
): ProtoPosterHandle => {
  canvas.backgroundColor = POSTER_BG
  const bgRect = deco(new fabric.Rect({ left: 0, top: 0, width: POSTER_W, height: POSTER_H, fill: POSTER_BG }))
  ;(bgRect as ProtoObject).__kind = 'bg'
  canvas.add(bgRect)

  // bgRect hanya cadangan bila artwork bg_base tidak termuat — bila ada,
  // sembunyikan agar tidak menutupi objek lain setelah reorder layer.
  if (artwork.bg_base) bgRect.visible = false
  const artworkObjs: Record<string, fabric.Image> = {}
  for (const def of POSTER_ARTWORK) {
    const img = artwork[def.key]
    if (!img) continue
    img.set({
      left: def.left, top: def.top,
      scaleX: def.width / (img.width || def.width),
      scaleY: def.height / (img.height || def.height),
      selectable: false, evented: false,
    })
    ;(img as ProtoObject).__kind = def.key
    artworkObjs[def.key] = img
    canvas.add(img)
  }

  // Judul di atas logo (posisi master: Laksha 437,52 / Tuah 560,52 / sub 456,82).
  const judulFamily = posterFont('judul', '"EB Garamond", serif', input.layerFonts)
  const judulLaksha = deco(new fabric.Text('Laksha', {
    left: 437, top: 52, fontFamily: judulFamily, fontSize: 36, fill: '#a87b1f',
  }))
  const judulTuah = deco(new fabric.Text('Tuah', {
    left: 560, top: 52, fontFamily: judulFamily, fontSize: 36, fill: '#7c1d3e',
  }))
  const subjudul = deco(new fabric.Text('P H O T O   C O N T E S T', {
    left: 540, top: 90, originX: 'center',
    fontFamily: posterFont('subjudul', 'Montserrat, sans-serif', input.layerFonts),
    fontWeight: 700, fontSize: 12, fill: '#221a42',
  }))

  // Predikat melengkung per huruf: posisi/rotasi dari computeArcLetters.
  // Objek fabric.Text per huruf, origin kiri-atas di (tx,ty) — sama dengan
  // transform layer arc_* master (jangkar = origin teks).
  const arcFamily = posterFont('predikat_juara', 'Cinzel, serif', input.layerFonts)
  const arcTexts = posterArcLetters(input.predicate).map((l) => arcTextObject(l, arcFamily))

  // Nama di plakat (94,1029 891×240): tengah, maks 2 baris.
  const nameFamily = posterFont('nama_anak', '"EB Garamond", serif', input.layerFonts)
  const layout = posterNameLayout(input.name, canvasMeasure(nameFamily))
  const nameText = new fabric.Textbox(layout.lines.join('\n'), {
    left: 540, top: layout.lines.length > 1 ? 1073 : 1105, width: 700,
    originX: 'center', textAlign: 'center', padding: 0,
    fontFamily: nameFamily, fontSize: layout.fontSize, fill: '#f2c94c',
    lineHeight: 1.15, lockScalingFlip: true, lockRotation: true,
  })
  ;(nameText as ProtoObject).__kind = 'nama'

  // Data tersembunyi paritas master (hidden di PSD + editor).
  const hiddenTexts: Record<string, fabric.Text> = {
    arcdef_predikat_juara: hiddenText(JSON.stringify(POSTER_ARC_DEF), 20, 20, 'Montserrat, sans-serif', 16),
    predikat_juara: hiddenText((input.predicate || '').toUpperCase(), 858, 1322, '"EB Garamond", serif', 24),
    nomor_peserta: hiddenText(input.nomor || '', 426, 1230, 'Poppins, sans-serif', 26, 700),
    kategori: hiddenText(input.kategori || '', 562, 1230, 'Poppins, sans-serif', 26, 700),
    tema_event: hiddenText(input.tema || '', 18, 1304, '"Dancing Script", cursive', 16, 700),
    usia: hiddenText(input.usia || '', 18, 1322, 'Montserrat, sans-serif', 16, 700),
    domisili: hiddenText(input.domisili || '', 898, 1304, 'Montserrat, sans-serif', 16, 700),
  }

  const handle: ProtoPosterHandle = {
    canvas, bgRect, artwork: artworkObjs, photo: null, photoId: null,
    arcTexts, judulLaksha, judulTuah, subjudul, nameText, hiddenTexts,
    layerOrder: [...POSTER_DEFAULT_ORDER],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input,
    dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => POSTER_DEFAULT_ORDER.includes(k))
    handle.layerOrder = [...known, ...POSTER_DEFAULT_ORDER.filter((k) => !known.includes(k))]
  }
  canvas.add(...arcTexts, judulLaksha, judulTuah, subjudul, nameText, ...Object.values(hiddenTexts))
  applyPosterLayerOrder(handle)
  return handle
}

/** Objek per unit layer poster (bawah → atas di dalam unit). */
export const posterUnitObjs = (h: ProtoPosterHandle, key: string): fabric.Object[] => {
  switch (key) {
    case 'bg_base': return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
    case 'leaves': return ['leaves_tl', 'leaves_tr', 'leaves_bl', 'leaves_br'].flatMap((k) => (h.artwork[k] ? [h.artwork[k]] : []))
    case 'deco': return ['deco_stars', 'deco_chevron'].flatMap((k) => (h.artwork[k] ? [h.artwork[k]] : []))
    case 'photo': return h.photo ? [h.photo] : []
    case 'frame_arch': return h.artwork.frame_arch ? [h.artwork.frame_arch] : []
    case 'logo_lt': return h.artwork.logo_lt ? [h.artwork.logo_lt] : []
    case 'plaque_nama': return h.artwork.plaque_nama ? [h.artwork.plaque_nama] : []
    case 'arc': return h.arcTexts
    case 'judul': return [h.judulLaksha, h.judulTuah, h.subjudul]
    case 'nama': return [h.nameText]
    case 'data': return Object.values(h.hiddenTexts)
    default: return []
  }
}

/** Susun ulang kanvas mengikuti layerOrder + hiddenUnits. */
export const applyPosterLayerOrder = (h: ProtoPosterHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of posterUnitObjs(h, key)) {
      if (key !== 'data') o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

// ---- Foto arch ----

export const stylePosterPhoto = (img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: makePosterArchClip(),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = 'photo'
  return img
}

const extents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}
export const posterCoverScale = (photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.max(POSTER_PHOTO.w / e.w, POSTER_PHOTO.h / e.h)
}
export const posterMinScale = (photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.min(POSTER_PHOTO.w / e.w, POSTER_PHOTO.h / e.h)
}
export const posterMinZoomPct = (h: ProtoPosterHandle): number =>
  h.photo ? Math.max(10, Math.floor((posterMinScale(h.photo) / posterCoverScale(h.photo)) * 100)) : 100
export const posterZoomPct = (h: ProtoPosterHandle): number =>
  h.photo ? Math.round(((h.photo.scaleX ?? 1) / posterCoverScale(h.photo)) * 100) : 100

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

export const clampPosterPhoto = (h: ProtoPosterHandle): void => {
  const photo = h.photo
  if (!photo) return
  const lo = posterMinScale(photo)
  const hi = (posterCoverScale(photo) * POSTER_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const dx = clampAxis(bb.left, bb.width, POSTER_PHOTO.x, POSTER_PHOTO.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, POSTER_PHOTO.y, POSTER_PHOTO.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

/** Cover-fit foto ke tengah kotak arch; jaga bbox di dalam dokumen. */
export const fitPosterPhoto = (h: ProtoPosterHandle): void => {
  const photo = h.photo
  if (!photo) return
  const scale = posterCoverScale(photo)
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(
    new fabric.Point(POSTER_PHOTO.x + POSTER_PHOTO.w / 2, POSTER_PHOTO.y + POSTER_PHOTO.h / 2), 'center', 'center')
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  let dx = 0, dy = 0
  if (bb.width <= POSTER_W) {
    if (bb.left < 0) dx = -bb.left
    else if (bb.left + bb.width > POSTER_W) dx = POSTER_W - (bb.left + bb.width)
  }
  if (bb.height <= POSTER_H) {
    if (bb.top < 0) dy = -bb.top
    else if (bb.top + bb.height > POSTER_H) dy = POSTER_H - (bb.top + bb.height)
  }
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const setPosterPhoto = (h: ProtoPosterHandle, img: fabric.Image, id: string): void => {
  if (h.photo) h.canvas.remove(h.photo)
  h.photo = img
  h.photoId = id
  stylePosterPhoto(img)
  h.canvas.add(img)
  applyPosterLayerOrder(h)
}

export const setPosterZoomPct = (h: ProtoPosterHandle, pct: number): void => {
  const photo = h.photo
  if (!photo) return
  const clamped = Math.min(POSTER_MAX_ZOOM_PCT, Math.max(posterMinZoomPct(h), pct))
  const center = photo.getCenterPoint()
  const newScale = (posterCoverScale(photo) * clamped) / 100
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  clampPosterPhoto(h)
  h.canvas.requestRenderAll()
}

/** Ganti predikat live di editor: bangun ulang huruf arc. */
export const setPosterPredicate = (h: ProtoPosterHandle, predicate: string): void => {
  for (const t of h.arcTexts) h.canvas.remove(t)
  const family = posterFont('predikat_juara', 'Cinzel, serif', h.input.layerFonts)
  h.arcTexts = posterArcLetters(predicate).map((l) => arcTextObject(l, family))
  h.hiddenTexts.predikat_juara.set({ text: predicate.toUpperCase() })
  h.canvas.add(...h.arcTexts)
  applyPosterLayerOrder(h)
}

/** Ganti nama live di editor: tata ulang plakat (maks 2 baris). */
export const setPosterName = (h: ProtoPosterHandle, name: string): void => {
  const family = posterFont('nama_anak', '"EB Garamond", serif', h.input.layerFonts)
  const layout = posterNameLayout(name, canvasMeasure(family))
  h.nameText.set({
    text: layout.lines.join('\n'), fontSize: layout.fontSize,
    top: layout.lines.length > 1 ? 1073 : 1105,
  })
  h.nameText.initDimensions()
  h.canvas.requestRenderAll()
}
