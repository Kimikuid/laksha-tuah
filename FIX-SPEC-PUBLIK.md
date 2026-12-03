# FIX-SPEC PUBLIK — Laksha Tuah Photo Contest
## Temuan audit publik yang TIDAK bisa diperbaiki dari sisi UI saja

> Branch: `fix-audit-semua-role`. File ini BUKAN kode — spesifikasi presisi
> untuk pekerja store / GAS / server. Semua yang murni UI sudah dikerjakan
> langsung di halaman publik (lihat laporan akhir pekerja frontend publik).
> Referensi baris mengacu ke commit `09d7886` (saat audit) kecuali disebut lain.
>
> Konvensi: `ok:true` = respons GAS `{ ok: true, ... }`; `GasError` = error
> dari `gas()` di `src/lib/gas.ts`.

---

## C4 — Kupon event (Golden Ticket / Voucher) tidak bisa dipakai pendaftar publik
- **File+fungsi:** `src/lib/gasMap.ts` → `loadGasState` (hidrasi `eventCoupons`, kini hanya di dalam `if (hasSession)`, ~baris 891–936); `src/features/public/Daftar.tsx` → `onCheckEventCoupon` (kini hanya mencari di `state.eventCoupons`).
- **Perilaku yang diminta:** (a) Hidrasi `Coupons` lewat jalur publik — panggil aksi GAS publik `validateCoupon` saat tombol "Cek kupon" ditekan (aksi sudah ada di `Code.gs:1095–1128`, terdaftar di `PUBLIC_ACTIONS`), ATAU muat daftar kupon event lewat `getEvent` publik. (b) Bila kupon valid, isi `eventCoupon` wizard dari respons server (kode, jenis, discountType, discountValue, appliesToPackageIds); bila tidak valid, tampilkan pesan server apa adanya. (c) Jangan pernah mengisi `state.eventCoupons` publik dengan data staf lain (kode kupon yang belum dipakai bukan rahasia, tapi jangan bocorkan `usedCount`/pemilik).
- **Contoh:** pendaftar memasukkan kode GT valid di langkah Pembayaran → "Cek kupon" → respons `validateCoupon` `ok:true, coupon:{code, kind:'GOLDEN_TICKET', discountType:'full'}` → wizard menampilkan "Golden Ticket — gratis paket ini" dan `finalAmount` menjadi Rp 0 (lihat C5).

## C5 — Golden Ticket `discountType: 'full'` dihitung Rp 0 di klien
- **File+fungsi:** `src/lib/gasMap.ts` → `mapGasCouponToLocal` (~baris 372–390); `src/lib/utils.ts` → `eventCouponDiscount` (~baris 74–94).
- **Perilaku yang diminta:** petakan `'full'` ke diskon = harga paket penuh di klien (bukan `discountType:'fixed', discountValue:0`). Server sudah benar (`couponDiscount_`, `Code.gs:325`: `if (discountType === 'full') return pkg.price`). Setelah C4 diperbaiki, pemegang GT harus melihat `finalAmount` Rp 0 dan `needProof = false` (tidak diminta bukti bayar).
- **Contoh:** paket Reguler 3 Foto Rp 30.000 + GT `full` → `eventCouponDiscount` = 30.000 → total bayar Rp 0, tombol "Unggah Bukti Bayar" diganti teks "Tagihan tertutup kupon, bukti tidak diperlukan."

## C6 — "Pendaftaran Berhasil" palsu: sukses tampil sebelum mirror GAS selesai
- **File+fungsi:** `src/store/store.tsx` → `addRegistration` (~baris 1129–1160) + `mirrorRegistrationToGas` di `src/lib/gasMap.ts` (~baris 1003–1060); `src/features/public/Daftar.tsx` → `submit()` (kini `setSubmitted(true)` + toast sukses langsung setelah `addRegistration` sinkron mengembalikan `true`).
- **Perilaku yang diminta:** jadikan submit async: (a) `addRegistration` (atau fungsi baru `submitRegistrationAsync`) menunggu `mirrorRegistrationToGas` selesai; (b) tampilkan layar sukses HANYA bila GAS menjawab `ok:true` (dan simpan `registrationId` balikan server); (c) bila GAS menolak (duplikat nama+IG, event tutup, kupon tidak valid, foto gagal), JANGAN hapus form, JANGAN tampilkan layar sukses — tampilkan pesan error server di langkah yang relevan + toast error; (d) `gasError` pasca-submit harus dirender ke pengguna (kini hanya layar error hidrasi awal yang membacanya); (e) selama menunggu, tombol Kirim disabled + label "Mengirim…" (guard double-submit UI sudah ada di `Daftar.tsx` via `submittingRef`).
- **Contoh:** submit duplikat nama+IG → server menolak `ok:false, message:'Pendaftaran dengan nama dan IG ini sudah ada untuk event ini.'` → wizard tetap di langkah Pembayaran, toast error berisi pesan itu, form utuh, tidak ada layar "Pendaftaran Berhasil Dikirim".

## C7 — Foto diunggah ke Telegram SEBELUM validasi server apa pun; foto yatim tidak terhapus
- **File+fungsi:** `src/lib/gasMap.ts` → `mirrorRegistrationToGas` (~baris 1003–1060, loop `uploadPhotoToGas` dulu baru `gas('submitRegistration', ...)`); `Code.gs` → `actionSubmitRegistration` (~baris 1133–1243), `deleteRegistrationPhotos_` (dipanggil ~baris 1587, 1625 — hanya berdasar `registrationId`), `tgResolvePhotoTarget_` (~baris 857).
- **Perilaku yang diminta:** (a) Validasi dulu, unggah foto kemudian: tambah endpoint `validateRegistration` (atau ubah `submitRegistration` jadi 2 tahap: buat pendaftaran → terima `registrationId` → unggah foto dengan `registrationId` itu). (b) Bila `submitRegistration` gagal setelah foto terunggah, server harus membersihkan foto + topik ber-`draftId` tersebut (atau klien memanggil aksi bersih-bersih baru `cleanupDraftPhotos {draftId}` — foto yatim saat ini tersimpan sebagai baris `RegistrationPhotos` dengan `registrationId: ''` dan tidak punya pemicu hapus). (c) `actionUploadPhoto` (`Code.gs:1237–1255`) wajib menolak bila tidak ada pendaftaran/draft yang valid + batasi jumlah; bukti bayar JANGAN masuk topik peserta (hanya terlihat admin).
- **Contoh:** submit dengan nama+IG duplikat → server menolak SEBELUM foto apa pun masuk grup forum; tidak ada foto/topik yatim baru di grup "Laksha — Foto Peserta (Topik)".

## C8 — Foto gagal di tengah jalan → pendaftaran "sukses" tanpa foto / foto sebagian
- **File+fungsi:** sama seperti C6/C7 (`src/lib/gasMap.ts` ~baris 1013–1040, `catch` ~baris 1057 membatalkan seluruh mirror).
- **Perilaku yang diminta:** ikuti C6 (submit async + error terlihat). Tambahan: bila satu `uploadPhotoToGas`/`resizeImageToJpeg` gagal, hapus foto-foto yang sudah terunggah untuk `draftId` itu (lihat C7b), lalu tampilkan error "Foto ke-N gagal diunggah (file rusak?). Periksa foto lalu kirim ulang." — jangan pernah menampilkan sukses dengan foto sebagian.
- **Contoh:** foto ke-2 dari 3 rusak → tidak ada pendaftaran di Sheets, tidak ada foto yatim di Telegram, pengguna melihat pesan error yang menyebut foto ke-2.

## C9 — Testimoni publik tidak pernah sampai ke server
- **File+fungsi:** `src/store/store.tsx` → `submitTestimonial` (~baris 2433–2465, kini memakai `mirrorGas('upsertRow', {table:'Testimonials'})` yang default `staff=true` sehingga melempar untuk tamu; kalaupun ada sesi, `actionUpsertRow` menolak id baru); `Code.gs` → aksi publik `submitTestimonial` (~baris 1268, TIDAK PERNAH dipanggil frontend).
- **Perilaku yang diminta:** `submitTestimonial` frontend harus memanggil aksi GAS publik `submitTestimonial` (bukan `upsertRow` staf), menunggu respons, dan hanya toast sukses bila `ok:true`. Testimoni tersimpan `PENDING` dan hanya tampil setelah Owner menyetujui (filter `status === 'APPROVED'` di `Testimoni.tsx` sudah diperbaiki sisi UI). Bila gagal, toast error server dan JANGAN kosongkan form.
- **Contoh:** tamu mengirim testimoni 30+ karakter → `submitTestimonial` GAS `ok:true` → toast "Terima kasih! Testimoni Anda menunggu persetujuan Owner." → setelah refresh testimoni TIDAK tampil (masih PENDING) sampai Owner menyetujui.

## C10 — Foto pemenang tidak pernah tampil (mapper publik)
- **File+fungsi:** `src/lib/gasMap.ts` → `mapGasWinnerListItemToLocal` (~baris 581–606, TIDAK PERNAH mengisi `selectedPhotoUrl`; URL justru di `posterUrl`, `selectedPhotoId: null`); `Code.gs` → `listWinners` fallback `photoIndex === 0` (~baris 1311, tidak pernah cocok karena `photoIndex` tersimpan 1-based).
- **Perilaku yang diminta:** isi `selectedPhotoUrl` dari `item.photoUrl` di mapper (atau `posterUrl` bila itu sumbernya) DAN isi `selectedPhotoId` yang valid; perbaiki fallback server ke foto pertama (bukan `photoIndex === 0`). Sisi UI sudah netral: `Status.tsx` tidak lagi mengklaim `photos[0]` sebagai foto pemenang bila `selectedPhotoId` tidak cocok.
- **Contoh:** pemenang Alya (foto terpilih id `photo_x`) → `state.winners[0].selectedPhotoUrl` = URL foto itu → kartu Pemenang + spanduk Cek Status menampilkan foto yang benar, bukan foto pertama / tanpa foto.

## M1 — `lookupRegistration` mengembalikan SELURUH baris pendaftaran (GAS)
- **File+fungsi:** `Code.gs` → `actionLookupRegistration` (~baris 1075–1076) + `cleanRow_` (~baris 233–236, hanya membuang `_row`, tanpa whitelist).
- **Perilaku yang diminta:** whitelist field yang dikembalikan `lookupRegistration`: nama, status, foto (URL lewat proxy, lihat C3), nomor peserta, event, `winnerInfo` seperlunya saja. JANGAN kembalikan: `birthDate`, `whatsappNumber` mentah, `paymentProofUrl`, `couponId`/`couponCode`, `originalAmount`/`discountAmount`/`finalAmount`, `paymentMethod`, dan alamat lengkap pemenang (`winnerInfo` berisi `recipientName, addressLine, districtCity, postalCode, recipientPhone`). Pertimbangkan rate limit + pencatatan percobaan gagal (kunci hanya nomor WA, ruang tebak terbatas).
- **Contoh:** lookup dengan WA `081234567890` → respons hanya `{ childFullName, status, participantNumber, eventNumber, photos:[...], winnerInfo:{ awardTitle, fulfillmentStatus, trackingNumber } }` — tidak ada `birthDate`/`addressLine` di body respons.

## M2 — Status kirim + resi tidak pernah tampil ke pemenang
- **File+fungsi:** `src/lib/gasMap.ts` → mapper pemenang (~baris 607–608, hardcode `fulfillmentStatus: 'PENDING', trackingNumber: ''`); `src/store/store.tsx` → `lookupStatus` cabang GAS (~baris 1585, 1598–1615, membangun `winnerInfo` dari `state.winners` dan MEMBUANG `winnerInfo` respons server `Code.gs:1085–1094`).
- **Perilaku yang diminta:** pakai `winnerInfo` dari respons `lookupRegistration` (berisi `fulfillmentStatus` + `trackingNumber` asli), bukan dari `state.winners`; `addressLocked` harus `true` dari server bila fulfillment COMPLETED sehingga form alamat terkunci. Blok kirim di `Status.tsx:120–139` (sudah ada, menunggu data) akan tampil untuk TRANSFERRED/SHIPPED/COMPLETED.
- **Contoh:** pemenang dengan hadiah SHIPPED resi `JNE123` → Cek Status menampilkan "Hadiah sedang dikirim" + "Nomor resi: JNE123"; setelah COMPLETED, form alamat menampilkan "Alamat sudah dikirim" dan tidak bisa dibuka lagi.

## M5 — Duplikat nama+IG hanya dicek server, tanpa umpan balik ke pengguna
- **File+fungsi:** `Code.gs` → `actionSubmitRegistration` guard duplikat (~baris 1145–1153); `src/store/store.tsx` → `addRegistration` / `submit()` di `Daftar.tsx`.
- **Perilaku yang diminta:** ikuti C6 dulu (error server harus sampai ke pengguna). Tambahan (opsional, bila diinginkan): aksi publik `checkDuplicate {eventId, childFullName, instagramHandle}` yang dipanggil sebelum submit, agar duplikat terdeteksi sebelum foto diunggah. Perketat juga: IG sama + nama berbeda, atau nama sama + IG berbeda, saat ini lolos; tidak ada cek duplikat nomor WA sama sekali — putuskan dan dokumentasikan aturannya.
- **Contoh:** pendaftar memasukkan nama+IG yang sudah terdaftar di event yang sama (status bukan REJECTED) → sebelum/saat submit muncul "Nama dan akun Instagram ini sudah terdaftar di event ini. Cek status lewat Cek Status." — bukan layar sukses palsu.

## M6 — Kupon event terkunci lokal 48 jam tanpa pernah dilepas bila mirror gagal
- **File+fungsi:** `src/store/store.tsx` → `claimEventCoupon` (~baris 2183–2200, kunci hanya lokal), `releaseStaleEventCouponClaims` (~baris 2242–2258, TIDAK PUNYA pemanggil), `Daftar.tsx` → `submit()` (hanya `releaseEventCoupon` bila `addRegistration` mengembalikan `false` — padahal ia mengembalikan `true` meski mirror gagal, lihat C6).
- **Perilaku yang diminta:** (a) panggil `releaseStaleEventCouponClaims` saat hidrasi/aplikasi mulai (dan/atau saat `gasRefresh`); (b) lepaskan klaim lokal bila mirror/submit gagal (ikuti C6 — pelepasan harus terikat pada hasil async server, bukan pada return sinkron); (c) penguncian server tetap terjadi di `submitRegistration` (`Code.gs:1223–1227`).
- **Contoh:** klaim GT lalu submit gagal (server menolak) → kupon kembali `ACTIVE` dan bisa dipakai lagi; klaim LOCKED lebih dari 48 jam tanpa pendaftaran → dilepas otomatis saat aplikasi dibuka.

## M8 — Statistik pendaftar selalu 0
- **File+fungsi:** `src/lib/gasMap.ts` → `mapGasEventToLocal` (~baris 258–282) + `loadGasState` (mengabaikan `d.stats`); `Code.gs` → `getEvent` mengembalikan `stats: {totalRegistrations, approvedCount}` (terverifikasi live: 1/1).
- **Perilaku yang diminta:** petakan `stats.totalRegistrations` → `event.totalRegistrations` dan `stats.approvedCount` → `event.approvedCount` saat hidrasi GAS. Sisi UI sudah membaca field itu di `Beranda.tsx:205–206` dan animasinya sudah diperbaiki (m10: tidak menghitung ulang dari 0).
- **Contoh:** `getEvent` live `stats:{totalRegistrations:1, approvedCount:1}` → hero Beranda menampilkan "Pendaftar event ini 1 / Sudah terverifikasi 1", bukan 0/0.

## M13 — `submitRegistration`: `photoId` bisa dipakai ulang antar pendaftaran (GAS)
- **File+fungsi:** `Code.gs` → `actionSubmitRegistration` (~baris 1121–1235, hanya mengecek `photoIds` ADA di `RegistrationPhotos`, tidak mengecek `registrationId`-nya masih kosong atau `draftId`-nya cocok).
- **Perilaku yang diminta:** tolak `photoId` yang `registrationId`-nya sudah terisi / milik pendaftaran lain, dan validasi `draftId` pengirim cocok dengan `draftId` foto. Berlaku juga untuk `paymentProofPhotoId`. Tambah batas panjang nama/IG/domisi bila belum ada.
- **Contoh:** pendaftaran B mengirim `photoIds` milik pendaftaran A → server menolak `ok:false, message:'Foto sudah dipakai pendaftaran lain.'`.

## M14 — Validasi tanggal lahir lolos untuk tanggal tidak valid / masa depan (GAS + klien)
- **File+fungsi:** `Code.gs` → `classifyAge_` / `ageInMonths_` (~baris 306–313, `Math.max(0, …)` membuat tanggal masa depan/tak terurai → 0 bulan → BABY + `eligible:true`); klien `src/lib/utils.ts` → `ageInMonths` (perilaku sama).
- **Perilaku yang diminta:** tolak `birthDate` yang tak valid atau > hari ini (server DAN klien — klien cukup menampilkan pesan yang sama sebelum submit). `isTwin` juga harus mewajibkan `twinName` di server (sisi UI sudah memvalidasi: `twinName` wajib + berbeda dari nama pertama).
- **Contoh:** `birthDate: '2030-01-01'` → server menolak `ok:false, message:'Tanggal lahir tidak valid.'`; klien menampilkan error yang sama di field tanggal lahir.

## M15 — `staffLogin` tanpa rate limit / lockout; sesi tak bisa dicabut (GAS)
- **File+fungsi:** `Code.gs` → `actionStaffLogin` (~baris 1405–1424, tidak menghitung percobaan gagal — bandingkan `resetPasswordWithCode` ~baris 1447–1478 yang punya kunci 5×/30 menit); sesi 24 jam tanpa aksi logout/revoke.
- **Perilaku yang diminta:** lockout progresif untuk `staffLogin` (mis. 5 gagal → kunci 30 menit, hitung per akun + per IP bila tersedia) dan/atau endpoint `revokeSession` untuk Owner. Catatan: hash SHA-256 bersalt (bukan bcrypt) — dicatat apa adanya, bukan bagian spek ini.
- **Contoh:** 5 kali login gagal untuk akun yang sama dalam 30 menit → percobaan ke-6 ditolak `ok:false, message:'Terlalu banyak percobaan. Coba lagi 30 menit lagi.'` meski kata sandi benar.

## M16 / OC-8 — Mirror baris BARU staf gagal diam-diam (kecuali pendaftaran)
- **File+fungsi:** `Code.gs` → `actionUpsertRow` (~baris 1769–1785, hanya membuat baris bila `row.id` kosong; id dikirim tapi belum ada → "Baris tidak ditemukan."); `src/lib/gasMap.ts` → `resolveGasId` (~baris 108–122, mendokumentasikan batas ini); `src/store/store.tsx` → mirror staf (~baris 1678–2286: Prize, CostItem, PaymentMethod, Coupon, FAQ, Announcement, HomeSlide, Event — semuanya mengirim id lokal numerik).
- **Perilaku yang diminta:** alur create khusus seperti pendaftaran: kirim baris baru TANPA id, pakai id balikan GAS (atau tambah aksi `createRow` yang `appendRow_` lalu mengembalikan id). Berlaku untuk semua tabel staf di atas. Sampai ini diperbaiki, perubahan staf (paket/hadiah/FAQ/pengumuman baru) tidak sampai ke Sheets dan hilang saat refresh — publik melihat data basi.
- **Contoh:** Owner menambah hadiah baru → `createRow {table:'Prizes', row:{...tanpa id}}` → GAS `ok:true, id: 42` → store mencatat pemetaan id lokal→42; setelah `gasRefresh`, hadiah baru tetap tampil.

## M17 — `getEvent` mengekspos rekening pembayaran (catatan desain)
- **File+fungsi:** `Code.gs` → `publicEvent_` (~baris 1010–1034, mengembalikan `PaymentMethods` lengkap: `accountNumber`, `accountName`, `qrisImageKey`) ke semua pemegang token (= publik, lihat C2).
- **Perilaku yang diminta:** KEPUTUSAN DESAIN, bukan bug kode: (a) terima sebagai by-design karena tampilan bayar memang butuh nomor tujuan, ATAU (b) tampilkan hanya label + 4 digit terakhir nomor rekening di jalur publik, dengan nomor lengkap hanya lewat aksi terotentikasi. Bila memilih (b), ubah `publicEvent_` + tampilkan 4 digit terakhir di `Daftar.tsx` langkah Pembayaran.
- **Contoh (b):** `paymentMethods:[{label:'Transfer BCA', accountNumber:'****7890', accountName:'Laksha Tuah'}]` — nomor lengkap tidak pernah sampai ke browser tamu.

## M19 — Foto ukuran penuh disimpan sebagai data URL di `localStorage`
- **File+fungsi:** `src/store/store.tsx` → persist state (~baris 553–561, `localStorage.setItem(STORAGE_KEY, JSON.stringify(state))` pada setiap perubahan — termasuk `rawPhotoUrl` data URL ukuran penuh, batas pilih 10 MB/foto, 10 foto ≈ >100 MB base64); resize ke 1600px JPEG 0.8 baru terjadi di mirror (`src/lib/gas.ts` / `gasMap.ts:1017`).
- **Perilaku yang diminta:** JANGAN persist `rawPhotoUrl` ukuran penuh ke `localStorage`: simpan foto lokal sebagai blob ter-resize (1600px JPEG 0.8, sama seperti mirror) di IndexedDB (pola sudah ada: `src/lib/assetStore.ts`), atau jangan persist foto sama sekali dan minta pilih ulang setelah refresh (draft wizard M18 sudah menerapkan ini: hanya nama file yang disimpan). Bila kuota terlampaui, jangan diam-diam kehilangan pendaftaran — tampilkan `storageError` SEBELUM submit (banner sudah ada di `Layout.tsx`).
- **Contoh:** 10 foto × 10 MB dipilih → state tersimpan tanpa data URL penuh (hanya referensi IndexedDB) → refresh tidak menampilkan banner "Penyimpanan penuh" dan pendaftaran tetap bisa dikirim.

## M20 — Diskrepansi acuan usia klien vs server
- **File+fungsi:** klien `src/lib/utils.ts` → `classifyAge(birthDate)` (acuan: hari ini, default `new Date()`); server `Code.gs` → `classifyAge_(p.birthDate, ev.openDate)` (~baris 1142, 306–316, acuan: tanggal buka event).
- **Perilaku yang diminta:** kirim `openDate`/batas event ke `classifyAge` klien (sudah ada parameter `reference` + `limits` — pakai `event.openDate` sebagai reference di `Daftar.tsx`), ATAU biarkan server menjadi penentu tunggal dan tampilkan pesan server bila klasifikasi berbeda. Batas kategori sama (BABY ≤30 bln, KIDS 31–156 bln).
- **Contoh:** anak melewati 13 tahun antara `openDate` 2026-12-03 dan tanggal daftar → klien dan server sepakat menolak/menerima dengan pesan yang sama, bukan bertentangan.

## M21 — Validasi WA klien vs server tidak identik
- **File+fungsi:** klien `src/features/public/Daftar.tsx` → `validate()` (`/^628\d{7,11}$/` setelah normalisasi `0…`→`62…`); server `Code.gs` → `validateWa_` (~baris 288–296, `/^62[89]\d{7,12}$/`).
- **Perilaku yang diminta:** samakan SATU regex + SATU pesan error di kedua sisi. Praktis nomor Indonesia valid selalu `628…` setelah normalisasi — pakai `/^628\d{7,11}$/` di server juga (atau perluas klien ke pola server bila `629…`/15 digit memang ingin diterima). Pesan error harus identik: "Gunakan nomor HP Indonesia yang benar, contoh 081234567890."
- **Contoh:** nomor `629123456789` (12 digit setelah 62, diawali 9) → klien dan server SAMA-SAMA menerima atau SAMA-SAMA menolak dengan pesan yang sama.

## M24 — Alamat pemenang: jangan toast sukses sebelum server menjawab
- **File+fungsi:** `src/store/store.tsx` → `submitWinnerAddress` (~baris 2991–3035, `setState` lokal lalu `mirrorGas` fire-and-forget, mengembalikan `{ok:true}` sinkron); `src/features/public/Status.tsx` → `WinnerSection.submit()` (sisi UI sudah diubah: toast jujur "tersimpan di perangkat — sedang disinkronkan", tanpa klaim server).
- **Perilaku yang diminta:** jadikan `submitWinnerAddress` async: tunggu respons GAS, kembalikan `{ok:false, message}` bila server menolak (mis. sudah COMPLETED), dan hanya `ok:true` bila server mengonfirmasi tersimpan. `Status.tsx` sudah menunggu hasil — ganti toast jujur kembali ke toast sukses begitu fungsi ini async.
- **Contoh:** pemenang menyimpan alamat setelah COMPLETED → server menolak → form menampilkan error server "Pengiriman sudah selesai, alamat tidak bisa diubah." (bukan toast sukses).

## C3 — Token bot Telegram bocor di setiap URL foto publik
- **File+fungsi:** `Code.gs` → `tgFileUrl_` (~baris 729–737, membangun `https://api.telegram.org/file/bot<TOKEN>/...`); URL disimpan di `telegramFileUrl` dan dikembalikan `listGallery` (~baris 1040–1064), `lookupRegistration` (~baris 1066–1095), `getPhoto` (~baris 1257–1266). Frontend memakai URL itu langsung sebagai `<img src>` di `Galeri.tsx:77`, `Pemenang.tsx:64`, `Status.tsx:109,412`.
- **Perilaku yang diminta:** JANGAN expose URL Telegram langsung. Sajikan foto lewat proxy GAS: aksi `getPhoto` SUDAH ADA di `Code.gs:1257` tapi tidak pernah dipakai frontend (grep `getPhoto` di `src/` = 0). Buat helper client baru (mis. `src/lib/gasPhoto.ts`: `gasPhotoUrl(photoId)` → URL `/exec?action=getPhoto&photoId=…&token=…`) lalu ganti SEMUA `<img src>` foto di halaman publik ke URL proxy itu: Galeri thumbnail + Lightbox, kartu Pemenang, foto pemenang + foto peserta di Cek Status, dan `downloadCertificate` (bila memakai `photoUrl`). Perhatian: `getPhoto` saat ini juga menulis (`updateRowById_` bila `telegramFileUrl` kosong, ~baris 1257–1266 — lihat m31) dan mengekspos URL bertoken di responsnya — ubah agar ia mengembalikan BINARY/redirect tanpa pernah mengembalikan URL bertoken ke klien.
- **Contoh:** `<img src="https://script.google.com/macros/s/…/exec?action=getPhoto&photoId=abc123">` — membuka tab Network tidak lagi menampilkan `api.telegram.org/file/bot<TOKEN>`.

## CA-2 / M2 / CA-3 — sisi publik: error server tidak pernah dirender pengguna
- **File+fungsi:** `src/store/store.tsx` → `setGasError` (hanya dibaca layar error hidrasi awal); `src/features/public/*` (tidak ada komponen yang menampilkan `gasError` pasca-aksi).
- **Perilaku yang diminta:** setiap aksi publik yang gagal di server (submit pendaftaran, simpan alamat, kirim testimoni, cek kupon) harus menampilkan pesan error server di tempat aksi itu terjadi (bukan hanya toast generik). Ini tercakup C6/C9/M24 di atas — entri ini hanya penanda agar tidak ada jalur yang tertinggal: audit pasca-perbaikan harus mengecek tidak ada lagi `void mirror…` / `mirrorGas` fire-and-forget di jalur publik tanpa umpan balik.

## M15 — Kupon legacy tidak berfungsi di mode GAS
- **File+fungsi:** `src/store/store.tsx` → `claimCoupon` (~baris 1264–1282, mencari `state.coupons`); `src/lib/gasMap.ts` → hidrasi (~baris 936, mengisi `coupons: []` saat hidrasi GAS).
- **Perilaku yang diminta:** hidrasi `Coupons` legacy lewat jalur publik (atau nonaktifkan jalur kupon legacy di mode GAS dan arahkan semua kupon ke jalur kupon event C4). Jangan biarkan tombol "Pakai" kupon legacy selalu gagal diam-diam.
- **Contoh:** kupon legacy aktif di Sheets → pendaftar mode GAS memasukkan kodenya → diskon diterapkan (atau tombol legacy disembunyikan dengan penjelasan bila memang sudah diganti kupon event).

## m23 — Lookup lintas semua event termasuk DRAFT/TEST (GAS)
- **File+fungsi:** `Code.gs` → `actionLookupRegistration` (~baris 1067–1070, tanpa filter `eventId`).
- **Perilaku yang diminta:** batasi lookup ke event yang relevan (OPEN/ANNOUNCED/ARCHIVED/CLOSED_JUDGING) — pendaftaran di event DRAFT/TEST tidak boleh ditemukan lewat jalur publik.
- **Contoh:** lookup WA pendaftar event DRAFT → "tidak ditemukan", sama seperti nomor yang memang tidak terdaftar.

## m29 — Race pembuatan topik (GAS)
- **File+fungsi:** `Code.gs` → `actionUploadPhoto` + `findTopicByDraftId_` (~baris 857–891, tanpa lock).
- **Perilaku yang diminta:** lindungi pembuatan topik dengan `withLock_` (seperti penomoran peserta) agar dua unggahan `draftId` sama yang bersamaan tidak membuat dua topik.
- **Contoh:** dua foto satu `draftId` diunggah bersamaan → hanya satu topik yang dibuat, foto kedua memakai topik yang sama.

## m30 — Kupon lintas event (GAS)
- **File+fungsi:** `Code.gs` → `actionValidateCoupon` (~baris 1097–1119, tidak mengecek `coupon.eventId === pkg.eventId`).
- **Perilaku yang diminta:** tolak kupon bila `coupon.eventId !== pkg.eventId` (kecuali kupon memang dinyatakan berlaku lintas event).
- **Contoh:** kupon Event Ke-1 dipakai untuk paket Event Ke-2 → `ok:false, message:'Kupon ini tidak berlaku untuk event ini.'`.

## m31 — `getPhoto` adalah tulis terselubung di jalur baca (GAS)
- **File+fungsi:** `Code.gs` → `getPhoto` (~baris 1257–1266: bila `telegramFileUrl` kosong, memanggil `tgFileUrl_` + `updateRowById_`).
- **Perilaku yang diminta:** pisahkan: jalur baca murni (kembalikan binary/redirect, tanpa tulis) dan pengisian `telegramFileUrl` dilakukan saat upload/lookup staf, bukan saat foto publik dibaca. Lihat juga C3 — proxy foto harus menjadi satu-satunya jalur baca foto.
- **Contoh:** 1000 kali `getPhoto` untuk foto yang sama → 0 tulis ke Sheets (hanya 1 tulis saat foto pertama kali diunggah).

## m32 — `markPosted` pakai id lokal mentah (bukan temuan publik — dicatat agar tidak tercecer)
- **File+fungsi:** `src/store/store.tsx` → `markPosted` (~baris 1261) vs approve/reject (~baris 1185, 1211) yang memakai `resolveGasRegistrationId`.
- **Perilaku yang diminta:** pakai `resolveGasRegistrationId` seperti approve/reject, agar `markPosted` tidak gagal diam-diam untuk pendaftaran yang dibuat di sesi ini. (Temuan staf; tidak ada sisi UI publik.)

## m33 — `templates: []` di live `getEvent`
- **File+fungsi:** Sheets live (sheet `Templates` kosong/belum dimigrasi); `src/lib/gasMap.ts` → fallback `makeTemplates` lokal (~baris 965–984).
- **Perilaku yang diminta:** migrasi 8 template ke Sheets live (atau dokumentasikan bahwa fallback lokal adalah desain yang disengaja). Dampak publik: tombol E-Sertifikat kini disembunyikan bila tidak ada template (m25, sisi UI sudah dikerjakan) — begitu template live terisi, tombol muncul kembali otomatis.
- **Contoh:** `getEvent` live mengembalikan `templates` berisi 8 template termasuk `E_CERTIFICATE` → unduh sertifikat berfungsi tanpa fallback lokal.

## m34 — Pesan error `requireApiToken_` membocorkan status konfigurasi (GAS)
- **File+fungsi:** `Code.gs` → `requireApiToken_` (~baris 435–439, pesan "API_TOKEN belum diatur…").
- **Perilaku yang diminta:** samarkan pesan error auth menjadi generik ("Akses ditolak.") tanpa menyebut konfigurasi server.
- **Contoh:** request tanpa token → `ok:false, message:'Akses ditolak.'` (tanpa kata "API_TOKEN").

## m37 — `stats.totalRegistrations` menghitung semua status termasuk REJECTED (GAS)
- **File+fungsi:** `Code.gs` → `publicEvent_` / penghitung stats (~baris 1010–1034).
- **Perilaku yang diminta:** putuskan definisi "Pendaftar event ini" yang tampil di Beranda: hitung hanya status non-REJECTED (atau tampilkan dua angka). Sisi UI sudah menampilkan apa pun yang dikembalikan server (lihat M8).
- **Contoh:** 1 terverifikasi + 1 ditolak → hero menampilkan "Pendaftar event ini 1" (bukan 2).

## m38 — Aksi tulis bisa lewat GET (GAS)
- **File+fungsi:** `Code.gs` → `doGet` (merutekan semua aksi; token/kata sandi di URL masuk log/history browser).
- **Perilaku yang diminta:** aksi tulis (submit/approve/setWinner/login/dll.) hanya lewat POST (`doPost`); GET hanya untuk aksi baca. Token/kata sandi tidak boleh ada di query string.
- **Contoh:** `submitRegistration` via GET → ditolak `405 / ok:false, message:'Gunakan POST.'`; via POST berhasil.

## m39 — "Seri Event" publik hanya berisi 1 event (batas desain)
- **File+fungsi:** `src/lib/gasMap.ts` → `loadGasState` jalur publik (~baris 837–845, hanya `getEvent({})` untuk event OPEN).
- **Perilaku yang diminta:** TIDAK ADA — batas desain yang diterima (arsip event lain tidak dimuat untuk tamu). Dicatat agar tidak dilaporkan ulang sebagai bug.

## Catatan tambahan — di luar spek di atas
- **Lightbox `onError` (m8, sisi UI):** gambar gagal muat di Lightbox
  (`src/components/ui.tsx` → `Lightbox`, ~baris 486) belum diberi fallback
  karena `ui.tsx` di luar cakupan pekerja frontend publik (hanya
  `AnimatedNumber` yang boleh diubah di file itu). Semua `<img>` publik
  lain sudah memakai `handleImgError` (`src/features/public/imgFallback.ts`).
  Perbaikan: tambahkan `onError={handleImgError}` pada `<img>` di `Lightbox`
  (atau terima komponen `SafeImg` yang sama) — satu baris, perlu persetujuan
  koordinator karena menyentuh `ui.tsx`.
- **C1 / C2 / C11:** anomali akun Owner, token API di bundle, dan `exportData`
  tanpa role OWNER — temuan keamanan/arsitektur, ditangani koordinator dan
  pekerja GAS/store, bukan spek UI ini.
