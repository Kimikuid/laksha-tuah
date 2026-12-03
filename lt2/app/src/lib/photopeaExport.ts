/**
 * DIPENSIUNKAN (2026-12-03) — Photopea sudah dihapus dari seluruh jalur
 * preview dan generate. Render PNG kini 100% lokal di browser lewat
 * `renderPsdPng()` di `src/lib/psdEngine.ts` (composite PSD + canvas),
 * dan PSD editable tetap dihasilkan `generatePsd()` (ag-psd, lokal).
 *
 * File ini sengaja TIDAK dihapus agar import lama tidak diam-diam hilang;
 * `exportPng` di bawah gagal keras dengan pesan yang jelas bila masih
 * ada yang memanggilnya. Jangan mengembalikan pemakaian Photopea.
 */

export const exportPng = async (_psdDataUrl: string): Promise<ArrayBuffer> => {
  throw new Error('exportPng via Photopea sudah dipensiunkan — pakai renderPsdPng() lokal di src/lib/psdEngine.ts.')
}
