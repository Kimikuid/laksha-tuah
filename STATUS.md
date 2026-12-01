# STATUS — Laksha Tuah Studio (proyek ZIP user, bukan artifact Muse)

- **Sumber ZIP:** `~/workspace/user/files/lt2_0_325p.zip` (40 MB, diekstrak 2026-12-01)
- **Lokasi proyek:** `~/workspace/lt2/lt2/app/` (struktur `lt2/app/` dipertahankan; `lt2/prd.md` = salinan PRD v1.0)
- **Stack:** React 18 + Vite 5 + TS strict + Tailwind 3, tanpa backend/auth/DB (state di `localStorage` `laksha-tuah-studio-v1`)
- **Identitas visual (ikuti AGENTS.md):** premium minimal, kanvas krim, permukaan putih, aksen oranye brand `#ee7d0c`, font Inter. **Bukan** pink-marun/emas SOP — itu identitas artifact Muse, bukan proyek ini.
- **Tanggal verifikasi:** 2026-12-01, di VM Linux ini (bukan Termux). Perintah Termux di AGENTS.md tidak dipakai.

## 1. Restore file `.trashed-*`

ZIP berisi 601 file bernama `.trashed-<angka>-<namaasli>` — bukan hanya 14 file proyek, tapi juga ~587 file di dalam `node_modules/` (`.ts`/`.d.ts` library ikut ke-rename saat ZIP dibuat di HP).

**Di-restore ke nama aslinya (13 file proyek):**
- `vite.config.ts`
- `src/types.ts`
- `src/data/seed.ts`
- `src/lib/utils.ts`, `src/lib/canvasEngine.ts`, `src/lib/assetStore.ts`, `src/lib/assetGenerator.ts`, `src/lib/certificate.ts`, `src/lib/finance.ts`, `src/lib/photopeaExport.ts`, `src/lib/psdEngine.ts`
- `src/vite-env.d.ts`, `src/photopea.d.ts`

**Di-restore juga:** ~587 file di `node_modules/` (kembali ke nama normal, mis. `@babel/core`, `ag-psd`, `typescript/lib`, `vite/...`).

**Dihapus (1 file, setelah dicek):**
- `src/store/.trashed-1798590078-utils.ts` — duplikat lama `lib/utils.ts` (136 baris vs 146 baris; isinya subset, selisih hanya `bytesToDataUrl` dkk. yang ada di `lib/utils.ts`). Tidak ada file yang meng-import `store/utils`. AGENTS.md juga menegaskan `src/store/utils.ts` adalah duplikat tak terpakai yang jangan diedit. Isinya sudah tercakup di `src/lib/utils.ts`, jadi aman dihapus.

Setelah restore: tidak ada lagi file `.trashed-*` di luar `node_modules` (dicek dengan `find`).

## 2. Verifikasi (semua lolos)

| Perintah | Hasil |
|---|---|
| `node node_modules/typescript/bin/tsc -b --pretty false` | ✅ Lolos, tanpa error |
| Smoke test (esbuild bundle + node, cara AGENTS.md) | ✅ **25/25 passed** |
| Full test (esbuild bundle + node) | ✅ **88/88 passed, 0 failed** (baseline AGENTS.md: 88 + 25) |
| `node node_modules/vite/bin/vite.js build` | ✅ Lolos, 8,29 dtk, `dist/` baru: `index-DAJ9vvNq.js` (852 kB), `index-DmuG59C6.css` (43,8 kB) |
| `vite preview` + `curl` | ✅ `index: 200`, `assets JS: 200` |

**Catatan `node_modules`:** hasil ekstrak ZIP tidak cukup untuk build di Linux — `node_modules/.bin/` kosong dan hanya ada binary Android (`@esbuild/android-arm64`, `@rollup/rollup-android-arm64`). Dijalankan `npm install --no-audit --no-fund` (sukses, 8 dtk): menambah `@esbuild/linux-x64` + `@rollup/rollup-linux-x64-gnu` dan memulihkan `.bin/`. `package-lock.json` ikut ter-update.

**Catatan esbuild:** `npm test` / `npm run test:smoke` **apa adanya gagal di Linux** — skripnya memanggil `node node_modules/esbuild/bin/esbuild ...`, padahal di esbuild 0.28.2 file `bin/esbuild` adalah binary ELF (postinstall menyalin binary platform ke sana), bukan skrip JS, jadi Node melempar `SyntaxError: Invalid or unexpected token`. Test dijalankan dengan binary dieksekusi langsung (tanpa prefix `node`), sesuai cara AGENTS.md di Termux (`$TOOLS/esbuild ...`) — dan lolos. Ini masalah skrip, bukan masalah kode aplikasi. Lihat "Masalah tersisa".

**Peringatan non-fatal:** Vite memberi warning chunk JS > 500 kB setelah minifikasi (852 kB, disarankan code-splitting). Build tetap sukses. Warning `useLayoutEffect does nothing on the server` saat test adalah expected menurut AGENTS.md.

**Artefak yang ikut berubah saat verifikasi:** `dist/` di-build ulang (hash baru), `test/*.cjs` di-generate ulang oleh test (artefak generate, sesuai AGENTS.md). Tidak ada perubahan kode sumber selain restore + `npm install`.

## 3. Audit singkat vs PRD + SOP

### Sudah ada di proyek ini
- Wizard daftar 4 langkah (Paket → Data Anak → Foto → Pembayaran), 5 paket (Reguler 1/3/6 + Anti Zonk 1/2 kaki), klasifikasi Baby ≤30 bln / Kids 31–156 bln, cooldown 3 event khusus Best of the Best.
- Klaim kupon Golden Ticket (hanya paket REG_3) & Voucher 10rb; status kupon ACTIVE → LOCKED → REDEEMED, reject mengembalikan ACTIVE; maks 20 GT / 20 VO.
- 1 pendaftar = 1 nomor peserta (diterbitkan saat approve), input manual WA/DM, antrean verifikasi.
- Frame peserta (canvas), grid 20 (4×5), E-Sertifikat, stiker piala 1/2/4 kaki + metadata 300 DPI, poster pemenang, ZIP per jenis.
- Jalur PSD/Photopea utuh: `psdEngine.ts` (ag-psd `readPsd`/`writePsd`), `photopeaExport.ts`, `assetGenerator.ts` (`buildRows`/`generateType`), halaman `AsetSemua` (Generate Semua / ZIP per jenis / Unduh Semua), Template Designer 8 jenis template + mapping layer PSD (`foto`, `nama_anak`, `nomor_peserta`, `kategori`, `predikat_juara`, `tema_event`).
- Penjurian: juara utama per kategori, Lucky Winners (label giveaway, piala 1 kaki), 20 slot GT + 20 slot voucher, publish winners.
- Keuangan (omzet, laba, hadiah, redemption kupon, breakdown paket/metode bayar, ekspor CSV) via `lib/finance.ts`; Histori lintas event; Akun + audit log + ekspor cadangan JSON; PWA (`manifest`, `sw.js` v25 network-first untuk navigasi).
- Seed: Event Ke-3 OPEN, tema Bebas, Giveaway 3 Piala Marmer, Anti Zonk aktif.

### Belum ada / belum sesuai SOP (dicek di kode, bukan asumsi)
1. **Tab Publikasi 7 poster SOP + katalog caption 10 jenis — TIDAK ADA.** Tidak ada rute/komponen Publikasi; satu-satunya "publikasi" adalah toast di `Template.tsx`. (Fitur ini ada di artifact Muse, belum ada di proyek ini.)
2. **Kontak resmi tidak tampil.** `085113742889` dan `@lakshaphotocontest` tidak ditemukan di `src/` sama sekali.
3. **Teks SOP tidak verbatim.** `REQUIREMENTS` (7 poin) adalah parafrase, bukan 7 syarat SOP; `CRITERIA` (12 poin) hanya kata kunci singkat (`Kreativitas`, `Komposisi`, …), bukan 12 panduan teknis SOP (pose bebas, kepala tidak terpotong, larangan AI/kolase, dst.).
4. **Caption bukan format baku SOP.** `buildCaption` di `AsetPeserta.tsx` memakai format sendiri; format baku SOP (dengan hashtag `#LakshaTuahPhotoContest` dkk.) belum dipakai.
5. **State machine SOP 5 tahap belum dimodelkan.** `RegistrationStatus` hanya `PENDING_VERIFY | APPROVED | REJECTED`; "Sudah Diposting" hanya flag boolean `isPostedToIg`, tidak ada status `PUBLISHED / JUDGED / FULFILLED` di registrasi (yang ada hanya `FulfillmentStatus` untuk pemenang).
6. **Tidak ada pencatatan like/komentar** untuk Best Popular (tidak ada field engagement di registrasi).
7. **RBAC belum di-enforce** (role hanya switcher demo, tanpa route guard) — sudah dicatat di AGENTS.md sebagai kondisi saat ini, bukan regresi.

## 4. Masalah yang masih tersisa
1. `npm test` / `npm run test:smoke` gagal di Linux karena prefix `node` pada binary esbuild 0.28.2 (lihat §2). Perlu perbaikan skrip, bukan kode.
2. Gap SOP §3 butir 1–6 (Publikasi, kontak resmi, teks SOP verbatim, caption baku, status 5 tahap, engagement).
3. Warning chunk > 500 kB (non-blocking).
4. Bukan repo git (tidak ada `.git`), jadi belum ada versioning/riwayat perubahan.

## 5. Langkah pengembangan berikutnya (untuk ditanyakan ke user)
1. **Tambah tab Publikasi SOP** (7 poster + katalog caption 10 jenis, format caption baku, kontak WA/IG resmi, teks 7 syarat + 12 kriteria verbatim SOP) — atau cukup rapikan teks SOP dulu tanpa tab baru?
2. **Perbaiki skrip test Linux + modelkan status 5 tahap SOP & pencatatan like/komentar** (Best Popular) — perlu persetujuan karena menyentuh `types.ts`/`store.tsx`.
3. **Init git + `.gitignore`** (`node_modules/`, `dist/`, `test/*.cjs`) sebelum pengembangan lanjut, supaya restore seperti ini tidak terulang tanpa jejak?
