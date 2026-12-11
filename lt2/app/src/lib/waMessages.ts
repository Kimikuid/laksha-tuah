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
