import type { SpecialOffer } from '../types'

/**
 * Special Offer — promo terbatas Beranda (2026-12-12). Aturan yang sama
 * persis dengan server (Code.gs): satu promo aktif per event; promo live
 * hanya bila aktif, belum melewati batas waktu, dan klaim masih tersisa
 * (claimLimit 0 = tanpa batas jumlah). Promo TIDAK ditumpuk dengan
 * kupon — potongan lebih besar menang, seri → promo (kupon tetap bisa
 * dipakai lain kali). Server selalu penentu akhir saat submit.
 */

export const isSpecialOfferLive = (offer: SpecialOffer, now: Date = new Date()): boolean => {
  if (!offer.isActive) return false
  const ends = new Date(offer.endsAt).getTime()
  if (!Number.isFinite(ends) || ends <= now.getTime()) return false
  if (offer.claimLimit > 0 && (offer.remainingClaims ?? 0) <= 0) return false
  return true
}

/** Promo live untuk satu event+paket (paket id legacy/numerik lokal). */
export const activeSpecialOfferFor = (
  offers: SpecialOffer[] | undefined,
  eventId: number,
  packageId: number,
  now: Date = new Date(),
): SpecialOffer | undefined =>
  (offers ?? []).find(
    (o) => o.eventId === eventId && o.packageId === packageId && isSpecialOfferLive(o, now),
  )

/** Potongan promo terhadap harga normal paket (tidak pernah negatif). */
export const specialOfferDiscount = (offer: SpecialOffer, normalPrice: number): number =>
  Math.max(0, normalPrice - offer.promoPrice)

export type DiscountSource = 'PROMO' | 'COUPON' | 'NONE'

/** Aturan tumpuk promo vs kupon: tidak dijumlah; lebih besar menang. */
export const resolvePromoCoupon = (
  promoDiscount: number,
  couponDiscount: number,
): { source: DiscountSource; discount: number } => {
  const promo = Math.max(0, promoDiscount)
  const coupon = Math.max(0, couponDiscount)
  if (promo === 0 && coupon === 0) return { source: 'NONE', discount: 0 }
  if (promo >= coupon) return { source: 'PROMO', discount: promo }
  return { source: 'COUPON', discount: coupon }
}

export interface SpecialOfferCountdown {
  days: number
  hours: number
  minutes: number
  seconds: number
  expired: boolean
}

/** Sisa waktu ke batas promo, dipecah hari/jam/menit/detik. */
export const specialOfferCountdown = (
  endsAt: string,
  now: Date = new Date(),
): SpecialOfferCountdown => {
  const diff = new Date(endsAt).getTime() - now.getTime()
  if (!Number.isFinite(diff) || diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true }
  }
  const totalSeconds = Math.floor(diff / 1000)
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: false,
  }
}
