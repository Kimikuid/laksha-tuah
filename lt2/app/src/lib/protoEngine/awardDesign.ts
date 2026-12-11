/**
 * Desain mesin prototipe Fase 3 Tahap A: E-Sertifikat + Stiker Piala
 * 1/2/4 kaki. Satu modul generik berbasis definisi per tipe — geometri,
 * artwork, dan teks dicerminkan dari master PSD lama (audit ag-psd
 * 2026-12-11, tools/fase3-sertifikat-stiker). Artwork raster diekstrak
 * ke public/templates/proto/{cert,sticker1,sticker2,sticker4}-*.png.
 *
 * Perbedaan sadar dari master lama (data nyata, bukan contoh):
 * - nomor sertifikat tanpa '#' (master "008"), kategori Title Case
 *   (master "Kids"), predikat sertifikat huruf besar (master Cinzel).
 * - tanggal sertifikat dari announcementDate event, footer menyebut
 *   event nyata — master lama membekukan contoh "9 Januari 2027" /
 *   "Event Ke-1" untuk semua event.
 */
import { fabric } from 'fabric'
import type { TemplateType } from '../../types'
import type { ProtoObject } from './frameDesign'
import { fontStackForFamily } from './fonts'

export type AwardType = 'E_CERTIFICATE' | 'TROPHY_STICKER_1_LEG' | 'TROPHY_STICKER_2_LEGS' | 'TROPHY_STICKER_4_LEGS'
export const AWARD_TYPES: AwardType[] = ['E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS']
export const isAwardType = (type: TemplateType): type is AwardType => (AWARD_TYPES as string[]).includes(type)

export interface AwardInput {
  photoDataUrl?: string
  photoId?: string
  name: string
  predicate: string
  nomor?: string
  kategori?: string
  tema?: string
  usia?: string
  domisili?: string
  /** Tanggal pengumuman terformat (sertifikat), mis. "9 Januari 2027". */
  tanggal?: string
  /** Label event footer sertifikat, mis. "Event Ke-1". */
  eventLabel?: string
  layerFonts?: Record<string, string>
  photoFit?: { dx: number; dy: number; zoom: number }
}

export interface ProtoAwardDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
}

export interface AwardArtworkDef { key: string; file: string; left: number; top: number; width: number; height: number; unit: string }
export interface AwardTextDef {
  key: string
  unit: string
  value: (input: AwardInput) => string
  /** x = tengah bila align center, tepi kiri bila align left. */
  x: number
  top: number
  align: 'center' | 'left'
  family: string
  weight?: number
  size: number
  color: string
  maxWidth: number
  minSize: number
  /** Pecah maks N baris seimbang (tema sertifikat). */
  maxLines?: number
  lineHeight?: number
}

export interface AwardDef {
  type: AwardType
  width: number
  height: number
  bg: string
  photo: { x: number; y: number; w: number; h: number; shape: 'roundedRect' | 'circle'; radius?: number }
  photoRequired: boolean
  artwork: AwardArtworkDef[]
  texts: AwardTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

const MAROON = '#7c1d3e'
const GOLD = '#a87b1f'
const INK = '#221b42'
const CINZEL = 'Cinzel, serif'
const GARAMOND = '"EB Garamond", serif'
const MONTS = 'Montserrat, sans-serif'

export const titleCaseCategory = (v?: string): string => {
  const s = (v ?? '').trim()
  if (!s) return ''
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
}
export const certNomor = (v?: string): string => (v ?? '').replace(/^#/, '')

const art = (prefix: string, key: string, left: number, top: number, width: number, height: number, unit: string): AwardArtworkDef =>
  ({ key, file: `${prefix}-${key}.png`, left, top, width, height, unit })

const stickerTexts = (o: {
  cx: number; label: string; pillW: number; predikatSize: number; predikatTop: number
  temaTop: number; temaSize: number; dataX: number; dataMaxW: number
  labelPemenangTop?: number; namaTop: number; nomorTop: number; usiaTop: number; domisiliTop: number
  footerTop: number; judulTop: number; subTop: number; labelTop: number
}): AwardTextDef[] => [
  { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA', x: o.cx - 20, top: o.judulTop, align: 'center', family: CINZEL, size: 62, color: '#d9a441', maxWidth: 400, minSize: 40 },
  { key: 'judul_tuah', unit: 'judul', value: () => 'TUAH', x: o.cx + 216, top: o.judulTop, align: 'center', family: CINZEL, size: 62, color: MAROON, maxWidth: 300, minSize: 40 },
  { key: 'subjudul', unit: 'judul', value: () => '— PHOTO CONTEST —', x: o.cx + 96, top: o.subTop, align: 'center', family: CINZEL, size: 24, color: INK, maxWidth: 500, minSize: 16 },
  { key: 'stiker_label', unit: 'judul', value: () => o.label, x: o.cx + 96, top: o.labelTop, align: 'center', family: MONTS, weight: 400, size: 20, color: MAROON, maxWidth: 500, minSize: 14 },
  { key: 'predikat_juara', unit: 'predikat', value: (i) => i.predicate || 'Juara Umum', x: o.cx + 96, top: o.predikatTop, align: 'center', family: CINZEL, size: o.predikatSize, color: '#ffffff', maxWidth: o.pillW - 96, minSize: 20 },
  { key: 'tema_event', unit: 'tema', value: (i) => i.tema || 'Sadar Kamera', x: o.cx + 96, top: o.temaTop, align: 'center', family: GARAMOND, size: o.temaSize, color: MAROON, maxWidth: Math.max(o.pillW, 700), minSize: 30 },
  ...(o.labelPemenangTop ? [{ key: 'label_pemenang', unit: 'data', value: () => 'PEMENANG', x: o.dataX, top: o.labelPemenangTop, align: 'left' as const, family: MONTS, weight: 400, size: 20, color: GOLD, maxWidth: 300, minSize: 14 }] : []),
  { key: 'nama_anak', unit: 'data', value: (i) => i.name || 'Nama Anak Peserta Lomba', x: o.dataX, top: o.namaTop, align: 'left', family: GARAMOND, size: 38, color: MAROON, maxWidth: o.dataMaxW, minSize: 20 },
  { key: 'nomor_peserta', unit: 'data', value: (i) => i.nomor || '#001', x: o.dataX, top: o.nomorTop, align: 'left', family: CINZEL, size: 40, color: MAROON, maxWidth: 200, minSize: 24 },
  { key: 'kategori', unit: 'data', value: (i) => titleCaseCategory(i.kategori) || 'Kids', x: o.dataX + 120, top: o.nomorTop, align: 'left', family: CINZEL, size: 40, color: GOLD, maxWidth: 260, minSize: 24 },
  { key: 'usia', unit: 'data', value: (i) => i.usia || '', x: o.dataX, top: o.usiaTop, align: 'left', family: MONTS, weight: 400, size: 28, color: '#1c1a1a', maxWidth: o.dataMaxW, minSize: 18 },
  { key: 'domisili', unit: 'data', value: (i) => i.domisili || '', x: o.dataX, top: o.domisiliTop, align: 'left', family: MONTS, weight: 400, size: 28, color: '#1c1a1a', maxWidth: o.dataMaxW, minSize: 16 },
  { key: 'footer', unit: 'footer', value: () => 'Laksha Tuah Photo Contest', x: o.cx + 96, top: o.footerTop, align: 'center', family: MONTS, size: 17, color: '#7a6a68', maxWidth: 500, minSize: 12 },
]

export const AWARD_DEFS: Record<AwardType, AwardDef> = {
  E_CERTIFICATE: {
    type: 'E_CERTIFICATE', width: 2480, height: 3508, bg: '#fffdf8',
    photo: { x: 1062, y: 242, w: 356, h: 356, shape: 'roundedRect', radius: 36 },
    photoRequired: false,
    artwork: [
      art('cert', 'bg_base', 0, 0, 2480, 3508, 'bg_base'),
      art('cert', 'logo_lt', 1192, 150, 96, 76, 'logo_lt'),
      art('cert', 'border_ganda', 0, 0, 2480, 3508, 'border'),
      art('cert', 'leaves_tl', 170, 170, 360, 360, 'leaves'),
      art('cert', 'leaves_tr', 1950, 170, 360, 360, 'leaves'),
      art('cert', 'leaves_bl', 170, 2980, 360, 360, 'leaves'),
      art('cert', 'leaves_br', 1950, 2980, 360, 360, 'leaves'),
      art('cert', 'frame_foto', 1050, 230, 380, 380, 'frame_foto'),
      art('cert', 'deco_judul', 840, 900, 800, 30, 'deco'),
      art('cert', 'deco_nama', 700, 1280, 1080, 30, 'deco'),
      art('cert', 'deco_predikat', 650, 1380, 1180, 60, 'deco'),
      art('cert', 'divider_kolom', 1220, 1650, 40, 130, 'deco'),
      art('cert', 'sig_lines', 400, 2800, 1680, 40, 'deco'),
      art('cert', 'deco_footer', 900, 3210, 680, 20, 'deco'),
      art('cert', 'frame_foto_front', 1050, 230, 380, 380, 'frame_front'),
    ],
    texts: [
      { key: 'judul', unit: 'judul', value: () => 'SERTIFIKAT', x: 1240, top: 624, align: 'center', family: CINZEL, size: 215, color: MAROON, maxWidth: 1600, minSize: 120 },
      { key: 'subjudul', unit: 'judul', value: () => 'E-SERTIFIKAT • PIAGAM PENGHARGAAN', x: 1240, top: 838, align: 'center', family: MONTS, weight: 400, size: 54, color: GOLD, maxWidth: 1700, minSize: 32 },
      { key: 'diberikan', unit: 'judul', value: () => 'Diberikan kepada', x: 1240, top: 988, align: 'center', family: GARAMOND, size: 80, color: INK, maxWidth: 900, minSize: 48 },
      { key: 'nama_anak', unit: 'nama', value: (i) => i.name || 'Nama Peserta Lomba Foto', x: 1240, top: 1098, align: 'center', family: GARAMOND, size: 180, color: MAROON, maxWidth: 1964, minSize: 56 },
      { key: 'predikat_juara', unit: 'predikat', value: (i) => (i.predicate || 'JUARA UMUM').toUpperCase(), x: 1240, top: 1358, align: 'center', family: CINZEL, size: 110, color: MAROON, maxWidth: 1150, minSize: 40 },
      { key: 'prestasi', unit: 'predikat', value: (i) => /^(peserta|sertifikat partisipasi)$/i.test((i.predicate || '').trim()) ? 'atas partisipasinya dalam Lomba Foto Anak Laksha Tuah' : 'atas prestasinya dalam Lomba Foto Anak Laksha Tuah', x: 1240, top: 1498, align: 'center', family: GARAMOND, size: 62, color: INK, maxWidth: 1800, minSize: 36 },
      { key: 'label_kategori', unit: 'data', value: () => 'KATEGORI', x: 700, top: 1658, align: 'center', family: MONTS, weight: 400, size: 40, color: GOLD, maxWidth: 500, minSize: 26 },
      { key: 'kategori', unit: 'data', value: (i) => titleCaseCategory(i.kategori) || 'Kids', x: 700, top: 1698, align: 'center', family: GARAMOND, size: 80, color: MAROON, maxWidth: 520, minSize: 40 },
      { key: 'label_nomor', unit: 'data', value: () => 'NOMOR PESERTA', x: 1780, top: 1658, align: 'center', family: MONTS, weight: 400, size: 40, color: GOLD, maxWidth: 560, minSize: 26 },
      { key: 'nomor_peserta', unit: 'data', value: (i) => certNomor(i.nomor) || '008', x: 1780, top: 1698, align: 'center', family: CINZEL, size: 72, color: MAROON, maxWidth: 520, minSize: 40 },
      { key: 'tema_event', unit: 'tema', value: (i) => i.tema || 'Sadar Kamera', x: 1240, top: 1948, align: 'center', family: '"Dancing Script", cursive', weight: 700, size: 180, color: MAROON, maxWidth: 760, minSize: 60, maxLines: 2, lineHeight: 1.0 },
      { key: 'tanggal', unit: 'tema', value: (i) => i.tanggal || '', x: 1240, top: 2398, align: 'center', family: MONTS, weight: 400, size: 56, color: INK, maxWidth: 900, minSize: 34 },
      { key: 'ttd_ketua', unit: 'ttd', value: () => 'Ketua Panitia', x: 700, top: 2858, align: 'center', family: MONTS, weight: 400, size: 48, color: INK, maxWidth: 600, minSize: 30 },
      { key: 'ttd_juri', unit: 'ttd', value: () => 'Juri', x: 1780, top: 2858, align: 'center', family: MONTS, weight: 400, size: 48, color: INK, maxWidth: 400, minSize: 30 },
      { key: 'footer', unit: 'footer', value: (i) => `Laksha Tuah Photo Contest${i.eventLabel ? ` — ${i.eventLabel}` : ''}`, x: 1240, top: 3278, align: 'center', family: MONTS, size: 40, color: '#7a6a68', maxWidth: 1600, minSize: 26 },
    ],
    order: ['bg_base', 'logo_lt', 'border', 'leaves', 'frame_foto', 'deco', 'photo', 'frame_front', 'judul', 'nama', 'predikat', 'data', 'tema', 'ttd', 'footer'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', border: 'Bingkai ganda', leaves: 'Daun emas',
      frame_foto: 'Bingkai foto', deco: 'Dekorasi', photo: 'Foto', frame_front: 'Bingkai foto depan',
      judul: 'Judul', nama: 'Nama peserta', predikat: 'Predikat', data: 'Kategori & nomor',
      tema: 'Tema & tanggal', ttd: 'Tanda tangan', footer: 'Footer',
    },
  },
  TROPHY_STICKER_1_LEG: {
    type: 'TROPHY_STICKER_1_LEG', width: 1200, height: 1600, bg: '#fffdf8',
    photo: { x: 140, y: 1250, w: 200, h: 200, shape: 'circle' },
    photoRequired: true,
    artwork: [
      art('sticker1', 'bg_base', 0, 0, 1200, 1600, 'bg_base'),
      art('sticker1', 'logo_lt', 568, 5, 63, 50, 'logo_lt'),
      art('sticker1', 'leaves_tl', 0, 0, 340, 300, 'leaves'),
      art('sticker1', 'leaves_tr', 860, 0, 340, 300, 'leaves'),
      art('sticker1', 'trophy_1_leg', 220, 180, 760, 750, 'trophy'),
      art('sticker1', 'pill_predikat', 350, 955, 500, 70, 'pill'),
      art('sticker1', 'card_data', 80, 1180, 1040, 340, 'card'),
      art('sticker1', 'deco_bintang', 80, 1150, 1040, 400, 'deco'),
      art('sticker1', 'frame_foto_front', 140, 1250, 200, 200, 'frame_front'),
    ],
    texts: stickerTexts({
      cx: 504, label: 'STIKER PIALA - 1 KAKI', pillW: 500, predikatSize: 48, predikatTop: 966,
      temaTop: 1050, temaSize: 76, dataX: 378, dataMaxW: 702,
      namaTop: 1228, nomorTop: 1298, usiaTop: 1378, domisiliTop: 1428,
      footerTop: 1550, judulTop: 60, subTop: 126, labelTop: 166,
    }),
    order: ['bg_base', 'logo_lt', 'leaves', 'trophy', 'pill', 'card', 'deco', 'photo', 'frame_front', 'judul', 'predikat', 'tema', 'data', 'footer'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', leaves: 'Daun emas', trophy: 'Piala', pill: 'Plakat predikat',
      card: 'Kartu data', deco: 'Dekorasi bintang', photo: 'Foto', frame_front: 'Bingkai foto',
      judul: 'Judul', predikat: 'Predikat', tema: 'Tema', data: 'Data pemenang', footer: 'Footer',
    },
  },
  TROPHY_STICKER_2_LEGS: {
    type: 'TROPHY_STICKER_2_LEGS', width: 2400, height: 1200, bg: '#fffdf8',
    photo: { x: 1270, y: 630, w: 260, h: 260, shape: 'circle' },
    photoRequired: true,
    artwork: [
      art('sticker2', 'bg_base', 0, 0, 2400, 1200, 'bg_base'),
      art('sticker2', 'logo_lt', 1420, 70, 70, 56, 'logo_lt'),
      art('sticker2', 'leaves_tl', 0, 0, 340, 300, 'leaves'),
      art('sticker2', 'leaves_tr', 2060, 0, 340, 300, 'leaves'),
      art('sticker2', 'leaves_bl', 0, 900, 340, 300, 'leaves'),
      art('sticker2', 'leaves_br', 2060, 900, 340, 300, 'leaves'),
      art('sticker2', 'trophy_2_legs', 200, 120, 900, 800, 'trophy'),
      art('sticker2', 'pill_predikat', 1310, 250, 860, 80, 'pill'),
      art('sticker2', 'card_data', 1200, 480, 1080, 560, 'card'),
      art('sticker2', 'deco_pembatas', 1080, 200, 60, 800, 'deco'),
      art('sticker2', 'frame_foto_front', 1270, 630, 260, 260, 'frame_front'),
    ],
    texts: stickerTexts({
      cx: 1644, label: 'STIKER PIALA - 2 KAKI', pillW: 860, predikatSize: 52, predikatTop: 265,
      temaTop: 358, temaSize: 80, dataX: 1578, dataMaxW: 662, labelPemenangTop: 594,
      namaTop: 638, nomorTop: 718, usiaTop: 798, domisiliTop: 858,
      footerTop: 1078, judulTop: 68, subTop: 138, labelTop: 183,
    }),
    order: ['bg_base', 'logo_lt', 'leaves', 'trophy', 'pill', 'card', 'deco', 'photo', 'frame_front', 'judul', 'predikat', 'tema', 'data', 'footer'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', leaves: 'Daun emas', trophy: 'Piala', pill: 'Plakat predikat',
      card: 'Kartu data', deco: 'Pembatas', photo: 'Foto', frame_front: 'Bingkai foto',
      judul: 'Judul', predikat: 'Predikat', tema: 'Tema', data: 'Data pemenang', footer: 'Footer',
    },
  },
  TROPHY_STICKER_4_LEGS: {
    type: 'TROPHY_STICKER_4_LEGS', width: 3600, height: 1200, bg: '#fffdf8',
    photo: { x: 1970, y: 630, w: 260, h: 260, shape: 'circle' },
    photoRequired: true,
    artwork: [
      art('sticker4', 'bg_base', 0, 0, 3600, 1200, 'bg_base'),
      art('sticker4', 'logo_lt', 2055, 70, 70, 56, 'logo_lt'),
      art('sticker4', 'leaves_tl', 0, 0, 340, 300, 'leaves'),
      art('sticker4', 'leaves_tr', 3260, 0, 340, 300, 'leaves'),
      art('sticker4', 'leaves_bl', 0, 900, 340, 300, 'leaves'),
      art('sticker4', 'leaves_br', 3260, 900, 340, 300, 'leaves'),
      art('sticker4', 'trophy_4_legs', 400, 110, 1000, 820, 'trophy'),
      art('sticker4', 'pill_predikat', 2080, 250, 590, 80, 'pill'),
      art('sticker4', 'card_data', 1750, 480, 1250, 560, 'card'),
      art('sticker4', 'deco_pembatas', 1400, 200, 300, 800, 'deco'),
      art('sticker4', 'frame_foto_front', 1970, 630, 260, 260, 'frame_front'),
    ],
    texts: stickerTexts({
      cx: 2279, label: 'STIKER PIALA - 4 KAKI', pillW: 590, predikatSize: 52, predikatTop: 265,
      temaTop: 358, temaSize: 80, dataX: 2298, dataMaxW: 662, labelPemenangTop: 594,
      namaTop: 638, nomorTop: 718, usiaTop: 798, domisiliTop: 858,
      footerTop: 1078, judulTop: 68, subTop: 138, labelTop: 183,
    }),
    order: ['bg_base', 'logo_lt', 'leaves', 'trophy', 'pill', 'card', 'deco', 'photo', 'frame_front', 'judul', 'predikat', 'tema', 'data', 'footer'],
    unitLabels: {
      bg_base: 'Latar', logo_lt: 'Logo LT', leaves: 'Daun emas', trophy: 'Piala', pill: 'Plakat predikat',
      card: 'Kartu data', deco: 'Pembatas', photo: 'Foto', frame_front: 'Bingkai foto',
      judul: 'Judul', predikat: 'Predikat', tema: 'Tema', data: 'Data pemenang', footer: 'Footer',
    },
  },
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const awardTextUnits = (type: AwardType): string[] =>
  [...new Set(AWARD_DEFS[type].texts.map((t) => t.key))]

/**
 * Tata teks satu def: mengecil dari size sampai muat maxWidth (lantai
 * minSize); maxLines>1 memecah seimbang di spasi. `measure` di-inject
 * agar logika murni teruji tanpa canvas.
 */
export const awardTextLayout = (
  def: AwardTextDef,
  value: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.46,
): { lines: string[]; fontSize: number } => {
  const clean = (value || '').trim().replace(/\s+/g, ' ')
  const maxLines = def.maxLines ?? 1
  for (let size = def.size; size >= def.minSize; size -= Math.max(2, Math.round(def.size / 24))) {
    if (measure(clean, size) <= def.maxWidth) return { lines: [clean], fontSize: size }
    if (maxLines > 1) {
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
        if (best && measure(best[0], size) <= def.maxWidth && measure(best[1], size) <= def.maxWidth) {
          return { lines: best, fontSize: size }
        }
      }
    }
  }
  return { lines: [clean], fontSize: def.minSize }
}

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

const awardFont = (key: string, fallback: string, layerFonts?: Record<string, string>): string => {
  const override = layerFonts?.[key]
  return override ? fontStackForFamily(override) : fallback
}

export interface ProtoAwardHandle {
  canvas: fabric.Canvas
  def: AwardDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  photo: fabric.Image | null
  photoId: string | null
  texts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: AwardInput
  dispose: () => void
}

const makeText = (def: AwardTextDef, input: AwardInput): fabric.Text => {
  const family = awardFont(def.key, def.family, input.layerFonts)
  const value = def.value(input)
  const layout = awardTextLayout(def, value, canvasMeasure(family, def.weight ?? 400))
  // Blok multi-baris tema sertifikat: pusatkan vertikal di kotak master
  // (2 baris × size) supaya tema 1 kata tidak menggantung di atas.
  const blockH = (def.maxLines ?? 1) * def.size * (def.lineHeight ?? 1.16)
  const textH = layout.lines.length * layout.fontSize * (def.lineHeight ?? 1.16)
  const top = (def.maxLines ?? 1) > 1 ? def.top + Math.max(0, (blockH - textH) / 2) : def.top
  const t = new fabric.Text(layout.lines.join('\n'), {
    left: def.x, top,
    originX: def.align === 'center' ? 'center' : 'left',
    textAlign: def.align,
    fontFamily: family, fontSize: layout.fontSize, fontWeight: def.weight ?? 400,
    fill: def.color, lineHeight: def.lineHeight ?? 1.16,
    selectable: false, evented: false,
  })
  ;(t as ProtoObject).__kind = def.key
  return t
}

export const buildProtoAward = (
  canvas: fabric.Canvas,
  type: AwardType,
  input: AwardInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoAwardDoc,
): ProtoAwardHandle => {
  const def = AWARD_DEFS[type]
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
  const handle: ProtoAwardHandle = {
    canvas, def, bgRect, artwork: artworkObjs, photo: null, photoId: null,
    texts, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyAwardLayerOrder(handle)
  return handle
}

export const awardUnitObjs = (h: ProtoAwardHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  if (key === 'photo') return h.photo ? [h.photo] : []
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const texts = h.def.texts.filter((t) => t.unit === key).map((t) => h.texts[t.key])
  return [...arts, ...texts]
}

export const applyAwardLayerOrder = (h: ProtoAwardHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of awardUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti nilai teks live di editor (nama/predikat): bangun ulang objeknya. */
export const setAwardText = (h: ProtoAwardHandle, key: string, value: string): void => {
  const def = h.def.texts.find((t) => t.key === key)
  if (!def) return
  const old = h.texts[key]
  const nextInput = key === 'nama_anak' ? { ...h.input, name: value }
    : key === 'predikat_juara' ? { ...h.input, predicate: value }
    : h.input
  h.input = nextInput
  const obj = makeText(def, nextInput)
  h.canvas.remove(old)
  h.texts[key] = obj
  h.canvas.add(obj)
  applyAwardLayerOrder(h)
}

// ---- Foto (lingkaran stiker / rounded-rect sertifikat) ----

export const AWARD_MAX_ZOOM_PCT = 350

export const makeAwardClip = (def: AwardDef): fabric.Object => {
  const p = def.photo
  if (p.shape === 'circle') {
    return new fabric.Circle({ left: p.x, top: p.y, radius: p.w / 2, absolutePositioned: true })
  }
  return new fabric.Rect({
    left: p.x, top: p.y, width: p.w, height: p.h,
    rx: p.radius ?? 0, ry: p.radius ?? 0, absolutePositioned: true,
  })
}

export const styleAwardPhoto = (h: ProtoAwardHandle, img: fabric.Image): fabric.Image => {
  img.set({
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, padding: 0,
    clipPath: makeAwardClip(h.def),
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
export const awardCoverScale = (h: ProtoAwardHandle, photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.max(h.def.photo.w / e.w, h.def.photo.h / e.h)
}
const awardMinScale = (h: ProtoAwardHandle, photo: fabric.Image): number => {
  const e = extents(photo)
  return Math.min(h.def.photo.w / e.w, h.def.photo.h / e.h)
}
export const awardMinZoomPct = (h: ProtoAwardHandle): number =>
  h.photo ? Math.max(10, Math.floor((awardMinScale(h, h.photo) / awardCoverScale(h, h.photo)) * 100)) : 100
export const awardZoomPct = (h: ProtoAwardHandle): number =>
  h.photo ? Math.round(((h.photo.scaleX ?? 1) / awardCoverScale(h, h.photo)) * 100) : 100

const clampAxis = (pos: number, size: number, framePos: number, frameSize: number): number => {
  if (size >= frameSize) return Math.min(framePos, Math.max(framePos + frameSize - size, pos))
  return Math.min(framePos + frameSize - size, Math.max(framePos, pos))
}

export const clampAwardPhoto = (h: ProtoAwardHandle): void => {
  const photo = h.photo
  if (!photo) return
  const lo = awardMinScale(h, photo)
  const hi = (awardCoverScale(h, photo) * AWARD_MAX_ZOOM_PCT) / 100
  if ((photo.scaleX ?? 1) < lo) photo.set({ scaleX: lo, scaleY: lo })
  if ((photo.scaleX ?? 1) > hi) photo.set({ scaleX: hi, scaleY: hi })
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  const p = h.def.photo
  const dx = clampAxis(bb.left, bb.width, p.x, p.w) - bb.left
  const dy = clampAxis(bb.top, bb.height, p.y, p.h) - bb.top
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const fitAwardPhoto = (h: ProtoAwardHandle): void => {
  const photo = h.photo
  if (!photo) return
  const scale = awardCoverScale(h, photo)
  const p = h.def.photo
  photo.set({ scaleX: scale, scaleY: scale })
  photo.setPositionByOrigin(new fabric.Point(p.x + p.w / 2, p.y + p.h / 2), 'center', 'center')
  photo.setCoords()
  const bb = photo.getBoundingRect(true, true)
  let dx = 0, dy = 0
  if (bb.width <= h.def.width) {
    if (bb.left < 0) dx = -bb.left
    else if (bb.left + bb.width > h.def.width) dx = h.def.width - (bb.left + bb.width)
  }
  if (bb.height <= h.def.height) {
    if (bb.top < 0) dy = -bb.top
    else if (bb.top + bb.height > h.def.height) dy = h.def.height - (bb.top + bb.height)
  }
  if (dx || dy) photo.set({ left: (photo.left ?? 0) + dx, top: (photo.top ?? 0) + dy })
  photo.setCoords()
}

export const setAwardPhoto = (h: ProtoAwardHandle, img: fabric.Image, id: string): void => {
  if (h.photo) h.canvas.remove(h.photo)
  h.photo = img
  h.photoId = id
  styleAwardPhoto(h, img)
  h.canvas.add(img)
  applyAwardLayerOrder(h)
}

export const setAwardZoomPct = (h: ProtoAwardHandle, pct: number): void => {
  const photo = h.photo
  if (!photo) return
  const clamped = Math.min(AWARD_MAX_ZOOM_PCT, Math.max(awardMinZoomPct(h), pct))
  const center = photo.getCenterPoint()
  const newScale = (awardCoverScale(h, photo) * clamped) / 100
  photo.set({ scaleX: newScale, scaleY: newScale })
  photo.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  clampAwardPhoto(h)
  h.canvas.requestRenderAll()
}
