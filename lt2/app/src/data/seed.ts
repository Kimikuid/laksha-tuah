import type {
  AppState, CatalogPackage, ContestEvent, CostItem, EventPackage, EventTemplate, FaqItem, HomeSlide, LayoutConfig,
  Prize, StaffUser, TemplateType, TextKey,
} from '../types'
import { defaultHomeConfig, uid } from '../lib/utils'

const text = (
  id: string, key: TextKey, x: number, y: number, width: number, fontSize: number,
  align: 'left' | 'center' | 'right' = 'center', color = '#ffffff', bold = true,
) => ({
  id, key, x, y, width, fontSize, align, color, bold,
  fontFamily: 'Georgia', strokeColor: '#0f172a', strokeWidth: 3,
})

/**
 * Layout default per jenis template — cermin layout_config live (event 7,
 * artifact laksha-tuah-photo-contest-studio, 2026-12-03). Semua photoBox
 * berbentuk RECT (sudut membulat); arch DITOLAK Owner dan sudah
 * dinormalisasi ke RECT di live.
 *
 * Diekspor supaya effectiveTemplate (lib/assetGenerator) bisa membangun
 * baris sintetis Route A untuk event lama yang belum punya baris jenis
 * itu — satu sumber kebenaran, jangan duplikasi di tempat lain.
 */
export const defaultLayout = (type: TemplateType): LayoutConfig => {
  if (type.startsWith('GRID_20')) {
    // Mesin prototipe (Fase 3 Tahap B): area sel 60,270/300,960×1054/1014
    // di kanvas 1080×1350 → % x:5.6, y:20/22.2, w:88.9, h:78.1/75.1.
    // Posisi teks diatur mesin (gridDesign.ts); texts hanya penanda token.
    const voucher = type === 'GRID_20_VOUCHER'
    return {
      photoBox: { x: 5.6, y: voucher ? 22.2 : 20, width: 88.9, height: voucher ? 75.1 : 78.1, shape: 'RECT' },
      gridArea: { x: 5.6, y: voucher ? 22.2 : 20, width: 88.9, height: voucher ? 75.1 : 78.1, shape: 'RECT' },
      texts: [text('t_title', 'predikat_juara', 5, 4.6, 90, 5), text('t_theme', 'tema_event', 5, voucher ? 13.9 : 11, 90, 5)],
    }
  }
  if (type === 'PARTICIPANT_FRAME') {
    // Mesin prototipe (Fase 1 + panel info + layout Pink §B7): kanvas
    // 1254×1254 (persegi, sama dengan template Pink — dulu 800×1000
    // potret), kotak foto 130,281,525×657 → % x:10.4, y:22.4, w:41.9,
    // h:52.4.
    // Posisi teks diatur mesin (bukan layoutConfig) — `texts` di sini
    // hanya penanda unit yang bisa di-override font-nya lewat layerFonts;
    // panel info (tema/hadiah/biaya/IG/nomor/data) posisinya di
    // frameDesign.ts (lihat §B7 ENGINE-REPLACE.md).
    // Cabang Pink lama (koordinat slot master 1254×1254) sudah usang:
    // varian Maroon/Pink kini definisi warna di kode, bukan master.
    return {
      photoBox: { x: 10.4, y: 22.4, width: 41.9, height: 52.4, shape: 'RECT' },
      texts: [
        text('t_name', 'nama_anak', 53, 84.2, 33, 2, 'left', '#5c0f1c'),
        text('t_num', 'nomor_peserta', 51, 75.6, 46, 3, 'center', '#5c0f1c'),
      ],
    }
  }
  if (type === 'WINNER_SINGLE_FRAME') {
    // Mesin prototipe (Fase 2): kotak foto arch 140,195,800×834 di kanvas
    // 1080×1350 → % x:13, y:14.4, w:74.1, h:61.8. Posisi teks diatur
    // mesin (posterDesign.ts); texts hanya penanda token.
    return {
      photoBox: { x: 13, y: 14.4, width: 74.1, height: 61.8, shape: 'ARCH' },
      texts: [
        text('t_name', 'nama_anak', 13, 79.5, 74, 11),
        text('t_pred', 'predikat_juara', 13, 7.5, 74, 22),
      ],
    }
  }
  if (type === 'E_CERTIFICATE') {
    // Mesin prototipe (Fase 3): foto 1062,242,356×356 di 2480×3508.
    return {
      photoBox: { x: 42.8, y: 6.9, width: 14.4, height: 10.1, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 10, 10, 80, 6),
        text('t_name', 'nama_anak', 10, 66, 80, 7),
        text('t_cat', 'kategori', 10, 74, 80, 4),
        text('t_theme', 'tema_event', 10, 82, 80, 3.5),
      ],
    }
  }
  if (type.startsWith('TROPHY_STICKER')) {
    // Mesin prototipe (Fase 3): foto lingkaran per varian kaki.
    const box = type === 'TROPHY_STICKER_1_LEG'
      ? { x: 11.7, y: 78.1, width: 16.7, height: 12.5, shape: 'RECT' as const }
      : type === 'TROPHY_STICKER_2_LEGS'
        ? { x: 52.9, y: 52.5, width: 10.8, height: 21.7, shape: 'RECT' as const }
        : { x: 54.7, y: 52.5, width: 7.2, height: 21.7, shape: 'RECT' as const }
    return {
      photoBox: box,
      texts: [
        text('t_title', 'predikat_juara', 5, 12, 90, 7),
        text('t_name', 'nama_anak', 5, 30, 90, 6),
        text('t_num', 'nomor_peserta', 5, 84, 90, 5),
      ],
    }
  }
  if (type === 'TEASER_OPENING') {
    return {
      photoBox: { x: 30, y: 52, width: 40, height: 32, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 8, 8, 84, 6),
        text('t_theme', 'tema_event', 8, 30, 84, 9),
        text('t_cat', 'kategori', 8, 90, 84, 4),
      ],
    }
  }
  if (type === 'MAIN_BANNER') {
    return {
      photoBox: { x: 5, y: 20, width: 90, height: 52, shape: 'RECT' },
      texts: [
        text('t_theme', 'tema_event', 5, 6, 90, 7),
        text('t_title', 'predikat_juara', 5, 78, 90, 6),
        text('t_cat', 'kategori', 5, 90, 90, 4),
      ],
    }
  }
  if (type === 'TERMS_SLIDE') {
    return {
      photoBox: { x: 78, y: 4, width: 18, height: 14, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 6, 6, 66, 6, 'left'),
        text('t_theme', 'tema_event', 6, 20, 88, 4, 'left'),
        text('t_name', 'nama_anak', 6, 34, 88, 4, 'left'),
        text('t_cat', 'kategori', 6, 48, 88, 4, 'left'),
        text('t_num', 'nomor_peserta', 6, 62, 88, 4, 'left'),
      ],
    }
  }
  if (type === 'CRITERIA_SLIDE') {
    return {
      photoBox: { x: 4, y: 4, width: 18, height: 14, shape: 'RECT' },
      texts: [
        text('t_theme', 'tema_event', 6, 24, 88, 4, 'right'),
        text('t_name', 'nama_anak', 6, 38, 88, 4, 'right'),
        text('t_cat', 'kategori', 6, 52, 88, 4, 'right'),
        text('t_num', 'nomor_peserta', 6, 66, 88, 4, 'right'),
        text('t_title', 'predikat_juara', 28, 84, 66, 6, 'right'),
      ],
    }
  }
  if (type === 'ANTI_ZONK_POSTER') {
    return {
      photoBox: { x: 4, y: 18, width: 44, height: 62, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 52, 14, 44, 6, 'left'),
        text('t_theme', 'tema_event', 52, 34, 44, 5, 'left'),
        text('t_cat', 'kategori', 52, 52, 44, 4, 'left'),
        text('t_name', 'nama_anak', 4, 86, 92, 4),
      ],
    }
  }
  if (type === 'GIVEAWAY_POSTER') {
    return {
      photoBox: { x: 52, y: 18, width: 44, height: 62, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 4, 14, 44, 6, 'right'),
        text('t_theme', 'tema_event', 4, 34, 44, 5, 'right'),
        text('t_cat', 'kategori', 4, 52, 44, 4, 'right'),
        text('t_name', 'nama_anak', 4, 86, 92, 4),
      ],
    }
  }
  if (type === 'CLOSE_BANNER') {
    return {
      photoBox: { x: 5, y: 56, width: 90, height: 38, shape: 'RECT' },
      texts: [
        text('t_title', 'predikat_juara', 8, 10, 84, 8),
        text('t_theme', 'tema_event', 8, 28, 84, 5),
        text('t_cat', 'kategori', 8, 40, 84, 4),
      ],
    }
  }
  return {
    photoBox: { x: 14, y: 12, width: 72, height: 66, shape: 'RECT' },
    texts: [
      text('t_name', 'nama_anak', 8, 81, 84, 6),
      text('t_num', 'nomor_peserta', 8, 88, 42, 4, 'left'),
      text('t_cat', 'kategori', 50, 88, 42, 4, 'right'),
      text('t_theme', 'tema_event', 8, 94, 84, 3),
    ],
  }
}

/** 15 kategori template — jumlah kategori TETAP; desain baru adalah VARIAN
 *  di dalam kategorinya (lihat TEMPLATE_DESIGNS di assets/masterPsd.ts),
 *  bukan kategori baru. Frame Peserta punya varian Maroon + Pink. */
const TEMPLATE_TYPES: TemplateType[] = [
  'PARTICIPANT_FRAME', 'WINNER_SINGLE_FRAME', 'GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER',
  'E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS',
  'TEASER_OPENING', 'MAIN_BANNER', 'TERMS_SLIDE', 'CRITERIA_SLIDE',
  'ANTI_ZONK_POSTER', 'GIVEAWAY_POSTER', 'CLOSE_BANNER',
]

/** Ukuran kanvas per jenis template — dipakai makeTemplates + effectiveTemplate.
 * Frame Peserta: 1254×1254 sejak ukuran disamakan dengan template Pink
 * (keputusan user 2026-12-10 08:59) — dulu 800×1000 (Fase 1), sebelumnya
 * 1254×1254 (master PSD lama). */
export const dims: Record<TemplateType, [number, number]> = {
  PARTICIPANT_FRAME: [1254, 1254],
  WINNER_SINGLE_FRAME: [1080, 1350],
  GRID_20_GOLDEN_TICKET: [1080, 1350],
  GRID_20_VOUCHER: [1080, 1350],
  E_CERTIFICATE: [2480, 3508],
  TROPHY_STICKER_1_LEG: [1200, 1600],
  TROPHY_STICKER_2_LEGS: [2400, 1200],
  TROPHY_STICKER_4_LEGS: [3600, 1200],
  TEASER_OPENING: [1080, 1350],
  MAIN_BANNER: [1080, 1350],
  TERMS_SLIDE: [1080, 1350],
  CRITERIA_SLIDE: [1080, 1350],
  ANTI_ZONK_POSTER: [1080, 1350],
  GIVEAWAY_POSTER: [1080, 1350],
  CLOSE_BANNER: [1080, 1350],
}

export const makeTemplates = (eventId: number): EventTemplate[] =>
  TEMPLATE_TYPES.map((type) => ({
    id: uid('tpl'),
    eventId,
    templateType: type,
    canvasWidth: dims[type][0],
    canvasHeight: dims[type][1],
    layoutConfig: defaultLayout(type),
    updatedAt: new Date().toISOString(),
  }))

export const makePackages = (eventId: number, base: number): EventPackage[] => [
  { id: base + 1, eventId, packageCode: 'REG_1', packageName: 'Reguler 1 Foto', photoQuota: 1, price: 20000, includesTrophy: false, groupLabel: 'Reguler', benefits: ['1 foto peserta', 'Dinilai juri', 'E-sertifikat'], isActive: true, sortOrder: 1, isFeatured: false, usageCount: 0 },
  { id: base + 2, eventId, packageCode: 'REG_3', packageName: 'Reguler 3 Foto', photoQuota: 3, price: 30000, includesTrophy: false, groupLabel: 'Reguler', benefits: ['3 foto peserta', 'Dinilai juri', 'E-sertifikat'], isActive: true, sortOrder: 2, isFeatured: true, usageCount: 0 },
  { id: base + 3, eventId, packageCode: 'REG_6', packageName: 'Reguler 6 Foto', photoQuota: 6, price: 50000, includesTrophy: false, groupLabel: 'Reguler', benefits: ['6 foto peserta', 'Dinilai juri', 'E-sertifikat'], isActive: true, sortOrder: 3, isFeatured: false, usageCount: 0 },
  { id: base + 4, eventId, packageCode: 'ANTI_ZONK_1LEG', packageName: 'Anti Zonk 10 Foto + Piala 1 Kaki', photoQuota: 10, price: 100000, includesTrophy: true, trophyType: '1_LEG', trophyText: 'Piala 1 Kaki', groupLabel: 'Promo Anti Zonk', benefits: ['10 foto peserta', 'Piala 1 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], isActive: true, sortOrder: 4, isFeatured: false, usageCount: 0 },
  { id: base + 5, eventId, packageCode: 'ANTI_ZONK_2LEGS', packageName: 'Anti Zonk 10 Foto + Piala 2 Kaki', photoQuota: 10, price: 185000, includesTrophy: true, trophyType: '2_LEGS', trophyText: 'Piala 2 Kaki', groupLabel: 'Promo Anti Zonk', benefits: ['10 foto peserta', 'Piala 2 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], isActive: true, sortOrder: 5, isFeatured: false, usageCount: 0 },
]

/** Paket katalog kaya (CatalogPackage) — cermin makePackages dengan benefit/ikon/grup. */
export const makeCatalogPackages = (eventId: number): CatalogPackage[] => [
  { id: `cat-${eventId}-REG_1`, eventId, name: 'Reguler 1 Foto', price: 20000, photoQuota: 1, group: 'Reguler', benefits: ['1 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 1, active: true, icon: null },
  { id: `cat-${eventId}-REG_3`, eventId, name: 'Reguler 3 Foto', price: 30000, photoQuota: 3, group: 'Reguler', benefits: ['3 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 2, featured: true, active: true, icon: null },
  { id: `cat-${eventId}-REG_6`, eventId, name: 'Reguler 6 Foto', price: 50000, photoQuota: 6, group: 'Reguler', benefits: ['6 foto peserta', 'Dinilai juri', 'E-sertifikat'], sortOrder: 3, active: true, icon: null },
  { id: `cat-${eventId}-ANTI_ZONK_1LEG`, eventId, name: 'Anti Zonk 10 Foto + Piala 1 Kaki', price: 100000, photoQuota: 10, group: 'Promo Anti Zonk', trophyText: 'Piala 1 Kaki', benefits: ['10 foto peserta', 'Piala 1 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], sortOrder: 4, active: true, icon: null },
  { id: `cat-${eventId}-ANTI_ZONK_2LEGS`, eventId, name: 'Anti Zonk 10 Foto + Piala 2 Kaki', price: 185000, photoQuota: 10, group: 'Promo Anti Zonk', trophyText: 'Piala 2 Kaki', benefits: ['10 foto peserta', 'Piala 2 Kaki', 'Free Ongkir Pulau Jawa', 'E-sertifikat'], sortOrder: 5, active: true, icon: null },
]

/**
 * 6 hadiah SOP live (event 7 artifact): total tunai Rp 425.000.
 * Bentuk LIVE (`Prize`): id number (eventId*100 + urutan), `title` bukan
 * `name`, `cashAmount` bukan `cash`, `prizeType` enum (bukan `kind`
 * Indonesia), `certificate` enum (`PIAGAM`/`E_PIAGAM`/`NONE` — `NONE`
 * untuk Giveaway yang sertifikatnya kosong), `categoryScope`/`awardGroup`
 * enum, `trophyText` undefined = hadiah tanpa piala (live: Juara Harapan
 * & Juara Favorite), `usageCount`/`linkedCostCount`/`linkedCostTotal`
 * 0 di seed (dihitung ulang di createSeedState dari buku biaya).
 */
export const makePrizes = (eventId: number): Prize[] => [
  { id: eventId * 100 + 1, eventId, title: 'Best of the Best', cashAmount: 200000, trophyText: 'Piala 4 Kaki', prizeType: 'UANG_TUNAI', certificate: 'PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 1, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
  { id: eventId * 100 + 2, eventId, title: 'Juara Umum', cashAmount: 100000, trophyText: 'Piala 2 Kaki', prizeType: 'UANG_TUNAI', certificate: 'E_PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 2, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
  { id: eventId * 100 + 3, eventId, title: 'Juara Harapan', cashAmount: 75000, trophyText: undefined, prizeType: 'UANG_TUNAI', certificate: 'E_PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 3, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
  { id: eventId * 100 + 4, eventId, title: 'Juara Favorite', cashAmount: 50000, trophyText: undefined, prizeType: 'UANG_TUNAI', certificate: 'E_PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 4, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
  { id: eventId * 100 + 5, eventId, title: 'Best Popular', cashAmount: 0, trophyText: 'Piala 1 Kaki', prizeType: 'PIALA', certificate: 'E_PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 5, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
  { id: eventId * 100 + 6, eventId, title: 'Giveaway 3 Piala Marmer', cashAmount: 0, trophyText: 'Piala Marmer', prizeType: 'PIALA', certificate: 'NONE', categoryScope: 'ALL', awardGroup: 'GIVEAWAY_LUCKY', sortOrder: 6, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
]

/**
 * 9 baris buku biaya awal live (event 7 artifact, semua Rp 0 / RENCANA).
 * Bentuk LIVE (`CostItem`): id number (eventId*1000 + urutan), kategori/
 * status enum huruf besar, `unitBasis: 'PER_UNIT'`, `totalCost` =
 * quantity × unitCost (= 0 di seed), `purchaseUrl` (bukan `purchaseLink`),
 * `prizeId` number | undefined (bukan string | null).
 * Live TIDAK punya 'Piala Juara Harapan', 'Piala Juara Favorite', maupun
 * 'Biaya operasional event'. Piala hadiah utama qty 2 (kategori Baby & Kids);
 * Piala Anti Zonk ada 2 baris (1 Kaki + 2 Kaki). Harga diisi Owner saat belanja nyata.
 */
export const makeCostItems = (eventId: number, prizes: Prize[]): CostItem[] => {
  const prizeId = (title: string) => prizes.find((p) => p.title === title)?.id
  const row = (index: number, name: string, category: CostItem['category'], quantity: number, linkedPrize?: string, notes?: string): CostItem => ({
    id: eventId * 1000 + index, eventId, name, category, quantity, unitCost: 0, unitBasis: 'PER_UNIT',
    totalCost: 0, status: 'RENCANA',
    prizeId: linkedPrize ? prizeId(linkedPrize) : undefined, notes,
  })
  return [
    row(1, 'Piala Best of the Best (4 Kaki)', 'PIALA', 2, 'Best of the Best', 'Juara Best of the Best kategori Baby & Kids.'),
    row(2, 'Piala Juara Umum (2 Kaki)', 'PIALA', 2, 'Juara Umum', 'Juara Umum kategori Baby & Kids.'),
    row(3, 'Piala Best Popular (1 Kaki)', 'PIALA', 2, 'Best Popular', 'Best Popular kategori Baby & Kids (like + komentar terbanyak).'),
    row(4, 'Piala Anti Zonk 1 Kaki', 'PIALA_ANTI_ZONK', 1, undefined, 'Satu piala per peserta paket Anti Zonk 1 Kaki — jumlah tampil mengikuti jumlah pendaftar paket ini.'),
    row(5, 'Piala Anti Zonk 2 Kaki', 'PIALA_ANTI_ZONK', 1, undefined, 'Satu piala per peserta paket Anti Zonk 2 Kaki — jumlah tampil mengikuti jumlah pendaftar paket ini.'),
    row(6, 'E-Piagam / Sertifikat', 'SERTIFIKAT', 1, undefined, 'Biaya desain/cetak sertifikat — sesuaikan jumlah dengan kebutuhan event.'),
    row(7, 'Giveaway 3 Piala Marmer', 'PIALA', 3, 'Giveaway 3 Piala Marmer', 'Tepat 3 Piala Marmer untuk 3 Lucky Winners (SOP).'),
    row(8, 'Voucher Potongan', 'VOUCHER', 20, undefined, 'Nilai potongan per klaim untuk catatan Owner (maksimal 20 klaim). Tidak dihitung sebagai biaya di untung/rugi — pemasukan bersih sudah terpotong diskon kupon.'),
    row(9, 'Golden Ticket', 'GOLDEN_TICKET', 20, undefined, 'Nilai hadiah per klaim untuk catatan Owner (maksimal 20 klaim). Tidak dihitung sebagai biaya di untung/rugi — pemasukan bersih sudah terpotong diskon kupon.'),
  ]
}

/**
 * 5 FAQ live — teks PERSIS dari artifact (faq_items event 7, 2026-12-03).
 * Catatan: FAQ backend GAS berbeda isinya; artifact adalah patokan.
 */
export const makeFaqItems = (eventId: number): FaqItem[] => [
  { id: uid('faq'), eventId, question: 'Bagaimana cara mendaftar?', answer: 'Pilih paket di tab Paket, lalu buka halaman Daftar: isi data anak, unggah foto sesuai kuota paket, pilih metode pembayaran (QRIS, transfer, atau e-wallet), dan unggah bukti bayar. Setelah admin memverifikasi, anak mendapat 1 nomor peserta resmi.', sortOrder: 1, isActive: true },
  { id: uid('faq'), eventId, question: 'Satu pendaftaran bisa untuk berapa anak?', answer: 'Satu pendaftaran berlaku untuk satu anak dan menghasilkan satu nomor peserta, yang dipakai untuk semua foto di dalam paketnya. Pengecualian untuk anak kembar: sepasang kembar boleh jadi satu — satu paket, satu nomor peserta untuk berdua, harga tetap dihitung satu paket (bukan per anak), dan keduanya boleh berfoto berdua dalam satu frame. Tandai opsi anak kembar pada langkah Data Anak saat mendaftar. Untuk anak lain yang bukan kembar, buat pendaftaran terpisah.', sortOrder: 2, isActive: true },
  { id: uid('faq'), eventId, question: 'Apa itu Golden Ticket dan Voucher?', answer: 'Kupon apresiasi dari event sebelumnya. Nilai potongan dan paket yang berlaku mengikuti ketentuan kupon yang kamu terima — tidak ada nominal tetap: Golden Ticket bisa menutup sebagian atau seluruh harga paket yang berlaku untuknya, dan Voucher memotong harga sesuai nilai pada kuponmu. Masukkan kodenya pada langkah Pembayaran saat mendaftar; potongannya dihitung otomatis.', sortOrder: 3, isActive: true },
  { id: uid('faq'), eventId, question: 'Apa bedanya paket Anti Zonk?', answer: 'Paket Promo Anti Zonk sudah termasuk piala sesuai paketnya, jadi peserta pasti membawa pulang piala apa pun hasil penilaian juri. Semua paket Anti Zonk juga termasuk gratis ongkos kirim untuk wilayah Pulau Jawa.', sortOrder: 4, isActive: true },
  { id: uid('faq'), eventId, question: 'Kapan e-sertifikat bisa diunduh?', answer: 'E-sertifikat peserta tersedia di halaman Cek Status setelah pemenang diumumkan. Cari pendaftaran memakai nomor WhatsApp, akun Instagram, atau nomor peserta (harus sama persis dengan data pendaftaran).', sortOrder: 5, isActive: true },
]

/**
 * 3 slide carousel builtin live (artifact event 7, 2026-12-03 — lihat
 * ~/workspace/lt2/crosscheck-live.json §homeSlides). Gambar ASLI live
 * (aset .webp bundled di client artifact), disalin apa adanya ke
 * public/slides/ — BUKAN rekonstruksi/generasi baru. imageUrl relatif
 * (base './' di Pages) supaya tampil di GitHub Pages maupun dev server.
 * imageKey sengaja '' — slide builtin tidak memakai blob assetStore.
 * Dipakai seed lokal DAN fallback hydrate GAS (gasMap.ts) bila sheet
 * HomeSlides kosong, meniru live yang selalu menampilkan 3 slide ini.
 */
export const makeHomeSlides = (eventId: number): HomeSlide[] => [
  { id: '2544dda3-3cea-4673-bc24-0469c74411b9', eventId, imageKey: '', imageUrl: 'slides/hero-lomba.webp', alt: 'Ilustrasi anak-anak ceria dengan kamera dan piala lomba foto', sortOrder: 1, visible: true, isActive: true },
  { id: '75e3ddc9-588f-4522-bc70-1a6380641cdf', eventId, imageKey: '', imageUrl: 'slides/carousel-foto.webp', alt: 'Ilustrasi anak memotret dengan kamera mainan di depan deretan foto peserta yang digantung', sortOrder: 2, visible: true, isActive: true },
  { id: '504beb14-444d-4da8-9f82-feeb8f9c8388', eventId, imageKey: '', imageUrl: 'slides/carousel-piala.webp', alt: 'Ilustrasi anak perempuan mengangkat piala emas di samping kamera', sortOrder: 3, visible: true, isActive: true },
]

const makeEvent = (
  id: number, eventNumber: number, status: ContestEvent['status'], theme: string,
  openDate: string, closeDate: string, announcementDate: string,
): ContestEvent => ({
  id,
  eventNumber,
  title: `Laksha Tuah Photo Contest Event Ke-${eventNumber}`,
  theme,
  description: 'Lomba foto anak sejahtera dengan tema bebas dan kategori Baby serta Kids.',
  openDate,
  closeDate,
  announcementDate,
  status,
    isAntiZonkActive: true,
    isGiveawayActive: true,
    giveawayTitle: 'Giveaway 3 Piala Marmer',
    babyMaxMonths: 30,
    kidsMaxMonths: 156,
    paymentInfo: 'Transfer BCA 1234567890 a.n. Laksha Tuah Photo Contest. Setelah bayar, unggah bukti transfer di langkah pembayaran.',
    packages: makePackages(id, id * 10),
  templates: makeTemplates(id),
  createdAt: '2026-01-01T00:00:00.000Z',
})

/**
 * Seed = keadaan live saat ini (artifact event 7, 2026-12-03):
 * 1 event (Ke-1, OPEN, tema "Bebas", buka 2026-12-03, tutup 2027-01-02,
 * umumkan 2027-01-09), 0 pendaftar, 0 pemenang, 0 kupon. TIDAK ada lagi data
 * demo (Event Ke-3, Alya/Bima/Cinta, dst.) — test yang butuh data demo
 * membangun fixture sendiri di test/full.tsx.
 * homeSlides = 3 slide builtin live (makeHomeSlides; gambar asli di
 * public/slides/, metadata di ~/workspace/lt2/crosscheck-live.json).
 */
export const createSeedState = (): AppState => {
  const events = [
    makeEvent(1, 1, 'OPEN', 'Bebas', '2026-12-03T00:00:00.000Z', '2027-01-02T00:00:00.000Z', '2027-01-09T00:00:00.000Z'),
  ]

  // Hadiah SOP + buku biaya Event Ke-1 (OPEN). Hadiah ↔ biaya ditaut dua arah
  // lewat CostItem.prizeId (live: tidak ada lagi Prize.linkedCostId);
  // linkedCostCount/linkedCostTotal hadiah dihitung dari baris biaya itu.
  const seedPrizes = makePrizes(1)
  const seedCostItems = makeCostItems(1, seedPrizes)
  const seedFaqs = makeFaqItems(1)
  for (const p of seedPrizes) {
    const linked = seedCostItems.filter((c) => c.prizeId === p.id)
    p.linkedCostCount = linked.length
    p.linkedCostTotal = linked.reduce((sum, c) => sum + c.totalCost, 0)
  }

  return {
    currentRole: 'PUBLIC',
    currentUser: null,
    events,
    registrations: [],
    winners: [],
    coupons: [],
    users: [
      { id: 'usr_owner', name: 'Rangga Laksha', email: 'owner@laksha.id', role: 'OWNER', isActive: true, hasPassword: false },
      { id: 'usr_admin', name: 'Dina Rahmawati', email: 'admin@laksha.id', role: 'ADMIN', isActive: true, hasPassword: false },
    ],
    auditLog: [],
    schemaVersion: 4,
    // --- Slice fondasi baru (skema v4) ---
    prizes: seedPrizes,
    eventPackages: events.flatMap((e) => makeCatalogPackages(e.id)),
    paymentMethods: [],
    costItems: seedCostItems,
    eventCoupons: [],
    announcements: [],
    notifications: [],
    homeSlides: makeHomeSlides(1),
    faqItems: seedFaqs,
    faqs: seedFaqs,
    testimonials: [],
    homeConfigs: events.map((e) => defaultHomeConfig(e.id)),
    staffUsers: [
      { id: 'usr_owner', name: 'Rangga Laksha', email: 'owner@laksha.id', role: 'OWNER', passwordHash: null, active: true, isPrimaryOwner: true, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
      { id: 'usr_admin', name: 'Dina Rahmawati', email: 'admin@laksha.id', role: 'ADMIN', passwordHash: null, active: true, isPrimaryOwner: false, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
    ] as StaffUser[],
    sessions: [],
    testReports: [],
    appMeta: { lastExportAt: null },
  }
}
