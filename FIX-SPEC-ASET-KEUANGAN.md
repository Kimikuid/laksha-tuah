# FIX-SPEC — Aset Generator + Keuangan (untuk pekerja store / gas / server / halaman)

> Dokumen ini ditulis pekerja GENERATOR ASET + KEUANGAN (logika murni),
> branch `fix-audit-semua-role`, 2026-12-04. Yang sudah diperbaiki di kode
> ada di laporan pekerja ini; yang di bawah ini BUTUH file yang dilarang
> bagi pekerja ini (`store.tsx`, `gas.ts`, `gasMap.ts`, halaman
> admin/owner, `~/workspace/laksha-gas/*`). JANGAN kerjakan di sini —
> serahkan ke pekerja yang berwenang atas file itu.
>
> Konvensi: semua fungsi/lib baru yang disebut sudah ADA dan ter-export —
> pekerja penerima tinggal memakainya, bukan menulis ulang.

---

## 1. A2 / CA-6 — Master PSD + mapping layer harus tersimpan bersama (server)

**Keadaan sekarang (sudah diperbaiki sebagian):** tidak ada perubahan di
sisi lib — `saveTemplate` tetap lokal. Yang tersedia: tidak ada API baru
dari sisi lib; lib hanya membaca `template.photopea.assetKey` +
`template.photopea.layers` seperti sebelumnya.

**Yang dibutuhkan (pekerja GAS + store):**

- Sheet baru `Templates` (atau perluasan sheet yang ada) dengan kolom:
  `eventId | templateType | assetKey | fileName | layersJson | photoBoundsJson | updatedAt | updatedBy`.
  `layersJson` = `Record<token, layerName>` yang sama dengan
  `template.photopea.layers` (token: `foto`, `foto_1..N`, `nama_anak`,
  `nomor_peserta`, `kategori`, `usia`, `domisili`, `predikat_juara`,
  `tema_event`, …).
- File master PSD disimpan di Drive (folder aset event) dan `assetKey`
  merujuk ke file itu (bukan blob di IndexedDB browser Owner).
- Aksi GAS baru (staf): `saveTemplate` (upsert per `eventId+templateType`,
  validasi role OWNER/ADMIN) dan `getTemplate` (dibaca saat hidrasi).
- `gasMap.applyGasHydration`: isi `template.photopea` dari baris server
  bila ada; JANGAN timpa dengan seed lokal bila server punya data.
- `store.saveTemplate`: mirror ke GAS (tunggu hasil server sebelum toast
  sukses) + perbaiki toast/komentar "dipublikasikan ke ruang Admin" agar
  hanya tampil bila server mengonfirmasi.
- Sampai ini ada, UI Template Designer WAJIB menampilkan label jujur:
  "Master PSD hanya tersimpan di browser ini."

**Verifikasi:** pasang master v2 di browser A → buka browser B (profil
bersih) sebagai Admin → Generate aktif dan memakai master yang sama.

## 2. A3 / CA-7 — Hasil generate tidak boleh hilang setiap hidrasi

**Sudah tersedia dari pekerja ini (lib, tinggal dipakai):**

- `src/lib/assetStore.ts`: `saveGeneratedDesignMeta(meta)` /
  `loadGeneratedDesignMeta()` / `removeGeneratedDesignMeta(key)` —
  metadata hasil generate (bukan blob) di localStorage kunci
  `laksha-tuah-generated-designs-v1`, maks 500 entri; `listArtworkKeys()`
  dan `cleanupOrphanArtwork(knownKeys)` untuk blob yatim di IndexedDB.
  `generateType` sudah memanggil `saveGeneratedDesignMeta` untuk tiap
  PNG dan PSD yang berhasil.
- Label: `LOCAL_ONLY_GENERATED_LABEL` =
  "Hasil generate hanya tersimpan di browser ini (belum tersimpan bersama)."

**Yang dibutuhkan (pekerja store):**

- `store.saveGeneratedDesign`: selain `setState`, panggil
  `saveGeneratedDesignMeta` (sudah dilakukan lib — JANGAN dobel) dan
  hapus blob lama saat menimpa desain yang sama: sebelum `setState`,
  cari desain lama dengan kunci dedupe yang sama
  (`templateType + registrationId + variant`) dan panggil
  `deleteArtwork(desainLama.pngKey)` + `deleteArtwork(desainLama.psdKey)`
  + `removeGeneratedDesignMeta(kunciLama)`.
- `store.removeGeneratedDesign`: panggil `deleteArtwork(pngKey/psdKey)` +
  `removeGeneratedDesignMeta` untuk desain yang dihapus (saat ini blob
  jadi yatim).
- `applyGasHydration` (`gasMap.ts`): JANGAN mengosongkan
  `generatedDesigns: []`. Gantikan dengan: pulihkan daftar dari
  `loadGeneratedDesignMeta()` (filter `eventId` yang masih ada), dan
  biarkan blob di IndexedDB apa adanya. Bila metadata merujuk kunci blob
  yang sudah tidak ada (`resolveArtwork` → undefined), keluarkan entri
  itu dari daftar.
- Jangka panjang (pekerja GAS): simpan hasil generate ke Drive +
  catat URL di sheet `GeneratedDesigns`
  (`eventId | registrationId | templateType | variant | pngUrl | psdUrl | generatedBy | createdAt`).

**Verifikasi:** generate 1 frame → reload → daftar "Hasil Generate"
tetap ada; hapus 1 hasil → blob-nya hilang dari IndexedDB
(`listArtworkKeys()` tidak lagi memuat kuncinya).

## 3. A5 / MA-21 + A7 + A8 — Halaman Admin wajib memakai semantik baru

**Sudah diperbaiki di lib** (`src/lib/assetGenerator.ts`,
`src/lib/canvasEngine.ts`):

- `buildRowsDetailed(state, eventId, type)` → `{ rows, skipped }`.
  `skipped: { title, reason }[]`. `buildRows` tetap ada (kompatibel,
  hanya `rows`). Semantik baru: poster/sertifikat/stiker = SATU per
  pemenang/peserta (foto terpilih); frame peserta tetap per foto.
- `generateType(...)` → `{ files, failed, psdPending, warnings }`;
  `failed` berisi string `"Judul — alasan"` (kompatibel dengan
  `failed.join(', ')` yang dipakai halaman sekarang). Baris gagal TIDAK
  masuk `files`/ZIP. `warnings` berisi peringatan non-gagal
  (layer dikosongkan, font disubstitusi, latar tidak solid).
- `renderTemplateDetailed(opts)` → `{ dataUrl, usedGenericFallback, photoFailed }`;
  `renderGrid20Detailed(...)` → `{ dataUrl, failedIndexes }`.

**Yang dibutuhkan (pekerja halaman Admin — `AsetPemenang.tsx`, `AsetPeserta.tsx`, `AsetSemua.tsx`):**

- `AsetPemenang.tsx` `batch()`: HAPUS `Promise.all` all-or-nothing.
  Ganti dengan loop per pemenang + `try/catch` per pemenang memakai
  `buildRowsDetailed` + `generateType`; ringkasan per baris
  ("berhasil: X, gagal: nama — alasan"); JANGAN render poster kosong
  bila registrasi/foto tidak ditemukan (pakai `skipped`).
- `AsetPemenang.tsx` (jalur canvas `renderTemplate`/`renderGrid20`):
  pakai `renderTemplateDetailed` / `renderGrid20Detailed`; bila
  `photoFailed` / `failedIndexes.length > 0`, tampilkan peringatan
  eksplisit SEBELUM ZIP diunduh dan keluarkan file yang fotonya gagal
  dari ZIP.
- `AsetSemua.tsx`: tampilkan `warnings` dari `generateType` di ringkasan;
  JANGAN simpan seluruh PNG sebagai data URL di state React `zips`
  (pakai Blob/`URL.createObjectURL` + `revokeObjectURL` setelah unduh,
  atau simpan hanya kunci `pngKey` + unduh ulang dari `assetStore`).
- `AsetPeserta.tsx` `downloadAll`/`downloadOne` (jalur canvas): pakai
  `renderTemplateDetailed`; bila `usedGenericFallback`, tampilkan label
  `GENERIC_FALLBACK_LABEL` di UI unduhan (label yang sama sudah dicetak
  kecil di dalam gambar hasil fallback).

**Verifikasi:** 2 pemenang, 1 fotonya dihapus → batch tetap menghasilkan
ZIP berisi 1 poster + ringkasan menyebut pemenang yang gagal + alasannya.

## 4. A6 — Label fallback generik di UI unduhan

**Sudah di lib:** `isGenericFallbackTemplate(template)` dan
`GENERIC_FALLBACK_LABEL = 'Desain sederhana (master PSD tidak termuat)'`;
`renderTemplateDetailed` melaporkan `usedGenericFallback` dan mencetak
label itu di dalam gambar fallback (bukan sertifikat).

**Yang dibutuhkan (pekerja halaman):** di `AsetPeserta.tsx` /
`AsetPemenang.tsx`, sebelum tombol unduh frame aktif, tampilkan label
tersebut bila `isGenericFallbackTemplate(template)` true; bila master
belum terpasang, pertimbangkan menonaktifkan unduh frame PSD sampai
master terpasang (keputusan UX — jangan diam-diam).

## 5. A11 — Jejak audit aset masuk ke store

**Sudah tersedia:** `src/lib/assetAudit.ts` — `recordAssetEvent(entry)`,
`readAssetAuditLog()`, `clearAssetAuditLog()` (localStorage
`laksha-tuah-asset-audit-v1`, maks 500). `generateType` /
`downloadTypeZip` / `downloadAllZip` sudah mencatat
`GENERATE_PNG` / `GENERATE_PSD` / `GENERATE_GAGAL` / `PSD_GAGAL` /
`UNDUH_ZIP`. `GeneratedDesign` kini punya `generatedBy?` dan
`psdStatus?: 'pending' | 'ready' | 'failed'` (lihat `types.ts`).

**Yang dibutuhkan (pekerja store):**

- `generateType` dipanggil halaman tanpa `actor` → teruskan
  `opts: { actor: state.currentUser?.name ?? state.currentUser?.email }`
  agar `generatedBy` terisi nama pelaku, bukan 'staf'.
- Saat `gasRefresh`/login: salin entri baru `readAssetAuditLog()` ke
  `AppState.auditLog` (prefix aksi `ASET:`) bila ada aksi GAS-nya, atau
  minimal tampilkan di halaman Akun/Audit; lalu `clearAssetAuditLog()`
  hanya setelah berhasil disalin.
- Tampilkan `psdStatus` per desain di halaman Aset
  ("PSD: menunggu / siap / gagal") — saat ini pemanggil mengabaikan
  `psdPending`.

## 6. OM-2 — Kolom emas di Sheets + `buildFinance_` server

**Sudah diperbaiki di klien** (`src/lib/finance.ts`):
`costItemTotal(c)` diekspor — PER_GRAM = `quantity × gramsPerUnit × unitCost`
(mengabaikan `totalCost` basi), PER_UNIT = `totalCost ?? quantity × unitCost`.
`buildFinance` memakai rumus itu di semua total (`costItemsTotal`,
`costForecast`, `costActual`, `excludedCosts`, `couponCostExcluded`).
`buildSectionCsv` seksi `costs` memakai `costItemTotal` + kolom
Basis/Gram per Unit (OM-4, lihat §7).

**Yang dibutuhkan (pekerja GAS — `~/workspace/laksha-gas/Code.gs`):**

- Sheet `CostItems`: tambah kolom `unitBasis`, `gramsPerUnit`,
  `totalCost` (dan pastikan `setupSheets_()` membuatnya untuk sheet baru;
  sheet lama perlu migrasi kolom sekali — JANGAN hapus data).
- `costItemToGasRow` (`gasMap.ts`, pekerja gasMap): kirim ketiga kolom itu.
- `mapGasCostItemToLocal`: baca ketiganya (jangan default `PER_UNIT`
  bila baris membawa `PER_GRAM`).
- `buildFinance_` (server): untuk baris PER_GRAM hitung
  `quantity × gramsPerUnit × unitCost`; JANGAN `quantity × unitCost`.
- Pemetaan kategori saat mirror: EMAS harus pulang sebagai EMAS (saat ini
  EMAS → `'Lainnya'` → `LAINNYA`); MEDALI pulang sebagai MEDALI
  (saat ini MEDALI → `'Piala'` → `PIALA`). Tambah nilai kategori itu di
  sheet/kode server, atau petakan balik secara eksplisit.

**Verifikasi:** buat baris emas 2 × 0,5 g × Rp 1.900.000 → simpan →
refresh → total tetap Rp 1.900.000 (bukan Rp 3.800.000), kategori tetap EMAS.

## 7. OM-4 — Sisa ekspor CSV (bagian laba DITUNDA)

**Sudah diperbaiki:** seksi `costs` di `buildSectionCsv`
(`src/lib/exportData.ts`) — Total dari `costItemTotal`, kolom
`Basis` + `Gram per Unit`, selaras dengan ekspor "Keuangan & Buku Biaya"
di `Ekspor.tsx`.

**DITUNDA (jangan dikerjakan sebelum keputusan model hadiah):** seksi
`finance` di `buildSectionCsv` masih memakai definisi laba lt2
(`f.profit`/`f.prizeCash`) — menyamakan ekspor dengan panel P&L
(`profitForecast`/`profitActual` + `costForecast`/`costActual`) adalah
bagian dari OC-6, ditunda bersama OC-5/OC-6/OM-23.

## 8. Keputusan model hadiah — KONFLIK CAKUPAN, perlu arahan koordinator

Selama pekerjaan ini berjalan, `MEMORY.md` berubah (di luar tugas ini):

- 2026-12-04 02:42 WIB: **dua pemenang per predikat (Baby + Kids),
  total hadiah tunai Rp 850.000** — OC-5/OC-6/OM-23 "tidak lagi tertunda".
- 2026-12-04 02:43 WIB: **Voucher dan Golden Ticket juga hadiah bernilai
  uang** — nilai diskon kupon (GT = harga paket penuh, Voucher = jumlah
  diskon) dihitung sebagai biaya hadiah bernilai uang di keuangan/P&L.

Tugas pekerja ini secara eksplisit menyatakan OC-5/OC-6/OM-23 DITUNDA
dan melarang menyentuh definisi laba — karena itu pekerja ini TIDAK
mengubah `prizeCash` / `profit` / `profitForecast` / logika kupon di
`finance.ts` sama sekali. Bila kedua keputusan di atas sudah final,
pekerja keuangan (atau pekerja ini pada giliran berikut, dengan tugas
yang diperbarui) harus:

- `buildFinance`: hitung `prizeCash` per SLOT pemenang (bukan sekali per
  `prizeId`); satukan definisi laba (`profit` vs `profitForecast`);
- hitung nilai kupon GT/Voucher sebagai biaya hadiah di P&L (perhatikan:
  saat ini biaya Voucher/Golden Ticket SENGAJA dikecualikan karena
  nilainya sudah tercermin sebagai diskon di pemasukan — menghitungnya
  sebagai biaya JUGA akan double-count kecuali pemasukan dihitung kotor;
  tentukan dulu definisi yang benar);
- perbarui test P&L yang saat ini mengunci perilaku lama
  (`test/full.tsx`: "Dua pemenang 'Best of the Best' dengan satu baris
  Prize → hadiah dihitung sekali", `prizeCash` 300000).

## 9. A1 — Catatan proxy GAS (bila CORS Telegram ternyata tidak cukup)

`psdEngine.loadImage` kini memakai `crossOrigin='anonymous'` (A1).
Audit memverifikasi `api.telegram.org` mengirim `Access-Control-Allow-Origin: *`
pada respons error; respons sukses file belum terverifikasi. Bila di
browser nyata foto Telegram tetap gagal (tainted), JANGAN ubah lib —
yang dibutuhkan adalah proxy: aksi GAS `getPhoto` (staf) yang mengunduh
`https://api.telegram.org/file/bot<token>/...` server-side lalu
mengembalikan bytes/base64 same-origin, dan `gasMap`/`psdEngine`
memakai URL proxy itu. Token bot tetap di server, jangan pernah ke klien.
