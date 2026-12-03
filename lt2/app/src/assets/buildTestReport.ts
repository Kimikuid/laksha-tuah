// Laporan pengujian yang dijalankan saat Mode Uji dibangun. Isinya adalah
// hasil NYATA dari rangkaian pengujian otomatis (handler aksi server yang
// sama seperti aplikasi live, dijalankan pada basis data uji terisolasi)
// + pemeriksaan penolakan pada salinan sandbox data live + probe tampilan.
// Laporan ini tertanam pada build aplikasi agar tetap bisa dibaca Owner
// di menu Laporan Uji; laporan yang disimpan Owner lewat aksi
// saveTestReport tampil terpisah pada daftar "Laporan Uji Tersimpan".
export const BUILD_TEST_REPORT: {
  title: string;
  verdict: string;
  recordedAt: string;
  body: string;
} | null = {
  title: "Laporan Uji Mode Uji — Pengujian Build (Server End-to-End)",
  verdict: "SEBAGIAN — 147/147 uji server LULUS; B1, B2, B5 masih terbuka; B4 tercatat sesuai desain saat ini",
  recordedAt: "2 Desember 2026 (WIB)",
  body: `METODE PENGUJIAN
Pengujian dijalankan terhadap handler aksi server yang sebenarnya (kode yang sama dengan yang melayani aplikasi live) di atas database sekali pakai yang dibuat dari migrasi resmi, dengan penyimpanan blob tiruan. Ini BUKAN simulasi logika: setiap aksi dipanggil lewat skema validasinya persis seperti dari aplikasi. Selain itu, penolakan tanpa sesi diverifikasi pada salinan data live lewat pemanggilan aksi (semua aksi Mode Uji menolak tanpa login), dan Cek Status cocok-persis diverifikasi pada data live. Pemeriksaan tampilan HP dilakukan lewat audit visual setelah build. Data live TIDAK diubah oleh pengujian ini.

Total: 147 pemeriksaan — 147 LULUS, 0 GAGAL.

DATASET UJI (dibuat seedTestData pada event duplikat "Event Ke-2 — TEST (Data Dummy)", status DRAFT)
- 10 peserta dummy (nama berawalan "Uji"): PENDING_VERIFY 2, REGISTERED 2 (satu entri kembar "Uji Kembar Rara & Uji Kembar Riri"), PUBLISHED 2, JUDGED 2, FULFILLED 1, REJECTED 1. Kategori Baby dan Kids tercampur; kelima paket terpakai (Reguler 1/3/6 Foto + Anti Zonk 1 Kaki + Anti Zonk 2 Kaki); semua punya foto dummy dan bukti bayar dummy (kecuali klaim Golden Ticket Rp 0); peserta terposting punya like/komentar.
- Hadiah: 6 SOP (total tunai Rp 425.000) + 1 Medali ("Medali emas") + 1 Emas 1 gram.
- Metode bayar dummy berlabel TEST: QRIS (dengan gambar QRIS dummy), Transfer Bank, E-Wallet.
- Kupon kelolaan: Golden Ticket UJIGT2026 (berlaku Reguler 3 Foto DAN Reguler 6 Foto) dan Voucher UJIVOUCHER25 (25%, semua paket).
- Buku biaya terisi nilai uji: termasuk baris Emas berbasis PER GRAM (2 hadiah x 1 gram x Rp 1.500.000/gram uji = Rp 3.000.000) dan baris Medali tertaut hadiahnya.
- 1 pengumuman aktif berlabel TEST, 2 FAQ berawalan "Uji:", 3 testimoni uji (PENDING, APPROVED, HIDDEN).
- 3 pemenang dummy: Best of the Best (snapshot Rp 200.000 + Piala 4 Kaki), Juara Umum (selesai terkirim, resi uji), dan satu predikat bebas "Uji — Juara Favorit Netizen".
- Akun Admin dummy khusus uji (admin.uji@laksha.test): password-nya dibuat ACAK oleh server saat data uji diisi dan ditampilkan sekali ke Owner yang menjalankan pengisian — tidak tertulis di kode aplikasi dan tidak bisa dibaca ulang (bila hilang, Owner mengaturnya ulang dari menu Akun). Bukan password Owner, bukan milik orang asli. Akun ini otomatis terhapus saat event TEST dihapus.

HASIL PER AREA
A. Gerbang Mode Uji — LULUS (10/10). seedTestData/deleteTestEvent/deleteRegistration/listTestReports semuanya menolak tanpa sesi. seedTestData menolak di Event Ke-1 (bukan DRAFT+TEST). Daftar pendaftaran menolak tanpa sesi (perbaikan kritis paparan data tetap tertutup).
B. Duplikat + seedTestData — LULUS (36/36). Duplikat menyalin 5 paket + 15 template (semua layout RECT, tanpa ARCH) sebagai DRAFT berlabel TEST. Seed mengisi dataset lengkap sesuai rincian di atas; menjalankan seed KEDUA kalinya DITOLAK (idempotent — tidak ada duplikasi; untuk mengulang, hapus event TEST lalu buat lagi). Admin dummy tidak bisa menjalankan seedTestData (khusus Owner).
C. Publik — LULUS (11/11) di tingkat aksi. Galeri hanya memuat 7 peserta terverifikasi dan TIDAK memuat nomor WA / URL bukti bayar. Halaman Pemenang memuat predikat bebas persis seperti diketik + snapshot hadiah. Testimoni publik hanya yang APPROVED (1 dari 3 uji). Cek Status cocok-persis: via IG, via WA, dan via nomor peserta menemukan orang yang tepat; substring WA "0812" KOSONG; pencarian nama KOSONG.
D. Cooldown Best of the Best — LULUS (3/3). Pemenang BOTB event TEST terblokir mendaftar di event berikutnya (baru boleh mulai Event Ke-5, jeda 3 event); peserta lain tidak terblokir.
E. Admin — LULUS (6/6). Approve memberi nomor urut berikutnya (#008). Reject melepaskan klaim Voucher (usedCount 1 kembali 0). markPosted REGISTERED ke PUBLISHED. Rekap like/komentar tersimpan. Kurasi shortlist foto berjalan. Notifikasi persetujuan tercatat dan tampil di Cek Status.
F. Wizard Daftar — LULUS (12/12). Golden Ticket pada paket Reguler 6 Foto (BUKAN REG_3): diskon penuh Rp 50.000, total Rp 0 — perbaikan kupon paket apa pun terkonfirmasi. Voucher 25% pada Reguler 1 Foto: potongan Rp 5.000, total Rp 15.000. Kembar = satu pendaftaran satu harga. Kuota foto tepat diterima. Penolakan server terkonfirmasi: nama+IG duplikat, WA "123456", usia di atas 13 tahun, jumlah foto kurang dari kuota. Lepas kupon manual mengembalikan total ke harga penuh dan usedCount ke 0.
G. deleteRegistration — LULUS (6/6). Menghapus pendaftaran PEMENANG ditolak dengan arahan menghapus penetapan pemenang dulu. Menghapus pendaftaran biasa berhasil, klaim Golden Ticket-nya terlepas (usedCount kembali), dan tercatat di audit log (DELETE_REGISTRATION). Id tidak dikenal menghasilkan error jelas.
H. Penjurian & pemenang — LULUS (9/9). setWinner dengan predikat bebas + hadiah Medali: snapshot tanpa kode piala, label "Medali emas". Edit predikat tersimpan persis; hapus penetapan berjalan. publishWinners menerbitkan pemenang, event menjadi ANNOUNCED, dan pemenang predikat bebas + BOTB PERTAHAN (tidak tertimpa publish). Pengiriman hadiah: status COMPLETED + nomor resi tersimpan.
I. Owner — LULUS (37/37). Edit event (tema). Tambah hadiah Medali + baris biaya tertaut otomatis; hapus hadiah berbiaya tertaut ditolak tanpa pilihan, mode UNLINK menjaga baris biaya. Edit hadiah Emas 1 ke 2 gram (lalu dikembalikan). Tambah paket dengan ikon pilihan Owner (rocket), nonaktifkan, hapus; hapus paket yang sudah dipakai DITOLAK. Metode bayar: menonaktifkan metode aktif terakhir DITOLAK; metode tak terpakai bisa dihapus. Keuangan: totalRevenue server cocok persis dengan jumlah finalAmount peserta terverifikasi; rumus laba satu fungsi bersama (pendapatan - modal - tunai pemenang) konsisten untuk kartu dan panel. Kupon kelolaan: buat, edit nilai, nonaktifkan (validasi gagal), hapus. Pengumuman: buat tampil aktif, hapus hilang. Konten Beranda: tambah/hapus FAQ dan slide carousel. Moderasi testimoni PENDING ke APPROVED tampil publik. Ekspor tercatat (lastExportAt terisi — mekanisme B6 bekerja). Duplikat event: paket & hadiah tersalin, harga modal kembali Rp 0/RENCANA. Akun Owner cadangan dibuat + kode pemulihan diterbitkan; Owner cadangan bisa login. Admin uji ganti password sendiri; password lama mati, password baru jalan; logout mengakhiri sesi. Pemulihan password: 4 kode salah ditolak generik, kode salah ke-5 MENGUNCI pemulihan 30 menit, semua tercatat di audit tanpa kode asli.
J. Laporan tersimpan & bersih-bersih — LULUS (17/17). saveTestReport/listTestReports/deleteTestReport bekerja (khusus Owner; Admin ditolak). deleteTestEvent menghapus seluruh event TEST: 13 pendaftaran, 4 pemenang, 8 hadiah, 12 baris biaya, 3 metode bayar, 1 pengumuman uji, 2 FAQ uji, 3 testimoni uji, dan akun Admin dummy — event hilang dari daftar. Event Ke-1 (di database uji) UTUH: tetap OPEN, tema "Bebas", 0 pendaftaran. Setelah bersih-bersih, deleteTestEvent pada Event Ke-1 tetap DITOLAK.

BUG YANG DITEMUKAN & DIPERBAIKI SELAMA PENGUJIAN INI
- [KRITIS] Penjaga label TEST tadinya memakai pencocokan /TEST/i sehingga kata "Contest" pada judul baku "Laksha Tuah Photo Contest Event Ke-N" ikut terbaca sebagai label TEST — event DRAFT berjudul baku bisa lolos gerbang Mode Uji. Sudah diperbaiki menjadi kata utuh (\\bTEST\\b) di server dan di halaman Laporan Uji, lalu seluruh pengujian diulang dan tetap hijau (terakhir 147/147).

BUG LAMA — STATUS VERIFIKASI
- B1 (CTA Beranda tidak mengikuti status event) — MASIH TERBUKA (GAGAL). Tombol utama Beranda selalu menuju halaman Daftar walau event belum OPEN / sudah ANNOUNCED; hanya lencana status yang berubah. Perlu perbaikan tampilan terpisah.
- B2 (testimoni contoh Event Ke-2/Ke-3 hardcoded di halaman Testimoni) — MASIH TERBUKA (GAGAL). Halaman Testimoni masih menampilkan 6 testimoni contoh bawaan kode di samping testimoni asli yang disetujui; data server sendiri bersih (hanya APPROVED yang tampil dari server — terverifikasi di area C).
- B4 (paparan lookup) — TERCATAT, sesuai desain saat ini: Cek Status cocok-persis mengembalikan nomor WA dan URL bukti bayar milik pendaftar itu sendiri kepada siapa pun yang tahu IG/WA/nomor pesertanya. Pencarian substring/nama sudah tertutup (area C). Bila ingin diperketat, WA dan bukti bayar perlu disamarkan dari hasil lookup publik.
- B5 (font Inter) — MASIH EKSTERNAL: Inter dimuat dari Google Fonts (bukan self-hosted). Bila jaringan memblokir Google Fonts, tampilan jatuh ke font cadangan.
- B6 (cadangan pertama) — MEKANISME LULUS: aksi ekspor mencatat lastExportAt (terverifikasi di area I). Pada data LIVE, lastExportAt masih kosong karena Owner belum pernah mengekspor — lakukan ekspor pertama dari menu Ekspor & Cadangan.

YANG TIDAK DIJALANKAN DI HARNESS SERVER (batasan jujur)
- Generate aset peserta/pemenang (PNG/PSD), poster SOP Publikasi, dan unduh e-sertifikat adalah proses canvas di browser, tidak bisa dijalankan oleh harness server. Mesin template lokalnya sendiri sudah terverifikasi unduhannya pada build sebelumnya (render PSD lokal sekitar 0,5 detik, uji unduh berhasil tanpa internet).
- Navigasi & pindah ruang (Publik/Admin/Owner sekali ketuk, sheet "Lainnya" satu kali, sesi persisten) diverifikasi dari kode + audit visual; pengujian ketuk langsung dengan sesi Owner live tidak dilakukan karena password Owner tidak diketahui builder (memang tidak boleh).
- Layar HP 390x844 dengan data dummy penuh hanya bisa dilihat Owner saat menjalankan siklus Mode Uji di aplikasi live (langkah di bawah).

KEADAAN DATA LIVE SAAT LAPORAN INI DIBUAT
- Siklus Mode Uji di data LIVE belum dijalankan oleh builder (membutuhkan sesi Owner). Halaman ini menyediakan tombolnya: (1) "Buat Event TEST dari event ini" pada Event Ke-1, (2) "Isi Data Uji", (3) jalankan pengujian manual, (4) "Hapus Event TEST". Dataset dan penjaga servernya persis yang lulus 147/147 di atas.
- Event Ke-1 live masih berstatus ANNOUNCED dan masih berisi peserta uji lama Edo #001 beserta penetapan pemenang Best of the Best-nya. Keduanya SENGAJA tidak dihapus dalam build ini — itu keputusan Owner: hapus penetapan pemenang Edo di Panel Penjurian, lalu hapus pendaftarannya dari Admin > Verifikasi (tombol "Hapus pendaftaran" baru), atau biarkan bila masih diperlukan.
- Tombol "Kembalikan ke OPEN" untuk Event Ke-1 tersedia di halaman Laporan Uji (bagian status event utama), dipakai SETELAH event TEST dihapus.

CHECKLIST PRA-PELUNCURAN (diisi Owner, tidak dikarang builder)
1. Isi metode pembayaran asli Event Ke-1 (saat ini 0 metode) dan ganti info pembayaran placeholder "Transfer BCA 1234567890" dengan rekening/QRIS resmi.
2. Atur password Admin Dina Rahmawati dari menu Akun (saat ini belum punya password sehingga belum bisa login), atau nonaktifkan akunnya.
3. Selesaikan Edo #001 + pemenangnya (keputusan Owner, lihat di atas), lalu kembalikan Event Ke-1 ke OPEN.
4. Lakukan ekspor/cadangan pertama (CSV + JSON) dari menu Ekspor & Cadangan.
5. Perbaiki B1 dan B2 sebelum dibuka untuk umum (CTA mengikuti status event; hapus testimoni contoh hardcoded).

VERDICT KESIAPAN
BELUM SIAP dibuka untuk pendaftar nyata — bukan karena alur servernya (semua lulus 147/147), melainkan karena checklist pra-peluncuran di atas belum dikerjakan dan B1/B2 masih terbuka. Setelah siklus Mode Uji live dijalankan Owner, checklist terisi, dan B1/B2 diperbaiki, aplikasi siap dibuka.`,
};
