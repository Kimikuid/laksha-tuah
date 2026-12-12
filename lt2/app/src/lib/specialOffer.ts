import type { SpecialOffer, SpecialOfferDisplayType, SpecialOfferFrequency } from '../types'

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

const pad2 = (n: number): string => String(n).padStart(2, '0')
const localDay = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const localHour = (d: Date): string => `${localDay(d)}T${pad2(d.getHours())}`

/** Frekuensi tampil popup/bar (2026-12-13): Owner mengatur per promo,
 *  terpisah untuk popup dan bar karena popup lebih mengganggu.
 *  Nilai kosong/liar (promo lama tanpa kolom) = sekali sehari. */
export const SPECIAL_OFFER_FREQUENCIES: SpecialOfferFrequency[] =
  ['every_visit', 'hourly', 'daily', 'once']

export const parseSpecialOfferFrequency = (
  raw: string | undefined | null,
): SpecialOfferFrequency => {
  const v = String(raw ?? '').trim().toLowerCase()
  return (SPECIAL_OFFER_FREQUENCIES as string[]).includes(v)
    ? (v as SpecialOfferFrequency)
    : 'daily'
}

export const offerPopupFrequency = (offer: SpecialOffer): SpecialOfferFrequency =>
  parseSpecialOfferFrequency(offer.popupFrequency)

export const offerBarFrequency = (offer: SpecialOffer): SpecialOfferFrequency =>
  parseSpecialOfferFrequency(offer.barFrequency)

/** Sidik jari isi promo: promo diubah Owner (judul/harga/batas waktu)
 *  → penutupan lama tidak berlaku, popup/bar tampil lagi. */
const offerFingerprint = (offer: SpecialOffer): string =>
  JSON.stringify([offer.title, offer.promoPrice, offer.endsAt])

/** Ember waktu penutupan menurut frekuensi: tiap jam = jam lokal ini,
 *  sekali sehari = hari lokal ini, sekali saja = tanpa ember (selama
 *  promo sama). Setiap kunjungan tidak disimpan sama sekali. */
const dismissBucket = (frequency: SpecialOfferFrequency, now: Date): string =>
  frequency === 'hourly' ? localHour(now)
    : frequency === 'once' ? 'once'
      : localDay(now)

const shouldShowDismissible = (
  offer: SpecialOffer,
  type: 'popup' | 'bar',
  frequency: SpecialOfferFrequency,
  storage: DismissStorage,
  now: Date,
): boolean => {
  if (!offerHasDisplayType(offer, type) || !isSpecialOfferLive(offer, now)) return false
  // Setiap kunjungan: penutupan hanya menyembunyikan saat itu juga
  // (keadaan Layout), tidak disimpan — kunjungan berikutnya tampil.
  if (frequency === 'every_visit') return true
  const stored = safeGet(storage, dismissKey(type, offer.id, frequency, now))
  // '1' = penanda lama popup sekali-sehari sebelum sidik jari ada.
  return stored !== offerFingerprint(offer) && stored !== '1'
}

const dismissKey = (
  type: 'popup' | 'bar',
  offerId: string,
  frequency: SpecialOfferFrequency,
  now: Date,
): string => `laksha-offer-${type}-dismissed:${offerId}:${dismissBucket(frequency, now)}`

const dismissDismissible = (
  offer: SpecialOffer,
  type: 'popup' | 'bar',
  frequency: SpecialOfferFrequency,
  storage: DismissStorage,
  now: Date,
): void => {
  if (frequency === 'every_visit') return
  safeSet(storage, dismissKey(type, offer.id, frequency, now), offerFingerprint(offer))
}

export const specialOfferPopupDismissKey = (
  offer: SpecialOffer,
  now: Date = new Date(),
): string => dismissKey('popup', offer.id, offerPopupFrequency(offer), now)

export const shouldShowSpecialOfferPopup = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): boolean => shouldShowDismissible(offer, 'popup', offerPopupFrequency(offer), storage, now)

export const dismissSpecialOfferPopup = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): void => dismissDismissible(offer, 'popup', offerPopupFrequency(offer), storage, now)

export const specialOfferBarDismissKey = (
  offer: SpecialOffer,
  now: Date = new Date(),
): string => dismissKey('bar', offer.id, offerBarFrequency(offer), now)

/** Bar lengket: frekuensi bawaan sekali sehari — ditutup hari ini
 *  sembunyi hari ini, kunjungan hari berikutnya muncul lagi (dulu
 *  sekali tutup hilang sampai promo berakhir). Owner bisa mengubah
 *  frekuensinya per promo di form Special Offer. */
export const shouldShowSpecialOfferBar = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): boolean => shouldShowDismissible(offer, 'bar', offerBarFrequency(offer), storage, now)

export const dismissSpecialOfferBar = (
  offer: SpecialOffer,
  storage: DismissStorage,
  now: Date = new Date(),
): void => dismissDismissible(offer, 'bar', offerBarFrequency(offer), storage, now)
