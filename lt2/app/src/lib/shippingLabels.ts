import type { Registration, Winner } from '../types'
import { validateWinnerAddress } from './utils'

/** Pengirim tetap pada label — WA resmi Laksha Tuah Photo Contest. */
export const SHIPPING_SENDER = {
  name: 'Laksha Tuah Photo Contest',
  wa: '085113742889',
} as const

export interface ShippingLabel {
  winnerId: string
  recipientName: string
  addressLine: string
  districtCity: string
  postalCode: string
  recipientPhone: string
  childName: string
  awardTitle: string
  eventNumber: number
  participantNumber?: number
}

export interface SkippedShippingLabel {
  winnerId: string
  childName: string
  awardTitle: string
  reason: string
}

/**
 * Susun label pengiriman dari data pemenang yang sudah ada. Hanya
 * alamat terstruktur yang LENGKAP dan valid (validateWinnerAddress,
 * aturan yang sama dengan syarat TRANSFERRED) yang menjadi label —
 * alamat tidak pernah dikarang/dilengkapi dari domisili. Pemenang yang
 * alamatnya belum lengkap dilaporkan di `skipped` beserta alasannya
 * agar Admin tahu siapa yang masih perlu dihubungi.
 */
export function buildShippingLabels(
  winners: Winner[],
  registrations: Registration[],
  eventNumber: number,
): { labels: ShippingLabel[]; skipped: SkippedShippingLabel[] } {
  const labels: ShippingLabel[] = []
  const skipped: SkippedShippingLabel[] = []
  for (const w of winners) {
    const reg = registrations.find((r) => r.id === w.registrationId)
    const childName = reg?.childFullName ?? w.childFullName ?? 'Pemenang'
    const input = {
      recipientName: w.recipientName ?? '',
      addressLine: w.addressLine ?? '',
      districtCity: w.districtCity ?? '',
      postalCode: w.postalCode ?? '',
      recipientPhone: w.recipientPhone ?? '',
    }
    const check = validateWinnerAddress(input)
    if (!check.ok) {
      const anyFilled = Object.values(input).some((v) => v.trim() !== '')
      const firstError = Object.values(check.errors ?? {})[0]
      skipped.push({
        winnerId: w.id,
        childName,
        awardTitle: w.awardTitle,
        reason: anyFilled
          ? `Alamat belum lengkap/valid${firstError ? `: ${firstError}` : ''}`
          : 'Belum ada alamat kirim lengkap — minta pemenang mengisi lewat Cek Status atau tombol Kirim WA.',
      })
      continue
    }
    labels.push({
      winnerId: w.id,
      recipientName: input.recipientName.trim(),
      addressLine: input.addressLine.trim(),
      districtCity: input.districtCity.trim(),
      postalCode: input.postalCode.trim(),
      recipientPhone: input.recipientPhone.trim(),
      childName,
      awardTitle: w.awardTitle,
      eventNumber,
      participantNumber: reg?.participantNumber ?? w.participantNumber,
    })
  }
  return { labels, skipped }
}
