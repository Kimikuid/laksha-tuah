import type { ContestEvent, Prize, Registration, SpecialOffer } from '../types'
import {
  categoryLabel, categoryRangeLabel, certificateLabel, enabledCategoriesOf,
  eventIg, eventWa, formatDate, formatDateTimeWib, padNumber,
  prizeDisplayTitle, prizeGiftLabel, prizeSlotCount, rupiah,
} from './utils'
import { activeSpecialOfferFor } from './specialOffer'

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

/** Kategori aktif event sebagai teks publik, termasuk Open bila
 *  dinyalakan — poster tidak boleh lagi hanya menyebut Baby & Kids. */
const categoryRangeText = (event: ContestEvent, cat: 'BABY' | 'KIDS' | 'OPEN'): string =>
  Number.isFinite(event.babyMaxMonths) && Number.isFinite(event.kidsMaxMonths)
    ? categoryRangeLabel(event, cat)
    : cat === 'BABY' ? 'Usia 0–2,5 tahun' : cat === 'KIDS' ? 'Usia 2,6–sebelum 14 tahun' : 'Usia 14 tahun ke atas'

const categoryText = (event: ContestEvent): string =>
  enabledCategoriesOf(event)
    .map((cat) => `${categoryLabel(cat)} (${categoryRangeText(event, cat)})`)
    .join(' · ')

/** Baris hadiah poster SOP — dari Daftar Hadiah event yang sebenarnya.
 *  Hadiah bisa-ditukar (Harapan/Favorite) mengikuti janji publik:
 *  "Rp 75.000 atau Piala 1 Kaki" — teks piala lama di data
 *  ("Piala 4 Kaki") TIDAK ditampilkan seolah termasuk. Nama yang sama
 *  (dua Juara Umum) diberi pembeda lewat prizeDisplayTitle. Bila
 *  hadiah belum diatur, poster jujur menyebut sedang disiapkan —
 *  tidak mengarang daftar baku. */
const prizeLines = (event: ContestEvent, prizes: Prize[] = []): string[] => {
  const main = prizes
    .filter((p) => p.eventId === event.id && p.awardGroup === 'MAIN_CATEGORY')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  if (main.length === 0) return ['Daftar hadiah sedang disiapkan panitia']
  const cats = enabledCategoriesOf(event)
  return main.map((p) => {
    const parts = [prizeDisplayTitle(p, main, cats)]
    if (p.swapTrophyText?.trim()) {
      parts.push(p.cashAmount > 0
        ? `${rupiah(p.cashAmount)} atau ${p.swapTrophyText.trim()}`
        : p.swapTrophyText.trim())
    } else {
      if (p.cashAmount > 0) parts.push(rupiah(p.cashAmount))
      const gift = p.trophyText?.trim() || prizeGiftLabel(p)
      if (gift && !parts.join(' ').includes(gift)) parts.push(gift)
    }
    if (p.prizeType !== 'PIAGAM' && p.certificate !== 'NONE') parts.push(certificateLabel(p.certificate))
    const slots = prizeSlotCount(p, cats)
    if (slots > 0) parts.push(`${slots} slot`)
    return parts.join(' — ')
  })
}

/** Bonus Golden Ticket/Voucher dari hadiah nyata (jumlah slotnya),
 *  bukan angka baku 20/20. Kosong bila tidak ada hadiahnya. */
const bonusLine = (event: ContestEvent, prizes: Prize[] = []): string[] => {
  const cats = enabledCategoriesOf(event)
  const parts = prizes
    .filter((p) => p.eventId === event.id && p.awardGroup === 'MAIN_CATEGORY'
      && (p.prizeType === 'GOLDEN_TICKET' || p.prizeType === 'VOUCHER'))
    .map((p) => `${prizeSlotCount(p, cats)} ${p.prizeType === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'}`)
  return parts.length ? [`Bonus: ${parts.join(' & ')}`] : []
}

/** Harga tampil satu paket: harga promo bila promo untuk paket itu
 *  sedang berjalan (nama promo milik Owner tidak diubah, akhir promo
 *  disebut persis), selain itu harga normal. */
const packagePriceText = (
  event: ContestEvent, pkg: ContestEvent['packages'][number], offers: SpecialOffer[],
): string => {
  const offer = activeSpecialOfferFor(offers, event.id, pkg.id)
  return offer && offer.promoPrice < pkg.price
    ? `${rupiah(offer.promoPrice)} (promo ${offer.title}, dari ${rupiah(pkg.price)}, berakhir ${formatDateTimeWib(offer.endsAt)})`
    : rupiah(pkg.price)
}

const packageLines = (event: ContestEvent, offers: SpecialOffer[] = []): string[] =>
  event.packages
    .filter((p) => p.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((p) => `${p.packageName} — ${packagePriceText(event, p, offers)} · ${p.photoQuota} foto`)

/** Paket Anti Zonk aktif dari data event (bukan harga baku 100/185rb). */
const antiZonkPackages = (event: ContestEvent) =>
  event.packages
    .filter((p) => p.isActive && p.includesTrophy)
    .sort((a, b) => a.sortOrder - b.sortOrder)

const antiZonkLines = (event: ContestEvent, offers: SpecialOffer[] = []): string[] => {
  const pkgs = antiZonkPackages(event)
  if (pkgs.length === 0) return ['Paket Anti Zonk sedang disiapkan panitia']
  const lines = pkgs.map((p) =>
    `${p.packageName} — ${packagePriceText(event, p, offers)} / ${p.photoQuota} foto`)
  lines.push('Otomatis dapat piala fisik tanpa diundi')
  if (pkgs.some((p) => p.benefits.some((b) => /ongkir|ongkos kirim/i.test(b)))) {
    lines.push('Gratis ongkir seluruh Pulau Jawa')
  }
  return lines
}

/** 7 poster SOP: teaser → banner utama → syarat → kriteria → anti zonk → undian → penutupan.
 *  Isi mengikuti data event yang sebenarnya (hadiah, paket, harga
 *  promo yang sedang berjalan, kategori aktif termasuk Open). */
export const getSopPosters = (
  event: ContestEvent, prizes: Prize[] = [], offers: SpecialOffer[] = [],
): SopPoster[] => {
  const n = event.eventNumber
  const wa = eventWa(event)
  const ig = eventIg(event)
  const cats = enabledCategoriesOf(event)
  const giveaway = prizes.find((p) => p.eventId === event.id && p.awardGroup === 'GIVEAWAY_LUCKY')
  const giveawayActive = event.isGiveawayActive && !!giveaway
  const giveawaySlots = giveaway ? prizeSlotCount(giveaway, cats) : 0
  const giveawayGift = giveaway ? (giveaway.trophyText?.trim() || prizeGiftLabel(giveaway)) : ''
  return [
    {
      id: 'teaser', no: 1, title: 'Teaser Pembukaan Event Baru', waktuTayang: 'Pra-Event (H-3 s.d. H-1)',
      headline: 'Event Baru Segera Dibuka — Nantikan!',
      lines: [eventLabel(event), `Tema: ${themeLabel(event)}`, `Kategori: ${categoryText(event)}`, 'Siapkan foto terbaikmu!'],
      caption: `SEGERA HADIR! Lomba Foto Laksha Tuah Event Ke-${n} dengan Tema: ${themeLabel(event).toUpperCase()}! Kategori: ${categoryText(event)}. Siapkan foto terbaikmu dan nantikan info lengkap pendaftarannya besok ya Ayah & Bunda!`,
    },
    {
      id: 'main', no: 2, title: 'Banner Utama Pendaftaran & Hadiah', waktuTayang: 'Hari-1 Pembukaan',
      headline: 'PENDAFTARAN DIBUKA!',
      lines: [
        `${eventLabel(event)} · Tema: ${themeLabel(event)}`,
        'Abadikan momen spontan penuh cerita dan emosi yang natural!',
        `Kategori dipisah: ${categoryText(event)}`,
        ...prizeLines(event, prizes),
        ...bonusLine(event, prizes),
        ...packageLines(event, offers),
        `Pendaftaran tutup ${formatDate(event.closeDate)} pukul 23.59 WIB`,
        `Daftar via WA ${wa} atau DM ${ig}`,
      ],
      caption: `PENDAFTARAN DIBUKA! Lomba Foto Laksha Tuah Event Ke-${n} (Tema: ${themeLabel(event).toUpperCase()}). Terbuka untuk kategori ${categoryText(event)}. Hadiah uang tunai, piala eksklusif, & piagam! Pendaftaran tutup ${formatDate(event.closeDate)} pukul 23.59 WIB. Daftar via WA ${wa} atau DM sekarang!`,
    },
    {
      id: 'syarat', no: 3, title: 'Slide Syarat Lomba', waktuTayang: 'Hari-1 (Carousel Slide 2)',
      headline: 'Syarat Mengikuti Lomba',
      lines: [
        `1. Peserta dari kategori yang dibuka (${categoryText(event)}) dan diperbolehkan menggunakan koleksi foto lama.`,
        '2. Wajib menyelesaikan pembayaran biaya pendaftaran sesuai paket yang dipilih.',
        '3. Foto yang dikirimkan merupakan milik sendiri atau keluarga kandung.',
        '4. Tidak mendaftarkan foto yang sudah pernah memenangkan gelar pada event Laksha Tuah sebelumnya.',
        '5. Peserta bersikap sportif dan memahami bahwa dalam setiap perlombaan terdapat pihak yang menang dan kalah.',
        '6. Wajib mematuhi seluruh aturan yang telah ditetapkan oleh panitia penyelenggara.',
        '7. Pemenang gelar Best of the Best diperbolehkan mendaftar kembali minimal setelah jeda 3x event sejak meraih gelar tersebut.',
      ],
      caption: `Geser untuk membaca 7 Syarat Mengikuti Lomba Event Ke-${n}. Pastikan foto peserta memenuhi seluruh ketentuan sebelum dikirimkan ke admin ya Ayah & Bunda!`,
    },
    {
      id: 'kriteria', no: 4, title: 'Slide Kriteria Penilaian', waktuTayang: 'Hari-1 (Carousel Slide 3)',
      headline: 'Kriteria Penilaian',
      lines: [
        '1. Foto menampilkan peserta berpose secara bebas (peserta anak kembar diperbolehkan berfoto berdua dalam satu frame).',
        '2. Kesesuaian dengan tema perlombaan (ekspresi, kostum/pakaian, dan konsep bebas; diperbolehkan foto bersama keluarga maupun saudara).',
        '3. Komposisi pengambilan gambar diperbolehkan setengah badan maupun seluruh badan.',
        '4. Bagian kepala peserta tidak boleh terpotong.',
        '5. Foto dilarang keras diedit dengan tambahan kolase, stiker, tulisan, maupun bingkai tambahan.',
        '6. Diperbolehkan melakukan penyuntingan ringan (potong, putar, dan penyesuaian pencahayaan) agar proporsional dan dipastikan foto tidak buram.',
        '7. Sudut pengambilan foto tepat, tidak terlalu dekat ataupun terlalu jauh, serta wajah peserta tidak membelakangi kamera.',
        '8. Latar belakang tidak harus mewah, namun diutamakan rapi dan nyaman dilihat (tidak berantakan).',
        '9. Foto diperbolehkan berasal dari kamera ponsel (HP) maupun kamera profesional jenis apa pun.',
        '10. Peserta diperbolehkan berkreativitas pada konsep foto untuk menambah daya tarik visual.',
        '11. Dilarang keras menggunakan foto hasil rekayasa atau generasi kecerdasan buatan (AI).',
        '12. Foto hasil pemotretan studio sangat diperbolehkan.',
      ],
      caption: 'Simak 12 Kriteria Penilaian juri agar peluang menang makin besar! Ingat, dilarang menggunakan foto hasil AI atau menambahkan stiker/kolase pada foto ya!',
    },
    {
      id: 'anti-zonk', no: 5, title: 'Poster Promo Anti Zonk', waktuTayang: 'Selama Masa Pendaftaran',
      headline: 'Promo Anti Zonk — Pilih Pialanya, Kirim Foto Terbaikmu!',
      lines: [
        ...antiZonkLines(event, offers),
        `Daftar via WA ${wa} atau DM ${ig}`,
      ],
      caption: `PROMO ANTI ZONK! ${antiZonkPackages(event).map((p) => `${p.packageName} ${packagePriceText(event, p, offers)}`).join(' · ') || 'Paket Anti Zonk sedang disiapkan panitia'}. Kirim foto terbaikmu dan langsung bawa pulang piala eksklusif tanpa diundi!`,
    },
    {
      id: 'giveaway', no: 6, title: 'Poster Undian Piala', waktuTayang: 'Selama Masa Pendaftaran',
      headline: giveawayActive ? `${giveaway!.title} — Khusus Peserta` : 'Undian Piala — Khusus Peserta',
      lines: giveawayActive
        ? [
          `${giveawaySlots} ${giveawayGift || giveaway!.title} untuk ${giveawaySlots} peserta beruntung`,
          `Pemenang beruntung dipisah per kategori: ${cats.map(categoryLabel).join(' · ')}`,
          'Syarat: wajib terdaftar sebagai peserta, ikuti Instagram, suka & komen positif di postingan ini.',
          `Info: WA ${wa} · ${ig}`,
        ]
        : [
          'Undian piala untuk event ini belum aktif — pantau pengumuman panitia.',
          `Info: WA ${wa} · ${ig}`,
        ],
      caption: giveawayActive
        ? `UNDIAN PIALA! Khusus peserta terdaftar Event Ke-${n} berkesempatan memenangkan ${giveawaySlots} ${giveawayGift || giveaway!.title} untuk ${giveawaySlots} peserta beruntung! Syarat: wajib terdaftar sebagai peserta, ikuti Instagram, suka & komen positif di postingan ini.`
        : `Undian piala Event Ke-${n} belum aktif — pantau pengumuman panitia untuk info berikutnya ya Ayah & Bunda!`,
    },
    {
      id: 'close', no: 7, title: 'Banner Resmi Penutupan', waktuTayang: 'Hari Terakhir Pendaftaran',
      headline: `${eventLabel(event)} RESMI DITUTUP`,
      lines: [
        'Pendaftaran telah ditutup.',
        'Seluruh foto dalam tahap penjurian tertutup oleh dewan juri.',
        `Pengumuman pemenang: ${formatDate(event.announcementDate)}`,
        'Terima kasih atas antusiasme seluruh Ayah & Bunda!',
      ],
      caption: `EVENT KE-${n} RESMI DITUTUP! Terima kasih atas antusiasme seluruh Ayah & Bunda. Seluruh foto saat ini masuk tahap penjurian tertutup. Nantikan pengumuman pemenang pada ${formatDate(event.announcementDate)}!`,
    },
  ]
}

/**
 * Format caption baku SOP untuk postingan foto peserta (jenis ke-7).
 */
export const buildParticipantCaption = (reg: Registration, event: ContestEvent): string => {
  const firstName = reg.childFullName.trim().split(/\s+/)[0] ?? reg.childFullName
  const catLabel = `${categoryLabel(reg.category)} (${categoryRangeText(event, reg.category)})`
  return [
    `✨ LOMBA FOTO LAKSHA TUAH — EVENT KE-${event.eventNumber} ✨`,
    `Tema: ${event.theme.toUpperCase()}`,
    '',
    `📌 Nomor Peserta : ${padNumber(reg.participantNumber ?? 0)}`,
    `📛 Nama : ${reg.childFullName}`,
    `👶 Kategori : ${catLabel}`,
    `🎂 Usia : ${reg.ageDisplay}`,
    `📍 Domisili : ${reg.domicile}`,
    `📲 Akun IG : ${reg.instagramHandle}`,
    '',
    `❤️ Dukung ${firstName} menjadi Juara Terpopuler (Best Popular) dengan cara menyukai dan memberi komentar positif sebanyak-banyaknya pada postingan ini!`,
    '🚫 Dilarang komentar berulang (spam) atau membeli suka/komentar.',
    '',
    '#LakshaTuahPhotoContest #LombaFotoAnak #LombaFotoAnakIndonesia #BabyAndKidsPhotoContest #LombaFotoBayi',
  ].join('\n')
}

/** Katalog 10 jenis postingan SOP dengan caption inti siap salin. */
export const getCaptionCatalog = (
  event: ContestEvent, prizes: Prize[] = [], offers: SpecialOffer[] = [],
): CaptionCatalogItem[] => {
  const n = event.eventNumber
  const posters = getSopPosters(event, prizes, offers)
  const byId = (id: PosterKind) => posters.find((p) => p.id === id)!
  const cats = enabledCategoriesOf(event)
  const gt = prizes.find((p) => p.eventId === event.id && p.prizeType === 'GOLDEN_TICKET')
  const vo = prizes.find((p) => p.eventId === event.id && p.prizeType === 'VOUCHER')
  const gtSlots = gt ? prizeSlotCount(gt, cats) : 0
  const voSlots = vo ? prizeSlotCount(vo, cats) : 0
  const azText = antiZonkPackages(event)
    .map((p) => `${p.packageName} (${packagePriceText(event, p, offers)} / ${p.photoQuota} foto)`)
    .join(', ')
  return [
    { no: 1, jenis: 'Teaser Pembukaan Event Baru', waktuTayang: 'Pra-Event (H-3 s.d. H-1)', elemenVisual: 'Logo LT, pita nomor event, judul besar "Event Baru Segera Dibuka", tema lomba, kategori aktif, teks "Nantikan!".', caption: byId('teaser').caption },
    { no: 2, jenis: 'Banner Utama Pendaftaran & Hadiah', waktuTayang: 'Hari-1 Pembukaan', elemenVisual: `Judul tema & deskripsi konsep, kolase contoh foto, daftar hadiah sebenarnya, kategori ${cats.map(categoryLabel).join(', ')} dipisah, paket & harga yang berlaku, kontak WA & DM.`, caption: byId('main').caption },
    { no: 3, jenis: 'Slide Syarat Mengikuti Lomba', waktuTayang: 'Hari-1 (Carousel Slide 2)', elemenVisual: 'Judul "Syarat Mengikuti Lomba", poin bernomor 01–07 lengkap dengan ikon ilustrasi.', caption: byId('syarat').caption },
    { no: 4, jenis: 'Slide Kriteria Penilaian', waktuTayang: 'Hari-1 (Carousel Slide 3)', elemenVisual: 'Judul "Kriteria Penilaian", daftar 2 kolom bernomor 1–12.', caption: byId('kriteria').caption },
    { no: 5, jenis: 'Poster Promo Anti Zonk', waktuTayang: 'Selama Masa Pendaftaran', elemenVisual: `Judul besar "Promo Anti Zonk", paket sebenarnya: ${azText || 'sedang disiapkan'}, kontak WA & IG.`, caption: byId('anti-zonk').caption },
    { no: 6, jenis: 'Poster Undian Piala', waktuTayang: 'Selama Masa Pendaftaran', elemenVisual: 'Judul undian piala, gambar piala hadiah undian event ini, jumlah pemenang beruntung, periode berlaku, arahan baca syarat di caption.', caption: byId('giveaway').caption },
    { no: 7, jenis: 'Postingan Foto Peserta (Feed)', waktuTayang: 'Harian (Saat Pendaftaran)', elemenVisual: `Foto peserta dalam bingkai resmi dengan nomor peserta, nama, dan kategori (${cats.map(categoryLabel).join(' / ')}).`, caption: 'Gunakan format caption baku SOP di bawah ini untuk setiap foto peserta (diisi otomatis dari data pendaftar di tab Peserta (Aset & Generate)).' },
    { no: 8, jenis: 'Banner Penutupan (Resmi Ditutup)', waktuTayang: 'Hari Terakhir Pendaftaran', elemenVisual: `Pita besar "Event Ke-${n} RESMI DITUTUP", kotak info tahap penjurian, jadwal pengumuman pemenang, ucapan terima kasih.`, caption: byId('close').caption },
    { no: 9, jenis: 'Poster Pemenang Utama & Pemenang Beruntung', waktuTayang: 'Hari Pengumuman', elemenVisual: 'Bingkai lengkung dengan judul predikat juara di atas, foto besar pemenang di tengah, pita nama lengkap di bawah.', caption: 'SELAMAT KEPADA PEMENANG! Predikat: BEST OF THE BEST — [Nama Lengkap] (No. Peserta: [XXX]). Terima kasih telah berpartisipasi, admin akan segera menghubungi untuk pengiriman hadiah!' },
    {
      no: 10, jenis: 'Poster Grid Golden Ticket & Juara Tambahan', waktuTayang: 'Hari Pengumuman',
      elemenVisual: `Judul besar di atas, grid foto peserta terpilih (${gtSlots} Golden Ticket${voSlots ? ` & ${voSlots} Voucher` : ''} sesuai hadiah event ini), pesan apresiasi di bawah.`,
      caption: gtSlots || voSlots
        ? `SELAMAT KEPADA ${gtSlots} PENERIMA GOLDEN TICKET${voSlots ? ` & ${voSlots} PEMENANG VOUCHER` : ''}! Simpan bukti postingan ini untuk diklaim saat pendaftaran Event Ke-${n + 1} dibuka ya Ayah & Bunda!`
        : `Golden Ticket/Voucher Event Ke-${n} belum diatur panitia.`,
    },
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
  ctx.fillText(`WA ${eventWa(event)} · ${eventIg(event)}`, W / 2, H - 48)
  return canvas.toDataURL('image/png')
}
