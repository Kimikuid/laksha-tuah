/**
 * Desain mesin prototipe Fase 3 Tahap C: banner/slide 7 tipe —
 * TEASER_OPENING, MAIN_BANNER, TERMS_SLIDE, CRITERIA_SLIDE,
 * ANTI_ZONK_POSTER, GIVEAWAY_POSTER, CLOSE_BANNER (semua 1080×1350,
 * tanpa slot foto peserta). Geometri, artwork, dan teks dicerminkan
 * dari master PSD lama (audit ag-psd 2026-12-11,
 * tools/fase3-banner-slide). Artwork raster diekstrak ke
 * public/templates/proto/{teaser,banner,syarat,kriteria,antizonk,
 * giveaway,penutup}-*.png.
 *
 * Perbedaan sadar dari master lama (data nyata, bukan contoh beku):
 * - tema_event dari tema event (2 baris seimbang untuk script besar,
 *   1 baris mengecil untuk slide/giveaway).
 * - MAIN_BANNER: hadiah_nilai dari total tunai hadiah utama event,
 *   footer menyebut event nyata (master membeku "EVENT KE-1").
 * - ANTI_ZONK_POSTER: harga dari paket Anti Zonk event.
 * - CLOSE_BANNER: pengumuman_tanggal dari announcementDate event.
 * - GIVEAWAY_POSTER langkah_1 memakai handle IG event (master
 *   "@lakshatuah" ≠ handle resmi @lakshaphotocontest).
 * - CRITERIA_SLIDE kriteria_4_desc menyebut tema nyata.
 * Isi syarat/kriteria tetap teks desain master (bukan REQUIREMENTS/
 * CRITERIA SOP — jumlah + bobotnya memang beda dari master).
 */
import { fabric } from 'fabric'
import type { TemplateType } from '../../types'
import type { ProtoObject } from './frameDesign'
import { fontStackForFamily } from './fonts'
import type { AwardArtworkDef } from './awardDesign'

export type BannerType =
  | 'TEASER_OPENING' | 'MAIN_BANNER' | 'TERMS_SLIDE' | 'CRITERIA_SLIDE'
  | 'ANTI_ZONK_POSTER' | 'GIVEAWAY_POSTER' | 'CLOSE_BANNER'
export const BANNER_TYPES: BannerType[] = [
  'TEASER_OPENING', 'MAIN_BANNER', 'TERMS_SLIDE', 'CRITERIA_SLIDE',
  'ANTI_ZONK_POSTER', 'GIVEAWAY_POSTER', 'CLOSE_BANNER',
]
export const isBannerType = (type: TemplateType): type is BannerType => (BANNER_TYPES as string[]).includes(type)

export interface BannerInput {
  tema?: string
  /** Label event footer, mis. "Event Ke-3". */
  eventLabel?: string
  /** Tanggal pengumuman terformat (banner penutup). */
  tanggal?: string
  /** Total hadiah terformat (banner utama), mis. "Rp 850.000". */
  hadiahNilai?: string
  /** Harga paket Anti Zonk terformat. */
  harga1?: string
  harga2?: string
  /** Handle IG lengkap dengan "@" (poster giveaway). */
  ig?: string
  layerFonts?: Record<string, string>
}

export interface ProtoBannerDoc {
  layerOrder?: string[]
  hiddenUnits?: string[]
}

export interface BannerTextDef {
  key: string
  unit: string
  value: (input: BannerInput) => string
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
  /** Pecah maks N baris seimbang (tema script besar). */
  maxLines?: number
  lineHeight?: number
}

export interface BannerDef {
  type: BannerType
  width: number
  height: number
  bg: string
  artwork: AwardArtworkDef[]
  texts: BannerTextDef[]
  /** Unit layer bawah → atas (editor + PSD). */
  order: string[]
  unitLabels: Record<string, string>
}

const MAROON = '#7c1d3e'
const GOLD = '#a87b1f'
const INK = '#221b42'
const DARK = '#1c1a1a'
const GREY = '#4a4a4a'
const FOOT = '#7a6a68'
const CINZEL = 'Cinzel, serif'
const GARAMOND = '"EB Garamond", serif'
const MONTS = 'Montserrat, sans-serif'
const SCRIPT = '"Dancing Script", cursive'

const art = (prefix: string, key: string, left: number, top: number, width: number, height: number, unit: string): AwardArtworkDef =>
  ({ key, file: `${prefix}-${key}.png`, left, top, width, height, unit })

const temaBesar = (top: number, size: number): BannerTextDef => ({
  key: 'tema_event', unit: 'tema', value: (i) => i.tema || 'Sadar Kamera',
  x: 540, top, align: 'center', family: SCRIPT, weight: 700, size, color: MAROON,
  maxWidth: 760, minSize: Math.round(size * 0.45), maxLines: 2, lineHeight: 1.0,
})

/** Header kecil slide/giveaway: logo + LAKSHA (emas) TUAH (marun). */
const headerKecil = (prefix: string): { artwork: AwardArtworkDef[]; texts: BannerTextDef[] } => ({
  artwork: [
    art(prefix, 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
    art(prefix, 'logo_lt', 510, 6, 60, 48, 'logo_lt'),
    art(prefix, 'deco_header', 420, 138, 240, 16, 'deco'),
  ],
  texts: [
    { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA', x: 396, top: 60, align: 'left', family: CINZEL, size: 40, color: GOLD, maxWidth: 200, minSize: 28 },
    { key: 'judul_tuah', unit: 'judul', value: () => 'TUAH', x: 566, top: 60, align: 'left', family: CINZEL, size: 40, color: MAROON, maxWidth: 160, minSize: 28 },
    { key: 'subjudul', unit: 'judul', value: () => '— PHOTO CONTEST —', x: 540, top: 106, align: 'center', family: MONTS, weight: 700, size: 20, color: INK, maxWidth: 400, minSize: 14 },
  ],
})

/** Blok pill + tema satu baris slide syarat/kriteria. */
const temaSlide = (prefix: string): { artwork: AwardArtworkDef[]; texts: BannerTextDef[] } => ({
  artwork: [
    art(prefix, 'pill_tema', 433, 241, 214, 30, 'pill'),
    art(prefix, 'deco_tema', 370, 380, 340, 16, 'deco'),
  ],
  texts: [
    { key: 'label_tema', unit: 'tema', value: () => 'TEMA LOMBA', x: 540, top: 246, align: 'center', family: MONTS, weight: 700, size: 22, color: '#ffffff', maxWidth: 200, minSize: 15 },
    {
      key: 'tema_event', unit: 'tema', value: (i) => i.tema || 'Sadar Kamera',
      x: 540, top: 290, align: 'center', family: SCRIPT, weight: 700, size: 84, color: MAROON,
      maxWidth: 860, minSize: 40, lineHeight: 1.0,
    },
  ],
})

const SYARAT: string[] = [
  'Peserta adalah anak usia Baby (0–2 tahun)\ndan Kids (3–12 tahun).',
  'Foto yang dikirim adalah foto asli milik\npeserta, bukan hasil unduhan.',
  'Satu peserta hanya boleh mendaftar satu\nkali dengan satu nomor peserta.',
  'Foto tidak mengandung unsur SARA,\nkekerasan, atau konten tidak pantas.',
  'Foto boleh diedit ringan, tetapi tidak\nmengubah wajah secara berlebihan.',
  'Keputusan juri bersifat final dan\ntidak dapat diganggu gugat.',
  'Panitia berhak mendiskualifikasi peserta\nyang melanggar syarat lomba.',
  'Dengan mendaftar, orang tua menyetujui\nfoto anak ditampilkan di galeri Laksha.',
]

const KRITERIA: { nama: string; desc: (i: BannerInput) => string; bobot: string }[] = [
  { nama: 'Ekspresi', desc: () => 'Ekspresi natural & ceria anak', bobot: '30%' },
  { nama: 'Kreativitas', desc: () => 'Ide & gaya foto yang kreatif', bobot: '25%' },
  { nama: 'Kualitas Foto', desc: () => 'Ketajaman, cahaya & komposisi', bobot: '20%' },
  { nama: 'Kesesuaian Tema', desc: (i) => `Foto sesuai tema ${i.tema || 'Sadar Kamera'}`, bobot: '15%' },
  { nama: 'Daya Tarik', desc: () => 'Foto yang memikat & berkesan', bobot: '10%' },
]

export const BANNER_DEFS: Record<BannerType, BannerDef> = {
  TEASER_OPENING: {
    type: 'TEASER_OPENING', width: 1080, height: 1350, bg: '#fffdf8',
    artwork: [
      art('teaser', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('teaser', 'frame_border', 34, 34, 1012, 1282, 'border'),
      art('teaser', 'logo_lt', 400, 30, 280, 110, 'logo_lt'),
      art('teaser', 'deco_sparkles', 120, 340, 840, 220, 'deco'),
      art('teaser', 'deco_divider_1', 120, 560, 840, 30, 'deco'),
      art('teaser', 'deco_divider_2', 120, 875, 840, 30, 'deco'),
      art('teaser', 'deco_camera', 430, 1060, 220, 160, 'deco'),
    ],
    texts: [
      { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA TUAH', x: 540, top: 148, align: 'center', family: CINZEL, size: 64, color: MAROON, maxWidth: 760, minSize: 40 },
      { key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST', x: 540, top: 223, align: 'center', family: MONTS, weight: 700, size: 28, color: INK, maxWidth: 560, minSize: 18 },
      { key: 'segera', unit: 'isi', value: () => 'SEGERA', x: 540, top: 328, align: 'center', family: CINZEL, size: 128, color: MAROON, maxWidth: 880, minSize: 64 },
      { key: 'hadir', unit: 'isi', value: () => 'HADIR', x: 540, top: 458, align: 'center', family: CINZEL, size: 128, color: GOLD, maxWidth: 880, minSize: 64 },
      { key: 'coming_soon', unit: 'isi', value: () => 'COMING SOON', x: 540, top: 598, align: 'center', family: MONTS, weight: 700, size: 34, color: MAROON, maxWidth: 640, minSize: 20 },
      temaBesar(678, 106),
      { key: 'info_daftar', unit: 'info', value: () => 'Pendaftaran Segera Dibuka', x: 540, top: 918, align: 'center', family: GARAMOND, size: 36, color: DARK, maxWidth: 820, minSize: 22 },
      { key: 'info_dm', unit: 'info', value: (i) => `DM Instagram ${i.ig || '@lakshaphotocontest'} untuk info`, x: 540, top: 973, align: 'center', family: GARAMOND, size: 30, color: GREY, maxWidth: 820, minSize: 19 },
    ],
    order: ['bg_base', 'border', 'logo_lt', 'deco', 'judul', 'isi', 'tema', 'info'],
    unitLabels: {
      bg_base: 'Latar', border: 'Bingkai', logo_lt: 'Logo LT', deco: 'Dekorasi',
      judul: 'Judul', isi: 'Segera hadir', tema: 'Tema', info: 'Info pendaftaran',
    },
  },
  MAIN_BANNER: {
    type: 'MAIN_BANNER', width: 1080, height: 1350, bg: '#fffdf8',
    artwork: [
      art('banner', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('banner', 'frame_border', 34, 34, 1012, 1282, 'border'),
      art('banner', 'logo_lt', 400, 30, 280, 110, 'logo_lt'),
      art('banner', 'deco_divider_1', 120, 540, 840, 30, 'deco'),
      art('banner', 'card_hadiah', 170, 620, 740, 180, 'card'),
      art('banner', 'deco_divider_2', 120, 980, 840, 30, 'deco'),
      art('banner', 'medals_row', 330, 1000, 420, 140, 'medals'),
      art('banner', 'deco_footer', 120, 1140, 840, 60, 'deco'),
    ],
    texts: [
      { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA TUAH', x: 540, top: 138, align: 'center', family: CINZEL, size: 84, color: MAROON, maxWidth: 880, minSize: 48 },
      { key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST', x: 540, top: 238, align: 'center', family: MONTS, weight: 700, size: 32, color: INK, maxWidth: 640, minSize: 20 },
      temaBesar(318, 117),
      { key: 'hadiah_label', unit: 'hadiah', value: () => 'TOTAL HADIAH', x: 540, top: 648, align: 'center', family: MONTS, weight: 700, size: 30, color: MAROON, maxWidth: 560, minSize: 19 },
      { key: 'hadiah_nilai', unit: 'hadiah', value: (i) => i.hadiahNilai || 'Rp 850.000', x: 540, top: 693, align: 'center', family: GARAMOND, size: 84, color: MAROON, maxWidth: 680, minSize: 44 },
      { key: 'daftar_label', unit: 'daftar', value: () => 'INFO & PENDAFTARAN', x: 540, top: 848, align: 'center', family: MONTS, weight: 700, size: 24, color: MAROON, maxWidth: 640, minSize: 16 },
      { key: 'daftar_dm', unit: 'daftar', value: () => 'DM INSTAGRAM', x: 540, top: 883, align: 'center', family: CINZEL, size: 52, color: MAROON, maxWidth: 760, minSize: 32 },
      { key: 'daftar_sub', unit: 'daftar', value: (i) => `Yuk, DM ${i.ig || '@lakshaphotocontest'} untuk info lengkap`, x: 540, top: 948, align: 'center', family: GARAMOND, size: 28, color: GREY, maxWidth: 820, minSize: 18 },
      {
        key: 'footer', unit: 'footer',
        value: (i) => `LAKSHA TUAH  •  PHOTO CONTEST  •  ${(i.eventLabel || 'Event Ke-1').toUpperCase()}`,
        x: 540, top: 1148, align: 'center', family: MONTS, weight: 600, size: 20, color: FOOT, maxWidth: 880, minSize: 13,
      },
    ],
    order: ['bg_base', 'border', 'logo_lt', 'deco', 'card', 'medals', 'judul', 'tema', 'hadiah', 'daftar', 'footer'],
    unitLabels: {
      bg_base: 'Latar', border: 'Bingkai', logo_lt: 'Logo LT', deco: 'Dekorasi',
      card: 'Kartu hadiah', medals: 'Medali', judul: 'Judul', tema: 'Tema',
      hadiah: 'Total hadiah', daftar: 'Info pendaftaran', footer: 'Footer',
    },
  },
  TERMS_SLIDE: (() => {
    const header = headerKecil('syarat')
    const tema = temaSlide('syarat')
    return {
      type: 'TERMS_SLIDE' as const, width: 1080, height: 1350, bg: '#fffdf8',
      artwork: [...header.artwork, ...tema.artwork, art('syarat', 'cards_syarat', 64, 424, 952, 852, 'cards')],
      texts: [
        ...header.texts,
        { key: 'judul', unit: 'judul', value: () => 'SYARAT & KETENTUAN', x: 540, top: 170, align: 'center', family: CINZEL, size: 62, color: MAROON, maxWidth: 920, minSize: 36 },
        ...tema.texts,
        ...SYARAT.map((isi, i): BannerTextDef => ({
          key: `syarat_${i + 1}`, unit: 'isi', value: () => isi,
          x: 174, top: 442 + i * 108, align: 'left', family: GARAMOND, size: 26, color: DARK,
          maxWidth: 800, minSize: 17, lineHeight: 1.16,
        })),
      ],
      order: ['bg_base', 'logo_lt', 'deco', 'pill', 'cards', 'judul', 'tema', 'isi'],
      unitLabels: {
        bg_base: 'Latar', logo_lt: 'Logo LT', deco: 'Dekorasi', pill: 'Pill tema',
        cards: 'Kartu syarat', judul: 'Judul', tema: 'Tema', isi: 'Isi syarat',
      },
    }
  })(),
  CRITERIA_SLIDE: (() => {
    const header = headerKecil('kriteria')
    const tema = temaSlide('kriteria')
    return {
      type: 'CRITERIA_SLIDE' as const, width: 1080, height: 1350, bg: '#fffdf8',
      artwork: [...header.artwork, ...tema.artwork, art('kriteria', 'cards_kriteria', 64, 424, 952, 840, 'cards')],
      texts: [
        ...header.texts,
        { key: 'judul', unit: 'judul', value: () => 'KRITERIA PENILAIAN', x: 540, top: 170, align: 'center', family: CINZEL, size: 62, color: MAROON, maxWidth: 920, minSize: 36 },
        ...tema.texts,
        ...KRITERIA.flatMap((k, i): BannerTextDef[] => [
          {
            key: `kriteria_${i + 1}_nama`, unit: 'isi', value: () => k.nama,
            x: 198, top: 452 + i * 172, align: 'left', family: CINZEL, size: 36, color: MAROON,
            maxWidth: 620, minSize: 22,
          },
          {
            key: `kriteria_${i + 1}_desc`, unit: 'isi', value: k.desc,
            x: 198, top: 506 + i * 172, align: 'left', family: GARAMOND, size: 25, color: GREY,
            maxWidth: 640, minSize: 16,
          },
          {
            key: `kriteria_${i + 1}_bobot`, unit: 'isi', value: () => k.bobot,
            x: 926, top: 483 + i * 172, align: 'center', family: CINZEL, size: 38, color: MAROON,
            maxWidth: 130, minSize: 24,
          },
        ]),
      ],
      order: ['bg_base', 'logo_lt', 'deco', 'pill', 'cards', 'judul', 'tema', 'isi'],
      unitLabels: {
        bg_base: 'Latar', logo_lt: 'Logo LT', deco: 'Dekorasi', pill: 'Pill tema',
        cards: 'Kartu kriteria', judul: 'Judul', tema: 'Tema', isi: 'Isi kriteria',
      },
    }
  })(),
  ANTI_ZONK_POSTER: {
    type: 'ANTI_ZONK_POSTER', width: 1080, height: 1350, bg: '#fffdf8',
    artwork: [
      art('antizonk', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('antizonk', 'frame_border', 34, 34, 1012, 1282, 'border'),
      art('antizonk', 'logo_lt', 400, 30, 280, 110, 'logo_lt'),
      art('antizonk', 'deco_divider_1', 120, 455, 840, 30, 'deco'),
      art('antizonk', 'card_harga_1', 90, 720, 425, 140, 'card'),
      art('antizonk', 'card_harga_2', 565, 720, 425, 140, 'card'),
      art('antizonk', 'deco_divider_2', 120, 1020, 840, 30, 'deco'),
      art('antizonk', 'deco_trophy', 220, 1050, 640, 200, 'trophy'),
    ],
    texts: [
      { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA TUAH', x: 540, top: 128, align: 'center', family: CINZEL, size: 60, color: MAROON, maxWidth: 760, minSize: 38 },
      { key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST', x: 540, top: 198, align: 'center', family: MONTS, weight: 700, size: 26, color: INK, maxWidth: 560, minSize: 17 },
      { key: 'judul_anti_zonk', unit: 'isi', value: () => 'ANTI ZONK', x: 540, top: 278, align: 'center', family: CINZEL, size: 110, color: MAROON, maxWidth: 900, minSize: 56 },
      { key: 'paket_utama', unit: 'isi', value: () => '10 Foto + Piala', x: 540, top: 388, align: 'center', family: GARAMOND, size: 68, color: GOLD, maxWidth: 760, minSize: 38 },
      temaBesar(498, 94),
      { key: 'harga_1_label', unit: 'harga', value: () => '1 KAKI', x: 302, top: 743, align: 'center', family: MONTS, weight: 700, size: 28, color: MAROON, maxWidth: 360, minSize: 18 },
      { key: 'harga_1_nilai', unit: 'harga', value: (i) => i.harga1 || 'Rp 100.000', x: 302, top: 788, align: 'center', family: GARAMOND, size: 56, color: MAROON, maxWidth: 380, minSize: 32 },
      { key: 'harga_2_label', unit: 'harga', value: () => '2 KAKI', x: 777, top: 743, align: 'center', family: MONTS, weight: 700, size: 28, color: MAROON, maxWidth: 360, minSize: 18 },
      { key: 'harga_2_nilai', unit: 'harga', value: (i) => i.harga2 || 'Rp 185.000', x: 777, top: 788, align: 'center', family: GARAMOND, size: 56, color: MAROON, maxWidth: 380, minSize: 32 },
      { key: 'ongkir', unit: 'info', value: () => 'Free Ongkir Pulau Jawa', x: 540, top: 918, align: 'center', family: MONTS, weight: 700, size: 32, color: MAROON, maxWidth: 820, minSize: 20 },
      { key: 'info_dm', unit: 'info', value: (i) => `DM Instagram ${i.ig || '@lakshaphotocontest'} untuk daftar`, x: 540, top: 973, align: 'center', family: GARAMOND, size: 28, color: GREY, maxWidth: 860, minSize: 18 },
    ],
    order: ['bg_base', 'border', 'logo_lt', 'deco', 'card', 'trophy', 'judul', 'isi', 'tema', 'harga', 'info'],
    unitLabels: {
      bg_base: 'Latar', border: 'Bingkai', logo_lt: 'Logo LT', deco: 'Dekorasi',
      card: 'Kartu harga', trophy: 'Piala', judul: 'Judul', isi: 'Anti Zonk',
      tema: 'Tema', harga: 'Harga paket', info: 'Info daftar',
    },
  },
  GIVEAWAY_POSTER: (() => {
    const header = headerKecil('giveaway')
    return {
      type: 'GIVEAWAY_POSTER' as const, width: 1080, height: 1350, bg: '#fffdf8',
      artwork: [
        ...header.artwork,
        art('giveaway', 'deco_sub', 430, 364, 220, 16, 'deco'),
        art('giveaway', 'trophy_motif', 200, 440, 680, 200, 'trophy'),
        art('giveaway', 'card_steps', 64, 760, 952, 370, 'card'),
      ],
      texts: [
        ...header.texts,
        { key: 'judul', unit: 'judul', value: () => 'GIVEAWAY', x: 540, top: 170, align: 'center', family: CINZEL, size: 110, color: MAROON, maxWidth: 900, minSize: 56 },
        { key: 'sub_giveaway', unit: 'judul', value: () => 'Ikuti & Menangkan', x: 540, top: 268, align: 'center', family: SCRIPT, weight: 700, size: 62, color: MAROON, maxWidth: 820, minSize: 36, lineHeight: 1.0 },
        { key: 'angka_3', unit: 'hadiah', value: () => '3', x: 301, top: 652, align: 'left', family: CINZEL, size: 84, color: GOLD, maxWidth: 90, minSize: 48 },
        { key: 'label_piala', unit: 'hadiah', value: () => 'PIALA MARMER', x: 351, top: 674, align: 'left', family: CINZEL, size: 56, color: MAROON, maxWidth: 560, minSize: 32 },
        {
          key: 'langkah_1', unit: 'langkah', value: (i) => `Follow Instagram ${i.ig || '@lakshaphotocontest'}`,
          x: 174, top: 810, align: 'left', family: GARAMOND, size: 27, color: DARK, maxWidth: 800, minSize: 17,
        },
        { key: 'langkah_2', unit: 'langkah', value: () => 'Daftar & kirim foto terbaikmu', x: 174, top: 925, align: 'left', family: GARAMOND, size: 27, color: DARK, maxWidth: 800, minSize: 17 },
        { key: 'langkah_3', unit: 'langkah', value: () => 'Ajak teman like & komen fotomu', x: 174, top: 1040, align: 'left', family: GARAMOND, size: 27, color: DARK, maxWidth: 800, minSize: 17 },
        {
          key: 'tema_event', unit: 'tema', value: (i) => i.tema || 'Sadar Kamera',
          x: 540, top: 1158, align: 'center', family: SCRIPT, weight: 700, size: 72, color: MAROON,
          maxWidth: 860, minSize: 38, lineHeight: 1.0,
        },
        { key: 'footer', unit: 'footer', value: () => 'LAKSHA TUAH  •  PHOTO CONTEST', x: 540, top: 1250, align: 'center', family: MONTS, size: 18, color: FOOT, maxWidth: 760, minSize: 12 },
      ],
      order: ['bg_base', 'logo_lt', 'deco', 'trophy', 'card', 'judul', 'hadiah', 'langkah', 'tema', 'footer'],
      unitLabels: {
        bg_base: 'Latar', logo_lt: 'Logo LT', deco: 'Dekorasi', trophy: 'Piala',
        card: 'Kartu langkah', judul: 'Judul', hadiah: 'Hadiah piala',
        langkah: 'Langkah ikut', tema: 'Tema', footer: 'Footer',
      },
    }
  })(),
  CLOSE_BANNER: {
    type: 'CLOSE_BANNER', width: 1080, height: 1350, bg: '#fffdf8',
    artwork: [
      art('penutup', 'bg_base', 0, 0, 1080, 1350, 'bg_base'),
      art('penutup', 'frame_border', 34, 34, 1012, 1282, 'border'),
      art('penutup', 'logo_lt', 400, 30, 280, 110, 'logo_lt'),
      art('penutup', 'deco_sparkles', 120, 340, 840, 220, 'deco'),
      art('penutup', 'deco_divider_1', 120, 515, 840, 30, 'deco'),
      art('penutup', 'deco_divider_2', 120, 855, 840, 30, 'deco'),
      art('penutup', 'deco_bottom', 120, 1120, 840, 60, 'deco'),
    ],
    texts: [
      { key: 'judul_laksha', unit: 'judul', value: () => 'LAKSHA TUAH', x: 540, top: 148, align: 'center', family: CINZEL, size: 64, color: MAROON, maxWidth: 760, minSize: 40 },
      { key: 'subjudul', unit: 'judul', value: () => 'PHOTO CONTEST', x: 540, top: 223, align: 'center', family: MONTS, weight: 700, size: 28, color: INK, maxWidth: 560, minSize: 18 },
      { key: 'tutup_1', unit: 'isi', value: () => 'PENDAFTARAN', x: 540, top: 328, align: 'center', family: CINZEL, size: 84, color: MAROON, maxWidth: 900, minSize: 46 },
      { key: 'tutup_2', unit: 'isi', value: () => 'DITUTUP', x: 540, top: 428, align: 'center', family: CINZEL, size: 84, color: GOLD, maxWidth: 900, minSize: 46 },
      { key: 'terima_kasih', unit: 'isi', value: () => 'Terima kasih atas partisipasinya', x: 540, top: 578, align: 'center', family: GARAMOND, size: 32, color: DARK, maxWidth: 860, minSize: 20 },
      temaBesar(658, 102),
      { key: 'pengumuman_label', unit: 'pengumuman', value: () => 'PENGUMUMAN PEMENANG', x: 540, top: 898, align: 'center', family: MONTS, weight: 700, size: 28, color: MAROON, maxWidth: 760, minSize: 18 },
      { key: 'pengumuman_tanggal', unit: 'pengumuman', value: (i) => i.tanggal || '', x: 540, top: 943, align: 'center', family: GARAMOND, size: 60, color: MAROON, maxWidth: 800, minSize: 34 },
      { key: 'footer', unit: 'footer', value: () => 'Sampai jumpa di event berikutnya!', x: 540, top: 1058, align: 'center', family: GARAMOND, size: 26, color: GREY, maxWidth: 820, minSize: 17 },
    ],
    order: ['bg_base', 'border', 'logo_lt', 'deco', 'judul', 'isi', 'tema', 'pengumuman', 'footer'],
    unitLabels: {
      bg_base: 'Latar', border: 'Bingkai', logo_lt: 'Logo LT', deco: 'Dekorasi',
      judul: 'Judul', isi: 'Pendaftaran ditutup', tema: 'Tema',
      pengumuman: 'Pengumuman', footer: 'Footer',
    },
  },
}

/** Unit teks yang bisa di-override font-nya lewat layerFonts. */
export const bannerTextUnits = (type: BannerType): string[] =>
  [...new Set(BANNER_DEFS[type].texts.map((t) => t.key))]

/**
 * Tata teks satu def banner: baris eksplisit (\n) dipertahankan;
 * maxLines>1 memecah seimbang di spasi; mengecil dari size sampai
 * tiap baris muat maxWidth (lantai minSize). `measure` di-inject
 * agar logika murni teruji tanpa canvas.
 */
export const bannerTextLayout = (
  def: BannerTextDef,
  value: string,
  measure: (text: string, fontSize: number) => number = (t, s) => t.length * s * 0.46,
): { lines: string[]; fontSize: number } => {
  const explicit = (value || '').split('\n').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
  const maxLines = def.maxLines ?? 1
  const fits = (lines: string[], size: number) => lines.every((l) => measure(l, size) <= def.maxWidth)
  for (let size = def.size; size >= def.minSize; size -= Math.max(2, Math.round(def.size / 24))) {
    // Tema script besar di master selalu 2 baris bila >1 kata
    // ("Sadar / Kamera") — pecah seimbang didahulukan dari 1 baris.
    if (!(explicit.length === 1 && maxLines > 1 && explicit[0].includes(' '))
      && fits(explicit, size)) return { lines: explicit, fontSize: size }
    if (explicit.length === 1 && maxLines > 1) {
      const words = explicit[0].split(' ')
      if (words.length > 1) {
        let best: [string, string] | null = null
        let bestDiff = Infinity
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(' ')
          const b = words.slice(i).join(' ')
          const diff = Math.abs(measure(a, size) - measure(b, size))
          if (diff < bestDiff) { bestDiff = diff; best = [a, b] }
        }
        if (best && fits(best, size)) return { lines: best, fontSize: size }
      }
    }
  }
  return { lines: explicit, fontSize: def.minSize }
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

export interface ProtoBannerHandle {
  canvas: fabric.Canvas
  def: BannerDef
  bgRect: fabric.Rect
  artwork: Record<string, fabric.Image>
  texts: Record<string, fabric.Text>
  layerOrder: string[]
  hiddenUnits: Set<string>
  input: BannerInput
  dispose: () => void
}

const makeText = (def: BannerTextDef, input: BannerInput): fabric.Text => {
  const override = input.layerFonts?.[def.key]
  const family = override ? fontStackForFamily(override) : def.family
  const value = def.value(input)
  const layout = bannerTextLayout(def, value, canvasMeasure(family, def.weight ?? 400))
  // Blok tema script 2 baris: pusatkan vertikal di kotak master supaya
  // tema 1 kata tidak menggantung di atas (pola sertifikat).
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

export const buildProtoBanner = (
  canvas: fabric.Canvas,
  type: BannerType,
  input: BannerInput,
  artwork: Record<string, fabric.Image> = {},
  doc?: ProtoBannerDoc,
): ProtoBannerHandle => {
  const def = BANNER_DEFS[type]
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
  const handle: ProtoBannerHandle = {
    canvas, def, bgRect, artwork: artworkObjs,
    texts, layerOrder: [...def.order],
    hiddenUnits: new Set(doc?.hiddenUnits ?? []),
    input, dispose: () => { canvas.dispose() },
  }
  if (doc?.layerOrder?.length) {
    const known = doc.layerOrder.filter((k) => def.order.includes(k))
    handle.layerOrder = [...known, ...def.order.filter((k) => !known.includes(k))]
  }
  applyBannerLayerOrder(handle)
  return handle
}

export const bannerUnitObjs = (h: ProtoBannerHandle, key: string): fabric.Object[] => {
  if (key === 'bg_base') return h.artwork.bg_base ? [h.artwork.bg_base] : [h.bgRect]
  const arts = h.def.artwork.filter((a) => a.unit === key).flatMap((a) => (h.artwork[a.key] ? [h.artwork[a.key]] : []))
  const texts = h.def.texts.filter((t) => t.unit === key).map((t) => h.texts[t.key])
  return [...arts, ...texts]
}

export const applyBannerLayerOrder = (h: ProtoBannerHandle): void => {
  const ordered: fabric.Object[] = []
  for (const key of h.layerOrder) {
    for (const o of bannerUnitObjs(h, key)) {
      o.visible = !h.hiddenUnits.has(key)
      ordered.push(o)
    }
  }
  ordered.forEach((o, i) => h.canvas.moveTo(o, i))
  h.canvas.requestRenderAll()
}

/** Ganti tema live di editor: bangun ulang tema (+ desc kriteria terkait). */
export const setBannerTema = (h: ProtoBannerHandle, tema: string): void => {
  h.input = { ...h.input, tema }
  for (const key of ['tema_event', 'kriteria_4_desc']) {
    const def = h.def.texts.find((t) => t.key === key)
    if (!def) continue
    const old = h.texts[key]
    const obj = makeText(def, h.input)
    h.canvas.remove(old)
    h.texts[key] = obj
    h.canvas.add(obj)
  }
  applyBannerLayerOrder(h)
}
