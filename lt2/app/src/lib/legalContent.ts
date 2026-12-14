/**
 * Isi halaman Kebijakan Privasi + Syarat & Ketentuan publik
 * (2026-12-12).
 *
 * Statis di kode — bukan diedit lewat Konten Beranda/AppMeta — supaya
 * URL-nya stabil dan isinya tidak berubah tanpa deploy. URL halaman
 * ini dipakai untuk mempublikasikan login Google staf (Google Auth
 * Platform → Branding membutuhkan homepage + privacy policy URL):
 *   Homepage : https://kimikuid.github.io/laksha-tuah/
 *   Privasi  : https://kimikuid.github.io/laksha-tuah/#/public/privasi
 *   Syarat   : https://kimikuid.github.io/laksha-tuah/#/public/syarat
 *
 * Isi ditulis sesuai praktik aplikasi yang sebenarnya. Bagian yang
 * Owner mungkin ingin ubah ditandai komentar "OWNER:" di bawah —
 * jangan mengarang alamat perusahaan/NPWP di sini.
 */

export const LEGAL_CONTACT_WA = '085113742889'
export const LEGAL_CONTACT_WA_LINK = 'https://wa.me/6285113742889'
export const LEGAL_INSTAGRAM = '@lakshaphotocontest'
/** Tanggal isi halaman ini terakhir diperbarui (tampil di halaman). */
export const LEGAL_UPDATED_AT = '15 Desember 2026'

export interface LegalSection {
  heading: string
  paragraphs: string[]
  bullets?: string[]
}

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: 'Siapa kami',
    paragraphs: [
      'Laksha Tuah Photo Contest adalah lomba foto yang diselenggarakan panitia Laksha Tuah, dengan kategori Baby, Kids, dan Open (14 tahun ke atas) yang dibuka per event. Halaman ini menjelaskan data apa yang kami kumpulkan saat Anda mendaftar atau mendaftarkan anak, untuk apa data itu dipakai, di mana disimpan, dan bagaimana Anda bisa meminta data dihapus.',
      `Pertanyaan soal data pribadi bisa disampaikan ke panitia lewat WhatsApp resmi ${LEGAL_CONTACT_WA} atau Instagram ${LEGAL_INSTAGRAM}.`,
    ],
  },
  {
    heading: 'Data yang kami kumpulkan',
    paragraphs: [
      'Saat mendaftar, formulir pendaftaran meminta data berikut. Untuk kategori Baby dan Kids data diisi oleh orang tua atau wali yang mendaftarkan anak; untuk kategori Open (14+) data diisi peserta sendiri atau wali/orang tua bila peserta belum dewasa.',
    ],
    bullets: [
      'Data peserta: nama lengkap peserta, tanggal lahir (untuk menentukan kategori usia Baby/Kids/Open), domisili, dan foto yang dilombakan.',
      'Data orang tua/wali: nomor WhatsApp yang aktif (dipakai untuk verifikasi, kabar status, dan pengumuman), serta nama akun Instagram bila diisi.',
      'Data pembayaran: paket yang dipilih, metode pembayaran, dan foto bukti pembayaran yang Anda unggah.',
      'Data pemenang: bila peserta menjadi pemenang, nama penerima, alamat pengiriman hadiah, dan nomor telepon penerima yang Anda isi sendiri di halaman Cek Status.',
      'Data testimoni: bila Anda mengirim testimoni, nama yang Anda cantumkan, isi testimoni, foto/video, dan tautan postingan Instagram yang Anda kirimkan. Testimoni hanya ditampilkan ke publik setelah disetujui panitia; yang tampil adalah nama, isi, dan media/tautan yang Anda kirim — nomor WhatsApp tidak ikut ditampilkan.',
    ],
  },
  {
    heading: 'Untuk apa data dipakai',
    paragraphs: [],
    bullets: [
      'Memverifikasi pendaftaran dan pembayaran, lalu menerbitkan nomor peserta.',
      'Memposting foto peserta yang sudah disetujui ke Instagram @lakshaphotocontest dalam bingkai resmi lomba, lengkap dengan nama peserta, nomor peserta, dan kategori — inilah inti lombanya, dan foto dinilai dari postingan tersebut (termasuk jumlah like dan komentar untuk predikat Best Popular).',
      'Menghubungi orang tua/wali lewat WhatsApp soal status pendaftaran, pengumuman pemenang, dan pengiriman hadiah.',
      'Mengirim hadiah pemenang ke alamat yang diisi pemenang.',
      'Menampilkan galeri peserta, daftar pemenang, dan testimoni yang sudah disetujui panitia di situs ini.',
      'Membuat frame peserta, poster pemenang, dan e-sertifikat.',
    ],
  },
  {
    heading: 'Di mana data disimpan',
    paragraphs: [
      'Data pendaftaran disimpan di Google Sheets dan diproses dengan Google Apps Script pada akun Google panitia. Foto peserta dan bukti pembayaran disimpan di grup Telegram privat panitia yang hanya bisa diakses Admin dan Owner; foto ditampilkan di situs ini lewat server panitia, bukan lewat tautan publik Telegram.',
      'Situs ini sendiri dihosting di GitHub Pages. Kami tidak memasang pelacak iklan dan tidak menjual data pribadi kepada siapa pun.',
    ],
  },
  {
    heading: 'Siapa yang bisa melihat data',
    paragraphs: [],
    bullets: [
      'Admin dan Owner panitia yang masuk dengan akun staf: melihat data pendaftaran untuk verifikasi, penjurian, dan pengiriman hadiah. Bukti pembayaran dan alamat pemenang hanya untuk staf.',
      'Publik: hanya yang memang ditampilkan lomba — foto peserta yang sudah diposting (galeri dan Instagram), nama peserta, nomor peserta, kategori, daftar pemenang, dan testimoni yang disetujui. Nomor WhatsApp, tanggal lahir lengkap, bukti pembayaran, dan alamat pengiriman tidak ditampilkan ke publik.',
      'Halaman Cek Status hanya menampilkan pendaftaran yang nomor WhatsApp atau nomor pesertanya cocok persis dengan yang dicari.',
    ],
  },
  {
    heading: 'Persetujuan peserta dan orang tua',
    paragraphs: [
      'Dengan mendaftar dan mencentang pernyataan pada formulir, peserta (kategori Open) atau orang tua/wali (kategori Baby dan Kids, serta peserta Open yang belum dewasa) menyetujui data dan foto peserta dipakai sebagaimana dijelaskan di halaman ini, termasuk diposting ke Instagram @lakshaphotocontest. Bila Anda tidak setuju foto diposting, jangan selesaikan pendaftaran dan hubungi panitia lewat WhatsApp.',
      'Mengirim testimoni berarti Anda mengizinkan panitia menampilkan testimoni itu (nama, isi, foto/video, dan tautan Instagram yang Anda kirim) di situs ini setelah disetujui panitia. Bila ingin testimoni diturunkan, hubungi panitia lewat WhatsApp resmi dan testimoni akan disembunyikan dari publik.',
    ],
  },
  {
    heading: 'Meminta penghapusan atau perbaikan data',
    paragraphs: [
      `Orang tua atau wali bisa meminta data anak diperbaiki atau dihapus kapan saja lewat WhatsApp resmi ${LEGAL_CONTACT_WA}, sebutkan nama anak dan nomor peserta. Panitia akan menghapus pendaftaran beserta fotonya dari sistem dan grup Telegram panitia. Perlu diketahui: postingan Instagram yang sudah terbit dan salinan yang sudah dibagikan pihak lain (misalnya tangkapan layar) berada di luar kendali panitia, tetapi panitia akan menghapus postingan dari akun @lakshaphotocontest bila diminta.`,
      'Data pendaftaran yang ditolak panitia fotonya dihapus dari penyimpanan panitia. Data peserta yang sudah selesai lombanya disimpan sebagai arsip panitia sampai diminta dihapus.',
    ],
  },
  {
    heading: 'Keamanan',
    paragraphs: [
      'Akun staf dilindungi kata sandi dan/atau login Google, dan akses data dibatasi menurut peran (Admin/Owner). Tidak ada sistem yang sempurna, tetapi kami membatasi data yang dikumpulkan hanya yang dibutuhkan untuk lomba dan tidak pernah meminta kata sandi, PIN, atau kode OTP orang tua lewat WhatsApp.',
    ],
  },
  {
    heading: 'Perubahan kebijakan',
    paragraphs: [
      'Bila kebijakan ini berubah, isi halaman ini diperbarui dan tanggal pembaruan di atas ikut berubah. Perubahan besar akan diumumkan lewat Instagram @lakshaphotocontest atau WhatsApp peserta yang terdampak.',
    ],
  },
]

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: 'Tentang lomba',
    paragraphs: [
      'Laksha Tuah Photo Contest adalah lomba foto yang diadakan berkala per event. Setiap event punya tema, jadwal pendaftaran, paket, hadiah, dan kategori yang dibuka (Baby, Kids, dan/atau Open) sendiri, yang ditampilkan di Beranda situs ini. Dengan mendaftar, peserta atau orang tua/wali dianggap membaca dan menyetujui syarat ini serta Kebijakan Privasi.',
    ],
  },
  {
    heading: 'Kategori dan peserta',
    paragraphs: [],
    bullets: [
      'Kategori Baby: berusia 0 sampai 2,5 tahun. Kategori Kids: berusia di atas 2,5 sampai sebelum 14 tahun. Kategori Open: berusia 14 tahun ke atas, tanpa batas usia atas. Kategori ditentukan dari tanggal lahir yang diisi saat mendaftar, dan hanya kategori yang dibuka pada event tersebut yang bisa didaftari — kategori yang ditutup tampil tercoret "Segera Hadir" di Beranda.',
      'Satu pendaftaran adalah satu nomor peserta untuk semua foto dalam paket yang dipilih. Anak kembar boleh didaftarkan sebagai satu entri: satu paket, satu nomor peserta, satu kuota foto, dan satu harga.',
      'Pemenang gelar Best of the Best boleh mendaftar lagi setelah jeda minimal 3 event sejak meraih gelar tersebut.',
    ],
  },
  {
    heading: 'Foto yang dilombakan',
    paragraphs: [],
    bullets: [
      'Foto harus foto asli milik sendiri atau keluarga kandung — bukan foto orang lain tanpa izin, bukan hasil unduhan, dan bukan foto hasil rekayasa atau generasi kecerdasan buatan (AI).',
      'Koleksi foto lama diperbolehkan. Foto boleh dari kamera ponsel maupun kamera profesional, termasuk hasil pemotretan studio.',
      'Penyuntingan ringan diperbolehkan (potong, putar, penyesuaian cahaya). Foto tidak boleh ditambah kolase, stiker, tulisan, atau bingkai tambahan, tidak buram, kepala peserta tidak terpotong, dan wajah peserta tidak membelakangi kamera.',
      'Foto yang sudah pernah memenangkan gelar pada event Laksha Tuah sebelumnya tidak boleh didaftarkan lagi.',
      'Dengan mengirim foto, peserta atau orang tua/wali memberi izin panitia memposting foto tersebut dalam bingkai resmi lomba di Instagram @lakshaphotocontest dan menampilkannya di galeri situs ini.',
    ],
  },
  {
    heading: 'Pendaftaran dan pembayaran',
    paragraphs: [
      'Pendaftaran dilakukan lewat situs ini (atau dibantu Admin lewat WhatsApp/DM) dan wajib menyelesaikan pembayaran sesuai paket yang dipilih. Pendaftaran diverifikasi Admin; nomor peserta diterbitkan setelah pendaftaran disetujui. Foto peserta yang disetujui kemudian diposting panitia ke Instagram.',
      'Kupon Golden Ticket dan Voucher hanya berlaku sesuai ketentuan kuponnya dan tidak bisa digabung dengan promo Special Offer — potongan terbesar yang dipakai. Promo Special Offer berlaku selama masa dan kuota klaimnya masih ada.',
    ],
  },
  {
    heading: 'Penjurian dan pemenang',
    paragraphs: [
      'Foto dinilai juri berdasarkan kriteria yang ditampilkan di Beranda (kesesuaian tema, ekspresi, komposisi, dan kualitas foto). Kategori Best Popular dinilai dari total interaksi (like dan komentar) pada postingan Instagram peserta.',
      'Keputusan juri dan panitia bersifat final dan tidak dapat diganggu gugat. Pemenang diumumkan di situs ini dan Instagram @lakshaphotocontest sesuai jadwal event.',
    ],
  },
  {
    heading: 'Hadiah',
    paragraphs: [
      'Hadiah tiap event ditampilkan di Beranda (piala, uang tunai, e-piagam/piagam, voucher, atau Golden Ticket sesuai predikat). Hadiah fisik dikirim ke alamat yang diisi pemenang di halaman Cek Status; pastikan alamat dan nomor telepon penerima benar. E-sertifikat peserta dapat diunduh dari halaman Cek Status setelah foto diposting panitia.',
      // OWNER: sesuaikan bila ada batas waktu klaim hadiah / ongkir ditanggung siapa.
      'Bila pemenang tidak mengisi alamat pengiriman atau tidak bisa dihubungi, panitia berhak menentukan tindak lanjut hadiah tersebut.',
    ],
  },
  {
    heading: 'Pembatalan dan pengembalian dana',
    paragraphs: [
      // OWNER: bagian ini sengaja hati-hati — ubah bila kebijakan refund
      // panitia sudah pasti (mis. batas waktu, potongan biaya admin).
      'Pendaftaran yang sudah diverifikasi dan fotonya sudah diposting pada dasarnya tidak dapat dibatalkan. Permintaan pembatalan atau pengembalian dana (refund) di luar itu dipertimbangkan kasus per kasus mengikuti kebijakan panitia; sampaikan lewat WhatsApp resmi ' + LEGAL_CONTACT_WA + ' dengan menyebut nama anak dan nomor peserta.',
      'Bila event dibatalkan panitia sebelum penjurian, panitia akan mengumumkan tindak lanjutnya (penjadwalan ulang atau pengembalian dana) lewat Instagram dan WhatsApp peserta.',
    ],
  },
  {
    heading: 'Larangan dan diskualifikasi',
    paragraphs: [],
    bullets: [
      'Mengirim foto orang lain tanpa izin, foto AI, atau data yang tidak benar.',
      'Membeli like/komentar atau memanipulasi interaksi untuk kategori Best Popular.',
      'Bersikap tidak sportif, mengganggu peserta lain, atau melanggar aturan panitia.',
      'Panitia berhak menolak pendaftaran atau mendiskualifikasi peserta yang melanggar, tanpa kewajiban mengembalikan biaya pendaftaran.',
    ],
  },
  {
    heading: 'Lain-lain',
    paragraphs: [
      'Jadwal, tema, paket, dan hadiah dapat berubah sebelum pendaftaran ditutup; perubahan diumumkan di Beranda dan Instagram @lakshaphotocontest. Hal-hal yang belum diatur di sini ditentukan panitia dengan tetap memperhatikan kewajaran bagi peserta.',
      `Pertanyaan soal syarat lomba: WhatsApp resmi ${LEGAL_CONTACT_WA} atau Instagram ${LEGAL_INSTAGRAM}.`,
    ],
  },
]
