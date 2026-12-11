// Master PSD v2 "Sadar Kamera" — desain ulang dari nol (grid presisi, tanpa
// latar poster JPG lama), sumber: lt2/app/public/templates/master-sadar-kamera-v2.psd
// (1254x1254, 50 layer: 30 teks editable + 20 raster, 3.557.612 byte, md5
// 0112df165d826873d8ecb689cffdb001).
//
// PERFORMA (edit "kok lambat banget"): byte PSD TIDAK lagi disematkan sebagai
// string base64 di dalam bundle JS — sebelumnya 4,7 juta karakter base64 ikut
// terunduh & ter-parse oleh SEMUA pengunjung (bundle JS total 5,6 MB) walau
// hanya Owner di Template Designer yang membutuhkannya. Kini berkas .psd
// menjadi aset biner terpisah di public/templates/ dan hanya diunduh saat
// pemasangan master benar-benar dijalankan lewat loadMasterPsdBytes()
// (ADAPTASI PORT lt2: live mengimpor .psd sebagai aset bundel Vite;
// lt2 memakainya dari public/templates/ lewat BASE_URL — berkasnya sama,
// master-sadar-kamera-v2.psd, BUKAN v5.6).
// Dipasang sebagai template PARTICIPANT_FRAME: Template Designer (Owner)
// memasangnya otomatis saat Frame Peserta dibuka dan belum memakai master
// kustom lain, lengkap dengan pemetaan layer di bawah ini.

import type { CustomDesign, TemplateType } from '../types'

export const MASTER_PSD_FILE_NAME = "master-sadar-kamera-v2.psd";
export const MASTER_PSD_WIDTH = 1254;
export const MASTER_PSD_HEIGHT = 1254;
export const MASTER_PSD_LAYER_COUNT = 50;
// Kotak layer `foto` di dalam PSD v2 (x, y, lebar, tinggi dalam piksel).
export const MASTER_PSD_PHOTO_BOUNDS = { x: 48, y: 196, width: 554, height: 620 };
// Pemetaan token dinamis -> nama layer PSD v2 (nama layer memang dibuat sama
// dengan token lt2). Sejak perbaikan render 2026-12-05, usia/domisi/biaya
// daftar JUGA token dinamis (diisi data asli pendaftar, bukan teks contoh):
// layer-layer itu masuk PERSONAL_PSD_LAYER_TOKENS dan dulu dikosongkan
// (A9) karena tidak terpetakan — kotak BIAYA DAFTAR tampil kosong di hasil.
// Baris hadiah & tombol/info statis lain tetap teks desain, bukan token.
export const MASTER_PSD_DEFAULT_LAYERS: Record<string, string> = {
  foto: "foto",
  nama_anak: "nama_anak",
  nomor_peserta: "nomor_peserta",
  kategori: "kategori",
  predikat_juara: "predikat_juara",
  tema_event: "tema_event",
  usia: "usia",
  domisili: "domisili",
  biaya_daftar: "biaya_daftar",
};

// Base URL Vite dibaca LAZILY di dalam fungsi (bukan scope modul): di bundle
// CJS Node (test), `import.meta.env` tidak ada sehingga akses langsung di
// scope modul melempar saat load. Pola sama seperti `readEnv` di lib/gas.ts.
function baseUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: { BASE_URL?: unknown } }).env
    if (env && typeof env.BASE_URL === 'string' && env.BASE_URL) return env.BASE_URL
  } catch {
    // Bukan lingkungan Vite — pakai root.
  }
  return '/'
}

let masterPsdBytesPromise: Promise<ArrayBuffer> | null = null;
export function loadMasterPsdBytes(): Promise<ArrayBuffer> {
  if (!masterPsdBytesPromise) {
    const masterPsdAssetUrl = `${baseUrl()}templates/master-sadar-kamera-v2.psd`
    masterPsdBytesPromise = fetch(masterPsdAssetUrl as string).then((res) => {
      if (!res.ok) throw new Error(`Berkas master PSD tidak dapat dimuat (${res.status}).`);
      return res.arrayBuffer();
    });
    // Gagal unduh tidak di-cache, supaya percobaan berikutnya bisa mengulang.
    masterPsdBytesPromise.catch(() => { masterPsdBytesPromise = null; });
  }
  return masterPsdBytesPromise;
}

// ---------------------------------------------------------------------------
// Master PSD bawaan (Route A) — satu master per jenis template, dibundel
// sebagai aset situs di public/templates/ dan di-serve dari situs itu sendiri.
//
// Latar: byte master PSD yang diunggah lewat UI Owner hanya tersimpan di
// IndexedDB browser pengunggah (assetStore.saveArtwork) dan TIDAK pernah
// sampai ke server — record template di GAS bahkan tidak menyimpan photopea
// (templateToGasRow/mapGasTemplateToLocal hanya membawa layoutConfig).
// Akibatnya Admin di HP lain tidak bisa generate meski Owner sudah upload.
// Master bawaan memperbaiki itu: generate mengambil byte dari situs sendiri,
// jadi jalan di browser mana pun tanpa upload manual dan tanpa login Owner.
// ---------------------------------------------------------------------------

/** Nama file master bawaan per jenis template (berkas di public/templates/).
 *  Ini file DESAIN DEFAULT tiap jenis (desain pertama di TEMPLATE_DESIGNS)
 *  — dipakai gerbang "punya master bawaan" (templateHasMaster) dan fallback
 *  bila baris template belum memilih desain. */
export const BUNDLED_MASTER_FILES: Record<TemplateType, string> = {
  // Grid 20 (Fase 3 Tahap B): sama — gerbang saja, mesin prototipe
  // memakai artwork ekstraksi di public/templates/proto/, bukan master ini.
  // Poster Pemenang (Fase 2): sama — gerbang saja, mesin prototipe
  // memakai artwork ekstraksi di public/templates/proto/, bukan master ini.
  // Frame Peserta: entri dipertahankan sebagai GERBANG saja
  // (templateHasMaster) — mesin prototipe (Fase 1) TIDAK membaca berkas
  // master ini lagi; varian Maroon/Pink adalah definisi warna di kode.
  // Berkas tetap di public/templates/ untuk arsip + test lama yang
  // membaca layer master.
  PARTICIPANT_FRAME: 'master-sadar-kamera-v2.psd',
  WINNER_SINGLE_FRAME: 'master-winner-single-frame.psd',
  GRID_20_GOLDEN_TICKET: 'master-grid-20-golden-ticket.psd',
  GRID_20_VOUCHER: 'master-grid-20-voucher.psd',
  E_CERTIFICATE: 'master-e-certificate.psd',
  TROPHY_STICKER_1_LEG: 'master-trophy-sticker-1-leg.psd',
  TROPHY_STICKER_2_LEGS: 'master-trophy-sticker-2-legs.psd',
  TROPHY_STICKER_4_LEGS: 'master-trophy-sticker-4-legs.psd',
  TEASER_OPENING: 'master-teaser-opening.psd',
  MAIN_BANNER: 'master-main-banner.psd',
  TERMS_SLIDE: 'master-terms-slide.psd',
  CRITERIA_SLIDE: 'master-criteria-slide.psd',
  ANTI_ZONK_POSTER: 'master-anti-zonk-poster.psd',
  GIVEAWAY_POSTER: 'master-giveaway-poster.psd',
  CLOSE_BANNER: 'master-close-banner.psd',
}

/**
 * Satu varian desain di dalam satu kategori template (bukan kategori baru).
 * Kategori template TETAP 15; desain baru (mis. Frame Peserta — Pink)
 * adalah varian di dalam kategorinya, dipilih sekali per event di Template
 * Designer. Varian baru hasil upload PSD nantinya masuk daftar ini.
 */
export interface TemplateDesign {
  /** Id stabil (dipakai layoutConfig.designId + hiddenDesigns). */
  id: string
  /** Nama bawaan (bisa di-override per event lewat layoutConfig.designLabels). */
  name: string
  /** Berkas master PSD bawaan di public/templates/. */
  file: string
  /** true bila desain hasil upload master PSD (layoutConfig.customDesigns),
   *  bukan desain bawaan dari registry. */
  custom?: boolean
  /** Mesin yang memakai desain ini saat generate: 'proto' = mesin prototipe
   *  baru (Frame Peserta bawaan Maroon/Pink), 'master' = jalur mesin lama
   *  (generatePsd + master PSD ini). Desain bawaan tanpa engine = 'master'
   *  (14 tipe lain masih mesin lama); Frame Peserta bawaan = 'proto'. */
  engine?: 'proto' | 'master'
  /** Mapping layer master → token untuk desain kustom (dari layoutConfig
   *  customDesigns.mapping). Kosong = defaultMappingForLayers saat generate. */
  mapping?: Record<string, string>
}

/** Desain kustom (hasil upload) sebuah kategori sebagai TemplateDesign.
 *  Diurutkan setelah desain bawaan — picker menampilkan bawaan dulu. */
export const customDesignsForType = (layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign[] =>
  (layoutConfig?.customDesigns ?? []).map((c) => ({
    id: c.id, name: c.name, file: c.file, custom: true, engine: 'master' as const, mapping: c.mapping,
  }))

/** true bila desain hasil upload master PSD (bukan bawaan registry). */
export const isCustomDesign = (design?: TemplateDesign): boolean => !!design?.custom

/** Mesin yang harus dipakai desain ini saat generate. Frame Peserta bawaan
 *  (Maroon/Pink) memakai mesin prototipe; semua desain lain — termasuk
 *  desain hasil upload — memakai jalur mesin lama (generatePsd + master). */
export const designEngine = (design: TemplateDesign): 'proto' | 'master' => {
  if (design.custom) return 'master'
  if (design.engine) return design.engine
  return design.id === 'maroon' || design.id === 'pink' || design.id === 'pemenang' ? 'proto' : 'master'
}

/** Slug id desain kustom dari nama tampilan: `custom-<slug>`. Aturan yang
 *  sama dipakai backend `uploadMaster` — bila diubah, ubah di sana juga. */
export const customDesignIdFromName = (name: string): string => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'desain'
  return `custom-${slug}`
}

/** Desain BAWAN yang memakai nama file master ini (bila ada) — dipakai
 *  pra-cek upload: server menolak nama file yang sudah ada di repo, jadi
 *  unggah file master bawaan (mis. master-frame-peserta-pink.psd) harus
 *  ditolak lokal dengan pesan jelas, bukan dikirim lalu gagal diam-diam.
 *  Pencocokan tanpa peduli huruf besar-kecil; mencakup semua varian
 *  registry + file gerbang BUNDLED_MASTER_FILES. */
export const bundledDesignByFile = (fileName: string): { type: TemplateType; design: TemplateDesign } | undefined => {
  const norm = fileName.toLowerCase()
  for (const [type, designs] of Object.entries(TEMPLATE_DESIGNS) as [TemplateType, TemplateDesign[]][]) {
    const design = designs.find((d) => d.file.toLowerCase() === norm)
    if (design) return { type, design }
  }
  for (const [type, file] of Object.entries(BUNDLED_MASTER_FILES) as [TemplateType, string][]) {
    if (file.toLowerCase() === norm) return { type, design: { id: 'bawaan', name: file, file } }
  }
  return undefined
}

/** Daftar varian desain per kategori — desain pertama = default.
 * Frame Peserta: `file` TIDAK dibaca lagi oleh mesin prototipe (Fase 1)
 * — id/label varian (maroon/pink) tetap dipakai designForTemplate,
 * designBadgeLabel, dan Kelola Desain. */
export const TEMPLATE_DESIGNS: Record<TemplateType, TemplateDesign[]> = {
  PARTICIPANT_FRAME: [
    { id: 'maroon', name: 'Maroon', file: 'master-sadar-kamera-v2.psd', engine: 'proto' },
    { id: 'pink', name: 'Pink', file: 'master-frame-peserta-pink.psd', engine: 'proto' },
  ],
  WINNER_SINGLE_FRAME: [{ id: 'pemenang', name: 'Pemenang', file: 'master-winner-single-frame.psd', engine: 'proto' }],
  GRID_20_GOLDEN_TICKET: [{ id: 'golden-ticket', name: 'Golden Ticket', file: 'master-grid-20-golden-ticket.psd', engine: 'proto' }],
  GRID_20_VOUCHER: [{ id: 'voucher', name: 'Voucher', file: 'master-grid-20-voucher.psd', engine: 'proto' }],
  E_CERTIFICATE: [{ id: 'sertifikat', name: 'Sertifikat', file: 'master-e-certificate.psd', engine: 'proto' }],
  TROPHY_STICKER_1_LEG: [{ id: 'piala-1-kaki', name: 'Piala 1 Kaki', file: 'master-trophy-sticker-1-leg.psd', engine: 'proto' }],
  TROPHY_STICKER_2_LEGS: [{ id: 'piala-2-kaki', name: 'Piala 2 Kaki', file: 'master-trophy-sticker-2-legs.psd', engine: 'proto' }],
  TROPHY_STICKER_4_LEGS: [{ id: 'piala-4-kaki', name: 'Piala 4 Kaki', file: 'master-trophy-sticker-4-legs.psd', engine: 'proto' }],
  TEASER_OPENING: [{ id: 'teaser', name: 'Teaser', file: 'master-teaser-opening.psd', engine: 'proto' }],
  MAIN_BANNER: [{ id: 'banner', name: 'Banner', file: 'master-main-banner.psd', engine: 'proto' }],
  TERMS_SLIDE: [{ id: 'syarat', name: 'Syarat', file: 'master-terms-slide.psd', engine: 'proto' }],
  CRITERIA_SLIDE: [{ id: 'kriteria', name: 'Kriteria', file: 'master-criteria-slide.psd', engine: 'proto' }],
  ANTI_ZONK_POSTER: [{ id: 'anti-zonk', name: 'Anti Zonk', file: 'master-anti-zonk-poster.psd', engine: 'proto' }],
  GIVEAWAY_POSTER: [{ id: 'giveaway', name: 'Giveaway', file: 'master-giveaway-poster.psd', engine: 'proto' }],
  CLOSE_BANNER: [{ id: 'penutup', name: 'Penutup', file: 'master-close-banner.psd', engine: 'proto' }],
}

/** Semua varian sebuah kategori (termasuk yang disembunyikan): desain bawaan
 *  registry + desain hasil upload dari layoutConfig.customDesigns. */
export const designsForType = (type: TemplateType, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign[] => [
  ...(TEMPLATE_DESIGNS[type] ?? []),
  ...customDesignsForType(layoutConfig),
]

/** Desain default sebuah kategori (varian pertama). */
export const defaultDesignForType = (type: TemplateType, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign | undefined => designsForType(type, layoutConfig)[0]

/** Varian berdasarkan id (undefined bila id tidak dikenal di kategori itu). */
export const designById = (type: TemplateType, id?: string, layoutConfig?: { customDesigns?: CustomDesign[] }): TemplateDesign | undefined =>
  id ? designsForType(type, layoutConfig).find((d) => d.id === id) : undefined

/** Varian yang masih TERLIHAT di pemilih desain (di luar hiddenDesigns). */
export const visibleDesignsForType = (type: TemplateType, layoutConfig?: { hiddenDesigns?: string[]; customDesigns?: CustomDesign[] }): TemplateDesign[] => {
  const hidden = new Set(layoutConfig?.hiddenDesigns ?? [])
  return designsForType(type, layoutConfig).filter((d) => !hidden.has(d.id))
}

/** Nama tampilan varian — override rename Kelola Desain menang atas nama bawaan. */
export const designLabelFor = (design: TemplateDesign, layoutConfig?: { designLabels?: Record<string, string> }): string =>
  layoutConfig?.designLabels?.[design.id]?.trim() || design.name

/**
 * Varian AKTIF sebuah baris template: layoutConfig.designId bila varian itu
 * masih ada DAN masih terlihat; bila tidak (belum dipilih / id lama /
 * disembunyikan), fallback ke desain default yang terlihat — generate
 * TIDAK PERNAH gagal karena desain aktif hilang.
 */
export const designForTemplate = (template: { templateType: TemplateType; layoutConfig?: { designId?: string; hiddenDesigns?: string[]; customDesigns?: CustomDesign[] } }): TemplateDesign | undefined => {
  const visible = visibleDesignsForType(template.templateType, template.layoutConfig)
  if (!visible.length) return defaultDesignForType(template.templateType, template.layoutConfig)
  return visible.find((d) => d.id === template.layoutConfig?.designId) ?? visible[0]
}

/** Berkas master PSD untuk varian aktif sebuah baris template (Route A). */
export const bundledMasterFileForTemplate = (template: { templateType: TemplateType; layoutConfig?: { designId?: string; hiddenDesigns?: string[]; customDesigns?: CustomDesign[] } }): string | undefined =>
  designForTemplate(template)?.file ?? BUNDLED_MASTER_FILES[template.templateType]

/** Label desain untuk badge hasil generate — tampil hanya bila bukan desain
 *  default tanpa rename (baris Maroon biasa tidak perlu label tambahan).
 *  Pink (tanpa rename) tampil "Pink"; Maroon yang di-rename tampil nama
 *  barunya; Maroon biasa tidak tampil. */
export const designBadgeLabel = (type: TemplateType, designId?: string, designLabel?: string): string | undefined => {
  if (!designLabel) return undefined
  const def = defaultDesignForType(type)
  if (designId === def?.id && designLabel === def?.name) return undefined
  return designLabel
}

/** Nama tampilan varian aktif sebuah baris template (dengan override rename). */
export const designLabelForTemplate = (template: { templateType: TemplateType; layoutConfig?: { designId?: string; designLabels?: Record<string, string>; hiddenDesigns?: string[]; customDesigns?: CustomDesign[] } }): string | undefined => {
  const design = designForTemplate(template)
  return design ? designLabelFor(design, template.layoutConfig) : undefined
}

/** Prefix kunci aset untuk master bawaan — stabil lintas browser (bukan
 *  kunci acak dari saveArtwork), sehingga resolveArtwork yang gagal bisa
 *  jatuh ke fetch berkas dari situs. */
export const BUNDLED_ASSET_KEY_PREFIX = 'bundled:'

export const bundledMasterFile = (type: TemplateType): string => BUNDLED_MASTER_FILES[type]

export const bundledAssetKey = (type: TemplateType): string =>
  `${BUNDLED_ASSET_KEY_PREFIX}${BUNDLED_MASTER_FILES[type]}`

/** Kunci aset bawaan dari nama berkas master (dipakai generate saat desain
 *  aktif bukan default — kuncinya mengikuti berkas variannya, bukan jenis). */
export const bundledAssetKeyForFile = (fileName: string): string =>
  `${BUNDLED_ASSET_KEY_PREFIX}${fileName}`

export const isBundledAssetKey = (key?: string): key is string =>
  !!key && key.startsWith(BUNDLED_ASSET_KEY_PREFIX)

/** Nama file master bawaan dari kunci asetnya (undefined bila bukan kunci bawaan). */
export const bundledFileFromKey = (key?: string): string | undefined =>
  isBundledAssetKey(key) ? key.slice(BUNDLED_ASSET_KEY_PREFIX.length) : undefined

export const bundledMasterUrl = (fileName: string): string => `${baseUrl()}templates/${fileName}`

/** Unduh byte master bawaan dari situs itu sendiri (tanpa IndexedDB). */
export function loadBundledMasterBytes(fileName: string): Promise<ArrayBuffer> {
  return fetch(bundledMasterUrl(fileName)).then((res) => {
    if (!res.ok) throw new Error(`Master bawaan ${fileName} tidak dapat dimuat (${res.status}).`);
    return res.arrayBuffer();
  });
}

/**
 * Pemetaan token default dari nama-nama layer master yang terbaca: 9 token
 * dinamis bila layer-nya ada, plus slot foto grid (foto_1..foto_N) apa adanya.
 * Dipakai saat template tidak punya pemetaan tersimpan (mis. setelah hidrasi
 * GAS) — hanya layer yang benar-benar ada di master yang dipetakan, supaya
 * token tanpa layer tidak menggagalkan baris generate.
 */
export const defaultMappingForLayers = (layerNames: string[]): Record<string, string> => {
  const mapping: Record<string, string> = {}
  for (const [token, layer] of Object.entries(MASTER_PSD_DEFAULT_LAYERS)) {
    if (layerNames.includes(layer)) mapping[token] = layer
  }
  for (const name of layerNames) {
    if (/^foto_\d+$/i.test(name)) mapping[name] = name
  }
  return mapping
}
