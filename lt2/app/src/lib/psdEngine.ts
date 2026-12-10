import { readPsd, writePsd, type Layer, type Psd } from 'ag-psd'
import type { PhotoFit } from '../types'
import { synthesizeTxt2 } from './protoEngine/txt2'
import {
  BUILTIN_FONT_FILES,
  ensureFontLoaded,
  ensureRegistryFonts,
  fontStackFor,
  genericFallbackForFamily,
  getCachedFonts,
  normalizeFamilyName,
} from './fonts'
import type { FontEntry } from './fonts'

export interface PsdLayer {
  name: string
  kind: 'group' | 'text' | 'smart' | 'raster'
  text: string
  /** Nama font PSD layer ini (dari layer.text.style.font.name). */
  font?: string
  bounds: { x: number; y: number; width: number; height: number }
}

export interface PsdValues {
  [layerName: string]: string
}

export interface PsdPhoto {
  layerName: string
  dataUrl: string
  /** Penyesuaian live-edit v1: geser + zoom foto di dalam kotak fotonya. */
  fit?: PhotoFit
}

/**
 * Penyesuaian foto default (seperti generate biasa: terpusat, tanpa zoom).
 * `dx`/`dy` = geser sebagai fraksi lebar/tinggi kotak foto (-0.5..0.5);
 * `zoom` = pengali skala cover-fit. Batas bawah default 1 (foto selalu
 * menutupi kotak), tapi editor boleh melonggarkan sampai lantai
 * `minZoomForFit` — zoom di mana seluruh foto terlihat utuh di dalam kotak.
 */
export const defaultPhotoFit = (): PhotoFit => ({ dx: 0, dy: 0, zoom: 1 })

/**
 * Batas aman penyesuaian foto: geser maks setengah kotak, zoom `minZoom`..3x.
 * `minZoom` default 1 (perilaku lama: foto selalu menutupi kotak). Editor
 * Fabric meneruskan lantai dari `minZoomForFit` supaya foto boleh mengecil
 * sampai terlihat utuh — render aman karena `drawPsdPhoto` menghapus kotak
 * foto contoh bila foto tidak menutupi kotak.
 */
export const clampPhotoFit = (fit: PhotoFit, minZoom = 1): PhotoFit => {
  const num = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback)
  const floor = Number.isFinite(minZoom) ? Math.max(0.05, Math.min(1, minZoom)) : 1
  return {
    dx: Math.max(-0.5, Math.min(0.5, num(fit.dx, 0))),
    dy: Math.max(-0.5, Math.min(0.5, num(fit.dy, 0))),
    zoom: Math.max(floor, Math.min(3, num(fit.zoom, 1))),
  }
}

/**
 * Lantai zoom terendah sebuah foto di dalam kotak: zoom di mana seluruh foto
 * terlihat utuh (contain-fit) relatif terhadap cover-fit. Selalu <= 1.
 * Foto persegi di kotak persegi → 1; foto lanskap di kotak potret → kecil.
 */
export const minZoomForFit = (
  imgWidth: number,
  imgHeight: number,
  box: { width: number; height: number },
): number => {
  if (!imgWidth || !imgHeight || !box.width || !box.height) return 1
  const cover = Math.max(box.width / imgWidth, box.height / imgHeight)
  const contain = Math.min(box.width / imgWidth, box.height / imgHeight)
  if (!cover || !contain) return 1
  return Math.min(1, contain / cover)
}

/**
 * Posisi + ukuran gambar hasil cover-fit di dalam kotak foto, dengan
 * penyesuaian live-edit. Dipakai drawPsdPhoto, photoCanvas, dan
 * photoCanvasClipped supaya PNG dan PSD memakai matematika yang sama.
 *
 * Catatan: clamp di sini hanya penjaga degenerat (zoom >= 0.05) — BUKAN
 * lantai 1. Lantai sebenarnya ditegakkan editor lewat `clampPhotoFit` saat
 * fit dibuat/disimpan; jalur render tidak tahu ukuran asli foto, jadi ia
 * harus menghormati zoom < 1 yang sudah divalidasi editor (dengan erase
 * kotak foto contoh di `drawPsdPhoto`).
 */
export const fittedPhotoRect = (
  imgWidth: number,
  imgHeight: number,
  box: PsdLayer['bounds'],
  fit?: PhotoFit,
): { x: number; y: number; width: number; height: number } => {
  const f = clampPhotoFit(fit ?? defaultPhotoFit(), 0.05)
  const w = Math.max(1, Math.round(box.width))
  const h = Math.max(1, Math.round(box.height))
  const scale = Math.max(w / imgWidth, h / imgHeight) * f.zoom
  const iw = imgWidth * scale
  const ih = imgHeight * scale
  return {
    x: (w - iw) / 2 + f.dx * w,
    y: (h - ih) / 2 + f.dy * h,
    width: iw,
    height: ih,
  }
}

/* ============================================================================
 * CLIP BENTUK & TEKS MELENGKUNG — master benaran (2026-12-04)
 *
 * Dua fitur yang dulu diklaim mustahil di engine lt2 — DIBUKTIKAN BISA lewat
 * probe Node (ag-psd 34.2.3 + @napi-rs/canvas), BUKAN dari klaim laporan v2:
 *
 * 1. CLIP FOTO MENGIKUTI BENTUK (mis. arch): TIGA mekanisme yang saling
 *    menguatkan, semuanya teruji round-trip writePsd → readPsd:
 *    a. PIKSEL PRE-CLIP — foto di-cover-fit lalu di-mask dengan bentuk
 *       (destination-in) SEBELUM disisipkan, jadi piksel layer-nya sendiri
 *       sudah berbentuk arch; tampil benar di viewer mana pun, tanpa
 *       bergantung pada mask/clipping PSD.
 *    b. LAYER MASK (`layer.mask`) — siluet bentuk disimpan sebagai mask
 *       user (channel -2). Probe 1a: mask bertahan di writePsd (nilainya
 *       di kanal RGB saat dibaca ulang: 255 di dalam, 0 di luar).
 *       Klaim v2 bahwa "mask ag-psd tidak bertahan" SALAH — probe lama
 *       memakai `additionalInfo.mask`, bukan `layer.mask`.
 *    c. CLIPPING GROUP (`layer.clipping = true`) — flag ini dibaca/ditulis
 *       ag-psd sebagai 1 byte dan round-trip (probe 1b); Photoshop
 *       memotong layer ke layer dasar di bawahnya sesuai spesifikasi PSD.
 *    Bentuk clip DIDEFINISIKAN DI MASTER, bukan hardcode di engine: layer
 *    raster (biasanya hidden) bernama `<nama_foto>_clip_arch` (atau
 *    `<nama_foto>_clip`) — kanvas alpha-nya = bentuk clip, bounds-nya =
 *    kotak foto. Template lain tinggal menambah layer seperti itu.
 *
 * 2. TEKS MELENGKUNG DINAMIS: warp ag-psd TIDAK dipakai — ag-psd tidak
 *    me-raster teks sama sekali (tidak ada fillText di bundle-nya) dan
 *    writePsd({invalidateTextLayers:true}) membuang blok Txt2 tempat warp
 *    tinggal. Yang dipakai: huruf per huruf sebagai layer teks berotasi
 *    (pola v2 yang terbukti), TAPI kini diregenerasi dari nilai baru:
 *    - Geometri + metrik tinta disimpan di master sebagai layer teks
 *      hidden bernama `arcdef_<key>` berisi JSON (pusat, radius, span,
 *      font, warna, + tabel metrik tinta per huruf yang diukur saat build
 *      dengan font ASLI — jadi posisi huruf di runtime sama persis dengan
 *      di Photoshop, tanpa perlu mengukur font di browser).
 *    - `computeArcLetters()` (murni, tanpa canvas) menghitung posisi/
 *      rotasi tiap huruf dari nilai baru — "JUARA UMUM" melengkung dengan
 *      busur yang sama seperti "BEST OF THE BEST" (probe 2: 9/9 huruf
 *      punya tinta marun di komposit, transform round-trip).
 *    - Bila master lama tanpa arcdef (mis. v2): geometri dipulihkan dari
 *      layer `arc_01..` yang ada (pusat/radius dihitung dari transform +
 *      pusat tinta — akurat ±1%), lalu diregenerasi dengan pengukuran
 *      huruf di runtime (font pengganti — posisi mendekati, bukan persis).
 * ========================================================================== */

/** Metrik tinta satu huruf: kotak tinta relatif terhadap origin teks
 *  (x = kiri, y = 0 di baseline, negatif ke atas). */
export interface ArcInkMetrics { ix0: number; iy0: number; w: number; h: number }

/** Definisi satu teks melengkung, disimpan sebagai JSON di layer teks
 *  hidden `arcdef_<key>` di master. */
export interface ArcDef {
  key: string
  center: [number, number]
  radius: number
  /** Rentang TOTAL busur dalam derajat (ujung-ke-ujung, termasuk setengah
   *  langkah di kedua ujung — sama seperti ARC_SPAN di build script). */
  span: number
  fontSize: number
  font: string
  /** Nama font seperti tersimpan di PSD (mis. 'PlayfairDisplay-Bold'). */
  psdFont?: string
  weight?: number
  color?: string
  /** Lebar relatif spasi dalam satuan "lebar huruf" (v2: 0.55). */
  spaceWidth?: number
  /** Metrik tinta per huruf, diukur saat build dengan font asli. */
  metrics?: Record<string, ArcInkMetrics>
}

export interface ArcLetter {
  ch: string
  /** Sudut huruf dalam radian; 0 = tegak di puncak busur. */
  angle: number
  cos: number
  sin: number
  /** Translasi transform layer (lihat computeArcLetters). */
  tx: number
  ty: number
  ink: ArcInkMetrics
  bounds: { x: number; y: number; width: number; height: number }
}

export const ARCDEF_PREFIX = 'arcdef_'
export const ARC_LETTER_PREFIX = 'arc_'

export const parseArcDef = (text: string): ArcDef | null => {
  try {
    const raw = JSON.parse(text) as Partial<ArcDef>
    if (typeof raw.key !== 'string' || !raw.key) return null
    if (!Array.isArray(raw.center) || raw.center.length !== 2) return null
    if (typeof raw.radius !== 'number' || raw.radius <= 0) return null
    if (typeof raw.span !== 'number' || raw.span <= 0) return null
    if (typeof raw.fontSize !== 'number' || raw.fontSize <= 0) return null
    if (typeof raw.font !== 'string' || !raw.font) return null
    return {
      key: raw.key,
      center: [Number(raw.center[0]), Number(raw.center[1])],
      radius: raw.radius,
      span: raw.span,
      fontSize: raw.fontSize,
      font: raw.font,
      psdFont: typeof raw.psdFont === 'string' ? raw.psdFont : undefined,
      weight: typeof raw.weight === 'number' ? raw.weight : 700,
      color: typeof raw.color === 'string' ? raw.color : '#7c1d3e',
      spaceWidth: typeof raw.spaceWidth === 'number' ? raw.spaceWidth : 0.55,
      metrics: raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : undefined,
    }
  } catch {
    return null
  }
}

/**
 * Geometri busur MURNI (tanpa canvas): dari definisi + teks baru, hitung
 * posisi/rotasi tiap huruf. Algoritma = build script v2: tiap huruf bobot
 * 1 (spasi = spaceWidth), langkah sudut = span / totalBobot, huruf ke-i
 * berpusat di sudut -span/2 + (akumulasi + bobot/2) * langkah; jangkar =
 * pusat tinta huruf tepat di titik busur (pusat + radius * (sin, -cos)).
 * Huruf yang metriknya tidak terukur dilewati (bukan ditebak).
 */
export const computeArcLetters = (
  def: ArcDef,
  text: string,
  measure: (ch: string) => ArcInkMetrics | null,
): ArcLetter[] => {
  const clean = text.toUpperCase()
  const spaceW = def.spaceWidth ?? 0.55
  let totalW = 0
  for (const ch of clean) totalW += ch === ' ' ? spaceW : 1
  if (totalW <= 0) return []
  const stepDeg = def.span / totalW
  const [cx, cy] = def.center
  const out: ArcLetter[] = []
  let acc = 0
  for (const ch of clean) {
    const w = ch === ' ' ? spaceW : 1
    const angleDeg = -def.span / 2 + (acc + w / 2) * stepDeg
    const angle = angleDeg * Math.PI / 180
    acc += w
    if (ch === ' ') continue
    const ink = measure(ch)
    if (!ink) continue
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const px = cx + def.radius * Math.sin(angle)
    const py = cy - def.radius * Math.cos(angle)
    const icx = ink.ix0 + ink.w / 2
    const icy = ink.iy0 + ink.h / 2
    // M = [cos, sin, -sin, cos]; T = P - M * pusatTinta.
    const tx = px - (cos * icx - sin * icy)
    const ty = py - (sin * icx + cos * icy)
    const corners = [
      [ink.ix0, ink.iy0], [ink.ix0 + ink.w, ink.iy0],
      [ink.ix0, ink.iy0 + ink.h], [ink.ix0 + ink.w, ink.iy0 + ink.h],
    ].map(([x, y]) => [tx + cos * x - sin * y, ty + sin * x + cos * y])
    const x0 = Math.floor(Math.min(...corners.map((p) => p[0])) - 2)
    const y0 = Math.floor(Math.min(...corners.map((p) => p[1])) - 2)
    const x1 = Math.ceil(Math.max(...corners.map((p) => p[0])) + 2)
    const y1 = Math.ceil(Math.max(...corners.map((p) => p[1])) + 2)
    out.push({ ch, angle, cos, sin, tx, ty, ink, bounds: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } })
  }
  return out
}

/** Layer bentuk clip untuk sebuah layer foto: `<nama>_clip_arch` / `<nama>_clip`. */
export const findClipLayer = (layers: Layer[] | undefined, photoLayerName: string): Layer | undefined => {
  for (const name of [`${photoLayerName}_clip_arch`, `${photoLayerName}_clip`]) {
    const found = findLayer(layers, name)
    if (found) return found
  }
  return undefined
}

/** Kotak foto efektif satu layer foto di master (kotak clip bila ada
 *  layer `<nama>_clip_arch`/`<nama>_clip`, kalau tidak kotak layer itu
 *  sendiri) — sama dengan logika paintDesign. Dipakai editor live-edit
 *  untuk memetakan drag di pratinjau ke penyesuaian foto. */
export const photoBoxOf = (psd: Psd, layerName: string): PsdLayer['bounds'] | undefined => {
  const target = findLayer(psd.children, layerName)
  if (!target) return undefined
  const clip = findClipLayer(psd.children, layerName)
  return boundsOf(clip ?? target)
}

/** Semua layer teks di pohon (rekursif, urutan dokumen). */
const collectLayers = (layers: Layer[] | undefined, out: Layer[]): void => {
  for (const layer of layers ?? []) {
    out.push(layer)
    if (layer.children) collectLayers(layer.children, out)
  }
}

const isArcLetterLayer = (name: string): boolean => /^arc_\d+$/.test(name) || /^arc_[a-z0-9_]+_\d+$/.test(name)
const isArcDefLayer = (name: string): boolean => name.startsWith(ARCDEF_PREFIX)

/** Ukur metrik tinta satu huruf di runtime (fallback bila arcdef tidak
 *  membawa tabel metrik): gambar huruf dengan font pengganti lalu scan
 *  alpha — sama seperti measureInk di build script. */
const measureCharInkRuntime = (ch: string, fontSize: number, family: string, weight: number): ArcInkMetrics | null => {
  const cv = document.createElement('canvas')
  cv.width = 4200
  cv.height = 800
  const c = cv.getContext('2d')
  if (!c) return null
  c.font = `${weight} ${fontSize}px ${psdFontStack(family)}`
  c.fillStyle = '#000'
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  c.fillText(ch, 10, 400)
  const d = c.getImageData(0, 0, 4200, 800).data
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
  for (let y = 0; y < 800; y++) for (let x = 0; x < 4200; x++) {
    if (d[(y * 4200 + x) * 4 + 3] > 10) {
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < 0) return null
  return { ix0: x0 - 10, iy0: y0 - 400, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/**
 * Fallback master lama (tanpa arcdef): pulihkan geometri busur dari layer
 * `arc_01..` yang ada. Pusat tinta tiap huruf dihitung dari bbox alpha
 * kanvasnya + transform-nya; pusat & radius lingkaran diselesaikan dari
 * dua huruf (P = C + R*(sin θ, -cos θ)). Akurat ±1% (probe 2) — cukup
 * untuk regenerasi, tapi kalah persis dari arcdef.
 */
export const recoverArcDef = (layers: Layer[] | undefined, key: string): ArcDef | null => {
  const flat: Layer[] = []
  collectLayers(layers, flat)
  const arc = flat.filter((l) => isArcLetterLayer(l.name ?? '') && l.text && l.canvas)
  if (arc.length < 2) return null
  const pts: Array<{ ang: number; px: number; py: number; size: number; font: string; color: { r: number; g: number; b: number } }> = []
  for (const l of arc) {
    const t = l.text?.transform
    if (!t || t.length < 6) continue
    const ang = Math.atan2(t[1], t[0])
    const cv = l.canvas as HTMLCanvasElement
    const ctx = cv.getContext('2d')
    if (!ctx) continue
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
      if (d[(y * cv.width + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
    if (x1 < 0) continue
    const style = l.text?.style
    const fc = style?.fillColor as { r?: number; g?: number; b?: number; fr?: number; fg?: number; fb?: number } | undefined
    const col = fc && typeof fc.r === 'number'
      ? { r: Math.round(fc.r), g: Math.round(fc.g ?? 0), b: Math.round(fc.b ?? 0) }
      : fc && typeof fc.fr === 'number'
        ? { r: Math.round(fc.fr * 255), g: Math.round((fc.fg ?? 0) * 255), b: Math.round((fc.fb ?? 0) * 255) }
        : { r: 124, g: 29, b: 62 }
    pts.push({
      ang,
      px: (l.left ?? 0) + x0 + (x1 - x0 + 1) / 2,
      py: (l.top ?? 0) + y0 + (y1 - y0 + 1) / 2,
      size: style?.fontSize ?? 68,
      font: style?.font?.name ?? 'Playfair Display',
      color: col,
    })
  }
  if (pts.length < 2) return null
  const a = pts[0]
  const b = pts[pts.length - 1]
  const dx = a.px - b.px
  const dy = a.py - b.py
  const ux = Math.sin(a.ang) - Math.sin(b.ang)
  const uy = -(Math.cos(a.ang) - Math.cos(b.ang))
  const denom = Math.hypot(ux, uy)
  if (denom < 1e-6) return null
  const radius = Math.hypot(dx, dy) / denom
  const cx = a.px - radius * Math.sin(a.ang)
  const cy = a.py + radius * Math.cos(a.ang)
  const angs = pts.map((p) => p.ang * 180 / Math.PI)
  const spanCenters = Math.max(...angs) - Math.min(...angs)
  // span total = rentang pusat + satu langkah (langkah = span / totalBobot,
  // totalBobot tidak diketahui dari huruf lama — pakai rentang pusat +
  // selisih sudut rata-rata sebagai perkiraan satu langkah).
  const stepAvg = pts.length > 1 ? spanCenters / (pts.length - 1) : 5
  const first = a.color
  const toHex = (n: number): string => n.toString(16).padStart(2, '0')
  return {
    key,
    center: [cx, cy],
    radius,
    span: spanCenters + stepAvg,
    fontSize: a.size,
    font: a.font,
    weight: 700,
    color: `#${toHex(first.r)}${toHex(first.g)}${toHex(first.b)}`,
    spaceWidth: 0.55,
  }
}


const boundsOf = (layer: Layer) => ({
  x: layer.left ?? 0,
  y: layer.top ?? 0,
  width: Math.max(0, (layer.right ?? 0) - (layer.left ?? 0)),
  height: Math.max(0, (layer.bottom ?? 0) - (layer.top ?? 0)),
})

/** true bila dua kotak (x/y/width/height) bersinggungan. */
const rectsIntersect = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const walk = (layers: Layer[] | undefined, out: PsdLayer[]) => {
  for (const layer of layers ?? []) {
    const kind: PsdLayer['kind'] = layer.children
      ? 'group'
      : layer.text
        ? 'text'
        : layer.placedLayer
          ? 'smart'
          : 'raster'
    out.push({
      name: layer.name ?? '',
      kind,
      text: layer.text?.text ?? '',
      font: layer.text?.style?.font?.name ?? '',
      bounds: boundsOf(layer),
    })
    if (layer.children) walk(layer.children, out)
  }
}

export const readPsdLayers = (bytes: ArrayBuffer): { width: number; height: number; layers: PsdLayer[] } => {
  const psd = readPsd(bytes, {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  })
  const layers: PsdLayer[] = []
  walk(psd.children, layers)
  return { width: psd.width, height: psd.height, layers }
}

/* A1/CA-5 — crossOrigin WAJIB: foto peserta adalah URL Telegram
 * (api.telegram.org) cross-origin. Tanpa `crossOrigin='anonymous'`,
 * menggambar ke canvas menodai (taint) canvas dan `toDataURL()` /
 * `getImageData()` melempar SecurityError → semua generate gagal.
 * Pesan error hanya menyebut HOST (bukan URL lengkap — URL Telegram
 * mengandung token bot, jangan pernah dicetak/log). */
const photoHost = (dataUrl: string): string => {
  try {
    const u = new URL(dataUrl)
    return u.protocol === 'data:' ? 'data:' : u.host
  } catch {
    return 'tidak diketahui'
  }
}

const loadImage = (dataUrl: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error(`Gagal memuat foto (host: ${photoHost(dataUrl)}). Periksa tautan foto / izin CORS host tersebut.`))
  img.src = dataUrl
})

const photoCanvas = async (dataUrl: string, box: PsdLayer['bounds'], fit?: PhotoFit) => {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width))
  canvas.height = Math.max(1, Math.round(box.height))
  const ctx = canvas.getContext('2d')!
  const r = fittedPhotoRect(img.naturalWidth, img.naturalHeight, box, fit)
  ctx.drawImage(img, r.x, r.y - Math.min(24, r.height * 0.05), r.width, r.height)
  return canvas
}

/**
 * Foto cover-fit ke kotak clip, lalu di-mask dengan bentuk clip
 * (destination-in memakai kanvas alpha layer `<foto>_clip_arch`).
 * Tanpa clipCanvas → cover-fit persegi biasa (perilaku lama).
 * Foto contoh di master dibuat dengan fungsi yang sama — preview master =
 * hasil generate yang sebenarnya.
 */
const photoCanvasClipped = async (
  dataUrl: string,
  box: PsdLayer['bounds'],
  clipCanvas?: HTMLCanvasElement | null,
  fit?: PhotoFit,
): Promise<HTMLCanvasElement> => {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(box.width))
  canvas.height = Math.max(1, Math.round(box.height))
  const ctx = canvas.getContext('2d')!
  const r = fittedPhotoRect(img.naturalWidth, img.naturalHeight, box, fit)
  ctx.drawImage(img, r.x, r.y, r.width, r.height)
  if (clipCanvas) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(clipCanvas, 0, 0, canvas.width, canvas.height)
    ctx.restore()
  }
  return canvas
}

const findLayer = (layers: Layer[] | undefined, name: string): Layer | undefined => {
  for (const layer of layers ?? []) {
    if (layer.children) {
      const found = findLayer(layer.children, name)
      if (found) return found
    } else if (layer.name === name) return layer
  }
  return undefined
}

/** Seperti findLayer, tapi mengembalikan juga array induk + indeks — perlu
 *  untuk menyisipkan layer pengganti di posisi yang sama (menjaga urutan
 *  tumpukan & grup clip), bukan di-append di ujung. */
const findLayerWithParent = (
  layers: Layer[] | undefined,
  name: string,
): { layer: Layer; parent: Layer[]; index: number } | undefined => {
  const list = layers ?? []
  for (let i = 0; i < list.length; i++) {
    const layer = list[i]
    if (layer.children) {
      const found = findLayerWithParent(layer.children, name)
      if (found) return found
    } else if (layer.name === name) return { layer, parent: list, index: i }
  }
  return undefined
}

/** Gambar satu huruf lengkung ke kanvas seukuran bounds-nya (piksel layer
 *  untuk PSD hasil generate; Photoshop me-render ulang dari properti teks
 *  saat dibuka karena invalidateTextLayers). */
const arcLetterCanvas = (letter: ArcLetter, def: ArcDef): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(letter.bounds.width))
  canvas.height = Math.max(1, Math.round(letter.bounds.height))
  const ctx = canvas.getContext('2d')!
  ctx.font = `${def.weight ?? 700} ${def.fontSize}px ${psdFontStack(def.font)}`
  ctx.fillStyle = def.color ?? '#7c1d3e'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.save()
  ctx.translate(letter.tx - letter.bounds.x, letter.ty - letter.bounds.y)
  ctx.transform(letter.cos, letter.sin, -letter.sin, letter.cos, 0, 0)
  ctx.fillText(letter.ch, 0, 0)
  ctx.restore()
  return canvas
}

/** Salin objek teks ag-psd (template dari huruf lama) lalu isi huruf baru. */
const cloneArcText = (template: NonNullable<Layer['text']>, def: ArcDef, letter: ArcLetter) => {
  const t = JSON.parse(JSON.stringify(template)) as NonNullable<Layer['text']>
  delete (t as unknown as Record<string, unknown>).engineData
  t.text = letter.ch
  t.transform = [letter.cos, letter.sin, -letter.sin, letter.cos, letter.tx, letter.ty]
  const style = t.style ?? ({} as NonNullable<typeof t.style>)
  t.style = style
  style.font = { name: def.psdFont ?? def.font, script: 0, type: 1, synthetic: 0 }
  style.fontSize = def.fontSize
  style.fauxBold = false
  style.fauxItalic = false
  style.fillColor = hexToRgb(def.color ?? '#7c1d3e')
  style.strokeColor = { r: 0, g: 0, b: 0 }
  const para = t.paragraphStyle ?? ({} as NonNullable<typeof t.paragraphStyle>)
  t.paragraphStyle = para
  para.justification = 'left'
  t.bounds = {
    top: { value: letter.ink.iy0, units: 'Points' },
    left: { value: letter.ink.ix0, units: 'Points' },
    right: { value: letter.ink.ix0 + letter.ink.w, units: 'Points' },
    bottom: { value: letter.ink.iy0 + letter.ink.h, units: 'Points' },
  }
  return t
}

const hexToRgb = (hex: string): { r: number; g: number; b: number } => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return { r: 124, g: 29, b: 62 }
  return {
    r: parseInt(m[1].slice(0, 2), 16),
    g: parseInt(m[1].slice(2, 4), 16),
    b: parseInt(m[1].slice(4, 6), 16),
  }
}

/**
 * Regenerasi huruf lengkung di pohon layer: ganti layer `arc_*` lama
 * dengan huruf-huruf dari nilai baru (posisi/rotasi dari arcdef).
 * Mengembalikan key yang diregenerasi. Tidak mengubah apa pun bila nilai
 * sama dengan huruf lama atau tidak ada definisi busur.
 */
const regenerateArcLayersInTree = (psd: Psd, values: PsdValues): string[] => {
  const regenerated: string[] = []
  const flat: Layer[] = []
  collectLayers(psd.children, flat)
  const defs: ArcDef[] = []
  for (const l of flat) {
    if (l.text && isArcDefLayer(l.name ?? '')) {
      const def = parseArcDef(l.text.text ?? '')
      if (def) defs.push(def)
    }
  }
  // Master lama tanpa arcdef: pulihkan satu definisi dari huruf arc_* lama.
  if (!defs.length) {
    const legacy = recoverArcDef(psd.children, 'predikat_juara')
    if (legacy) defs.push(legacy)
  }
  for (const def of defs) {
    const raw = values[def.key]
    if (raw == null || String(raw).trim() === '') continue
    const value = String(raw).toUpperCase()
    const keyed = flat.filter((l) => new RegExp(`^arc_${def.key}_\\d+$`).test(l.name ?? ''))
    const legacy = flat.filter((l) => /^arc_\d+$/.test(l.name ?? ''))
    const old = keyed.length ? keyed : legacy
    if (!old.length) continue
    const oldText = old.map((l) => l.text?.text ?? '').join('')
    if (oldText === value.replace(/ /g, '')) continue
    const template = old[0].text
    if (!template) continue
    const measure = (ch: string): ArcInkMetrics | null =>
      def.metrics?.[ch] ?? measureCharInkRuntime(ch, def.fontSize, def.font, def.weight ?? 700)
    const letters = computeArcLetters(def, value, measure)
    const first = findLayerWithParent(psd.children, old[0].name ?? '')
    for (const l of old) {
      const f = findLayerWithParent(psd.children, l.name ?? '')
      if (f) f.parent.splice(f.index, 1)
    }
    const made: Layer[] = letters.map((letter, i) => ({
      name: `arc_${def.key}_${String(i + 1).padStart(2, '0')}`,
      text: cloneArcText(template, def, letter),
      canvas: arcLetterCanvas(letter, def),
      left: letter.bounds.x,
      top: letter.bounds.y,
      right: letter.bounds.x + letter.bounds.width,
      bottom: letter.bounds.y + letter.bounds.height,
      opacity: 1,
      blendMode: 'normal',
    } as Layer))
    if (first) first.parent.splice(first.index, 0, ...made)
    else (psd.children ?? []).push(...made)
    regenerated.push(def.key)
  }
  return regenerated
}

export const generatePsd = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: {
    fontOverrides?: Record<string, string>
    /** §B10: true → sintesis blok Txt2 per layer teks (seperti mesin
     *  prototipe) dan tulis TANPA invalidateTextLayers, supaya teks PSD
     *  hasil generate bisa diedit di Procraft/Photopea. Hanya dipakai
     *  jalur frame kustom (desain hasil upload master PSD). Jalur lama
     *  lain tetap invalidateTextLayers:true (perilaku lama, aman).
     *  AMAN untuk master frame: engine lt2 tidak memakai warp Txt2
     *  (teks melengkung dikerjakan per huruf, psdEngine.ts:135) — flag
     *  lama hanya membuang Txt2 yang tidak ada di master. */
    synthesizeTxt2?: boolean
  } = {},
): Promise<ArrayBuffer> => {
  // v4: font master harus terdaftar SEBELUM huruf arc digambar ke kanvas
  // (arcLetterCanvas) — kalau tidak, huruf render dengan font pengganti.
  await ensurePsdFonts()
  // Font override harus termuat SEBELUM paintDesign (composite) — sama
  // seperti renderPsdPngFromParsedDetailed; di Node (tanpa FontFace)
  // dilewati.
  const failedOverrideFonts = new Set<string>()
  if (opts.fontOverrides && typeof document !== 'undefined' && 'FontFace' in globalThis) {
    await Promise.all(Object.values(opts.fontOverrides).map(async (fam) => {
      if (!(await ensureFontLoaded(fam))) failedOverrideFonts.add(normalizeFamilyName(fam))
    }))
  }
  const psd: Psd = readPsd(bytes, { skipThumbnail: true })
  const changed: string[] = []

  const apply = (layers: Layer[] | undefined) => {
    for (const layer of layers ?? []) {
      if (layer.children) { apply(layer.children); continue }
      if (layer.text && Object.prototype.hasOwnProperty.call(values, layer.name ?? '')) {
        // v6: reflow nilai mengikuti jumlah baris teks asli layer (bila
        // teks asli 2 baris tapi nilai baru 1 baris, bagi ke 2 baris).
        layer.text.text = reflowTextValue(layer.text.text ?? '', String(values[layer.name ?? '']))
        // Font override: nama font layer di PSD editable ikut diganti
        // supaya PSD yang diunduh benar-benar memakai font pilihan Owner.
        const override = opts.fontOverrides?.[layer.name ?? '']
        if (override && layer.text.style) {
          layer.text.style.font = { ...(layer.text.style.font ?? {}), name: override }
        }
        changed.push(layer.name ?? '')
      }
    }
  }
  apply(psd.children)

  // Composite hasil generate DIBANGUN ULANG dari desain (bukan composite
  // lama yang sudah basi): gambar composite lama, lalu terapkan nilai +
  // foto yang sama seperti render PNG. Dilakukan SEBELUM mutasi pohon —
  // paintDesign butuh huruf arc lama untuk menghapusnya dari composite.
  // Bila master tanpa composite, lewati (Photoshop mengkomposit dari layer).
  if (psd.canvas) {
    const canvas = document.createElement('canvas')
    canvas.width = psd.width
    canvas.height = psd.height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(psd.canvas, 0, 0)
      await paintDesign(ctx, psd, values, photos, { fontOverrides: opts.fontOverrides, failedOverrideFonts })
      psd.canvas = canvas
    }
  }

  // Teks melengkung: huruf lama diganti huruf dari nilai baru.
  regenerateArcLayersInTree(psd, values)

  for (const photo of photos) {
    if (!photo?.dataUrl) continue
    const found = findLayerWithParent(psd.children, photo.layerName)
    if (!found) continue
    const { layer: target, parent, index } = found
    target.hidden = true
    // Bentuk clip dari master (layer `<foto>_clip_arch`); tanpa itu,
    // foto tetap persegi seperti dulu (fallback — template lama jalan).
    const clip = findClipLayer(psd.children, photo.layerName)
    const clipBox = clip ? boundsOf(clip) : boundsOf(target)
    const clipCanvas = clip?.canvas as HTMLCanvasElement | undefined
    const canvas = clip && clipCanvas
      ? await photoCanvasClipped(photo.dataUrl, clipBox, clipCanvas, photo.fit)
      : await photoCanvas(photo.dataUrl, boundsOf(target), photo.fit)
    // Mask PSD memakai kanal RED sebagai nilai mask (getMaskChannels):
    // kanvas clip (matte blush, R≈246) tidak boleh dipakai langsung —
    // ubah dulu jadi siluet PUTIH (R=255 di dalam bentuk, 0 di luar).
    let maskCanvas: HTMLCanvasElement | undefined
    if (clip && clipCanvas) {
      maskCanvas = document.createElement('canvas')
      maskCanvas.width = clipCanvas.width
      maskCanvas.height = clipCanvas.height
      const mctx = maskCanvas.getContext('2d')!
      mctx.fillStyle = '#ffffff'
      mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height)
      mctx.save()
      mctx.globalCompositeOperation = 'destination-in'
      mctx.drawImage(clipCanvas, 0, 0)
      mctx.restore()
    }
    const replacement = {
      name: `${photo.layerName}-generate`,
      canvas,
      left: clipBox.x,
      top: clipBox.y,
      right: clipBox.x + clipBox.width,
      bottom: clipBox.y + clipBox.height,
      // Mask siluet bentuk (probe 1a: bertahan di writePsd) + flag
      // clipping (probe 1b) — foto terpotong bentuk di Photoshop meski
      // layer dipindah dari grupnya.
      ...(clip && maskCanvas
        ? {
          mask: {
            canvas: maskCanvas,
            top: clipBox.y,
            left: clipBox.x,
            bottom: clipBox.y + clipBox.height,
            right: clipBox.x + clipBox.width,
            defaultColor: 0,
          },
          clipping: true,
        }
        : {}),
    } as Layer
    // Sisip tepat setelah layer target (bukan append di ujung) — urutan
    // tumpukan & grup clip tetap seperti di master.
    parent.splice(index + 1, 0, replacement)
  }

  if (opts.synthesizeTxt2) {
    // §B10: sintesis Txt2 SETELAH semua mutasi teks selesai (seperti
    // mesin prototipe) — tulis tanpa invalidateTextLayers supaya blok
    // Txt2 yang baru dibuat tidak dibuang lagi.
    const synth = (layers: Layer[] | undefined) => {
      for (const layer of layers ?? []) {
        if (layer.children) synth(layer.children)
        else if (layer.text) layer.engineData = synthesizeTxt2(layer.text)
      }
    }
    synth(psd.children)
    return writePsd(psd, {})
  }
  return writePsd(psd, { invalidateTextLayers: true })
}

/* ============================================================================
 * RENDER PNG LOKAL DARI PSD (tanpa Photopea — 2026-12-03)
 *
 * Jalur render: `readPsd` penuh (sekali per master, di-cache di `loadMasterPsd`)
 * menghasilkan `psd.canvas` — gambar gabungan (composite) desain. PNG dirender
 * dari composite itu di canvas browser:
 *   1. teks lama dihapus: kotak bounds layer teks diisi warna latar yang
 *      diambil dari cincin piksel di sekitar kotak itu (sampling mode warna),
 *      lalu teks baru digambar dengan gaya asli layer (font, ukuran, warna,
 *      perataan) dari `layer.text.style` / `paragraphStyle`;
 *   2. foto peserta digambar cover-fit ke bounds layer `foto` / `foto_N`
 *      — bila master punya layer `<foto>_clip_arch`, foto dipotong
 *      mengikuti bentuk itu (mis. arch) dan TANPA rim (bingkai sudah ada
 *      di composite); tanpa layer clip, foto di-clip rounded-rectangle
 *      dan diberi bingkai resmi Laksha (rim marun + pita emas);
 *   3. teks melengkung (layer `arc_*` + definisi `arcdef_<key>`) dihapus
 *      lalu digambar ulang dari nilai baru mengikuti busur yang sama.
 * Editable PSD tetap dihasilkan `generatePsd()` (ag-psd writePsd, lokal)
 * — composite PSD hasil generate DIBANGUN ULANG lewat jalur paint yang
 * sama, jadi composite di file PSD = PNG hasil render (dulu composite
 * lama yang basi ikut tersimpan).
 *
 * BATASAN (jujur, bukan placeholder):
 * - Layer non-teks master ini tidak membawa data piksel sendiri (hanya bounds);
 *   visual desain HANYA ada di composite. Bila sebuah master PSD tidak punya
 *   composite, render melempar error yang jelas — tidak ada hasil palsu.
 * - Penghapusan teks mengasumsikan latar di sekitar teks berupa warna solid
 *   (kartu/pita) — benar untuk master v2; pada latar gradien/tekstur bisa
 *   tersisa bayangan kotak tipis. Sejak perbaikan A10, render melaporkan
 *   layer yang latarnya tidak solid lewat `unsolidLayers` (bukan diam-diam).
 * - Font PSD kini di-bundle (`public/fonts/`, lihat `ensurePsdFonts`) dan
 *   `psdFontStack` mengembalikan family ASLI untuk font-font itu — render
 *   memakai huruf yang sama dengan PSD (v4). Hanya DejaVu/Liberation
 *   (layer hidden/arcdef, bukan teks tampil) yang masih disubstitusi, dan
 *   substitusi dilaporkan lewat `fontWarnings` (`isSubstitutedPsdFont`).
 * - A9: layer teks data pribadi (nama/usia/domisili/...) yang tidak
 *   terpetakan ke nilai TIDAK dibiarkan menampilkan data contoh master —
 *   dikosongkan dan dicatat di `blankedLayers`.
 * ========================================================================== */

/** Parse master PSD lengkap (termasuk composite) — di-cache per ArrayBuffer. */
let cachedMasterBytes: ArrayBuffer | null = null
let cachedMasterPsd: Psd | null = null

/* ============================================================================
 * FONT ASLI UNTUK RENDER (2026-12-04, master v4) — akar masalah substitusi
 * Georgia di v3: font PSD (Playfair, Cinzel, EB Garamond, ...) tidak tersedia
 * sebagai font web di aplikasi ini, jadi `psdFontStack` memetakan semuanya ke
 * Georgia/Inter dan `isSubstitutedPsdFont` hanya melaporkannya. Perbaikan:
 * file .ttf font-font itu di-bundle ke webapp (`public/fonts/`, self-hosted,
 * BUKAN Google Fonts CDN — sejalan dengan aturan self-hosted di AGENTS.md)
 * dan dimuat lewat FontFace SEBELUM render apa pun. `psdFontStack` kini
 * mengembalikan family ASLI untuk font-font itu, sehingga PNG hasil render
 * memakai huruf yang sama dengan PSD (dibuktikan verify-engine v4: piksel
 * huruf render ≈ piksel komposit PSD, bukan Georgia).
 *
 * CATATAN: ini font untuk MESIN template PSD (render master), bukan tipografi
 * UI aplikasi — UI tetap Inter seperti AGENTS.md.
 * ========================================================================== */

/** Font master PSD yang di-bundle di `public/fonts/` (family, weight, file).
 *  Daftar tunggal tinggal di lib/fonts.ts (BUILTIN_FONT_FILES) — alias ini
 *  dipertahankan demi kompatibilitas impor lama. */
export interface PsdFontFile { family: string; weight: string; file: string }
export const PSD_FONT_FILES: PsdFontFile[] = BUILTIN_FONT_FILES

let psdFontsPromise: Promise<void> | null = null

/**
 * Muat semua font master PSD lewat FontFace (sekali per sesi, cache promise).
 * Di Node/test (tanpa document/FontFace) langsung resolve — harness Node
 * mendaftarkan font lewat GlobalFonts @napi-rs/canvas.
 */
export const ensurePsdFonts = (): Promise<void> => {
  if (typeof document === 'undefined' || !('FontFace' in globalThis)) return Promise.resolve()
  if (!psdFontsPromise) {
    psdFontsPromise = (async () => {
      const doc = document as unknown as {
        fonts: { add: (face: FontFace) => void }
        baseURI: string
      }
      const loads = PSD_FONT_FILES.map(async ({ family, weight, file }) => {
        try {
          const url = new URL(`fonts/${file}`, doc.baseURI).href
          const face = new FontFace(family, `url(${url})`, { weight })
          const loaded = await face.load()
          doc.fonts.add(loaded)
        } catch {
          // Satu font gagal dimuat tidak boleh menggagalkan render —
          // psdFontStack tetap punya fallback; kegagalan dilaporkan lewat
          // fontWarnings bila font itu dipakai (isSubstitutedPsdFont).
        }
      })
      await Promise.allSettled(loads)
      // Font upload-an Owner (registry listFonts) dimuat juga — sekali per
      // sesi. Gagal memuat registry tidak menggagalkan render.
      await ensureRegistryFonts()
    })()
  }
  return psdFontsPromise
}

/** true bila nama font PSD termasuk font yang di-bundle / di-registry. */
export const isBundledPsdFont = (fontName?: string, registry?: FontEntry[]): boolean => {
  const name = normalizeFamilyName(fontName)
  if (!name) return false
  const entries = registry ?? getCachedFonts() ?? BUILTIN_FONT_FILES
  return entries.some(({ family }) => {
    const fam = normalizeFamilyName(family)
    return name === fam || name.startsWith(fam) || fam.startsWith(name)
  })
}

export const loadMasterPsd = (bytes: ArrayBuffer): Psd => {
  if (cachedMasterPsd && cachedMasterBytes === bytes) return cachedMasterPsd
  const psd = readPsd(bytes, { skipThumbnail: true })
  cachedMasterBytes = bytes
  cachedMasterPsd = psd
  return psd
}

export const psdFontStack = (fontName?: string, registry?: FontEntry[]): string => {
  // Font yang dikenal registry (bawaan + upload-an Owner) — kembalikan
  // family ASLI + fallback generiknya, bukan substitusi (v4: render = PSD).
  const resolved = fontStackFor(fontName, registry ?? getCachedFonts() ?? BUILTIN_FONT_FILES)
  if (resolved) return resolved
  const name = (fontName ?? '').toLowerCase()
  if (/cinzel/.test(name)) return `'Cinzel', Georgia, 'Liberation Serif', serif`
  if (/ebgaramond|eb garamond/.test(name)) return `'EB Garamond', Georgia, 'Liberation Serif', serif`
  if (/cormorant/.test(name)) return `'Cormorant Garamond', Georgia, 'Liberation Serif', serif`
  if (/playfair/.test(name)) return `'Playfair Display', Georgia, 'Liberation Serif', serif`
  // Varian Pink Frame Peserta: Great Vibes + Baloo 2 harus dicek
  // SEBELUM cabang script generik ('Dancing Script') — keduanya font
  // script/display yang namanya tidak mengandung penanda cabang di atas.
  if (/greatvibes|great-vibes/.test(name)) return `'Great Vibes', 'Dancing Script', 'Segoe Script', cursive`
  if (/baloo/.test(name)) return `'Baloo 2', Montserrat, 'DejaVu Sans', Arial, sans-serif`
  if (/script|allura|dancing|cursive|handwriting/.test(name)) return `'Dancing Script', 'Segoe Script', cursive`
  if (/montserrat/.test(name)) return `'Montserrat', 'DejaVu Sans', Arial, sans-serif`
  if (/poppins/.test(name)) return `'Poppins', 'DejaVu Sans', Arial, sans-serif`
  if (/serif|georgia|times/.test(name)) return `Georgia, 'Liberation Serif', 'DejaVu Serif', serif`
  return `Inter, 'DejaVu Sans', Arial, sans-serif`
}

export const rgbCss = (c: { r: number; g: number; b: number }): string =>
  `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`

/** Warna teks PSD (union Color ag-psd: RGB/RGBA/FRGB/...) → CSS. */
export const psdColorCss = (c: unknown): string => {
  if (c && typeof c === 'object') {
    const o = c as Record<string, unknown>
    if (typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number') {
      return `rgb(${Math.round(o.r)}, ${Math.round(o.g)}, ${Math.round(o.b)})`
    }
    if (typeof o.fr === 'number' && typeof o.fg === 'number' && typeof o.fb === 'number') {
      return `rgb(${Math.round(o.fr * 255)}, ${Math.round(o.fg * 255)}, ${Math.round(o.fb * 255)})`
    }
  }
  return '#2b2b2b'
}

export const mostCommonColor = (samples: Array<readonly [number, number, number]>): [number, number, number] => {
  const counts = new Map<string, { color: [number, number, number]; n: number }>()
  for (const [r, g, b] of samples) {
    const key = `${r >> 3},${g >> 3},${b >> 3}`
    const entry = counts.get(key)
    if (entry) entry.n += 1
    else counts.set(key, { color: [r, g, b], n: 1 })
  }
  let best: [number, number, number] = [255, 255, 255]
  let bestN = -1
  for (const { color, n } of counts.values()) {
    if (n > bestN) { best = color; bestN = n }
  }
  return best
}

/**
 * A10 — penghapusan teks mengasumsikan latar solid. `solid` false bila
 * sebaran warna cincin lebar (gradien/tekstur): penghapusan tetap dilakukan
 * (A9 lebih penting — teks contoh anak asli tidak boleh tertinggal), tetapi
 * pemanggil WAJIB mencatat peringatan bahwa bisa tersisa bayangan kotak tipis.
 */
export interface RingSample {
  color: [number, number, number]
  /** true bila latar di sekitar kotak teks praktis satu warna. */
  solid: boolean
}

const sampleRingColor = (
  ctx: CanvasRenderingContext2D,
  box: PsdLayer['bounds'],
  canvasW: number,
  canvasH: number,
): RingSample => {
  const pad = 6
  const x0 = Math.max(0, Math.floor(box.x) - pad)
  const y0 = Math.max(0, Math.floor(box.y) - pad)
  const x1 = Math.min(canvasW, Math.ceil(box.x + box.width) + pad)
  const y1 = Math.min(canvasH, Math.ceil(box.y + box.height) + pad)
  if (x1 <= x0 || y1 <= y0) return { color: [255, 255, 255], solid: true }
  const { data } = ctx.getImageData(x0, y0, x1 - x0, y1 - y0)
  const w = x1 - x0
  const samples: Array<readonly [number, number, number]> = []
  for (let y = 0; y < y1 - y0; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const px = x0 + x
      const py = y0 + y
      if (px >= box.x && px < box.x + box.width && py >= box.y && py < box.y + box.height) continue
      const i = (y * w + x) * 4
      if (data[i + 3] < 250) continue
      samples.push([data[i], data[i + 1], data[i + 2]])
    }
  }
  if (!samples.length) return { color: [255, 255, 255], solid: true }
  let minR = 255; let maxR = 0; let minG = 255; let maxG = 0; let minB = 255; let maxB = 0
  for (const [r, g, b] of samples) {
    if (r < minR) minR = r; if (r > maxR) maxR = r
    if (g < minG) minG = g; if (g > maxG) maxG = g
    if (b < minB) minB = b; if (b > maxB) maxB = b
  }
  const spread = Math.max(maxR - minR, maxG - minG, maxB - minB)
  return { color: mostCommonColor(samples), solid: spread <= 32 }
}

const roundedRectPath = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/* Mengukur kotak tinta (ink) sebuah baris teks dengan meraster ke kanvas
 * sementara — sama seperti measureInk() di build script master.
 * measureText() hanya memberi advance (lebih lebar dari tinta karena
 * sidebearing kiri/kanan), jadi tidak bisa dipakai untuk memutuskan
 * shrink maupun memosisikan teks setepat build (yang memosisikan per
 * tinta, bukan per em-box). Kanvas sementara dibuat lewat document agar
 * jalan di browser maupun di harness Node (stub createElement). */
const measureLineInk = (
  ctx: CanvasRenderingContext2D,
  line: string,
  font: string,
): { ix0: number; iy0: number; w: number; h: number } | null => {
  const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(font)
  const size = sizeMatch ? parseFloat(sizeMatch[1]) : 16
  ctx.font = font
  const adv = ctx.measureText(line).width
  const tmp = document.createElement('canvas')
  tmp.width = Math.max(4, Math.ceil(adv) + 8)
  tmp.height = Math.max(4, Math.ceil(size * 2.5) + 8)
  const t = tmp.getContext('2d')
  if (!t) return null
  t.font = font
  t.fillStyle = '#000'
  t.textAlign = 'left'
  t.textBaseline = 'alphabetic'
  const baseY = Math.ceil(size * 1.25)
  t.fillText(line, 4, baseY)
  const d = t.getImageData(0, 0, tmp.width, tmp.height).data
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
  for (let y = 0; y < tmp.height; y++) {
    for (let x = 0; x < tmp.width; x++) {
      if (d[(y * tmp.width + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return null
  return { ix0: x0 - 4, iy0: y0 - baseY, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/* Pemisah baris teks PSD: ag-psd memakai '\r', teks dari form/API memakai '\n'. */
export const splitTextLines = (text: string): string[] => text.split(/\r\n|\r|\n/)

/**
 * v6 — REFLOW nilai pengganti mengikuti jumlah baris teks ASLI layer.
 *
 * Akar masalah (bukan split '\r'): `paintDesign` dan `generatePsd` mengganti
 * teks layer SEPENUHNYA dengan nilai dari form (mis. nama peserta
 * "Kalandra M. Ryu Shankara" — satu baris, tanpa pemisah). Teks asli master
 * ("Kalandra M. Ryu\rShankara", 2 baris) dibuang, jadi `drawPsdText` hanya
 * menerima 1 baris dan mengecilkan font agar muat — padahal split '\r'
 * sudah diperbaiki di v4, tapi nilai penggantinya memang tidak pernah
 * mengandung pemisah baris. Tes engine v5 menutupi ini karena nilai ujinya
 * ditulis manual dengan '\r' eksplisit ('Budi Santoso\rSaputra').
 *
 * Bila teks asli punya N baris dan nilai baru lebih sedikit barisnya,
 * kata-kata nilai baru dibagi ke N baris mengikuti POLA baris asli
 * (jumlah kata tiap baris asli sebagai bobot, alokasi largest-remainder
 * dengan minimal 1 kata per baris): "Kalandra M. Ryu Shankara" + pola
 * 3/1 kata → "Kalandra M. Ryu" / "Shankara" (bukan "Kalandra M." /
 * "Ryu Shankara"). Bila nilai sudah punya >= N baris (pemisah eksplisit),
 * atau teks asli 1 baris, atau kata tidak cukup untuk N baris — nilai
 * dikembalikan apa adanya. Murni (tanpa kanvas), generik untuk semua
 * template/teks, dan idempotent (reflow hasil reflow = hasil yang sama).
 */
export const reflowTextValue = (originalText: string, value: string): string => {
  const origLines = splitTextLines(originalText).map((l) => l.trim()).filter(Boolean)
  if (origLines.length <= 1) return value
  const valueLines = splitTextLines(value).map((l) => l.trim()).filter(Boolean)
  if (valueLines.length >= origLines.length) return value
  const words = value.trim().split(/\s+/).filter(Boolean)
  const n = origLines.length
  if (words.length < n) return value
  const weights = origLines.map((l) => l.split(/\s+/).filter(Boolean).length)
  const totalWeight = weights.reduce((s, w) => s + w, 0) || n
  const counts = new Array<number>(n).fill(1)
  const remaining = words.length - n
  const raws = weights.map((w) => (remaining * w) / totalWeight)
  const floors = raws.map((r) => Math.floor(r))
  let leftover = remaining - floors.reduce((s, f) => s + f, 0)
  const order = raws
    .map((_, i) => i)
    .sort((a, b) => {
      const fa = raws[a] - Math.floor(raws[a])
      const fb = raws[b] - Math.floor(raws[b])
      if (fb !== fa) return fb - fa
      return weights[b] - weights[a] || a - b
    })
  for (const i of order) {
    if (leftover <= 0) break
    floors[i]++
    leftover--
  }
  for (let i = 0; i < n; i++) counts[i] += floors[i]
  const lines: string[] = []
  let idx = 0
  for (const c of counts) {
    lines.push(words.slice(idx, idx + c).join(' '))
    idx += c
  }
  return lines.join('\n')
}

/** Layer latar penuh-kanvas terendah (bila ada) — pikselnya = latar asli di
 * bawah teks; dipakai eraseBox untuk memulihkan latar non-solid (gradien
 * cat air) tanpa persegi putih. Bila tidak ada, eraseBox memakai warna
 * cincin seperti semula. */
export const findFullCanvasBackgroundLayer = (layers: Layer[], width: number, height: number): Layer | undefined =>
  layers.find((l) => !l.text && !l.hidden && (l as unknown as { canvas?: unknown }).canvas
    && (l.left ?? 1) <= 0 && (l.top ?? 1) <= 0 && (l.right ?? 0) >= width && (l.bottom ?? 0) >= height)

/** Pita tinta (ink) satu baris teks asli di dalam sebuah layer PSD,
 *  dalam koordinat dokumen (bukan koordinat kanvas layer). */
export interface TextInkBand {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * Ukur pita tinta teks ASLI sebuah layer PSD dari kanvas layer itu sendiri.
 * Dipakai drawPsdText sebagai jangkar posisi (lihat anchorsFromInkBands).
 *
 * Mengembalikan null bila tinta tidak bisa diukur (layer tanpa kanvas,
 * kanvas kosong, atau getImageData gagal) — pemanggil jatuh ke jalur
 * transform/bounds lama. Juga null bila tinta menutupi hampir seluruh
 * kanvas (>95%): itu ciri kanvas stub/palsu di harness test (getImageData
 * mengembalikan alpha 255 di semua piksel), bukan tinta teks sungguhan —
 * teks asli selalu menyisakan piksel transparan di sekitar huruf.
 */
export const measureLayerTextInkBands = (layer: Layer): TextInkBand[] | null => {
  try {
    const cv = layer.canvas as unknown as {
      width?: number; height?: number
      getContext?: (kind: string) => { getImageData?: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray | number[] } } | null
    } | null
    if (!cv || typeof cv.getContext !== 'function') return null
    const ctx = cv.getContext('2d')
    if (!ctx || typeof ctx.getImageData !== 'function') return null
    const w = cv.width ?? 0
    const h = cv.height ?? 0
    if (!w || !h) return null
    const d = ctx.getImageData(0, 0, w, h).data
    if (!d || d.length < w * h * 4) return null
    const rows: number[] = []
    let inkPixels = 0
    for (let y = 0; y < h; y++) {
      let hasInk = false
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] >= 40) { hasInk = true; inkPixels++ }
      }
      if (hasInk) rows.push(y)
    }
    if (!rows.length) return []
    if (inkPixels / (w * h) > 0.95) return null
    const left0 = layer.left ?? 0
    const top0 = layer.top ?? 0
    const bands: TextInkBand[] = []
    let start = rows[0]!
    let prev = rows[0]!
    const flush = (end: number) => {
      let left = w
      let right = -1
      for (let y = start; y <= end; y++) {
        for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] >= 40) { if (x < left) left = x; if (x > right) right = x }
        }
      }
      if (right >= left) bands.push({ top: start + top0, bottom: end + top0, left: left + left0, right: right + left0 })
    }
    for (let i = 1; i < rows.length; i++) {
      if (rows[i]! - prev > 4) { flush(prev); start = rows[i]! }
      prev = rows[i]!
    }
    flush(prev)
    return bands.length ? bands : null
  } catch {
    return null
  }
}

/** Jangkar gambar per baris teks baru: { baseline, tx } (tx = posisi x
 *  translate sebelum fillText, dengan textAlign left + textBaseline
 *  alphabetic, seperti drawPsdText). */
export interface TextLineAnchor { baseline: number; tx: number }

/**
 * Posisikan baris-baris teks baru mengikuti pita tinta teks ASLI layer
 * (diukur measureLayerTextInkBands) — bukan mengikuti transform/bounds
 * tersimpan.
 *
 * Latar: jalur v4 mengasumsikan transform PSD menyimpan baseline baris 1
 * (ty) dan bounds menyimpan kotak layer. Itu benar untuk master pemenang
 * (build script v5), TAPI SALAH untuk master peserta (build script v4 +
 * redesign): di sana ty = ATAS kotak layer dan bounds = batas teks asli
 * sendiri. Akibatnya teks pengganti tergambar ~ascent font terlalu ke atas
 * (tema +44px, nomor +30px, nama +21px) dan ~(lebar kotak − lebar teks)/2
 * terlalu ke kiri (nama −213px, nomor −110px) — menimpa bar marun di atas
 * kotaknya (cacat render live 2026-12-05). Pita tinta asli tidak bergantung
 * pada konvensi itu: tinta asli memang berada di posisi yang benar, jadi
 * teks baru yang tintanya disejajarkan ke pita itu selalu mendarat tepat —
 * untuk kedua konvensi master.
 *
 * Bila jumlah baris baru sama dengan teks asli, tiap baris memakai pita
 * aslinya (posisi vertikal + rentang horizontal persis). Bila berbeda
 * (reflow mengubah jumlah baris), blok tinta baru dipusatkan di dalam
 * kotak tinta asli.
 */
export const anchorsFromInkBands = (
  align: 'left' | 'center' | 'right',
  sx: number,
  lines: string[],
  inks: ({ ix0: number; iy0: number; w: number; h: number } | null)[],
  bands: TextInkBand[],
): (TextLineAnchor | null)[] => {
  if (!bands.length || !lines.length) return lines.map(() => null)
  const union = {
    top: bands[0]!.top,
    bottom: bands[bands.length - 1]!.bottom,
    left: Math.min(...bands.map((b) => b.left)),
    right: Math.max(...bands.map((b) => b.right)),
  }
  let targets: { top: number; left: number; right: number }[]
  if (lines.length === bands.length) {
    targets = bands.map((b) => ({ top: b.top, left: b.left, right: b.right }))
  } else {
    const totalH = inks.reduce((s, ink) => s + (ink ? ink.h : 0), 0)
    const gap = lines.length > 1
      ? Math.min(12, Math.max(0, (union.bottom - union.top - totalH) / (lines.length - 1)))
      : 0
    const blockH = totalH + gap * (lines.length - 1)
    let top = union.top + Math.max(0, (union.bottom - union.top - blockH) / 2)
    targets = lines.map((_, i) => {
      const t = { top, left: union.left, right: union.right }
      top += (inks[i]?.h ?? 0) + gap
      return t
    })
  }
  return lines.map((_, i) => {
    const ink = inks[i]
    if (!ink) return null
    const target = targets[i]!
    const baseline = target.top - ink.iy0
    let tx: number
    if (align === 'center') tx = (target.left + target.right) / 2 - (ink.ix0 + ink.w / 2) * sx
    else if (align === 'right') tx = target.right - (ink.ix0 + ink.w) * sx
    else tx = target.left - ink.ix0 * sx
    return { baseline, tx }
  })
}

const drawPsdText = (ctx: CanvasRenderingContext2D, layer: Layer, value: string, overrideFamily?: string) => {
  const style = layer.text?.style
  const box = boundsOf(layer)
  if (!style || box.width <= 0 || box.height <= 0) return
  // v4: nama 2 baris master memakai '\r' sebagai pemisah — dulu hanya '\n'
  // yang dipisah sehingga nama tampil 1 baris di PNG (tapi 2 baris di PSD).
  const lines = value.split(/\r\n|\r|\n/)
  // Font override (pemilih font Template Designer / layerFonts): family
  // pilihan Owner menggantikan font PSD layer ini; fallback generiknya
  // dicatat di fontWarnings bila family itu tidak termuat.
  const family = overrideFamily
    ? `'${overrideFamily}', ${genericFallbackForFamily(overrideFamily)}`
    : psdFontStack(style.font?.name)
  const weight = style.fauxBold ? 'bold ' : ''
  // v4: hormati scaleX transform layer (master men-stretch teks agar
  // selebar kotak tinta contoh, mis. nama EB Garamond sx~1.22) — dulu
  // diabaikan sehingga PNG lebih sempit dari PSD. Hanya untuk teks
  // horizontal (transform [sx,0,0,1,tx,ty]); huruf arc berotasi tidak
  // lewat sini. Build master memakai SATU sx untuk semua baris satu layer
  // (transform PSD hanya menyimpan satu sx), jadi engine memakai sx yang
  // sama untuk semua baris.
  const tr = layer.text?.transform
  const sx = tr && tr.length >= 6 && tr[1] === 0 && tr[3] === 1 && tr[0] > 0 ? tr[0] : 1
  let fontSize = style.fontSize ?? Math.max(12, box.height / Math.max(1, lines.length) / 1.2)
  const fontStr = (size: number) => `${weight}${size}px ${family}`
  // v4: shrink diputuskan dari LEBAR TINTA (× sx) vs lebar kotak, persis
  // seperti fitLine di build script. Ambang berdasar advance menyusutkan
  // nama master sia-sia (advance 565 × 1.22 = 689 > kotak 674, padahal
  // tinta 667 ≤ 674).
  let inks = lines.map((line) => measureLineInk(ctx, line, fontStr(fontSize)))
  let guard = 0
  while (fontSize > 8 && guard++ < 12) {
    const widest = Math.max(0, ...inks.map((ink) => (ink ? ink.w : 0))) * sx
    if (widest <= box.width) break
    fontSize = Math.max(8, fontSize * 0.92)
    inks = lines.map((line) => measureLineInk(ctx, line, fontStr(fontSize)))
  }
  ctx.font = fontStr(fontSize)
  ctx.fillStyle = style.fillColor ? psdColorCss(style.fillColor) : '#2b2b2b'
  const justification = layer.text?.paragraphStyle?.justification
  const align = justification === 'center' ? 'center' : justification === 'right' ? 'right' : 'left'
  // --- posisi per tinta: jangkar pita tinta asli (v7) ---
  // Bila tinta teks asli layer bisa diukur dari kanvasnya, pakai itu
  // (lihat anchorsFromInkBands) — benar untuk kedua konvensi master
  // (ty = baseline maupun ty = atas kotak). Bila tidak bisa diukur
  // (kanvas stub di test, layer tanpa kanvas), jatuh ke jalur v4 di bawah.
  const origBands = measureLayerTextInkBands(layer)
  if (origBands && origBands.length) {
    const anchors = anchorsFromInkBands(align, sx, lines, inks, origBands)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    lines.forEach((line, i) => {
      const anchor = anchors[i]
      if (!anchor) return
      ctx.save()
      ctx.translate(anchor.tx, anchor.baseline)
      ctx.scale(sx, 1)
      ctx.fillText(line, 0, 0)
      ctx.restore()
    })
    return
  }
  // --- posisi per tinta (v4) ---
  // Transform + bounds tersimpan memberi posisi baris 1 secara eksak
  // (baseline = ty; jangkar horizontal dari bounds yang sudah × sx) —
  // build script memosisikan per tinta, bukan per em-box. Cara lama
  // (tengah kotak + textBaseline middle + leading 1.25×) menggeser nama
  // master ~9px ke atas dan baris 2 ~11px ke bawah, sehingga render ≠
  // komposit PSD. Baris berikut mengikuti dengan celah tinta yang dihitung
  // dari tinggi kotak (kotak = tinta ±2px), dibatasi ≤12px agar nama baru
  // yang tintanya lebih pendek tidak tersebar selebar kotak.
  const tb = layer.text?.bounds
  const anchored = !!tr && tr.length >= 6 && tr[1] === 0 && tr[3] === 1 && !!tb
  if (!anchored) {
    // Fallback (layer tanpa transform/bounds): cara lama — pusatkan em-box.
    const leading = style.autoLeading || !style.leading ? fontSize * 1.25 : style.leading
    const startY = box.y + box.height / 2 - (leading * lines.length) / 2 + leading / 2
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    const x = align === 'center' ? box.x + box.width / 2 : align === 'right' ? box.x + box.width : box.x
    lines.forEach((line, i) => {
      ctx.save()
      ctx.translate(x, startY + i * leading)
      ctx.scale(sx, 1)
      ctx.fillText(line, 0, 0)
      ctx.restore()
    })
    return
  }
  const totalH = inks.reduce((s, ink) => s + (ink ? ink.h : 0), 0)
  const gap = lines.length > 1
    ? Math.min(12, Math.max(0, (box.height - 4 - totalH) / (lines.length - 1)))
    : 0
  // Jangkar horizontal dari bounds tersimpan (nilainya sudah × sx).
  const anchorCenterX = tr[4] + (tb.left.value + tb.right.value) / 2
  const anchorLeftX = tr[4] + tb.left.value
  const anchorRightX = tr[4] + tb.right.value
  // Baris 1: baseline = ty tersimpan; tinta atas = ty + iy0 baris 1.
  let inkTop = tr[5] + (inks[0]?.iy0 ?? 0)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  lines.forEach((line, i) => {
    const ink = inks[i]
    if (!ink) return
    const top = inkTop + inks.slice(0, i).reduce((s, k) => s + (k ? k.h : 0) + gap, 0)
    const baseline = top - ink.iy0
    let tx: number
    if (align === 'center') tx = anchorCenterX - (ink.ix0 + ink.w / 2) * sx
    else if (align === 'right') tx = anchorRightX - (ink.ix0 + ink.w) * sx
    else tx = anchorLeftX - ink.ix0 * sx
    ctx.save()
    ctx.translate(tx, baseline)
    ctx.scale(sx, 1)
    ctx.fillText(line, 0, 0)
    ctx.restore()
  })
}

/* A8 — foto yang gagal dimuat TIDAK boleh dibakar ke hasil (dulu: kotak
 * merah "Foto gagal dimuat" ikut tercetak/ter-ZIP). Fungsi ini melempar;
 * pemanggil (generateType) menggagalkan baris itu dengan alasan, dan
 * baris gagal dikeluarkan dari ZIP.
 *
 * Bila clipCanvas diberikan (kanvas alpha layer `<foto>_clip_arch` dari
 * master): foto di-cover-fit ke box lalu di-mask bentuk itu di kanvas
 * sementara — destination-in di kanvas UTAMA dilarang (akan menghapus
 * seluruh desain di luar bentuk). Tanpa clip: perilaku lama (clip
 * rounded-rect + rim marun + pita emas).
 *
 * `erase` (opsional, dari paintDesign): dipanggil SEBELUM foto digambar
 * bila foto tidak menutupi kotak (zoom < 1 atau geser ekstrem) — tanpa ini
 * foto contoh master mengintip di sekeliling foto peserta. */
const drawPsdPhoto = async (
  ctx: CanvasRenderingContext2D,
  box: PsdLayer['bounds'],
  dataUrl: string,
  clipCanvas?: HTMLCanvasElement | null,
  fit?: PhotoFit,
  erase?: (box: PsdLayer['bounds'], clipCanvas?: HTMLCanvasElement | null) => void,
) => {
  const w = Math.max(1, Math.round(box.width))
  const h = Math.max(1, Math.round(box.height))
  const img = await loadImage(dataUrl)
  const iw0 = img.naturalWidth || img.width
  const ih0 = img.naturalHeight || img.height
  const r = fittedPhotoRect(iw0, ih0, box, fit)
  const iw = r.width
  const ih = r.height
  // Foto menutupi kotak? Bila tidak, hapus dulu foto contoh master di area
  // itu (toleransi 0.5px untuk pembulatan) sebelum menggambar foto peserta.
  const covers =
    r.x <= 0.5 && r.y <= 0.5 && r.x + iw >= w - 0.5 && r.y + ih >= h - 0.5
  if (!covers && erase) erase(box, clipCanvas ?? null)
  if (clipCanvas) {
    // Bentuk clip dari master (mis. arch): foto terpotong bentuk itu,
    // tanpa rim — bingkai sudah ada di composite master.
    const tmp = document.createElement('canvas')
    tmp.width = w
    tmp.height = h
    const tctx = tmp.getContext('2d')!
    tctx.drawImage(img, r.x, r.y, iw, ih)
    tctx.save()
    tctx.globalCompositeOperation = 'destination-in'
    tctx.drawImage(clipCanvas, 0, 0, w, h)
    tctx.restore()
    ctx.drawImage(tmp, box.x, box.y)
    return
  }
  ctx.save()
  roundedRectPath(ctx, box.x, box.y, w, h, Math.min(w, h) * 0.04)
  ctx.clip()
  ctx.drawImage(img, box.x + r.x, box.y + r.y, iw, ih)
  ctx.restore()
  // Bingkai resmi Laksha: rim marun + pita emas.
  const radius = Math.min(w, h) * 0.04
  const rim = Math.max(3, w * 0.008)
  ctx.save()
  roundedRectPath(ctx, box.x, box.y, w, h, radius)
  ctx.lineWidth = rim
  ctx.strokeStyle = '#7C1D3E'
  ctx.stroke()
  roundedRectPath(ctx, box.x + rim, box.y + rim, w - rim * 2, h - rim * 2, Math.max(0, radius - rim))
  ctx.lineWidth = Math.max(2, w * 0.004)
  ctx.strokeStyle = '#BD8A24'
  ctx.stroke()
  ctx.restore()
}

/**
 * A9 — token layer teks yang membawa DATA PRIBADI anak/event. Bila sebuah
 * layer bernama seperti ini TIDAK terpetakan ke nilai (tidak ada di
 * `values`), isi contoh dari master (mis. master v2: nama "Arabelle Keysha
 * Putri Syarif", "Usia : 5,5 th", "Domisili : Jember, Jawa Timur") TIDAK
 * boleh tampil di hasil: layer itu dikosongkan dan dicatat di
 * `blankedLayers`. Layer teks lain (label statis desain, mis. "HADIAH
 * PEMENANG") dibiarkan apa adanya.
 */
export const PERSONAL_PSD_LAYER_TOKENS = [
  'nama_anak', 'nomor_peserta', 'kategori', 'usia', 'domisili',
  'predikat_juara', 'tema_event', 'biaya_daftar',
] as const

export const isPersonalDataLayer = (layerName: string): boolean => {
  // Bandingkan tanpa pemisah ('biaya_daftar' == 'biaya daftar' == 'biaya-daftar').
  const flat = layerName.toLowerCase().replace(/[^a-z0-9]/g, '')
  return (PERSONAL_PSD_LAYER_TOKENS as readonly string[]).some((token) => {
    const flatToken = token.replace(/[^a-z0-9]/g, '')
    return flat === flatToken || flat.includes(flatToken)
  })
}

/**
 * A10 — font PSD (DejaVu/Liberation) tidak tersedia sebagai font web di
 * aplikasi ini (hanya Inter self-hosted) → selalu disubstitusi via
 * `psdFontStack`. Kembalikan true bila font itu akan disubstitusi, agar
 * pemanggil bisa menampilkan peringatan, bukan diam-diam mengubah huruf.
 *
 * Sejak v4: font master di-bundle di `public/fonts/` (lihat ensurePsdFonts)
 * sehingga TIDAK disubstitusi — `isBundledPsdFont` mengembalikan false
 * untuk font-font itu. DejaVu/Liberation (dipakai layer hidden/arcdef,
 * bukan teks tampil) tetap disubstitusi seperti dulu.
 */
export const isSubstitutedPsdFont = (fontName?: string, registry?: FontEntry[]): boolean => {
  const name = (fontName ?? '').toLowerCase()
  if (!name) return false
  if (isBundledPsdFont(fontName, registry)) return false
  if (/^(inter|georgia|dancing script|arial)$/.test(name)) return false
  try {
    const fonts = (globalThis as { document?: { fonts?: { check: (font: string, text?: string) => boolean } } }).document?.fonts
    if (fonts) return !fonts.check(`16px "${fontName}"`)
  } catch {
    // document.fonts tidak tersedia — pakai daftar substitusi yang diketahui.
  }
  return /dejavu|liberation/.test(name)
}

export interface PsdRenderDetail {
  dataUrl: string
  /** Layer data pribadi yang tidak terpetakan → dikosongkan (A9). */
  blankedLayers: string[]
  /** Layer teks yang latarnya tidak solid → bisa tersisa bayangan kotak tipis (A10). */
  unsolidLayers: string[]
  /** Font PSD yang disubstitusi saat render (A10). */
  fontWarnings: string[]
  /** Key teks melengkung yang diregenerasi dari nilai baru (mis. 'predikat_juara'). */
  arcRegenerated: string[]
  /** Layer foto yang dipotong mengikuti bentuk clip master (mis. 'foto'). */
  photoClipped: string[]
}

/**
 * Inti render: terapkan nilai teks + foto ke kanvas yang SUDAH berisi
 * composite master. Dipakai renderPsdPngFromParsedDetailed DAN generatePsd
 * (untuk membangun ulang composite PSD hasil generate) — satu sumber
 * kebenaran, jadi PNG dan composite PSD tidak pernah berbeda.
 */
/** Opsi render: font override per nama layer (layoutConfig.layerFonts). */
export interface PaintDesignOpts {
  fontOverrides?: Record<string, string>
  /** Family override yang GAGAL dimuat (dinormalisasi) — dicatat di fontWarnings. */
  failedOverrideFonts?: Set<string>
}

const paintDesign = async (
  ctx: CanvasRenderingContext2D,
  psd: Psd,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: PaintDesignOpts = {},
): Promise<Omit<PsdRenderDetail, 'dataUrl'>> => {
  const flat: Layer[] = []
  collectLayers(psd.children, flat)

  const blankedLayers: string[] = []
  const unsolidLayers: string[] = []
  const fontWarnings: string[] = []
  const arcRegenerated: string[] = []
  const photoClipped: string[] = []
  // Layer latar penuh-kanvas (bila ada): pikselnya = latar asli di bawah
  // teks — dipakai eraseBox untuk memulihkan latar non-solid (lihat bawah).
  const bgLayer = findFullCanvasBackgroundLayer(flat, psd.width, psd.height)
  const eraseBox = (layer: Layer) => {
    const box = boundsOf(layer)
    // Pulihkan latar dari layer Background bila AMAN: tidak ada layer lain
    // (selain Background + layer ini sendiri) yang menyentuh kotak teks —
    // maka piksel latar di bawah teks sama persis dengan Background, dan
    // penghapusan tidak meninggalkan persegi putih di latar non-solid
    // (gradien cat air frame pink). Bila tidak aman (ada dekorasi/foto/
    // teks lain yang menimpa kotak), pakai warna cincin seperti semula.
    const bgCanvas = bgLayer?.canvas as unknown as CanvasImageSource | undefined
    const overlapsOther = !!bgLayer && flat.some((l) => l !== layer && l !== bgLayer && !l.hidden
      && rectsIntersect(boundsOf(l), box))
    ctx.save()
    if (bgLayer && bgCanvas && !overlapsOther) {
      ctx.drawImage(bgCanvas, box.x - (bgLayer.left ?? 0), box.y - (bgLayer.top ?? 0), box.width, box.height, box.x, box.y, box.width, box.height)
      ctx.restore()
      return
    }
    const ring = sampleRingColor(ctx, box, psd.width, psd.height)
    if (!ring.solid) unsolidLayers.push(layer.name ?? '')
    const [r, g, b] = ring.color
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
    // Hapus hanya pita tinta teks ASLI (bukan seluruh kotak layer): di latar
    // non-solid kotak penuh meninggalkan persegi putih besar yang merusak
    // desain — pita tinta jauh lebih sempit. Bila pita tidak bisa diukur
    // (kanvas stub di test, layer tanpa kanvas), jatuh ke kotak penuh
    // (perilaku lama). Di latar solid (master maroon/pemenang) hasilnya
    // identik: warna hapusannya sama.
    const bands = measureLayerTextInkBands(layer)
    if (bands?.length) {
      for (const band of bands) {
        ctx.fillRect(band.left - 2, band.top - 2, band.right - band.left + 4, band.bottom - band.top + 4)
      }
    } else {
      ctx.fillRect(box.x, box.y, box.width, box.height)
    }
    ctx.restore()
  }

  // Hapus foto contoh master di dalam kotak foto sebelum foto peserta
  // digambar — hanya bila foto peserta tidak menutupi kotak (zoom < 1 atau
  // geser ekstrem). Isi dengan warna cincin (latar di sekitar kotak), sama
  // seperti fallback eraseBox untuk teks: di latar solid hasilnya bersih;
  // di latar non-solid warnanya perkiraan — verifikasi visual tetap perlu.
  // Bila ada clip bentuk (arch), isi hanya bentuknya, bukan kotak penuh.
  const erasePhotoArea = (box: PsdLayer['bounds'], clipCanvas?: HTMLCanvasElement | null) => {
    const ring = sampleRingColor(ctx, box, psd.width, psd.height)
    if (!ring.solid) unsolidLayers.push('foto')
    const [r, g, b] = ring.color
    const w = Math.max(1, Math.round(box.width))
    const h = Math.max(1, Math.round(box.height))
    ctx.save()
    if (clipCanvas) {
      const tmp = document.createElement('canvas')
      tmp.width = w
      tmp.height = h
      const tctx = tmp.getContext('2d')
      if (tctx) {
        tctx.fillStyle = `rgb(${r}, ${g}, ${b})`
        tctx.fillRect(0, 0, w, h)
        tctx.save()
        tctx.globalCompositeOperation = 'destination-in'
        tctx.drawImage(clipCanvas, 0, 0, w, h)
        tctx.restore()
        ctx.drawImage(tmp, box.x, box.y)
      }
    } else {
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
      ctx.fillRect(box.x, box.y, box.width, box.height)
    }
    ctx.restore()
  }

  for (const layer of flat) {
    if (!layer.text || layer.hidden) continue
    const name = layer.name ?? ''
    // Huruf lengkung + definisinya ditangani langkah arc di bawah — bukan
    // sebagai teks biasa (nama layer-nya bukan key values).
    if (isArcLetterLayer(name) || isArcDefLayer(name)) continue
    if (Object.prototype.hasOwnProperty.call(values, name)) {
      // A9/A10: hapus teks lama lalu gambar teks baru; catat bila latar
      // tidak solid atau font disubstitusi — JANGAN diam-diam.
      eraseBox(layer)
      const override = opts.fontOverrides?.[name]
      if (override) {
        // Teks melengkung (arc) TIDAK di-override — huruf arc memakai
        // font master (def.font); hanya teks horizontal yang di-override.
        if (opts.failedOverrideFonts?.has(normalizeFamilyName(override))) {
          fontWarnings.push(`Font '${override}' (layer '${name}') gagal dimuat — memakai font pengganti.`)
        } else if (isSubstitutedPsdFont(override)) {
          fontWarnings.push(`Font '${override}' (layer '${name}') tidak tersedia — memakai font pengganti.`)
        }
      } else if (isSubstitutedPsdFont(layer.text.style?.font?.name)) {
        fontWarnings.push(`Font PSD '${layer.text.style?.font?.name}' (layer '${name}') disubstitusi — tampilan huruf mendekati, bukan identik.`)
      }
      // v6: reflow nilai mengikuti jumlah baris teks asli layer.
      drawPsdText(ctx, layer, reflowTextValue(layer.text?.text ?? '', String(values[name])), override)
    } else if (isPersonalDataLayer(name)) {
      // A9: layer data pribadi tanpa nilai → kosongkan, jangan tampilkan
      // data contoh master (nama/usia/domisili anak contoh).
      eraseBox(layer)
      blankedLayers.push(name)
    }
  }

  // Teks melengkung dinamis: hapus huruf lama dari composite, gambar
  // huruf dari nilai baru mengikuti busur yang sama.
  const defs: ArcDef[] = []
  for (const layer of flat) {
    if (layer.text && isArcDefLayer(layer.name ?? '')) {
      const def = parseArcDef(layer.text.text ?? '')
      if (def) defs.push(def)
    }
  }
  if (!defs.length) {
    const legacy = recoverArcDef(psd.children, 'predikat_juara')
    if (legacy) defs.push(legacy)
  }
  for (const def of defs) {
    const raw = values[def.key]
    if (raw == null || String(raw).trim() === '') continue
    const value = String(raw).toUpperCase()
    const keyed = flat.filter((l) => new RegExp(`^arc_${def.key}_\\d+$`).test(l.name ?? ''))
    const legacy = flat.filter((l) => /^arc_\d+$/.test(l.name ?? ''))
    const old = keyed.length ? keyed : legacy
    if (!old.length) continue
    const oldText = old.map((l) => l.text?.text ?? '').join('')
    if (oldText === value.replace(/ /g, '')) continue
    for (const l of old) eraseBox(l)
    const measure = (ch: string): ArcInkMetrics | null =>
      def.metrics?.[ch] ?? measureCharInkRuntime(ch, def.fontSize, def.font, def.weight ?? 700)
    const letters = computeArcLetters(def, value, measure)
    if (isSubstitutedPsdFont(def.psdFont ?? def.font)) {
      fontWarnings.push(`Font lengkung '${def.psdFont ?? def.font}' disubstitusi — tampilan huruf mendekati, bukan identik.`)
    }
    for (const letter of letters) {
      ctx.save()
      ctx.translate(letter.tx, letter.ty)
      ctx.transform(letter.cos, letter.sin, -letter.sin, letter.cos, 0, 0)
      ctx.font = `${def.weight ?? 700} ${def.fontSize}px ${psdFontStack(def.font)}`
      ctx.fillStyle = def.color ?? '#7c1d3e'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(letter.ch, 0, 0)
      ctx.restore()
    }
    arcRegenerated.push(def.key)
  }

  for (const photo of photos) {
    if (!photo?.dataUrl) continue
    const target = findLayer(psd.children, photo.layerName)
    if (!target || target.hidden) continue
    // Bentuk clip dari master; tanpa itu, foto tetap persegi (fallback).
    const clip = findClipLayer(psd.children, photo.layerName)
    const box = clip ? boundsOf(clip) : boundsOf(target)
    const clipCanvas = clip?.canvas as HTMLCanvasElement | undefined
    await drawPsdPhoto(ctx, box, photo.dataUrl, clipCanvas ?? null, photo.fit, erasePhotoArea)
    if (clip) photoClipped.push(photo.layerName)
    // v4: foto harus berada di posisi tumpukannya, bukan di atas segalanya.
    // Layer raster DI ATAS foto (mis. frame_arch: pita marun + garis emas
    // yang menimpa tepi foto) harus digambar ulang setelah foto — kalau
    // tidak, foto menutupi garis emas (r 385..389) dan render ≠ komposit
    // master. Gambar ulang DICLIP ke BENTUK clip (arch), bukan ke kotak
    // foto: foto hanya menutupi bentuk itu, jadi hanya itu yang perlu
    // dipulihkan. Bila diclip ke kotak, tepi AA bingkai (di luar arch)
    // tergambar dua kali dan menggelap (blend ganda) — terukur: tepi
    // dalam bingkai r=394 lebih gelap di render. Layer teks dilewati:
    // sudah digambar dengan nilai baru di atas (menggambar ulang kanvasnya
    // akan menimpa teks baru dengan teks lama).
    const idx = flat.indexOf(target)
    if (idx >= 0 && clipCanvas) {
      const aboveLayers = flat.slice(idx + 1).filter((l) => !l.text && !l.hidden && l.canvas)
      if (aboveLayers.length) {
        const tmp = document.createElement('canvas')
        tmp.width = Math.max(1, Math.round(box.width))
        tmp.height = Math.max(1, Math.round(box.height))
        const tctx = tmp.getContext('2d')
        if (tctx) {
          for (const above of aboveLayers) {
            if (!above.canvas || above.left === undefined || above.top === undefined) continue
            tctx.drawImage(above.canvas, above.left - box.x, above.top - box.y)
          }
          if (clipCanvas) {
            tctx.save()
            tctx.globalCompositeOperation = 'destination-in'
            tctx.drawImage(clipCanvas, 0, 0, tmp.width, tmp.height)
            tctx.restore()
          }
          ctx.drawImage(tmp, box.x, box.y)
        }
      }
    }
  }
  return { blankedLayers, unsolidLayers, fontWarnings, arcRegenerated, photoClipped }
}

export const renderPsdPngFromParsedDetailed = async (
  psd: Psd,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: { fontOverrides?: Record<string, string> } = {},
): Promise<PsdRenderDetail> => {
  const composite = psd.canvas
  if (!composite) {
    throw new Error('Master PSD tidak memiliki gambar gabungan (composite). Render lokal butuh PSD dengan composite utuh.')
  }
  // v4: font master harus terdaftar SEBELUM paintDesign menggambar teks —
  // kalau tidak, teks render dengan font pengganti (dulu: Georgia).
  await ensurePsdFonts()
  // Font override harus termuat SEBELUM teks digambar — tunggu tiap family;
  // yang gagal dicatat di fontWarnings (bukan diam-diam fallback). Di Node
  // (tanpa document/FontFace) dilewati — harness Node mendaftarkan font
  // sendiri lewat GlobalFonts.
  const failedOverrideFonts = new Set<string>()
  if (opts.fontOverrides && typeof document !== 'undefined' && 'FontFace' in globalThis) {
    await Promise.all(Object.values(opts.fontOverrides).map(async (fam) => {
      if (!(await ensureFontLoaded(fam))) failedOverrideFonts.add(normalizeFamilyName(fam))
    }))
  }
  const canvas = document.createElement('canvas')
  canvas.width = psd.width
  canvas.height = psd.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(composite, 0, 0)
  const detail = await paintDesign(ctx, psd, values, photos, { fontOverrides: opts.fontOverrides, failedOverrideFonts })
  return { dataUrl: canvas.toDataURL('image/png'), ...detail }
}

export const renderPsdPngFromParsed = async (
  psd: Psd,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: { fontOverrides?: Record<string, string> } = {},
): Promise<string> => (await renderPsdPngFromParsedDetailed(psd, values, photos, opts)).dataUrl

/** Render PNG lokal penuh dari master PSD (parse sekali via cache) + nilai teks + foto. */
export const renderPsdPng = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: { fontOverrides?: Record<string, string> } = {},
): Promise<string> => renderPsdPngFromParsed(loadMasterPsd(bytes), values, photos, opts)

/* ============================================================================
 * SHIM LIVE — generateDesign (dipakai Template.tsx live).
 *
 * Live: generateDesign(bytes, values, photos) → { psdBytes, pngBytes }
 * (keduanya ArrayBuffer). Dibangun di atas generatePsd + renderPsdPng lt2;
 * data URL PNG diubah ke ArrayBuffer lewat atob (tanpa base64-js).
 *
 * CATATAN KONFLIK TIPE (laporan F2): renderPsdPng LIVE mengembalikan
 * Promise<ArrayBuffer>, sedangkan renderPsdPng lt2 mengembalikan
 * Promise<string> (data URL) — Template.tsx lt2 mengandalkan bentuk
 * string itu. Signature lt2 TIDAK diubah; pemanggil live memakai
 * generateDesign ini sebagai gantinya.
 * ========================================================================== */
const dataUrlToBytes = (dataUrl: string): ArrayBuffer => {
  const base64 = dataUrl.split(',')[1] ?? ''
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export const generateDesign = async (
  bytes: ArrayBuffer,
  values: PsdValues,
  photos: PsdPhoto[] = [],
  opts: { fontOverrides?: Record<string, string>; synthesizeTxt2?: boolean } = {},
): Promise<{ psdBytes: ArrayBuffer; pngBytes: ArrayBuffer }> => ({
  psdBytes: await generatePsd(bytes, values, photos, opts),
  pngBytes: dataUrlToBytes(await renderPsdPng(bytes, values, photos, { fontOverrides: opts.fontOverrides })),
})
