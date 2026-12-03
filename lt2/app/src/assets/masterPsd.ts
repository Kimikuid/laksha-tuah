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

export const MASTER_PSD_FILE_NAME = "master-sadar-kamera-v2.psd";
export const MASTER_PSD_WIDTH = 1254;
export const MASTER_PSD_HEIGHT = 1254;
export const MASTER_PSD_LAYER_COUNT = 50;
// Kotak layer `foto` di dalam PSD v2 (x, y, lebar, tinggi dalam piksel).
export const MASTER_PSD_PHOTO_BOUNDS = { x: 48, y: 196, width: 554, height: 620 };
// Pemetaan token dinamis -> nama layer PSD v2 (nama layer memang dibuat sama
// dengan token lt2). Layer lain (usia, domisili, biaya_daftar, baris hadiah)
// adalah teks statis di dalam PSD dan diedit manual di Photoshop/Photopea.
export const MASTER_PSD_DEFAULT_LAYERS: Record<string, string> = {
  foto: "foto",
  nama_anak: "nama_anak",
  nomor_peserta: "nomor_peserta",
  kategori: "kategori",
  predikat_juara: "predikat_juara",
  tema_event: "tema_event",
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
