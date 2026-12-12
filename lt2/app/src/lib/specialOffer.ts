import type { SpecialOffer, SpecialOfferDisplayType } from '../types'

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

/** Tipe tampilan promo (2026-12-12): Owner memilih per promo —
 *  kartu Beranda / popup overlay / bar lengket bawah, minimal satu.
 *  Promo lama tanpa kolom displayTypes = kartu saja seperti semula. */
export const SPECIAL_OFFER_DISPLAY_TYPES: SpecialOfferDisplayType[] = ['card', 'popup', 'bar']

/** Normalisasi daftar tipe: urutan baku, liar/duplikat dibuang.
 *  Kosong tetap kosong (form menolak — minimal satu). */
export const normalizeSpecialOfferDisplayTypes = (
  list: readonly string[] | undefined | null,
): SpecialOfferDisplayType[] => {
  const wanted = new Set((list ?? []).map((t) => String(t).trim().toLowerCase()))
  return SPECIAL_OFFER_DISPLAY_TYPES.filter((t) => wanted.has(t))
}

/** Nilai server (daftar koma / larik / kosong) → tipe tampilan.
 *  Kosong/tidak dikenal semua = ['card'] (promo lama). */
export const parseSpecialOfferDisplayTypes = (
  raw: string | readonly string[] | undefined | null,
): SpecialOfferDisplayType[] => {
  const list = typeof raw === 'string' ? raw.split(',') : raw
  const out = normalizeSpecialOfferDisplayTypes(list)
  return out.length ? out : ['card']
}

export const offerDisplayTypes = (offer: SpecialOffer): SpecialOfferDisplayType[] =>
  parseSpecialOfferDisplayTypes(offer.displayTypes)

export const offerHasDisplayType = (offer: SpecialOffer, type: SpecialOfferDisplayType): boolean =>
  offerDisplayTypes(offer).includes(type)

type DismissStorage = Pick<Storage, 'getItem' | 'setItem'> | null | undefined

const safeGet = (storage: DismissStorage, key: string): string | null => {
  try { return storage?.getItem(key) ?? null } catch { return null }
}
const safeSet = (storage: DismissStorage, key: string, value: string) => {
  try { storage?.setItem(key, value) } catch { /* penyimpanan penuh/diblokir: abaikan */ }
}

const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Popup: sekali ditutup di perangkat itu, tidak muncul lagi hari itu
 *  untuk promo yang sama; hari baru / promo baru boleh muncul lagi. */
export const specialOfferPopupDismissKey = (offerId: string, now: Date = new Date()): string =>
  `laksha-offer-popup-dismissed:${offerId}:${localDay(now)}`

export const shouldShowSpecialOfferPopup = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): boolean =>
  offerHasDisplayType(offer, 'popup')
  && isSpecialOfferLive(offer, now)
  && safeGet(storage, specialOfferPopupDismissKey(offer.id, now)) !== '1'

export const dismissSpecialOfferPopup = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): void => safeSet(storage, specialOfferPopupDismissKey(offer.id, now), '1')

/** Bar lengket: ditutup = sembunyi untuk promo itu di perangkat itu
 *  sampai promo berakhir (hilang sendiri) atau berubah (endsAt baru
 *  → tampil lagi). */
export const specialOfferBarDismissKey = (offerId: string): string =>
  `laksha-offer-bar-dismissed:${offerId}`

export const shouldShowSpecialOfferBar = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): boolean =>
  offerHasDisplayType(offer, 'bar')
  && isSpecialOfferLive(offer, now)
  && safeGet(storage, specialOfferBarDismissKey(offer.id)) !== offer.endsAt

export const dismissSpecialOfferBar = (offer: SpecialOffer, storage: DismissStorage): void =>
  safeSet(storage, specialOfferBarDismissKey(offer.id), offer.endsAt)
