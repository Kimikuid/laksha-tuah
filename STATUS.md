# STATUS — Laksha Tuah Studio (proyek ZIP user, bukan artifact Muse)

- **Sumber ZIP:** `~/workspace/user/files/lt2_0_325p.zip` (40 MB, diekstrak 2026-12-01)
- **Lokasi proyek:** `~/workspace/lt2/lt2/app/` (struktur `lt2/app/` dipertahankan; `lt2/prd.md` = salinan PRD v1.0)
- **Stack:** React 18 + Vite 5 + TS strict + Tailwind 3, tanpa backend/auth/DB (state di `localStorage` `laksha-tuah-studio-v1`)
- **Identitas visual (ikuti AGENTS.md):** premium minimal, kanvas krim, permukaan putih, aksen oranye brand `#ee7d0c`, font Inter. **Bukan** pink-marun/emas SOP — itu identitas artifact Muse, bukan proyek ini.
- **Catatan port (2026-12-01):** saat lt2 di-port ke artifact live, warnanya diterapkan ulang ke pink-marun `#7c1d3e` / emas `#bd8a24`. Jadi port berikutnya dari lt2 ini akan mengembalikan oranye kecuali langkah pewarnaan ulang itu diulang — putuskan dulu apakah lt2 ikut pindah ke pink-marun/emas atau tetap oranye.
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
1. ~~`npm test` / `npm run test:smoke` gagal di Linux karena prefix `node` pada binary esbuild 0.28.2~~ — **SELESAI 2026-12-01**: skrip kini memanggil `esbuild` langsung (via `node_modules/.bin` yang disediakan npm); `npm test` dan `npm run test:smoke` lolos di Linux.
2. ~~Gap SOP §3 butir 1–6 (Publikasi, kontak resmi, teks SOP verbatim, caption baku, status 5 tahap, engagement)~~ — **SELESAI 2026-12-01** (lihat §6).
3. Warning chunk > 500 kB (non-blocking).
4. ~~Bukan repo git (tidak ada `.git`)~~ — **SELESAI 2026-12-01**: git di-init di `~/workspace/lt2/`, commit awal `96bd42b`, tanpa remote (tidak di-push).
5. RBAC belum di-enforce (role hanya switcher demo) — sudah dicatat di AGENTS.md sebagai kondisi saat ini, bukan regresi.

## 6. Pengembangan 2026-12-01 — Publikasi SOP, status 5 tahap, engagement, git

### Langkah 1 — Tab Publikasi SOP (Admin)
- **Baru: `src/features/admin/Publikasi.tsx`, rute `/admin/publikasi`** (didaftarkan di `src/App.tsx`, nav Admin di `src/components/Layout.tsx` + tautan di Admin Dashboard).
- **Baru: `src/lib/publication.ts`** — data + logika publikasi:
  - `getSopPosters(event)`: 7 poster SOP — (1) Teaser Opening New Event, (2) Banner Utama Pendaftaran & Hadiah, (3) Slide Syarat Lomba, (4) Slide Kriteria Penilaian, (5) Poster Promo Anti Zonk, (6) Poster Giveaway Piala, (7) Banner Resmi Close. Pratinjau visual per poster (kanvas krim / putih / oranye brand, sesuai identitas proyek — bukan pink-marun) + **unduh PNG 1080×1350** via `renderPosterPng()` (canvas 2D, bukan placeholder).
  - `getCaptionCatalog(event)`: katalog caption **10 jenis postingan** SOP Bagian III, siap salin.
  - `buildParticipantCaption(reg, event)`: **format caption baku SOP** (Nomor Peserta, Nama, Kategori BABY/KIDS, Usia, Domisili, Akun IG, ajakan LIKE & KOMENTAR untuk Best Popular, larangan spam/beli like, hashtag `#LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi`). Dipakai otomatis di `AsetPeserta.tsx` (menggantikan format caption lama) dan ditampilkan sebagai contoh terisi data di halaman Publikasi.
  - Kontak resmi `WA 085113742889` / `IG @lakshaphotocontest` (konstanta `OFFICIAL_WA`/`OFFICIAL_IG` di `src/lib/utils.ts`) tampil di header Publikasi, semua poster, dan footer halaman Status publik + Beranda.
- **Teks SOP verbatim** di `src/lib/utils.ts`: `REQUIREMENTS` (7 syarat) dan `CRITERIA` (12 kriteria) kini kata-per-kata dari SOP Bagian I butir 3–4 (sebelumnya parafrase/kata kunci). Beranda menampilkan kriteria sebagai daftar bernomor (sebelumnya chips kata kunci).
- **Hadiah utama** sudah sesuai SOP (`MAIN_AWARDS`: Best of the Best Rp 200rb + Piala + Piagam, Juara Umum Rp 100rb, Juara Harapan Rp 75rb, Juara Favorite Rp 50rb, Best Popular Piala + E-Piagam) — tidak diubah.

### Langkah 2 — Skrip test Linux + status 5 tahap + like/komentar
- **`package.json`**: skrip `test`/`test:smoke` kini memanggil `esbuild` langsung (npm menyediakan `node_modules/.bin` di PATH), bukan `node node_modules/esbuild/bin/esbuild` (binary ELF). Cara Termux di AGENTS.md tidak diubah (di sana tetap memakai binary esbuild yang disalin ke `/data/.../tools/`).
- **Status peserta 5 tahap SOP** (`src/types.ts`): `RegistrationStatus` kini `PENDING_VERIFY | REGISTERED | PUBLISHED | JUDGED | FULFILLED | REJECTED` (dulu `PENDING_VERIFY | APPROVED | REJECTED`). Helper di `src/lib/utils.ts`: `REGISTRATION_STAGES`, `SOP_STATUS_LABELS`, `isApprovedStatus()` (REGISTERED ke atas = dulu APPROVED), `stageIndex()`, `migrateRegistrationStatus()`.
  - **Migrasi aman** di `loadState` (`src/store/store.tsx`, `schemaVersion` 2 → 3): `APPROVED` lama → `REGISTERED`; `isPostedToIg=true` → `PUBLISHED`; ada pemenang → `JUDGED`; pemenang dengan fulfillment `COMPLETED` → `FULFILLED`. Data localStorage lama tetap terbaca.
  - **Aksi store baru**: `setRegistrationStatus()` (hanya transisi sah: PENDING→REGISTERED, REGISTERED→PUBLISHED, PUBLISHED→JUDGED, JUDGED→FULFILLED), `updateEngagement()`. `approveRegistration()` kini memberi `REGISTERED` (+ nomor peserta) dan tidak memundurkan peserta yang sudah lebih jauh; `markPosted()` memajukan REGISTERED→PUBLISHED; `publishWinners()` memajukan pemenang ke JUDGED; `updateWinner()` dengan fulfillment `COMPLETED` memajukan ke FULFILLED.
  - **Tampilan**: stepper 5 tahap di halaman Status publik (`src/features/public/Status.tsx`: Menunggu Verifikasi → Terdaftar → Sudah Diposting → Dinilai → Selesai / Hadiah Terkirim) + label tahap; Verifikasi Admin kini 6 tab (Menunggu/Terdaftar/Diposting/Dinilai/Selesai/Ditolak) + tombol maju tahap; Admin Dashboard menampilkan hitungan per tahap.
  - **Alur lama tetap jalan**: approve → nomor peserta (max+1), tolak + kupon kembali ACTIVE, kupon, penjurian manual Owner, keuangan (pakai `isApprovedStatus`) — semua test lama yang relevan tetap lolos (disesuaikan ke status baru).
- **Like & komentar / Best Popular**: field `likes`, `comments`, `engagementUpdatedAt` di `Registration`; helper `totalEngagement()` + `sortByPopularity()`; input di Admin (modal detail Verifikasi + kartu peserta di Aset Peserta, nilai negatif dibatasi 0); tampil di Status publik dan Penjurian — Penjurian punya sortir **Terpopuler** (default), peringkat Best Popular top-3, dan badge like/komentar per foto. Penetapan pemenang utama tetap manual Owner (tidak diubah).
- **Seed** (`src/data/seed.ts`): memakai status baru + engagement awal (Alya FULFILLED 342/58, Bima JUDGED 187/31, Cinta REGISTERED 128/24, Daffa REGISTERED 96/18, Gita PUBLISHED 210/41, Elsa & Fajar PENDING_VERIFY).
- **Test**: full **102/102** (dari 88; +14 test baru di bagian 7: migrasi status, transisi, engagement, poster/caption SOP, render Publikasi/Penjurian/Status), smoke **27/27** (dari 25; + halaman Publikasi + cek tahap SOP). Catatan: test stateful bagian 7 me-mount ulang `StoreProvider` karena bagian 3 meng-unmount renderer-nya.

### Langkah 3 — Git
- Repo di-init di `~/workspace/lt2/` (bukan di dalam `lt2/app`, supaya `STATUS.md` + `lt2/prd.md` ikut ter-versioning). `.gitignore`: `node_modules/`, `dist/`, `**/test/*.cjs`, `*.tsbuildinfo`, `.DS_Store`, `.env*` (terverifikasi dengan `git check-ignore`).
- **Commit awal `96bd42b`** (62 file), pesan menjelaskan ketiga langkah. **Tidak ada remote, tidak di-push.** Identitas commit lokal: `Muse Spark <muse@localhost>` (config lokal repo saja).

### Verifikasi akhir 2026-12-01 (VM Linux ini, Node v24)
| Perintah | Hasil |
|---|---|
| `npm run typecheck` (`tsc -b`) | ✅ Bersih |
| `npm test` | ✅ **102/102 passed, 0 failed** |
| `npm run test:smoke` | ✅ **27 tests passed** |
| `vite build` | ✅ Lolos, 8,39 dtk, `dist/assets/index-C3Tmja3T.js` (880,8 kB — warning chunk > 500 kB tetap ada, non-blocking) |

### Perbaikan 2026-12-01 — nama paket Anti Zonk terpotong di wizard daftar
- **Masalah:** di langkah Pilih Paket wizard (`src/features/public/Daftar.tsx:257`), nama paket memakai `truncate` satu baris; nama panjang "Anti Zonk 10 Foto + Piala 1 Kaki" / "… 2 Kaki" terpotong jadi ellipsis di kartu mobile, apalagi badge "Dapat piala" ikut memakan lebar.
- **Perbaikan:** `truncate` → `line-clamp-2 leading-snug`, nama kini membungkus sampai 2 baris. Satu file diubah, tanpa ubah teks/nama paket.
- **Verifikasi 2026-12-01 (VM Linux):** `npm run typecheck` bersih, `npm test` 102/102, `npm run test:smoke` 27/27, `vite build` lolos 6,77 dtk (warning chunk > 500 kB tetap ada, tidak berubah).
- **Catatan:** perbaikan ini di proyek lokal lt2. Artefak live 'Laksha Tuah Photo Contest Studio' adalah port lt2 — perlu di-port ulang (atau perbaikan satu baris yang sama diterapkan di sana) agar kartu di artefak ikut membaik.

### Sisa masalah
- Warning chunk JS > 500 kB (non-blocking, sudah ada sebelumnya).
- RBAC belum di-enforce (kondisi lama, bukan regresi).
- Poster PNG diunduh dari render canvas 2D (bukan dari template PSD/Photopea) — disengaja: poster SOP adalah materi teks, bukan frame peserta; pratinjau + PNG-nya nyata, bukan placeholder.
- Commit memakai identitas lokal `Muse Spark <muse@localhost>`; ganti dengan identitas user bila diinginkan (`git config user.name/email` di `~/workspace/lt2/`).

## 5. Langkah pengembangan berikutnya (untuk ditanyakan ke user)
1. ~~Tambah tab Publikasi SOP …~~ — **selesai 2026-12-01 (lihat §6)**.
2. ~~Perbaiki skrip test Linux + modelkan status 5 tahap SOP & pencatatan like/komentar~~ — **selesai 2026-12-01 (lihat §6)**.
3. ~~Init git + `.gitignore`~~ — **selesai 2026-12-01 (lihat §6)**.
4. Berikutnya (belum dikerjakan): RBAC di-enforce (route guard per peran), code-splitting untuk warning chunk > 500 kB, ekspor aset 300 DPI.
