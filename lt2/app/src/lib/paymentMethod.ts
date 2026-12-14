import type { PaymentMethodType } from '../types'

/**
 * Normalisasi tipe metode pembayaran dari segala bentuk yang pernah
 * tersimpan: kind Sheet ('QRIS'/'Bank'/'E-Wallet'), nilai preset lama
 * ('EWALLET'/'TRANSFER' — bug 2026-12-14: ketiganya tampil QRIS), dan
 * label metode itu sendiri ('DANA', 'BNI', 'QRIS Laksha Tuah').
 * Label yang jelas menang atas kind yang bertentangan supaya data lama
 * yang salah tetap tampil benar sebelum diperbaiki di server.
 */
export const normalizePaymentMethodType = (kind: unknown, label: unknown): PaymentMethodType => {
  const l = String(label ?? '').trim().toUpperCase()
  if (l.includes('QRIS')) return 'QRIS'
  if (/^(DANA|OVO|GOPAY|SHOPEEPAY|LINKAJA)\b/.test(l)) return 'EWALLET'
  if (/^(BNI|BCA|BRI|MANDIRI|BSI|CIMB|PERMATA|DANAMON)\b/.test(l)) return 'TRANSFER'
  const k = String(kind ?? '').trim().toUpperCase().replace(/[\s_-]/g, '')
  if (k === 'EWALLET' || k === 'DANA' || k === 'OVO' || k === 'GOPAY') return 'EWALLET'
  if (k === 'BANK' || k === 'TRANSFER' || k === 'BNI' || k === 'BCA') return 'TRANSFER'
  return 'QRIS'
}

/** Label jenis untuk baris keterangan metode (bukan nama metodenya). */
export const paymentMethodTypeLabel = (type: PaymentMethodType): string =>
  type === 'QRIS' ? 'QRIS' : type === 'EWALLET' ? 'E-Wallet' : 'Transfer Bank'
