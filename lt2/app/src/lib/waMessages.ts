/**
 * Teks WhatsApp satu-ketuk tambahan (2026-12-12): ucapan selamat
 * pemenang, hadiah dikirim + nomor resi, dan pengingat pembayaran.
 * Semua hanya membentuk tautan wa.me prefilled — Admin/Owner yang
 * menekan kirim di WhatsApp, bukan gateway otomatis. Tombol yang sudah
 * ada (Verifikasi "Kabari peserta", Pengiriman minta alamat + magic
 * link testimoni) tidak diduplikasi di sini.
 */
import { rupiah } from './utils'
import type { FulfillmentStatus, RegistrationStatus } from '../types'

export { normalizeWaNumber } from './utils'

/** Ucapan selamat pemenang — tampil selama hadiah belum COMPLETED
 *  (sesudah itu jalur testimoni yang dipakai). */
export const canWaWinnerCongrats = (fulfillmentStatus: FulfillmentStatus): boolean =>
  fulfillmentStatus !== 'COMPLETED'

export const waWinnerCongrats = (input: {
  eventNumber: number
  childName: string
  awardTitle: string
  addressSubmitted: boolean
}): string => {
  const langkah = input.addressSubmitted
    ? 'Alamat pengiriman sudah kami terima — hadiah akan segera kami proses dan kami kabari lagi saat dikirim.'
    : 'Langkah berikutnya: mohon lengkapi alamat pengiriman lewat menu Cek Status di aplikasi Laksha Tuah Photo Contest memakai nomor WhatsApp ini, agar hadiahnya bisa kami kirim.'
  return `Halo, selamat dari Laksha Tuah Photo Contest! 🎉 ${input.childName} terpilih sebagai pemenang "${input.awardTitle}" pada Event Ke-${input.eventNumber}. Terima kasih sudah berpartisipasi dan memberi yang terbaik! ${langkah}`
}

/** Hadiah dikirim + resi — hanya saat SHIPPED dan nomor resi terisi.
 *  Tidak ada kolom kurir di data pemenang, jadi kurir tidak disebut
 *  (tidak mengarang). */
export const canWaPrizeShipped = (fulfillmentStatus: FulfillmentStatus, trackingNumber: string): boolean =>
  fulfillmentStatus === 'SHIPPED' && trackingNumber.trim() !== ''

export const waPrizeShipped = (input: {
  eventNumber: number
  childName: string
  awardTitle: string
  trackingNumber: string
}): string =>
  `Halo, kabar baik dari Laksha Tuah Photo Contest! Hadiah ${input.childName} sebagai pemenang "${input.awardTitle}" pada Event Ke-${input.eventNumber} sudah kami kirim. Nomor resinya: ${input.trackingNumber.trim()}. Mohon ditunggu ya — kabari kami bila paket sudah diterima. Terima kasih!`

/** Pengingat pembayaran — hanya pendaftaran menunggu verifikasi yang
 *  belum punya bukti bayar. Batas waktu tidak disebut karena tidak ada
 *  di data (tidak mengarang). */
export const canWaPaymentReminder = (status: RegistrationStatus, paymentProofPhotoId?: string): boolean =>
  status === 'PENDING_VERIFY' && !(paymentProofPhotoId ?? '').trim()

export const waPaymentReminder = (input: {
  eventNumber: number
  childName: string
  packageName: string
  amount: number
}): string => {
  const paket = input.packageName.trim() ? ` paket ${input.packageName.trim()}` : ''
  const nominal = input.amount > 0 ? ` sebesar ${rupiah(input.amount)}` : ''
  return `Halo, kami dari Laksha Tuah Photo Contest. Pendaftaran ${input.childName}${paket} pada Event Ke-${input.eventNumber} sudah kami terima dan menunggu pembayaran${nominal}. Bila sudah membayar, mohon kirim bukti transfernya dengan membalas pesan WhatsApp ini agar bisa segera kami verifikasi. Bila ada kendala pembayaran, balas pesan ini saja — kami siap membantu. Terima kasih!`
}

/** Kabar keputusan Upgrade Paket — Admin menekan kirim sendiri. */
export const waPackageUpgradeApproved = (input: {
  eventNumber: number
  childName: string
  toPackageName: string
  photoQuota: number
  photoCount: number
}): string => {
  const sisa = Math.max(0, input.photoQuota - input.photoCount)
  const langkah = sisa > 0
    ? ` Kuota fotomu sekarang ${input.photoQuota} foto — kamu masih bisa menambah ${sisa} foto lagi lewat menu Cek Status memakai nomor WhatsApp ini.`
    : ''
  return `Halo, kabar baik dari Laksha Tuah Photo Contest! Upgrade paket ${input.childName} pada Event Ke-${input.eventNumber} sudah DISETUJUI — sekarang memakai paket ${input.toPackageName}, nomor peserta tetap sama.${langkah} Terima kasih!`
}

export const waPackageUpgradeRejected = (input: {
  eventNumber: number
  childName: string
  toPackageName: string
  rejectionReason: string
}): string =>
  `Halo, kami dari Laksha Tuah Photo Contest. Mohon maaf, pengajuan upgrade paket ${input.childName} ke ${input.toPackageName} pada Event Ke-${input.eventNumber} belum dapat kami setujui — alasan: ${input.rejectionReason}. Kamu bisa mengajukan lagi lewat menu Cek Status dengan bukti transfer yang benar, atau balas pesan ini bila butuh bantuan. Terima kasih.`
