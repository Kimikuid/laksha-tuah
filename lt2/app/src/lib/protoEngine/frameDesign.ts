/**
 * Definisi desain Frame Peserta mesin prototipe (port Space
 * `prototipe-editor-fabric`): kanvas 1254×1254 unit (persegi, sama dengan
 * template Pink — keputusan user 2026-12-10 08:59 "Ukurannya juga harus
 * sama"), kotak foto, varian warna Maroon/Pink, dan builder kanvas
 * Fabric dari FrameInput.
 *
 * Warna prototipe dipertahankan apa adanya (maroon #6d1220 dkk.) — itu
 * yang user setujui di HP. Font memakai set aplikasi (tanpa Google
 * Fonts): judul/pita = Playfair Display, nama/nomor/keterangan/data =
 * Montserrat, tema = Great Vibes, biaya = Baloo 2 (layout Pink §B7).
 */
import { fabric } from 'fabric'
import type { PhotoFit } from '../../types'
import { fontStackForFamily } from './fonts'
import type { FrameInfo } from './frameInfo'
import { infoDisplayValue } from './frameInfo'

export const FRAME_W = 1254
export const FRAME_H = 1254
/**
 * Skala ekspor: 1 unit desain = 1 piksel PSD/PNG (1254×1254). Dulu 2
 * (kanvas 800×1000 → PSD/PNG 1600×2000); sejak ukuran disamakan dengan
 * template Pink, tidak ada lagi pengali.
 */
export const FRAME_EXPORT_SCALE = 1
/** Kotak foto dalam unit desain — layout Pink (§B7, pink-layout.json):
 * x 10,4%, y 22,4%, w 41,9%, h 52,4% dari 1254 (kolom kiri). */
export const FRAME_PHOTO = { x: 130, y: 281, w: 525, h: 657, r: 30 }
/** Kolom kanan layout Pink: tema, hadiah, nomor, data (x 640–1217, 51–97%). */
export const COL_RIGHT = { x: 640, w: 577 }
/** Kolom kiri layout Pink: foto, biaya, IG (x 130–655). */
export const COL_LEFT = { x: 130, w: 525 }
/** Pita judul kartu (tema/hadiah/nomor/data): lebar 326, tinggi 30,
 * tengah kolom kanan (x 765–1091), menumpang 15px di atas kartunya. */
export const RIBBON = { x: 765, w: 326, h: 30 }
/** Ritme vertikal kolom kanan (§B9, perbaikan kerapian 2026-12-10):
 * celah seragam INFO_GAP antar blok (glif bawah blok sebelumnya → pita
 * berikutnya; sama dengan celah antar-kartu lama 35px), pita menumpang
 * RIBBON_OVERLAP di atas kartunya, padding dalam kartu CARD_PAD atas /
 * bawah dan CARD_PAD_X kiri / kanan. */
export const INFO_GAP = 35
export const RIBBON_OVERLAP = 15
export const CARD_PAD = 18
export const CARD_PAD_X = 25
/** Pengali tinggi baris Fabric 5 (`_fontSizeMult` 1.13): satu baris teks
 * setinggi fontSize × 1.13; tiap baris tambahan × lineHeight (baris
 * terakhir tanpa pengali lineHeight — lihat `calcTextHeight`). Dipakai
 * menghitung tinggi kartu dari isinya; JANGAN pakai `.height` textbox
 * (stub test menghitung tinggi berbeda: fontSize × 1.16 × baris). */
export const FABRIC_LINE_MULT = 1.13
export const FRAME_MAX_ZOOM_PCT = 350

export type FrameVariantKey = 'maroon' | 'pink'
export interface FrameVariant {
  main: string
  band: string
  name: string
  sub: string
  bg: string
  /** Warna aksen script Pink (tema GreatVibes + biaya Baloo 2) — disampel
   * dari fill `tema_event` master Pink (#BE0061); maroon = main. */
  script: string
}
export const FRAME_VARIANTS: Record<FrameVariantKey, FrameVariant> = {
  maroon: { main: '#6d1220', band: '#6d1220', name: '#5c0f1c', sub: '#8a5a4a', bg: '#fdf6ea', script: '#6d1220' },
  pink: { main: '#d96b8f', band: '#d96b8f', name: '#a83a5e', sub: '#9a6a72', bg: '#fff5f7', script: '#be0061' },
}

/**
 * Urutan layer default (bawah → atas) — persis urutan PSD prototipe.
 * Panel info duduk di antara foto dan nama (menu tampil terbalik:
 * … nama, info IG, biaya, hadiah, tema, foto, frame, latar).
 */
export const FRAME_DEFAULT_ORDER = ['bg', 'frame', 'photo', 'tema', 'hadiah', 'biaya', 'infoIg', 'name', 'sub', 'title', 'titleSub', 'band', 'bandText']
/** Kunci unit teks yang bisa di-override font-nya lewat layerFonts. */
export const FRAME_TEXT_UNITS = ['name', 'sub', 'title', 'titleSub', 'bandText', 'tema', 'hadiah', 'biaya', 'infoIg'] as const
export type FrameTextUnit = (typeof FRAME_TEXT_UNITS)[number]

/** Palet swatch panel Frame (port COLORS prototipe). */
export const FRAME_COLORS = ['#6d1220', '#d96b8f', '#c39a3b', '#2b1418', '#ffffff', '#8a5a4a', '#7a9e7e', '#5b7fa6']
export const FRAME_BG_COLORS = ['#fdf6ea', '#fff5f7', '#ffffff', '#f7e9e4', '#eef3e6', '#e8eef7', '#2b1418', '#6d1220']

export interface FilterState {
  preset: string
  brightness: number
  contrast: number
  saturation: number
  mode: 'none' | 'grayscale' | 'sepia'
}
export const FILTER_PRESETS: { key: string; label: string; brightness: number; contrast: number; saturation: number; mode: FilterState['mode'] }[] = [
  { key: 'asli', label: 'Asli', brightness: 0, contrast: 0, saturation: 0, mode: 'none' },
  { key: 'cerah', label: 'Cerah', brightness: 12, contrast: 6, saturation: 10, mode: 'none' },
  { key: 'vivid', label: 'Vivid', brightness: 4, contrast: 14, saturation: 38, mode: 'none' },
  { key: 'lembut', label: 'Lembut', brightness: 10, contrast: -14, saturation: -18, mode: 'none' },
  { key: 'hitamputih', label: 'Hitam Putih', brightness: 4, contrast: 10, saturation: 0, mode: 'grayscale' },
  { key: 'sepia', label: 'Sepia', brightness: 4, contrast: 4, saturation: 0, mode: 'sepia' },
]
export const DEFAULT_FILTER_STATE: FilterState = { preset: 'asli', brightness: 0, contrast: 0, saturation: 0, mode: 'none' }

/** Input pembangunan satu frame (dari baris generate / editor). */
export interface FrameInput {
  /** Data URL foto (bila ada). */
  photoDataUrl?: string
  photoId?: string
  name: string
  /** Baris nomor kartu Pink, mis. '#001 • BABY'. */
  sub: string
  variant?: FrameVariantKey
  /** Font per unit teks (kunci unit → family registry). */
  layerFonts?: Record<string, string>
  /** Panel info (tema/hadiah/biaya/IG) — data asli event/pendaftaran. */
  info?: FrameInfo
  /** Penyesuaian foto (geser + zoom) — dipakai generate/edit. */
  photoFit?: PhotoFit
}

/** Objek Fabric tambahan yang dipakai mesin (di luar @types/fabric). */
export type ProtoObject = fabric.Object & {
  __kind?: string
  __label?: string
  __shape?: string
  __rowId?: string
  __imageId?: string
  __maskFrame?: boolean
  __clipBelow?: boolean
  __hiddenByMenu?: boolean
  __clipToken?: number
}

/** Pegangan satu dokumen frame (kanvas + objek + state urutan). */
export interface ProtoFrameHandle {
  canvas: fabric.Canvas
  bgRect: fabric.Rect
  outerStroke: fabric.Rect
  innerStroke: fabric.Rect
  photoStroke: fabric.Rect
  stars: fabric.Text[]
  title: fabric.Text
  titleSub: fabric.Text
  band: fabric.Rect
  bandText: fabric.Text
  nameText: fabric.Textbox
  subText: fabric.Textbox
  /** Panel info: judul + nilai per kolom (judul = header kecil emas). */
  temaHeader: fabric.Textbox
  temaValue: fabric.Textbox
  hadiahHeader: fabric.Textbox
  hadiahList: fabric.Textbox
  biayaHeader: fabric.Textbox
  biayaValue: fabric.Textbox
  igHeader: fabric.Textbox
  igValue: fabric.Textbox
  /** Kartu data (unit 'name'): pita + label "Nama :" + usia + domisili. */
  dataHeader: fabric.Textbox
  dataNameLabel: fabric.Textbox
  dataUsia: fabric.Textbox
  dataDomisili: fabric.Textbox
  /** Pita kartu nomor (unit 'sub'). */
  nomorHeader: fabric.Textbox
  /** Kartu/pita vektor layout Pink — bagian unit 'frame' (dekor). */
  temaRibbon: fabric.Rect
  hadiahRibbon: fabric.Rect
  hadiahCard: fabric.Rect
  nomorRibbon: fabric.Rect
  nomorCard: fabric.Rect
  dataRibbon: fabric.Rect
  dataCard: fabric.Rect
  photo: fabric.Image | null
  photoId: string | null
  /** Data URL foto per id (dipakai restore undo + ganti foto). */
  photoSources: Record<string, string>
  frameImg: fabric.Image | null
  importedImages: Record<string, unknown>
  layerOrder: string[]
  userStack: fabric.Object[]
  customNames: Record<string, string>
  variantKey: FrameVariantKey
  decor: { stars: boolean; inner: boolean }
  /** false setelah impor PSD: dekor vektor digantikan isi PSD. */
  vectorDecor: boolean
  frameHidden: boolean
  filterState: FilterState
  dispose: () => void
}

const deco = <T extends fabric.Object>(obj: T): T => {
  ;(obj as fabric.Object).set({ selectable: false, evented: false })
  return obj
}

/** Handle seleksi Fabric (lingkaran marun + garis emas). Ukuran sengaja
 *  kecil — dulu cornerSize 40 membuat lingkaran raksasa menutupi foto di
 *  HP (screenshot user 2026-12-10); touchCornerSize tetap lega untuk jari. */
const handleStyle = (cornerSize: number, touchSize: number) => ({
  borderColor: '#c39a3b', cornerColor: '#6d1220', cornerStrokeColor: '#f3d98b',
  cornerSize, touchCornerSize: touchSize, borderScaleFactor: 2.5,
  cornerStyle: 'circle' as const, transparentCorners: false,
})

export const protoShadow = (): fabric.Shadow =>
  new fabric.Shadow({ color: 'rgba(60,10,20,.45)', blur: 6, offsetX: 2, offsetY: 3 })

/** Family default tiap unit teks (sebelum override layerFonts). Nama kini
 * baris data kartu (Montserrat, seperti keterangan), bukan judul besar. */
const unitFont = (unit: FrameTextUnit, layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[unit]
  if (override) return fontStackForFamily(override)
  if (unit === 'sub' || unit === 'titleSub' || unit === 'name') return 'Montserrat, sans-serif'
  return '"Playfair Display", serif'
}

/**
 * Teks panel info: tanpa padding supaya tepi tepat di x kolom. Perataan
 * ikut unit (tema/biaya/IG/nomor tengah ala Pink, hadiah kiri). Header
 * pita = putih (di atas pita varian); nilai tema = GreatVibes, nilai
 * biaya = Baloo 2 (seperti master Pink); hadiah/IG/data = Montserrat.
 */
const makeInfoText = (text: string, opts: fabric.ITextboxOptions): fabric.Textbox => {
  const t = new fabric.Textbox(text, {
    originX: 'left', textAlign: 'left', padding: 0,
    lockScalingFlip: true, lockRotation: true, ...handleStyle(20, 48), ...opts,
  })
  t.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  return t
}

const infoFont = (unit: FrameTextUnit, kind: 'header' | 'value', layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[unit]
  if (override) return fontStackForFamily(override)
  if (kind === 'header') return 'Montserrat, sans-serif'
  if (unit === 'tema') return '"Great Vibes", cursive'
  if (unit === 'biaya') return '"Baloo 2", sans-serif'
  return 'Montserrat, sans-serif'
}

/** Geometri panel info mengikuti layout Pink — lihat §B7
 * ENGINE-REPLACE.md; koordinat ditulis inline di buildProtoFrame. */

/**
 * Kecilkan fontSize sebuah Textbox sampai teksnya muat SATU baris dalam
 * lebar kotaknya (dipakai nilai biaya — lihat komentar di biayaValue).
 * initDimensions() dipanggil eksplisit sesudah tiap set() supaya
 * textLines terhitung ulang (Fabric sungguhan maupun stub test).
 * Berhenti di lantai minSize dan dibatasi iterasinya — tidak pernah
 * throw dan tidak pernah loop selamanya bila textLines tidak berubah.
 */
export const fitTextToOneLine = (
  box: fabric.Textbox,
  minSize = 56,
  step = 8,
): void => {
  const lines = () => (box.textLines?.length ?? 1)
  let guard = 0
  while (lines() > 1 && (box.fontSize ?? 0) > minSize && guard < 80) {
    box.set('fontSize', Math.max(minSize, (box.fontSize ?? minSize) - step))
    box.initDimensions()
    guard++
  }
}

/**
 * Bangun objek-objek frame di kanvas yang diberikan (foto belum dimuat —
 * pakai setFramePhoto setelah gambar siap). Kanvas dibuat pemanggil
 * (browser: elemen <canvas> nyata; Node/test: stub fabric).
 */
export const buildProtoFrame = (canvas: fabric.Canvas, input: FrameInput): ProtoFrameHandle => {
  const variantKey = input.variant === 'pink' ? 'pink' : 'maroon'
  const variant = FRAME_VARIANTS[variantKey]
  const layerFonts = input.layerFonts
  canvas.backgroundColor = variant.bg

  const bgRect = deco(new fabric.Rect({ left: 0, top: 0, width: FRAME_W, height: FRAME_H, fill: variant.bg }))
  canvas.add(bgRect)
  const outerStroke = deco(new fabric.Rect({
    left: 41, top: 33, width: FRAME_W - 82, height: FRAME_H - 66, rx: 56, ry: 45,
    fill: 'transparent', stroke: variant.main, strokeWidth: 13,
  }))
  const innerStroke = deco(new fabric.Rect({
    left: 72, top: 58, width: FRAME_W - 144, height: FRAME_H - 116, rx: 44, ry: 35,
    fill: 'transparent', stroke: '#c39a3b', strokeWidth: 4,
  }))
  const photoStroke = deco(new fabric.Rect({
    left: FRAME_PHOTO.x, top: FRAME_PHOTO.y, width: FRAME_PHOTO.w, height: FRAME_PHOTO.h,
    rx: FRAME_PHOTO.r, ry: FRAME_PHOTO.r, fill: 'transparent', stroke: '#c39a3b', strokeWidth: 6,
  }))
  const title = deco(new fabric.Text('LAKSHA TUAH', {
    left: FRAME_W / 2, top: 125, originX: 'center',
    fontFamily: unitFont('title', layerFonts), fontWeight: 800, fontSize: 60,
    fill: variant.main, charSpacing: 180,
  }))
  const titleSub = deco(new fabric.Text('P H O T O   C O N T E S T', {
    left: FRAME_W / 2, top: 198, originX: 'center',
    fontFamily: unitFont('titleSub', layerFonts), fontWeight: 700, fontSize: 23,
    fill: '#b08a35', charSpacing: 120,
  }))
  const stars: fabric.Text[] = []
  const starDefs: [number, number, number][] = [[144, 120, 38], [1110, 120, 38], [94, 1003, 23], [1166, 1003, 23], [204, 176, 25], [1050, 176, 25]]
  for (const [x, y, size] of starDefs) {
    stars.push(deco(new fabric.Text('★', {
      left: x, top: y, originX: 'center', originY: 'center', fontSize: size, fill: '#c39a3b',
    })))
  }
  const band = deco(new fabric.Rect({ left: 0, top: FRAME_H - 80, width: FRAME_W, height: 80, fill: variant.band }))
  const bandText = deco(new fabric.Text('Laksha Tuah Photo Contest', {
    left: FRAME_W / 2, top: FRAME_H - 40, originX: 'center', originY: 'center',
    fontFamily: unitFont('bandText', layerFonts), fontWeight: 700, fontSize: 34, fill: '#f3d98b',
  }))
  ;(title as ProtoObject).__kind = 'title'
  ;(titleSub as ProtoObject).__kind = 'titleSub'
  ;(band as ProtoObject).__kind = 'band'
  ;(bandText as ProtoObject).__kind = 'bandText'
  ;(bgRect as ProtoObject).__kind = 'bg'
  const decorTop: fabric.Object[] = [...stars, outerStroke, innerStroke, photoStroke, title, titleSub, band, bandText]
  decorTop.forEach((o) => canvas.add(o))

  // ---- Geometri kolom kanan (§B9, perbaikan kerapian 2026-12-10) ----
  // Daftar hadiah dibuat DULU: tinggi kartu hadiah dihitung dari isinya
  // (baris × tinggi baris Fabric) + padding seragam, bukan angka tetap —
  // dulu kartu 389 tetap sementara isinya 11 baris, sampai baris
  // "+1 hadiah lainnya" jatuh DI LUAR kartu. Font hadiah 22 (dulu 20)
  // supaya blok teks mengisi lebar kartu (~71% vs ~60% dulu).
  // Posisi nomor/data MENGALIR dari bawah kartu hadiah (celah seragam
  // INFO_GAP), jadi kartu yang isinya berubah tidak menabrak blok di
  // bawahnya. Untuk data 6 hadiah SOP: pita tema 240, pita hadiah 386,
  // kartu hadiah 401–873, pita nomor 908, kartu nomor 923–988, pita
  // data 1023, kartu data 1038–1152 (pita bawah y 1174).
  const info = input.info
  const temaVal = infoDisplayValue(info?.theme ?? '')
  // Tema HARUS satu baris: geometri di bawah (pita hadiah dst.) dihitung
  // untuk satu baris tema, jadi tema panjang yang wrap 2 baris menabrak
  // pita HADIAH PEMENANG. Tingkat ukuran menurut panjang teks (kotak
  // 577px, script Great Vibes) + fitTextToOneLine sesudah temaValue
  // dibuat untuk menangkap font lebar/huruf kapital yang lolos hitungan
  // panjang. Tema pendek (mis. "Bebas") tidak berubah.
  const temaSize = temaVal.length <= 12 ? 80
    : temaVal.length <= 20 ? 65
    : temaVal.length <= 27 ? 55
    : temaVal.length <= 34 ? 44
    : temaVal.length <= 42 ? 36
    : 30
  const hadiahList = makeInfoText((info?.prizeLines ?? ['-']).join('\n'), {
    left: COL_RIGHT.x + CARD_PAD_X, top: 0, width: COL_RIGHT.w - CARD_PAD_X * 2,
    fontFamily: infoFont('hadiah', 'value', layerFonts), fontWeight: 600, fontSize: 22,
    fill: variant.name, lineHeight: 1.65,
  })
  const hadiahLineH = (hadiahList.fontSize ?? 22) * (hadiahList.lineHeight ?? 1.65) * FABRIC_LINE_MULT
  const hadiahTextH = (hadiahList.textLines.length - 1) * hadiahLineH + hadiahLineH / (hadiahList.lineHeight ?? 1.65)
  const hadiahCardH = CARD_PAD + Math.ceil(hadiahTextH) + CARD_PAD
  const temaRibbonTop = 240
  const temaValueTop = temaRibbonTop + 38
  const hadiahRibbonTop = Math.round(temaValueTop + temaSize * FABRIC_LINE_MULT + 18)
  const hadiahCardTop = hadiahRibbonTop + RIBBON_OVERLAP
  const nomorRibbonTop = hadiahCardTop + hadiahCardH + INFO_GAP
  const nomorCardTop = nomorRibbonTop + RIBBON_OVERLAP
  const nomorCardH = 65
  const dataRibbonTop = nomorCardTop + nomorCardH + INFO_GAP
  const dataCardTop = dataRibbonTop + RIBBON_OVERLAP
  const dataCardH = 114
  const dataRowTop = dataCardTop + CARD_PAD
  const subTextTop = nomorCardTop + 17
  hadiahList.set('top', hadiahCardTop + CARD_PAD)

  // Nama = baris pertama kartu data Pink (label "Nama :" objek sendiri di
  // bawah); nomor = nilai kartu nomor ("#001 • BABY", tengah).
  // Nilai nama mulai 13px setelah label (dulu 33px: "Yaya Putri"
  // terdorong jauh ke kanan); ketiga baris data kini SATU pola — semua
  // "Label : Nilai" rata kiri dengan indent sama (dulu Usia/Domisili
  // rata tengah sementara Nama rata kiri).
  const nameText = makeInfoText(input.name || 'Nama Peserta', {
    left: COL_RIGHT.x + 112, top: dataRowTop, width: COL_RIGHT.w - 137,
    fontFamily: unitFont('name', layerFonts), fontWeight: 700, fontSize: 21, fill: variant.name,
  })
  ;(nameText as ProtoObject).__kind = 'name'
  const subText = makeInfoText(input.sub || '', {
    left: COL_RIGHT.x, top: subTextTop, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: unitFont('sub', layerFonts), fontWeight: 700, fontSize: 30, fill: variant.name,
  })
  ;(subText as ProtoObject).__kind = 'sub'
  canvas.add(nameText, subText)

  // ---- Panel info ala Pink (§B7, geometri §B9) ----
  // Kolom kiri (x 130–655): foto di atas, lalu biaya, lalu IG.
  // Kolom kanan (x 640–1217): tema (pita + script), hadiah (pita + kartu),
  // nomor (pita + kartu), data (pita + kartu). Kartu/pita = Rect vektor
  // di unit 'frame' (satu layer raster "Frame & dekorasi" di PSD);
  // semua teks hidup (Textbox) → layer teks di PSD + bisa diedit.
  // Nilai kosong tampil "-" (lihat frameInfo), bukan angka karangan.
  // Pita menumpang RIBBON_OVERLAP di atas kartu (seperti master Pink);
  // kartu krem; semua pita simetris di tengah kartunya (pusat x 928).
  const mkRibbon = (top: number) => deco(new fabric.Rect({
    left: RIBBON.x, top, width: RIBBON.w, height: RIBBON.h, rx: 15, ry: 15, fill: variant.main,
  }))
  const mkCard = (top: number, height: number) => deco(new fabric.Rect({
    left: COL_RIGHT.x, top, width: COL_RIGHT.w, height, rx: 15, ry: 15,
    fill: '#fffdf8', stroke: '#c39a3b', strokeWidth: 2.5,
  }))
  const temaRibbon = mkRibbon(temaRibbonTop)
  const hadiahRibbon = mkRibbon(hadiahRibbonTop)
  const hadiahCard = mkCard(hadiahCardTop, hadiahCardH)
  const nomorRibbon = mkRibbon(nomorRibbonTop)
  const nomorCard = mkCard(nomorCardTop, nomorCardH)
  const dataRibbon = mkRibbon(dataRibbonTop)
  const dataCard = mkCard(dataCardTop, dataCardH)
  canvas.add(temaRibbon, hadiahCard, hadiahRibbon, nomorCard, nomorRibbon, dataCard, dataRibbon)
  // Teks pita: putih tebal 19px, tengah di atas pitanya.
  const ribbonText = (text: string, top: number) => makeInfoText(text, {
    left: RIBBON.x, top, width: RIBBON.w, textAlign: 'center',
    fontFamily: 'Montserrat, sans-serif', fontWeight: 700, fontSize: 19, fill: '#ffffff',
  })
  const temaHeader = ribbonText('TEMA LOMBA', temaRibbonTop + 5)
  const temaValue = makeInfoText(temaVal, {
    left: COL_RIGHT.x, top: temaValueTop, width: COL_RIGHT.w, textAlign: 'center',
    fontFamily: infoFont('tema', 'value', layerFonts), fontWeight: 400, fontSize: temaSize, fill: variant.script,
  })
  // Pengaman font asli: bila tema tetap wrap (huruf kapital lebar, font
  // pengganti Owner), kecilkan sampai satu baris. Lantai 14px hanya
  // tercapai tema ekstrem (harness tools/jaga-tema-panjang: 41 karakter
  // KAPITAL di Great Vibes sangat lebar, butuh ~14px untuk satu baris
  // di kotak 577px; tema panjang wajar berhenti jauh di atasnya).
  // Pita hadiah dihitung dari temaSize awal, jadi pengecilan hanya
  // menambah celah, tidak pernah menabrak.
  fitTextToOneLine(temaValue, 14, 2)
  const hadiahHeader = ribbonText('HADIAH PEMENANG', hadiahRibbonTop + 5)
  const nomorHeader = ribbonText('NOMOR PESERTA', nomorRibbonTop + 5)
  const dataHeader = ribbonText('DATA PESERTA', dataRibbonTop + 5)
  const dataNameLabel = makeInfoText('Nama :', {
    left: COL_RIGHT.x + CARD_PAD_X, top: dataRowTop, width: 100,
    fontFamily: 'Montserrat, sans-serif', fontWeight: 700, fontSize: 21, fill: variant.name,
  })
  // Baris data ke-2/3: SATU pola dengan baris Nama — "Label : Nilai"
  // rata kiri, indent sama (x +25); dulu rata tengah.
  const dataUsia = makeInfoText(`Usia : ${infoDisplayValue(info?.usia ?? '')}`, {
    left: COL_RIGHT.x + CARD_PAD_X, top: dataRowTop + 30, width: COL_RIGHT.w - CARD_PAD_X * 2, textAlign: 'left',
    fontFamily: 'Montserrat, sans-serif', fontWeight: 700, fontSize: 21, fill: variant.name,
  })
  const dataDomisili = makeInfoText(`Domisili : ${infoDisplayValue(info?.domisili ?? '')}`, {
    left: COL_RIGHT.x + CARD_PAD_X, top: dataRowTop + 60, width: COL_RIGHT.w - CARD_PAD_X * 2, textAlign: 'left',
    fontFamily: 'Montserrat, sans-serif', fontWeight: 700, fontSize: 21, fill: variant.name,
  })
  const biayaHeader = makeInfoText('BIAYA DAFTAR', {
    left: COL_LEFT.x, top: 951, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: infoFont('biaya', 'header', layerFonts), fontWeight: 700,
    fontSize: 19, fill: variant.name, charSpacing: 120,
  })
  const biayaValue = makeInfoText(infoDisplayValue(info?.fee ?? ''), {
    left: COL_LEFT.x, top: 976, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: infoFont('biaya', 'value', layerFonts), fontWeight: 800, fontSize: 120, fill: variant.script,
    lineHeight: 1.0,
  })
  // Nilai biaya HARUS satu baris: label generik preview Designer
  // ("Biaya Daftar", 12 karakter) pada 120px meluber jadi 2 baris di
  // kotak 525px — baris ke-2 (y ~1111–1247) menabrak blok IG (1093–1164)
  // dan strip footer (1174–1254, z-order di atas biaya), sehingga tampak
  // "terpotong setengah huruf" di Live Preview. Data asli ("185rbu")
  // satu baris (bawah 1111,6 — 62px di atas strip), jadi kanvas editor
  // tampak utuh. Kecilkan font sampai muat satu baris (lihat
  // fitTextToOneLine); lantai 56px masih muat string terpanjang yang
  // realistis ("Rp 1.500.000" muat satu baris di ~91px).
  fitTextToOneLine(biayaValue)
  const igHeader = makeInfoText('INFO & PENDAFTARAN', {
    left: COL_LEFT.x, top: 1093, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: infoFont('infoIg', 'header', layerFonts), fontWeight: 700,
    fontSize: 16, fill: '#b08a35', charSpacing: 120,
  })
  const igValue = makeInfoText(`DM INSTAGRAM\n${info?.ig ?? '@lakshaphotocontest'}`, {
    left: COL_LEFT.x, top: 1116, width: COL_LEFT.w, textAlign: 'center',
    fontFamily: infoFont('infoIg', 'value', layerFonts), fontWeight: 600, fontSize: 19, fill: variant.sub,
    lineHeight: 1.25,
  })
  for (const o of [temaHeader, temaValue, hadiahHeader, hadiahList, nomorHeader, dataHeader, dataNameLabel, dataUsia, dataDomisili, biayaHeader, biayaValue, igHeader, igValue]) {
    ;(o as ProtoObject).__kind = 'text'
  }
  canvas.add(temaHeader, temaValue, hadiahHeader, hadiahList, nomorHeader, dataHeader, dataNameLabel, dataUsia, dataDomisili, biayaHeader, biayaValue, igHeader, igValue)

  const handle: ProtoFrameHandle = {
    canvas, bgRect, outerStroke, innerStroke, photoStroke, stars, title, titleSub, band, bandText,
    nameText, subText, temaHeader, temaValue, hadiahHeader, hadiahList, biayaHeader, biayaValue, igHeader, igValue,
    dataHeader, dataNameLabel, dataUsia, dataDomisili, nomorHeader,
    temaRibbon, hadiahRibbon, hadiahCard, nomorRibbon, nomorCard, dataRibbon, dataCard,
    photo: null, photoId: null, photoSources: {}, frameImg: null, importedImages: {},
    layerOrder: ['bg', 'frame', 'tema', 'hadiah', 'biaya', 'infoIg', 'name', 'sub', 'title', 'titleSub', 'band', 'bandText'],
    userStack: [nameText, subText], customNames: {},
    variantKey, decor: { stars: true, inner: true }, vectorDecor: true, frameHidden: false,
    filterState: { ...DEFAULT_FILTER_STATE },
    dispose: () => { canvas.dispose() },
  }
  return handle
}

/** Warna latar kanvas mengikuti bgRect (transparan bila Latar disembunyikan). */
export const syncCanvasBg = (h: ProtoFrameHandle): void => {
  h.canvas.backgroundColor = ((h.bgRect.visible === false) ? null : ((h.bgRect.fill as string) || FRAME_VARIANTS[h.variantKey].bg)) as unknown as string
}

/** Objek-objek unit 'frame' (gambar impor atau dekor vektor). Kartu di
 * bawah pitanya (pita menumpang 12px di atas kartu). */
export const frameObjs = (h: ProtoFrameHandle): fabric.Object[] =>
  h.frameImg ? [h.frameImg] : [...h.stars, h.outerStroke, h.innerStroke, h.photoStroke,
    h.hadiahCard, h.hadiahRibbon, h.nomorCard, h.nomorRibbon, h.dataCard, h.dataRibbon, h.temaRibbon]

export const frameVisible = (h: ProtoFrameHandle): boolean =>
  h.frameImg ? h.frameImg.visible !== false : !h.frameHidden

export const setFrameVisible = (h: ProtoFrameHandle, v: boolean): void => {
  if (h.frameImg) h.frameImg.visible = v
  else h.frameHidden = !v
  applyFrameVisibility(h)
}

/** Satu-satunya tempat yang mengatur visible bintang/bingkai. */
export const applyFrameVisibility = (h: ProtoFrameHandle): void => {
  const show = !h.frameHidden
  if (h.frameImg) {
    h.frameImg.visible = show
  } else {
    h.stars.forEach((s) => { s.visible = h.vectorDecor && h.decor.stars && show })
    h.innerStroke.visible = h.vectorDecor && h.decor.inner && show
    h.outerStroke.visible = h.vectorDecor && show
    h.photoStroke.visible = h.vectorDecor && show
    // Kartu/pita Pink ikut dekor vektor (sembunyi bila frame diimpor).
    for (const o of [h.temaRibbon, h.hadiahRibbon, h.hadiahCard, h.nomorRibbon, h.nomorCard, h.dataRibbon, h.dataCard]) {
      o.visible = h.vectorDecor && show
    }
  }
}

export const applyDecor = (h: ProtoFrameHandle): void => {
  applyFrameVisibility(h)
  h.canvas.requestRenderAll()
}

/** Ganti varian warna (port applyVariant prototipe). */
export const applyFrameVariant = (h: ProtoFrameHandle, key: FrameVariantKey): void => {
  const old = FRAME_VARIANTS[h.variantKey]
  h.variantKey = key
  const variant = FRAME_VARIANTS[key]
  syncCanvasBg(h)
  h.bgRect.set('fill', variant.bg)
  h.outerStroke.set('stroke', variant.main)
  h.title.set('fill', variant.main)
  h.band.set('fill', variant.band)
  if (h.nameText.fill === old.name) h.nameText.set('fill', variant.name)
  if (h.subText.fill === old.name) h.subText.set('fill', variant.name)
  // Panel info mengikuti varian (pita + teks script ikut varian; teks
  // pita putih dan kartu krem tetap — bukan warna varian). Cek old.main
  // juga: dokumen lama (sebelum §B7) menyimpan tema/biaya = main.
  if (h.temaValue.fill === old.script || h.temaValue.fill === old.main) h.temaValue.set('fill', variant.script)
  if (h.biayaValue.fill === old.script || h.biayaValue.fill === old.main) h.biayaValue.set('fill', variant.script)
  if (h.hadiahList.fill === old.name) h.hadiahList.set('fill', variant.name)
  if (h.biayaHeader.fill === old.name) h.biayaHeader.set('fill', variant.name)
  if (h.igValue.fill === old.sub) h.igValue.set('fill', variant.sub)
  for (const r of [h.temaRibbon, h.hadiahRibbon, h.nomorRibbon, h.dataRibbon]) {
    if (r.fill === old.main) r.set('fill', variant.main)
  }
  for (const o of [h.dataNameLabel, h.dataUsia, h.dataDomisili]) {
    if (o.fill === old.name) o.set('fill', variant.name)
  }
  h.canvas.requestRenderAll()
}

// ---- Foto ----

/** Gaya foto (clip rounded-rect + handle) — port stylePhoto prototipe. */
export const styleFramePhoto = (img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: new fabric.Rect({
      left: FRAME_PHOTO.x, top: FRAME_PHOTO.y, width: FRAME_PHOTO.w, height: FRAME_PHOTO.h,
      rx: FRAME_PHOTO.r, ry: FRAME_PHOTO.r, absolutePositioned: true,
    }),
    ...handleStyle(24, 56),
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  ;(img as ProtoObject).__kind = 'photo'
  return img
}

/** Ukuran foto ter-rotasi (dipakai cover/min scale). */
export const photoExtents = (photo: fabric.Image): { w: number; h: number } => {
  const rad = ((photo.angle || 0) * Math.PI) / 180
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad))
  return { w: (photo.width ?? 0) * c + (photo.height ?? 0) * s, h: (photo.width ?? 0) * s + (photo.height ?? 0) * c }
}

export const coverScaleFor = (photo: fabric.Image): number => {
  const e = photoExtents(photo)
  return Math.max(FRAME_PHOTO.w / e.w, FRAME_PHOTO.h / e.h)
}

export const minScaleFor = (photo: fabric.Image): number => {
  const e = photoExtents(photo)
  return Math.min(FRAME_PHOTO.w / e.w, FRAME_PHOTO.h / e.h)
}

/** Lantai zoom (%) — foto terlihat utuh di dalam kotak. */
export const minZoomPctFor = (h: ProtoFrameHandle): number => {
  if (!h.photo) return 100
  return Math.max(10, Math.floor((minScaleFor(h.photo) / coverScaleFor(h.photo)) * 100))
}

export const photoZoomPct = (h: ProtoFrameHandle): number => {
  if (!h.photo) return 100
  return Math.round((h.photo.scaleX ?? 1) / coverScaleFor(h.photo) * 100)
}

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

/** Jaga foto tetap menutupi kotak (skala + posisi) — port clampPhoto. */
export const clampFramePhoto = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const lo = minScaleFor(photo), hi = (coverScaleFor(photo) * FRAME_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const dx = clampAxis(bb.left, bb.width, FRAME_PHOTO.x, FRAME_PHOTO.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, FRAME_PHOTO.y, FRAME_PHOTO.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

/** Cover-fit foto ke tengah kotak — port fitPhoto. */
export const fitFramePhoto = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const scale = coverScaleFor(photo)
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(
    new fabric.Point(FRAME_PHOTO.x + FRAME_PHOTO.w / 2, FRAME_PHOTO.y + FRAME_PHOTO.h / 2), 'center', 'center')
  photo.setCoords()
  // Foto harus tetap UTUH di dalam dokumen: writer PSD menulis layer foto
  // dari kanvas dokumen, jadi piksel di luar dokumen hilang. Kotak
  // (525×657) lebih tinggi dari lebarnya — foto lanskap cover-fit meluber
  // ke kiri/kanan dokumen. Geser secukupnya agar bbox masuk dokumen bila
  // muat; tampilan di kotak tidak berubah (kotak tetap tertutup penuh).
  const bb = photo.getBoundingRect(true, true)
  let dx = 0, dy = 0
  if (bb.width <= FRAME_W) {
    if (bb.left < 0) dx = -bb.left
    else if (bb.left + bb.width > FRAME_W) dx = FRAME_W - (bb.left + bb.width)
  }
  if (bb.height <= FRAME_H) {
    if (bb.top < 0) dy = -bb.top
    else if (bb.top + bb.height > FRAME_H) dy = FRAME_H - (bb.top + bb.height)
  }
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

/** Pasang foto (mengganti yang lama) — port setPhoto prototipe. */
export const setFramePhoto = (h: ProtoFrameHandle, img: fabric.Image, id: string): void => {
  const idx = h.photo ? h.userStack.indexOf(h.photo) : -1
  if (h.photo) h.canvas.remove(h.photo)
  h.photo = img
  h.photoId = id
  ;(img as ProtoObject).__kind = 'photo'
  styleFramePhoto(h.photo)
  h.canvas.add(h.photo)
  if (idx >= 0) h.userStack[idx] = h.photo
  else h.userStack.unshift(h.photo)
  if (!h.layerOrder.includes('photo')) {
    const fi = h.layerOrder.indexOf('frame')
    h.layerOrder.splice(fi >= 0 ? fi + 1 : 0, 0, 'photo')
  }
}

/** Zoom foto ke persen tertentu (jangkar = tengah foto bila tanpa anchor). */
export const setPhotoZoomPct = (h: ProtoFrameHandle, pct: number, anchor?: { x: number; y: number }): void => {
  const photo = h.photo
  if (!photo) return
  const clamped = Math.min(FRAME_MAX_ZOOM_PCT, Math.max(minZoomPctFor(h), pct))
  const center = photo.getCenterPoint()
  const ax = anchor ? anchor.x : center.x
  const ay = anchor ? anchor.y : center.y
  // Skala target langsung dari cover (bukan lewat rasio skala lama —
  // rasio ganda menimbulkan noise float, mis. zoom tersimpan 1,9999…
  // padahal slider 200%).
  const newScale = (coverScaleFor(photo) * clamped) / 100
  const ratio = newScale / (photo.scaleX ?? 1)
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(
    ax + (center.x - ax) * ratio, ay + (center.y - ay) * ratio), 'center', 'center')
  clampFramePhoto(h)
  h.canvas.requestRenderAll()
}

// ---- Filter foto ----

export const applyPhotoFilters = (h: ProtoFrameHandle): void => {
  const photo = h.photo
  if (!photo) return
  const F = fabric.Image.filters
  const arr: fabric.IBaseFilter[] = []
  if (h.filterState.mode === 'grayscale') arr.push(new F.Grayscale())
  if (h.filterState.mode === 'sepia') arr.push(new F.Sepia())
  if (h.filterState.brightness) arr.push(new F.Brightness({ brightness: h.filterState.brightness / 100 }))
  if (h.filterState.contrast) arr.push(new F.Contrast({ contrast: h.filterState.contrast / 100 }))
  if (h.filterState.saturation) arr.push(new F.Saturation({ saturation: h.filterState.saturation / 100 }))
  photo.filters = arr
  photo.applyFilters()
  h.canvas.requestRenderAll()
}
