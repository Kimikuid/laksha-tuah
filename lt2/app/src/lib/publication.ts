import type { ContestEvent, Prize, Registration } from '../types'
import { OFFICIAL_IG, OFFICIAL_WA, formatDate, padNumber, rupiah } from './utils'

export type PosterKind = 'teaser' | 'main' | 'syarat' | 'kriteria' | 'anti-zonk' | 'giveaway' | 'close'

export interface SopPoster {
  id: PosterKind
  no: number
  title: string
  waktuTayang: string
  headline: string
  lines: string[]
  caption: string
}

export interface CaptionCatalogItem {
  no: number
  jenis: string
  waktuTayang: string
  elemenVisual: string
  caption: string
}

const eventLabel = (event: ContestEvent) => `Event Ke-${event.eventNumber}`
const themeLabel = (event: ContestEvent) => event.theme

/** Label bentuk hadiah sesuai jenisnya (salinan logika live prizeGiftLabel). */
const prizeGiftLabel = (p: Prize): string => {
  switch (p.prizeType) {
    case 'PIALA': return p.trophyText?.trim() ?? ''
    case 'MEDALI': return p.typeDetail ? `Medali ${p.typeDetail}` : 'Medali'
    case 'EMAS': return p.goldGrams ? `Emas ${p.goldGrams} gram` : 'Emas'
    case 'LAINNYA': return p.typeDetail ?? ''
    default: return ''
  }
}

const certificateLabel = (c?: string | null): string =>
  c === 'PIAGAM' ? 'Piagam' : c === 'E_PIAGAM' ? 'E-Piagam' : ''

/** Baris hadiah poster SOP — dari Daftar Hadiah event (live). Bila prizes
 *  tidak diberikan / kosong → daftar baku SOP (perilaku lt2 lama).
 *  Hanya hadiah utama (MAIN_CATEGORY) yang ditampilkan, urut sortOrder —
 *  sama seperti mainPrizes() di utils live. */
const prizeLines = (event: ContestEvent, prizes: Prize[] = []): string[] => {
  const main = prizes
    .filter((p) => p.eventId === event.id && p.awardGroup === 'MAIN_CATEGORY')
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (main.length === 0) {
    return [
      `Best of the Best — ${rupiah(200000)} + Piala + Piagam`,
      `Juara Umum — ${rupiah(100000)} + Piala + E-Piagam`,
      `Juara Harapan — ${rupiah(75000)} + E-Piagam`,
      `Juara Favorite — ${rupiah(50000)} + E-Piagam`,
      'Best Popular — Piala + E-Piagam (like & komentar terbanyak)',
    ]
  }
  return main.map((p) => {
    const parts = [p.title]
    if (p.cashAmount > 0) parts.push(rupiah(p.cashAmount))
    const gift = prizeGiftLabel(p)
    if (gift) parts.push(gift)
    if (p.prizeType !== 'PIAGAM' && p.certificate !== 'NONE') parts.push(certificateLabel(p.certificate))
    return parts.join(' — ')
  })
}

const packageLines = (event: ContestEvent): string[] =>
  event.packages.map((p) => `${p.packageName} — ${rupiah(p.price)} · ${p.photoQuota} foto`)

/** 7 poster SOP (Bagian I & III): teaser → banner utama → syarat → kriteria → anti zonk → giveaway → close. */
export const getSopPosters = (event: ContestEvent, prizes: Prize[] = []): SopPoster[] => {
  const n = event.eventNumber
  return [
    {
      id: 'teaser', no: 1, title: 'Teaser Opening New Event', waktuTayang: 'Pra-Event (H-3 s.d. H-1)',
      headline: 'Opening New Event — Stay Tuned!',
      lines: [eventLabel(event), `Tema: ${themeLabel(event)}`, 'Siapkan foto terbaik si kecil!'],
      caption: `COMING SOON! Laksha Tuah Photo Contest Event Ke-${n} dengan Tema: ${themeLabel(event).toUpperCase()}! Siapkan foto terbaik si kecil dan nantikan info lengkap pendaftarannya besok ya Moms & Dads!`,
    },
    {
      id: 'main', no: 2, title: 'Banner Utama Pendaftaran & Hadiah', waktuTayang: 'Hari-1 Pembukaan',
      headline: 'OPEN REGISTRATION!',
      lines: [
        `${eventLabel(event)} · Tema: ${themeLabel(event)}`,
        'Abadikan momen spontan penuh cerita dan emosi yang natural!',
        'Kategori Baby (0–2,5 th) & Kids (2,6–sebelum 14 th) dipisah',
        ...prizeLines(event, prizes),
        'Bonus: 20 Golden Ticket & 20 Voucher Rp 10.000',
        ...packageLines(event),
        `Daftar via WA ${OFFICIAL_WA} atau DM ${OFFICIAL_IG}`,
      ],
      caption: `OPEN REGISTRATION! Laksha Tuah Photo Contest Event Ke-${n} (Tema: ${themeLabel(event).toUpperCase()}). Terbuka untuk Baby (0–2,5 th) & Kids (2,6–sebelum 14 th). Hadiah uang tunai, piala eksklusif, & piagam! Daftar via WA ${OFFICIAL_WA} atau DM sekarang!`,
    },
    {
      id: 'syarat', no: 3, title: 'Slide Syarat Lomba', waktuTayang: 'Hari-1 (Carousel Slide 2)',
      headline: 'Syarat Mengikuti Lomba',
      lines: [
        '1. Peserta dari semua usia (Baby, Kids, dan Open 14+) dan diperbolehkan menggunakan koleksi foto lama.',
        '2. Wajib menyelesaikan pembayaran biaya pendaftaran sesuai paket yang dipilih.',
        '3. Foto yang dikirimkan merupakan milik sendiri atau keluarga kandung.',
        '4. Tidak mendaftarkan foto yang sudah pernah memenangkan gelar pada event Laksha Tuah sebelumnya.',
        '5. Peserta bersikap sportif dan memahami bahwa dalam setiap perlombaan terdapat pihak yang menang dan kalah.',
        '6. Wajib mematuhi seluruh aturan yang telah ditetapkan oleh panitia penyelenggara.',
        '7. Pemenang gelar Best of the Best diperbolehkan mendaftar kembali minimal setelah jeda 3x event sejak meraih Juara 1.',
      ],
      caption: `Geser untuk membaca 7 Syarat Mengikuti Lomba Event Ke-${n}. Pastikan foto si kecil memenuhi seluruh ketentuan sebelum dikirimkan ke admin ya Moms!`,
    },
    {
      id: 'kriteria', no: 4, title: 'Slide Kriteria Penilaian', waktuTayang: 'Hari-1 (Carousel Slide 3)',
      headline: 'Kriteria Penilaian',
      lines: [
        '1. Foto menampilkan anak berpose secara bebas (peserta anak kembar diperbolehkan berfoto berdua dalam satu frame).',
        '2. Kesesuaian dengan tema perlombaan (ekspresi, kostum/pakaian, dan konsep bebas; diperbolehkan foto bersama keluarga maupun saudara).',
        '3. Komposisi pengambilan gambar diperbolehkan setengah badan maupun seluruh badan (full body).',
        '4. Bagian kepala objek anak tidak boleh terpotong (cropped).',
        '5. Foto dilarang keras diedit dengan tambahan kolase, stiker, tulisan, maupun bingkai tambahan.',
        '6. Diperbolehkan melakukan penyuntingan ringan (crop, rotasi, dan penyesuaian pencahayaan) agar proporsional dan dipastikan foto tidak buram.',
        '7. Sudut (angle) pengambilan foto tepat, tidak terlalu dekat ataupun terlalu jauh, serta wajah anak tidak membelakangi kamera.',
        '8. Latar belakang (background) tidak harus mewah, namun diutamakan rapi dan nyaman dilihat (tidak berantakan).',
        '9. Foto diperbolehkan berasal dari kamera ponsel (HP) maupun kamera profesional jenis apapun.',
        '10. Peserta diperbolehkan berkreativitas pada konsep foto untuk menambah daya tarik visual.',
        '11. Dilarang keras menggunakan foto hasil rekayasa atau generasi kecerdasan buatan (AI).',
        '12. Foto hasil pemotretan studio sangat diperbolehkan.',
      ],
      caption: 'Simak 12 Kriteria Penilaian juri agar peluang menang makin besar! Ingat, dilarang menggunakan foto hasil AI atau menambahkan stiker/kolase pada foto ya!',
    },
    {
      id: 'anti-zonk', no: 5, title: 'Poster Promo Anti Zonk', waktuTayang: 'Selama Masa Pendaftaran',
      headline: 'Promo Anti Zonk — Pilih Piala Kerennya, Kirim Foto Terbaikmu!',
      lines: [
        'Piala 1 Kaki — Rp 100.000 / 10 foto',
        'Piala 2 Kaki — Rp 185.000 / 10 foto',
        'Otomatis dapat Piala Fisik tanpa diundi',
        'FREE ONGKIR seluruh Pulau Jawa',
        `Daftar via WA ${OFFICIAL_WA} atau DM ${OFFICIAL_IG}`,
      ],
      caption: 'PROMO ANTI ZONK! Kirim 10 foto terbaik si kecil dan langsung bawa pulang piala eksklusif tanpa diundi + FREE ONGKIR seluruh Pulau Jawa! Pilih paket 100rb atau 185rb sekarang!',
    },
    {
      id: 'giveaway', no: 6, title: 'Poster Giveaway Piala', waktuTayang: 'Selama Masa Pendaftaran',
      headline: 'Giveaway Piala — Khusus Peserta',
      lines: [
        '3 Piala Marmer untuk 3 Orang Peserta Beruntung',
        'Lucky Winners — dipisah kategori Baby & Kids',
        'Syarat: wajib terdaftar sebagai peserta, follow IG, like & komen positif di postingan ini.',
        `Info: WA ${OFFICIAL_WA} · ${OFFICIAL_IG}`,
      ],
      caption: `GIVEAWAY PIALA MARMER! Khusus peserta terdaftar Event Ke-${n} berkesempatan memenangkan 3 Piala Marmer untuk 3 Lucky Winners! Syarat: wajib terdaftar sebagai peserta, follow IG, like & komen positif di postingan ini.`,
    },
    {
      id: 'close', no: 7, title: 'Banner Resmi Close', waktuTayang: 'Hari Terakhir Pendaftaran',
      headline: `${eventLabel(event)} RESMI CLOSE`,
      lines: [
        'Pendaftaran telah ditutup.',
        'Seluruh foto dalam tahap penjurian tertutup oleh dewan juri.',
        `Pengumuman pemenang: ${formatDate(event.announcementDate)}`,
        'Terima kasih atas antusiasme seluruh Moms & Dads!',
      ],
      caption: `EVENT KE-${n} RESMI CLOSE! Terima kasih atas antusiasme seluruh Moms & Dads. Seluruh foto saat ini masuk tahap penjurian tertutup. Nantikan pengumuman pemenang pada ${formatDate(event.announcementDate)}!`,
    },
  ]
}

/**
 * Format caption baku SOP (Bagian III, Panduan Standar Template Caption Admin)
 * untuk postingan foto peserta (jenis ke-7).
 */
export const buildParticipantCaption = (reg: Registration, event: ContestEvent): string => {
  const firstName = reg.childFullName.trim().split(/\s+/)[0] ?? reg.childFullName
  const categoryLabel = reg.category === 'BABY' ? 'BABY (0–2,5 Th)' : reg.category === 'OPEN' ? 'OPEN (14+ Th)' : 'KIDS (2,6–sebelum 14 Th)'
  return [
    `✨ LAKSHA TUAH PHOTO CONTEST — EVENT KE-${event.eventNumber} ✨`,
    `Tema: ${event.theme.toUpperCase()}`,
    '',
    `📌 Nomor Peserta : ${padNumber(reg.participantNumber ?? 0)}`,
    `📛 Nama : ${reg.childFullName}`,
    `👶 Kategori : ${categoryLabel}`,
    `🎂 Usia : ${reg.ageDisplay}`,
    `📍 Domisili : ${reg.domicile}`,
    `📲 Akun IG : ${reg.instagramHandle}`,
    '',
    `❤️ Dukung ${firstName} menjadi BEST POPULAR dengan cara LIKE dan KOMENTAR positif sebanyak-banyaknya pada postingan ini!`,
    '🚫 Dilarang spam komentar atau membeli like/komentar.',
    '',
    '#LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi',
  ].join('\n')
}

/** Katalog 10 jenis postingan SOP (Bagian III) dengan caption inti siap salin. */
export const getCaptionCatalog = (event: ContestEvent, prizes: Prize[] = []): CaptionCatalogItem[] => {
  const n = event.eventNumber
  const posters = getSopPosters(event, prizes)
  const byId = (id: PosterKind) => posters.find((p) => p.id === id)!
  return [
    { no: 1, jenis: 'Teaser / Opening New Event', waktuTayang: 'Pra-Event (H-3 s.d. H-1)', elemenVisual: 'Logo LT, pita nomor event, judul besar "Opening New Event", tema lomba, teks "Stay Tuned!".', caption: byId('teaser').caption },
    { no: 2, jenis: 'Banner Utama Pendaftaran & Hadiah', waktuTayang: 'Hari-1 Pembukaan', elemenVisual: 'Judul tema & deskripsi konsep, kolase 6 contoh foto, daftar hadiah, kategori Baby, Kids & Open dipisah, bonus 20 Golden Ticket, biaya mulai 20rb, untuk semua usia, kontak WA & DM.', caption: byId('main').caption },
    { no: 3, jenis: 'Slide Syarat Mengikuti Lomba', waktuTayang: 'Hari-1 (Carousel Slide 2)', elemenVisual: 'Judul "Syarat Mengikuti Lomba", poin bernomor 01–07 lengkap dengan ikon ilustrasi.', caption: byId('syarat').caption },
    { no: 4, jenis: 'Slide Kriteria Penilaian', waktuTayang: 'Hari-1 (Carousel Slide 3)', elemenVisual: 'Judul "Kriteria Penilaian", daftar 2 kolom bernomor 1–12.', caption: byId('kriteria').caption },
    { no: 5, jenis: 'Poster Promo Anti Zonk', waktuTayang: 'Selama Masa Pendaftaran', elemenVisual: 'Judul besar "Promo Anti Zonk", foto piala 1 kaki (100rb / 10 foto) dan piala 2 kaki (185rb / 10 foto), badge Free Ongkir Seluruh Pulau Jawa, kontak WA & IG.', caption: byId('anti-zonk').caption },
    { no: 6, jenis: 'Poster Giveaway Piala', waktuTayang: 'Selama Masa Pendaftaran', elemenVisual: 'Judul "Giveaway Piala", gambar piala marmer, info 3 Piala Marmer untuk 3 Lucky Winners, periode berlaku, arahan baca syarat di caption.', caption: byId('giveaway').caption },
    { no: 7, jenis: 'Postingan Foto Peserta (Feed)', waktuTayang: 'Harian (Saat Pendaftaran)', elemenVisual: 'Foto peserta dalam bingkai (frame) resmi dengan nomor peserta, nama anak, dan kategori usia (Baby / Kids).', caption: 'Gunakan format caption baku SOP di bawah ini untuk setiap foto peserta (diisi otomatis dari data pendaftar di tab Peserta (Aset & Generate)).' },
    { no: 8, jenis: 'Banner Penutupan (Resmi Close)', waktuTayang: 'Hari Terakhir Pendaftaran', elemenVisual: `Pita besar "Event Ke-${n} RESMI CLOSE", kotak info tahap penjurian, jadwal pengumuman pemenang, ucapan terima kasih.`, caption: byId('close').caption },
    { no: 9, jenis: 'Poster Pemenang Utama & Lucky Winners', waktuTayang: 'Hari Pengumuman', elemenVisual: 'Bingkai lengkung dengan judul predikat juara di atas, foto besar pemenang di tengah, pita nama lengkap anak di bawah.', caption: 'SELAMAT KEPADA PEMENANG! Predikat: BEST OF THE BEST Kategori Kids — [Nama Lengkap Anak] (No. Peserta: [XXX]). Terima kasih telah berpartisipasi, admin akan segera menghubungi untuk pengiriman hadiah!' },
    { no: 10, jenis: 'Poster Grid Golden Ticket & Juara Tambahan', waktuTayang: 'Hari Pengumuman', elemenVisual: 'Judul besar di atas ("GOLDEN TICKET — FREE 3 PHOTO" atau "JUARA TAMBAHAN — VOUCHER 10.000"), grid 4×5 berisi 20 foto peserta terpilih, pesan apresiasi di bawah.', caption: `SELAMAT KEPADA 20 PENERIMA GOLDEN TICKET (Free 3 Photo) & 20 PEMENANG VOUCHER RP 10.000! Simpan bukti postingan ini untuk diklaim saat pendaftaran Event Ke-${n + 1} dibuka ya Moms!` },
  ]
}

const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] => {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current)
      current = word
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines
}

/**
 * Render poster SOP menjadi PNG 1080×1350 (rasio feed 4:5) memakai canvas 2D.
 * Identitas visual proyek: kanvas krim, permukaan putih, aksen marun #8c3a56 / emas #cda34c (sama seperti webapp live).
 */
export const renderPosterPng = (poster: SopPoster, event: ContestEvent): string => {
  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fdf6ec'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#8c3a56'
  ctx.fillRect(0, 0, W, 300)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.font = '700 34px Inter, Arial, sans-serif'
  ctx.fillText('LAKSHA TUAH PHOTO CONTEST', W / 2, 92)
  ctx.font = '600 30px Inter, Arial, sans-serif'
  ctx.fillText(`Event Ke-${event.eventNumber} · Tema: ${event.theme}`, W / 2, 150)
  ctx.font = '400 26px Inter, Arial, sans-serif'
  ctx.fillText(poster.waktuTayang, W / 2, 205)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(48, 336, W - 96, H - 336 - 96)
  ctx.strokeStyle = '#f1e3cf'
  ctx.lineWidth = 2
  ctx.strokeRect(48, 336, W - 96, H - 336 - 96)
  ctx.fillStyle = '#1c1917'
  ctx.font = '700 44px Inter, Arial, sans-serif'
  const titleLines = wrapText(ctx, poster.headline, W - 180)
  let y = 336 + 78
  for (const line of titleLines) {
    ctx.fillText(line, W / 2, y)
    y += 56
  }
  y += 12
  ctx.fillStyle = '#cda34c'
  ctx.fillRect(W / 2 - 60, y, 120, 6)
  y += 48
  ctx.textAlign = 'left'
  const small = poster.lines.length > 7
  ctx.font = `${small ? 400 : 500} ${small ? 27 : 30}px Inter, Arial, sans-serif`
  ctx.fillStyle = '#44403c'
  const lineHeight = small ? 44 : 52
  for (const raw of poster.lines) {
    const wrapped = wrapText(ctx, raw, W - 200)
    for (const line of wrapped) {
      if (y > H - 190) break
      ctx.fillText(line, 96, y)
      y += lineHeight
    }
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = '#78716c'
  ctx.font = '400 26px Inter, Arial, sans-serif'
  ctx.fillText(`WA ${OFFICIAL_WA} · ${OFFICIAL_IG}`, W / 2, H - 48)
  return canvas.toDataURL('image/png')
}
