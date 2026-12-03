# PORTING NOTES — Live artifact → lt2 (2026-12-03)

Porting balik semua fitur artifact live **"Laksha Tuah Photo Contest Studio"**
ke proyek lokal lt2 (`lt2/app/`, React 18 + Vite 5 + TS + Tailwind 3).
Dilakukan oleh 5 agen (fondasi, publik, Owner, Admin + mesin template, UI)
lalu diintegrasikan + diverifikasi oleh koordinator.

> **Cara baca:** fitur di-port dari deskripsi perilaku artifact live, BUKAN
> dengan menyalin source artifact (source live tidak diakses). Bila ada detail
> yang tidak diketahui dari deskripsi, diimplementasikan versi yang paling
> masuk akal dan dicatat di §4.

## 1. Yang di-port (per area)

### Identitas & fondasi UI
- Identitas v18: kanvas krim `#FAF6EF`, marun `#7C1D3E` / dalam `#5E142E`,
  emas `#BD8A24` / pucat `#EAD9A8`, Inter saja **self-hosted** via
  `@fontsource/inter` (latin 400–800, terbukti 0 referensi Google Fonts di
  `dist/`), label sentence-case, frame foto rounded-rectangle (rim marun 2px
  + pita emas, gaya PSD v5.2). **Tanpa arch di mana pun** (grep: 0).
- Nav bawah ramping (3 utama + sheet "Lainnya"), navbar in-flow (`shrink-0`,
  bukan overlay), Modal di-portal ke `<body>`, sheet "Lainnya" compact
  (`max-h-[100dvh]`, tanpa scroll internal di 390×844), "Pindah Ruang" di
  bawah dalam blok sesi (nama, email, switcher, Keluar), tepat sekali.
- Drop-down kustom: komponen `Select` bersama ditulis ulang dari `<select>`
  bawaan menjadi listbox — pemicu putih membulat + chevron marun, panel opsi
  HTML bertema (terpilih = marun muda + centang, sorotan keyboard marun),
  tutup lewat klik-di-luar/Escape, mengikuti pemicu saat scroll, membalik ke
  atas bila ruang bawah kurang, navigasi panah/Home/End/Enter/Spasi +
  type-ahead. **Tidak ada lagi `<select>` bawaan di aplikasi.**
- Lightbox baru (`src/components/Lightbox.tsx`): fullscreen + swipe +
  keyboard + counter `1 / N`, dipakai Galeri, Cek Status, detail verifikasi
  (termasuk bukti transfer), foto wizard (bisa diurutkan).

### Alur publik
- Beranda-first: hero carousel 3 gambar 3:2 (swipe + panah + dots + counter,
  autoplay 4 detik, jeda saat sentuh/hover/tab tersembunyi, mati bila
  `prefers-reduced-motion`), hitung mundur live, statistik animasi, tab
  lengket Info/Paket/Hadiah/Syarat + scroll satu halaman, FAQ accordion,
  salin nomor peserta sekali ketuk, popup Detail paket (nama lengkap, tanpa
  terpotong), pemilih paket berkelompok (Reguler / Promo Anti Zonk).
- CTA Beranda mengikuti status event (`ctaForStatus`: OPEN→"Daftar",
  ANNOUNCED→"Lihat Pemenang", CLOSED_JUDGING→"Lihat Galeri Peserta") +
  label status yang ramah dibaca; aturan sama di kartu "Daftar Sekarang"
  Cek Status dan CTA Testimoni. Server-guard lokal: menolak re-OPEN event
  yang pemenangnya sudah ditetapkan (dengan pesan penjelasan).
- Kembar-sebagai-satu: opsi di wizard + intake manual Admin; satu pendaftaran,
  satu paket, satu nomor, satu kuota foto, satu harga, tanggal lahir sekali;
  dijelaskan di Beranda, Detail Paket, FAQ.
- Cek Status: lookup **cocok-persis WA saja** (tanpa substring/nama),
  stepper 5 tahap SOP + panel penolakan sendiri untuk REJECTED, notifikasi
  perubahan status, tombol e-sertifikat hanya setelah ANNOUNCED/ARCHIVED.
- Testimoni: **tanpa testimoni hardcode** (empty state jujur bila kosong);
  penjaga kualitas menolak kiriman/persetujuan teks asal-asalan dengan pesan
  Indonesia yang jelas; testimoni sampah yang telanjur APPROVED disaring dari
  tampilan publik tapi tetap di antrean moderasi Owner (tidak dihapus diam-diam).

### Wizard Daftar — validasi setara server
- Sebelum `addRegistration`: tolak duplikat nama+IG per event, kuota foto
  **tepat** per paket, format WA Indonesia, usia 0–13 dari tanggal buka event
  (semua dengan pesan inline Indonesia).
- Kupon event (Golden Ticket / Voucher) berlaku untuk paket APA PUN via
  `appliesToPackageIds` (bukan hardcode REG_3); teks kupon diturunkan dari
  ketentuan kupon (tanpa hardcode "Voucher Rp 10.000" / "REG_3").
- Metode bayar dari katalog Owner (gambar QRIS, bank, e-wallet); tanpa metode
  tercatat sebagai "Lainnya". E-sertifikat dijanjikan hanya setelah pengumuman.
- Kupon event diklaim saat submit (`LOCKED`); bila `addRegistration` gagal,
  klaim dilepas lagi. **Tautan baru (integrasi):** pendaftaran menyimpan
  `eventCouponId`; approve menebusnya (`REDEEMED`, `usedCount` +1), reject
  melepaskannya kembali.

### Owner (semua menu)
- Manajemen Event: form berkelompok lengkap (judul, tema, status, tanggal,
  deskripsi, kontak WA/IG per event default 085113742889 / @lakshaphotocontest,
  batas usia Baby/Kids dalam bulan + pratinjau label, syarat 7 & kriteria 12
  per baris, toggle Anti Zonk/Giveaway, QRIS, instruksi bayar, harga paket).
  **Adaptasi:** field WA/IG/batas-usia tidak ada di tipe `ContestEvent`
  fondasi — kontak per event disimpan via `HomeConfig.contactTitle/Text`
  (dirender Beranda sebagai kartu kontak); batas usia SOP-fixed (Baby 0–30
  bln, Kids 31–156 bln) tampil read-only + pratinjau `classifyAge`.
- Daftar Hadiah: CRUD + jenis fleksibel (Piala/Medali/Emas/Uang Tunai/
  Piagam/Sertifikat/Lainnya); medali = material/finish + modal per buah;
  emas = berat gram, biaya tertaut = qty × gram × harga/gram (dapat diubah,
  total dihitung ulang); total tunai dihitung dari daftar (Rp 425.000 untuk
  6 hadiah SOP, tidak pernah hardcode); hapus diblokir bila pemenang memakai
  hadiah (pesan menyebut pemenang + predikat); pemenang menyimpan snapshot
  tunai/piala saat ditetapkan; tambah hadiah menawarkan pembuatan baris biaya
  tertaut sekali langkah (Rp 0/Rencana); hapus hadiah berbiaya tertaut wajib
  pilih lepas-tautan atau hapus-bersama.
- Paket Pendaftaran: CRUD + pemilih 12 ikon + "Otomatis", flag "Paling
  dipilih", proteksi hapus paket terpakai (nonaktifkan saja) + proteksi paket
  aktif terakhir.
- Metode Pembayaran: QRIS/bank/e-wallet per event, upload gambar QRIS via
  `assetStore`, proteksi hapus terpakai + aktif terakhir. Daftar Event Ke-1
  sengaja kosong (tanpa data palsu).
- Keuangan + Buku Biaya Modal: **satu fungsi P&L bersama `buildFinance`**
  (pendapatan bersih setelah diskon; biaya = baris buku biaya berstatus
  dibeli/dibayar **kecuali** Voucher/Golden Ticket; uang hadiah dihitung
  sebagai biaya hanya bila pemenang sudah ditetapkan, tanpa hitung ganda;
  margin %, break-even pendaftaran, mode Prakiraan/Aktual, verdict
  Untung/Impas/Rugi). Baris biaya dapat tertaut ke satu hadiah; kartu hadiah
  menampilkan biaya tertaut + total modal. Seed: 11 baris struktur hadiah
  Rp 0/Rencana (6 tertaut).
- Kupon & Voucher: Golden Ticket / Voucher (Rp tetap atau %, cakupan paket,
  limit, kedaluwarsa, status); lepas kupon manual + tebus; rilis klaim basi
  48 jam; kupon undian lama tetap jalan.
- Pengumuman & notifikasi: pengumuman (info/penutupan/pemenang/urgent,
  jendela tanggal) tampil sebagai banner + seksi Beranda; notifikasi tercatat
  di setiap perubahan status peserta, terlihat di Cek Status; Admin "Kirim WA"
  sekali ketuk dengan pesan status terisi (hanya buka chat).
- Konten Beranda: kelola carousel (tambah/urut/sembunyi/hapus), FAQ, moderasi
  testimoni + kartu "Tampilan Beranda" per event (hero, 8 saklar seksi, Cara
  Ikut maks 6 langkah, catatan kategori, teks kartu kontak, pulihkan default).
- Ekspor & Cadangan: CSV per seksi + backup JSON penuh, waktu ekspor terakhir
  (`lastExportAt`), alur reset yang wajib backup terkonfirmasi + ketik RESET
  + sesi Owner.
- Duplikat Event: satu tombol membuat salinan DRAFT (paket, hadiah + jenis,
  metode bayar, template, teks SOP, struktur buku biaya dengan harga direset
  Rp 0/Rencana — dinyatakan di UI); TIDAK menyalin pendaftaran/pemenang/
  kupon/desain.
- Akun staf + login + RBAC: menu Admin/Owner di balik login, setup Owner
  pertama tanpa password default, CRUD staf + aktif/nonaktif, ganti password
  sendiri, sesi aktif, kode pemulihan XXXX-XXXX-XXXX-XXXX (sekali pakai,
  disimpan hanya sebagai hash garam, 5 salah → kunci 30 menit, tercatat di
  audit), akun Owner cadangan ("Utama"/"Cadangan", Owner terakhir tidak bisa
  dihapus). Pemindah ruang Publik/Admin/Owner sekali ketuk (sidebar, drawer,
  "Lainnya"); Owner sekaligus Admin tanpa login ulang.
- Laporan Uji (Mode Uji): buat event TEST (duplikat + judul mengandung TEST),
  `seedTestData` (10 pendaftar "Uji*" semua status termasuk kembar-satu-entri,
  hadiah Medali + Emas 1g, metode dummy, kupon GT + Voucher, pengumuman, FAQ,
  testimoni, baris biaya terisi, Admin dummy dengan password acak yang
  ditampilkan sekali), `deleteRegistration` (diblokir bila pemenang, melepas
  kupon terkunci, tercatat audit), `deleteTestEvent` (DRAFT+TEST saja),
  tabel laporan uji tersimpan, tombol "Kembalikan ke OPEN" untuk Event Ke-1.

### Admin + Penjurian + Pengiriman
- Verifikasi: 6 tab status + hitungan antrean, cari nama/IG/domisili, sortir
  Terlama/Terbaru, kartu ringkas mobile + tabel desktop, modal detail (foto
  fullscreen + bukti transfer, input engagement dijepit ≥0, "Kirim WA" pesan
  status, lepas kupon manual — kupon event DAN legacy).
- Intake manual: opsi kembar, hanya paket aktif, validasi sama seperti wizard.
- Pengiriman Hadiah ("Kirim"): **pencatatan manual saja, bukan pengiriman
  otomatis**. Modal Kelola 4 field (Alamat, Rekening/E-Wallet, Resi, Status
  PENDING → TRANSFERRED → SHIPPED → COMPLETED) + teks penjelasan bahwa
  transfer/pengiriman dilakukan di luar aplikasi. COMPLETED memindahkan
  pendaftaran pemenang JUDGED → FULFILLED. Mobile: kartu ringkas (tanpa
  tabel geser-samping).
- Alur alamat pemenang: pemenang mengisi alamat sendiri di Cek Status setelah
  pengumuman (penerima, alamat lengkap, kecamatan/kota, kode pos 5 digit,
  HP penerima — validasi format Indonesia; bisa diubah sampai COMPLETED,
  lalu terkunci); Admin melihatnya terisi di modal Kelola berlabel
  "Diisi pemenang" + timestamp + indikator terisi/belum; tombol "Kirim WA"
  per pemenang dengan template permintaan alamat berbahasa Indonesia yang
  sopan (menyebut kontes + predikat, hanya buka chat); pemenang melihat
  status TRANSFERRED/SHIPPED + resi di Cek Status sendiri. Alamat tetap
  data staf-saja (tidak pernah di halaman publik).
- Panel Penjurian: bilah ringkasan 4 angka, tombol Publish menampilkan jumlah
  pilihan, bilah kemajuan + nominal tunai + tombol X per tab, panduan slot
  aktif, galeri foto dengan ikon hati/komentar (bukan emoji), lencana nomor
  peserta, bingkai emas + nama slot pada foto yang sudah dipilih.
  "Tambah Pemenang Predikat Baru": peserta terverifikasi, predikat bebas
  (tampil verbatim di halaman Pemenang + e-sertifikat), tautan hadiah,
  **pemilih foto kemenangan** (default foto pertama; server-lokal memvalidasi
  foto milik peserta itu). Daftar "Pemenang yang Sudah Ditetapkan"
  menampilkan foto kemenangan dalam frame resmi Laksha. Cooldown Best of the
  Best: pemenang diblokir dari pendaftaran reguler baru selama 3 event.
- Foto kemenangan tampil juga di: Pengiriman (kartu HP + tabel desktop),
  Aset Pemenang (frame resmi), halaman Pemenang publik, dan Cek Status
  (spanduk pemenang + label emas "PEMENANG" pada foto yang menang).
- **Perbaikan integrasi:** `publishWinners` tidak lagi menghapus pemenang
  kustom di luar slot — pemenang lama yang tidak tercakup seleksi baru
  dipertahankan utuh (id/alamat/fulfillment tidak hilang); seleksi yang cocok
  dengan pemenang lama memakai baris lama (hanya foto/hadiah diperbarui);
  publish ulang tidak menduplikasi dan tidak mengirim notifikasi ulang.
  (Konsekuensi: pemenang yang sudah diterbitkan hanya bisa dihapus lewat
  tombol Hapus di daftar, bukan dengan melepas pilihan lalu publish ulang.)

### Mesin template — render PNG lokal, Photopea dihapus
- `renderPsdPng()` / `renderPsdPngFromParsed()` / `loadMasterPsd()` baru di
  `src/lib/psdEngine.ts`. Fakta yang ditemukan: layer non-teks master v2
  **tidak membawa data piksel sama sekali** (hanya bounds) — visual desain
  hanya ada di composite PSD (`psd.canvas` dari ag-psd). Jadi render =
  gambar composite ke canvas → hapus teks lama dengan mengisi kotak bounds-nya
  memakai warna latar hasil sampling cincin piksel di sekitar kotak → gambar
  teks baru dengan gaya asli layer → gambar foto cover-fit ke bounds
  `foto`/`foto_N` dengan clip rounded-rectangle + bingkai resmi (rim marun
  + pita emas). `generatePsd()` (PSD editable, ag-psd) tetap dipakai.
- `generateType()`: parse master sekali → render PNG lokal per baris → ZIP
  langsung bisa diunduh; PSD editable dibuat di latar belakang lalu desain
  yang sama disimpan ulang dengan `psdKey`. Terukur di Node (probe): fase
  PNG 2 baris 1.275 ms total termasuk parse master sekali (~0,6 dtk/desain);
  PSD latar ~2 dtk/baris di bawah stub Node (di browser diperkirakan
  ~0,5 dtk/baris; tiap baris me-parse ulang master — bisa dioptimasi nanti).
- `photopeaExport.ts` dipensiunkan (stub yang melempar error jelas); tidak ada
  lagi import/iframe Photopea. Template Designer: tombol menjadi
  "Simpan, Uji & Unduh 1 Peserta"; "Master Contoh" memuat
  `master-sadar-kamera-v2.psd` — **v5.6 TIDAK dipasang**; `photoBox` default
  ARCH → RECT. 8 jenis template, TextKeys, `buildRows`/dedupe tidak berubah;
  stiker tetap bermetadata 300 DPI via `withDpi`.

### Fondasi data (agen fondasi)
- Tipe baru: `Prize`, `CatalogPackage`, `PaymentMethod`, `CostItem`,
  `EventCoupon`, `Announcement`, `ParticipantNotification`, `HomeSlide`,
  `FaqItem`, `Testimonial`, `HomeConfig`, `StaffUser`, `StaffSession`,
  `TestReport`, `AppMeta`; `Winner` (+`selectedPhotoId`, `prizeId`, field
  alamat terstruktur), `Registration` (+`isTwin`/`twinName`,
  `paymentMethodId`/`paymentMethodLabel`, `eventCouponId` — ditambah saat
  integrasi, lihat §3).
- 13 slice baru + ~45 aksi store; skema v3→v4 dengan migrasi aman di
  `loadState`; helper baru di `lib/utils.ts` (diskon kupon event, lookup
  cocok-persis, duplikat, kuota, WA, usia, penjaga testimoni, `ctaForStatus`,
  `canReopenEvent`, `resolveWinnerPhoto`, alamat pemenang, `isTestEventTitle`,
  klaim basi) dan `lib/finance.ts` (satu `buildFinance` bersama).
- `lib/hash.ts` baru: SHA-256 murni-TS (sinkron, terverifikasi terhadap vektor
  standar); password disimpan sebagai `salt$hex`, kode pemulihan sebagai hash
  garam. `lib/exportData.ts` baru: CSV per seksi + backup JSON.
- Kontrak lengkap untuk agen UI: `~/workspace/lt2/STORE_API.md`.

## 2. Adaptasi lokal-vs-server (batas yang jujur)

lt2 menyimpan data di `localStorage`, bukan server. Yang diadaptasi:
- **Sesi login** = flag sesi lokal; **password hanya sebagai hash SHA-256**
  (tidak pernah plaintext); **kode pemulihan hanya sebagai hash garam**.
- **RBAC ditegakkan di kode aplikasi** (halaman Owner menampilkan pemberitahuan
  bila peran sesi bukan Owner; aksi store memeriksa peran bila kontrak
  mengharuskannya). **Penegakan server-side yang sesungguhnya tidak mungkin
  di aplikasi localStorage** — siapa pun yang membuka DevTools bisa membaca/
  mengubah localStorage. **Versi live yang di-hosting tetap yang aman.**
- Alur "Lupa password": pemulihan kode mengharuskan login Owner untuk
  menerbitkan kode; tidak ada jalur lupa-password tanpa autentikasi (by design).
  Setelah kode terverifikasi, password baru ditulis via `saveStaffUser`
  (satu-satunya jalur tulis tanpa login Owner/password lama — kode sudah
  diverifikasi + dihanguskan dulu oleh store, jadi gerbangnya tetap utuh).
- Tidak ada data nyata yang dikarang: metode bayar Event Ke-1 kosong, biaya
  Rp 0/Rencana, tanpa password/akun/alamat palsu. Data uji Mode Uji selalu
  berlabel "Uji".

## 3. Yang tidak bisa di-port persis seperti spesifikasi live

1. **Penegakan RBAC server-side** — lihat §2. Di lt2 ini penegakan lokal saja.
2. **WA/IG/batas-usia per event di `ContestEvent`** — tipe fondasi tidak
   menyediakannya; kontak per event disimpan via `HomeConfig`, batas usia
   SOP-fixed tampil read-only (lihat §1, Manajemen Event).
3. **Field catatan pemenang** — `Winner` tidak punya field catatan, jadi input
   catatan di "Tambah Pemenang Predikat Baru" dihilangkan; predikat, hadiah,
   foto, dan tunai tersimpan.
4. **Harga/gram emas sebagai field tersimpan** — diturunkan dari baris biaya
   tertaut (`unitCost ÷ gram`) dan ditulis balik sebagai
   `unitCost = gram × harga/gram`.
5. **Render "dari layer PSD" secara harfiah** — tidak mungkin untuk master v2
   karena layer non-teksnya kosong (tanpa piksel/warna); render memakai
   composite PSD (lihat §1, Mesin template). Jalan lokal yang berfungsi penuh,
   bukan render palsu. Batasan: butuh PSD dengan composite (bila tidak ada,
   error jelas); penghapusan teks mengasumsikan latar solid (benar untuk
   master v2; pada gradien bisa tersisa bayangan tipis); font PSD dipetakan
   ke stack web (mendekati, bukan identik piksel-per-piksel).
6. **Latar generik canvas** tetap gradient gelap lama karena test lama
   mematoknya; hanya bingkai foto yang diubah ke marun/emas.
7. **"Lepas kupon" legacy** — awalnya tidak ada aksi store-nya; ditambahkan
   saat integrasi (`releaseCoupon` + tombol di Verifikasi).
8. **Tautan kupon event → pendaftaran** — awalnya klaim tidak tercatat di
   pendaftaran sehingga approve tidak bisa menebus; ditambahkan saat integrasi
   (`Registration.eventCouponId`, diisi wizard saat submit).
9. **Tinggi wizard Daftar** — dengan nav bawah yang kini in-flow, tinggi root
   diubah dari `calc(100dvh-3.5rem)` menjadi `calc(100dvh-7rem)` (desktop:
   `calc(100dvh-4rem)`) dan padding bawah footer yang dulu untuk nav overlay
   dihapus (tinggal safe-area). Nilai 7rem adalah aproksimasi tinggi
   header (3,5rem) + nav bawah (~3,5rem).

## 4. Asumsi yang dibuat

- Rute halaman Owner baru: `/owner/hadiah`, `/owner/paket`,
  `/owner/pembayaran`, `/owner/kupon`, `/owner/pengumuman`, `/owner/konten`,
  `/owner/ekspor`, `/owner/laporan-uji` (disambungkan koordinator di
  `App.tsx` + nav `Layout.tsx`; 3 tab utama nav bawah Owner tetap Dashboard /
  Manajemen Event / Template Designer, sisanya di sheet "Lainnya").
- Pemenang kustom = pemenang yang (registrationId, awardTitle)-nya tidak
  tercakup seleksi publish terbaru; penghapusan pemenang terbit hanya lewat
  tombol Hapus (lihat §1).
- Seed tetap seed lt2 lama (Event Ke-3 OPEN, dst.) + 6 hadiah SOP, 11 baris
  biaya, 3 FAQ Event Ke-3; tanpa data nyata baru.
- Master frame peserta tetap v2 (`master-sadar-kamera-v2.psd`); v5.6 tetap
  file saja di `public/templates/`.

## 5. Verifikasi (koordinator, 2026-12-03)

| Perintah | Hasil |
|---|---|
| `node node_modules/typescript/bin/tsc -b --pretty false` | ✅ Bersih |
| `npm test` (`NODE_OPTIONS=--max-old-space-size=3072`) | ✅ **194/194 passed, 0 failed** (102 lama + 27 fondasi + 8 publik + 15 Owner + 20 Admin/template + 10 UI + 2 integrasi; 1 test lama `publishWinners` diperbarui ke perilaku baru yang ditentukan) |
| `npm run test:smoke` | ✅ **27/27 passed** |
| `node node_modules/vite/bin/vite.js build` | ✅ Lolos 7,79 dtk; `index-*.js` 1.107,54 kB (warning chunk > 500 kB tetap ada, non-blocking); font Inter woff2 latin terbawa lokal; **0 referensi Google Fonts di `dist/`** |
| `vite preview` + `curl` | ✅ index 200, judul "Laksha Tuah Photo Contest Studio", JS 200 |

Catatan verifikasi:
- Suite penuh butuh `NODE_OPTIONS=--max-old-space-size=3072` (tanpa itu OOM di
  VM 6 GB) dan proses node kadang tertahan setelah ringkasan tercetak karena
  loop PSD latar `generateType` masih berjalan — `timeout` mengakhirinya
  (exit 124) setelah hasil 194/194 tercatat; bukan kegagalan test.
- Cek manual visual (Beranda dengan identitas baru, drop-down bertema,
  Panel Penjurian + foto pemenang, Mode Uji end-to-end, login + kode pemulihan)
  belum dijalankan di browser — disarankan sebelum dipakai: jalankan
  `npm run build` lalu sajikan `dist/` dan klik alur-alur tersebut.

## 6. Sisa masalah yang diketahui

- Warning chunk JS > 500 kB (1,1 MB, satu chunk) — sudah ada sebelumnya;
  code-splitting belum dikerjakan.
- RBAC lokal saja (lihat §2).
- Test `customBackground` lama masih mematok gradient gelap canvas (lihat §3.6).
- `tools/` dan file PSD `public/templates/` tetap untracked di git (keadaan
  sebelum porting; ikut dalam ZIP dari working tree).
- Rute-rute baru terdaftar di `App.tsx`; bila menambah halaman Owner baru,
  daftarkan di `App.tsx` + `NAV` di `Layout.tsx`.

## 7. Backend Google Apps Script — wiring GAS (2026-12-03)

Backend GAS lengkap sudah ada di `~/workspace/laksha-gas/` (Code.gs 1.458
baris, 32 aksi, test 39/39). Wiring ini menyambungkan lt2 ke backend itu —
**tanpa mengubah perilaku mode lokal**: mode GAS aktif hanya bila
`VITE_GAS_API_URL` terisi (lihat `.env.example`). Bila kosong, aplikasi
berjalan persis seperti sebelumnya (localStorage) dan semua kode GAS no-op.

### File baru
- `src/lib/gas.ts` — klien GAS bertipe: `gas(action, params)` (POST,
  `Content-Type: text/plain` agar tanpa preflight CORS, body
  `{action, token, session?, ...params}`, respons `{ok, error}` berbahasa
  Indonesia → `GasError`), `buildGasPayload` / `unwrapGasResponse` (murni,
  diuji unit), sesi staf (`getGasSession`/`setGasSession`, kunci
  localStorage `laksha-gas-session`, terpisah dari state utama), foto:
  `computeResizeDimensions` (sisi terpanjang 1600px, murni),
  `resizeImageToJpeg` (canvas, JPEG 0.8), `dataUrlToBase64`,
  `uploadPhotoToGas` (ke channel Telegram via GAS).
- `src/lib/gasMap.ts` — pemetaan GAS ↔ tipe lokal (event, paket legacy +
  katalog, hadiah, metode bayar, biaya, kupon event, pengumuman, FAQ,
  testimoni, slide, akun staf, pendaftaran + foto, pemenang), pemetaan
  balik untuk `upsertRow`, `loadGasState()` (hydrate: `getEvent` per event
  + `listGallery`/`listTestimonials`/`listWinners`/`listAnnouncements`
  publik; bila ada sesi staf ditambah `listRegistrations` per event +
  `listTable` Winners/Users/CostItems/Coupons),
  `applyGasHydration()` (ganti slice GAS, pertahankan template lokal +
  HomeConfig default, kosongkan notifikasi/laporan uji/desain yang
  menunjuk id lokal lama), `mirrorRegistrationToGas()` (unggah foto
  data-URL ke Telegram + `submitRegistration`, best-effort).

### Cara kerja mode GAS (hibrida — baca ini sebelum menganggapnya "online penuh")
- **Muat awal:** saat mount, `StoreProvider` memanggil `loadGasState()`
  dan mengganti state lokal dengan data Sheets. GAS adalah sumber
  kebenaran untuk slice yang ada di Sheets; localStorage menjadi cache.
- **Tulis:** aksi store tetap sinkron dan menulis lokal dulu (UI tidak
  berubah), lalu **dicerminkan** ke GAS secara fire-and-forget
  (`mirrorGas`). Kegagalan mirror TIDAK menggagalkan aksi lokal — hanya
  dicatat di `gasError` (diekspos store sebagai `gasStatus`/`gasError`).
  Nomor peserta saat approve: GAS menetapkan nomornya sendiri (max+1 di
  server) — samakan lewat `gasRefresh()` setelah approve.
- **Login staf** tidak bisa sinkron: `Login.tsx` memakai `gasLogin`
  (async, `staffLogin` server) bila mode GAS; `Akun.tsx` memakai
  `gasChangePassword` / `gasCreateRecoveryCode` bila mode GAS; lupa
  password mode GAS memakai `gasResetPasswordWithCode` (verifikasi +
  reset sekali jalan di server). Jalur lokal tidak berubah.
- **Metode async baru di store:** `gasRefresh`, `gasLogin`, `gasLogout`,
  `gasSetupOwner`, `gasCreateRecoveryCode`, `gasChangePassword`,
  `gasResetPasswordWithCode`, `gasLookupRegistration`, `gasValidateCoupon`,
  `gasSubmitWinnerAddress`, `gasExportBackup` (backup JSON dari GAS +
  `recordExport`), `gasCreateStaffUser` (buat akun staf — Owner saja),
  `gasSetStaffPassword` (atur kata sandi staf — Owner saja).

### Yang ter-wire (mirror) vs yang masih lokal
- **Ter-wire:** `saveEvent`/`setEventStatus` (upsertRow Events),
  `duplicateEvent` (GAS membuat event TEST-nya sendiri, id berbeda —
  muncul setelah refresh), `addRegistration` (foto → Telegram +
  `submitRegistration`), `approveRegistration`/`rejectRegistration`
  (`verifyRegistration`), `markPosted` (`publishRegistration`),
  `publishWinners` (`setWinner` per seleksi + `publishWinners`),
  `updateWinner`/`updateFulfillment`, hadiah ↔ biaya (upsert/deleteRow
  Prizes/CostItems + tautan), paket katalog, metode bayar, kupon event
  (upsert/deleteRow Coupons, `releaseCoupon`), pengumuman, slide, FAQ,
  testimoni, `submitWinnerAddress` (aksi publik, tanpa sesi),
  `changeOwnPassword` (via `gasChangePassword`), kode pemulihan (via
  `gasCreateRecoveryCode` / `gasResetPasswordWithCode`), ekspor backup
  (via `gasExportBackup`), **akun staf: buat akun (via
  `gasCreateStaffUser`) + atur kata sandi (via `gasSetStaffPassword`)**
  — keduanya Owner saja, butuh sesi. Halaman Akun memakai keduanya bila
  mode GAS: form "Tambah Akun" menampilkan kolom kata sandi (wajib,
  min. 8 karakter) karena backend tidak menerima akun tanpa sandi;
  tombol "Atur sandi" memanggil `gasSetStaffPassword`. Hash kata sandi
  tetap tidak pernah ada di lokal (server memegangnya), seperti semua
  akun hasil hydrate GAS.
- **Masih lokal (tanpa padanan GAS):** `createEvent`, `saveTemplate`
  (template PSD tidak ada di Sheets), `saveHomeConfig`/`restoreHomeConfig`
  (tidak ada tabel HomeConfig di GAS), `setRegistrationStatus` (transisi
  selain publish — tidak ada aksi GAS-nya),
  `updateEngagement`/`toggleShortlist` (tidak ada aksi update GAS),
  `deleteWinner` (tidak ada aksi hapus pemenang di GAS),
  `deleteRegistration` (tidak ada aksi hapus pendaftaran di GAS),
  edit akun staf (`saveStaffUser` untuk akun yang sudah ada — ubah
  nama/email/peran/aktif) dan `deleteStaffUser` (tidak ada aksi
  update/hapus akun staf di GAS; edit/hapus hanya tersimpan lokal dan
  akan tertimpa saat `gasRefresh`),
  `seedTestData`/`deleteTestEvent`/laporan uji (Mode Uji tetap lokal),
  notifikasi, kupon legacy (`Coupon` GT/VO — tidak ada tabelnya di GAS;
  `publishWinners` GAS juga tidak menerbitkan kupon GT/VO),
  `releaseStaleEventCouponClaims` (GAS melepas klaim basi sendiri),
  `exportCsv` (CSV tetap dihitung dari state lokal).

### Batas yang diketahui (jujur)
- **Token API terlihat di bundle publik** (DevTools) — token bukan kata
  sandi; aksi sensitif tetap butuh sesi staf 24 jam. Rotasi: ganti
  `API_TOKEN` di Script Properties + env frontend, deploy ulang.
- **Sheets melambat di atas ~2.000–5.000 baris per sheet**; kuota GAS:
  6 menit/eksekusi, ±20.000 URL Fetch/hari; foto maks. 20 MB (frontend
  wajib resize dulu — sudah dilakukan `mirrorRegistrationToGas`).
- **Kupon GAS `discountType: 'full'`** dipetakan ke `fixed` nilai 0 di
  lokal (tidak ada padanan di `EventCoupon`); diskon yang benar tetap
  dihitung GAS saat `validateCoupon`.
- **GAS tidak menyimpan `paymentMethodId`** (hanya kind + label) —
  setelah hydrate nilainya null; label tetap tampil.
- **Galeri publik tidak membawa status** — dipetakan sebagai PUBLISHED;
  pemenang publik dicocokkan ke pendaftaran lewat nomor peserta.
- **Template PSD + HomeConfig tidak tersinkron** — tetap lokal per
  browser; Template Designer bekerja di data lokal.
- **Konflik tulis:** dua perangkat yang mengubah baris yang sama
  bersamaan — yang terakhir menang di Sheets (tidak ada merge).
  Nomor peserta + klaim kupon aman (LockService di server).
- **Mode uji end-to-end GAS belum dijalankan** (butuh Web App live +
  bot Telegram + channel): verifikasi di sini hanya tsc + test unit
  lokal + build. Checklist live ada di `laksha-gas/SETUP.md` langkah 6–9.

### Verifikasi wiring (2026-12-03)
| Perintah | Hasil |
|---|---|
| `node node_modules/typescript/bin/tsc -b --pretty false` | ✅ Bersih |
| `npm test` (`NODE_OPTIONS=--max-old-space-size=3072`) | ✅ **205/205 passed, 0 failed** (194 lama + 11 baru GAS) |
| `npm run test:smoke` | ✅ **27/27 passed** |
| `node node_modules/vite/bin/vite.js build` | ✅ Lolos; chunk 1,1 MB (warning lama, non-blocking) |

### Env yang harus diisi pengguna (mode GAS)
```
VITE_GAS_API_URL=https://script.google.com/macros/s/AKfyc.../exec
VITE_GAS_API_TOKEN=<token yang sama dengan Script Property API_TOKEN>
```
Tanpa keduanya, aplikasi tetap mode lokal. Token JANGAN di-commit —
isi lewat `.env` lokal (di-gitignore) atau GitHub Secrets saat deploy.
