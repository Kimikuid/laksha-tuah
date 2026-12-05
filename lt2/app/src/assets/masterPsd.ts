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

import type { TemplateType } from '../types'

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

/** Nama file master bawaan per jenis template (berkas di public/templates/). */
export const BUNDLED_MASTER_FILES: Record<TemplateType, string> = {
  // Frame Peserta memakai master v2 "Sadar Kamera" yang sudah disetujui
  // (ada test yang melarang desain FRESH dipakai sebagai bawaan); 14 jenis
  // lain memakai master desain barunya masing-masing.
  PARTICIPANT_FRAME: 'master-sadar-kamera-v2.psd',
  PARTICIPANT_FRAME_PINK: 'master-frame-peserta-pink.psd',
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

/** Prefix kunci aset untuk master bawaan — stabil lintas browser (bukan
 *  kunci acak dari saveArtwork), sehingga resolveArtwork yang gagal bisa
 *  jatuh ke fetch berkas dari situs. */
export const BUNDLED_ASSET_KEY_PREFIX = 'bundled:'

export const bundledMasterFile = (type: TemplateType): string => BUNDLED_MASTER_FILES[type]

export const bundledAssetKey = (type: TemplateType): string =>
  `${BUNDLED_ASSET_KEY_PREFIX}${BUNDLED_MASTER_FILES[type]}`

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
