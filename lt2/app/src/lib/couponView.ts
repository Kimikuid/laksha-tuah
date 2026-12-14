import type { AppState, Coupon, EventCoupon } from '../types'

/**
 * Jembatan tampilan kupon server → bentuk `Coupon` yang dipakai halaman
 * Owner (Kupon & Voucher, Dashboard, Ekspor).
 *
 * Akar bug 2026-12-12: kupon buatan Owner dan kupon hadiah Penjurian
 * tersimpan di tabel Coupons GAS dan terhidrasi ke `state.eventCoupons`,
 * sedangkan halaman Kupon membaca `state.coupons` — daftar legacy yang
 * di mode GAS selalu [] (gasMap). Kuponnya ada dan valid di server,
 * tapi daftar tampil kosong. `state.coupons` sengaja TIDAK diisi cermin
 * eventCoupons: keuangan (buildFinance) menghitung keduanya terpisah,
 * cermin akan menggandakan hitungan. Jadi tampilan menggabungkan di
 * sini: kupon server dipetakan, kupon legacy lokal yang tidak ada
 * padanannya di server tetap ikut.
 */
export function eventCouponToCouponView(ec: EventCoupon, events: AppState['events'] = []): Coupon {
  const now = Date.now()
  const expiredByDate = !!ec.expiresAt && new Date(ec.expiresAt).getTime() < now
  const exhausted = ec.limit > 0 && ec.usedCount >= ec.limit
  const displayStatus =
    ec.status === 'LOCKED' ? 'LOCKED'
    : ec.status === 'REDEEMED' ? 'REDEEMED'
    : ec.status === 'EXPIRED' ? 'NONAKTIF'
    : expiredByDate ? 'KEDALUWARSA'
    : exhausted ? 'HABIS'
    : 'AKTIF'
  // Id paket katalog (cat-{eventId}-{kode}) → id paket legacy numerik
  // supaya label cakupan dan formulir edit menemukan nama paketnya.
  const legacyPackageIds = (ec.appliesToPackageIds ?? []).map((id) => {
    const ev = events.find((e) => e.id === ec.eventId)
    const pkg = ev?.packages.find((p) => `cat-${ec.eventId}-${p.packageCode}` === id || String(p.id) === id)
    return pkg ? pkg.id : id
  })
  return {
    id: ec.id,
    couponCode: ec.code,
    couponType: ec.kind === 'Golden Ticket' ? 'FREE_3_PHOTO' : 'VOUCHER_10K',
    discountValue: ec.discountValue,
    issuedFromEventId: ec.eventId,
    ownerInstagram: '',
    ownerChildName: '',
    status: ec.status,
    createdAt: '',
    kind: ec.kind === 'Golden Ticket' ? 'GOLDEN_TICKET' : 'VOUCHER',
    discountKind: ec.discountType === 'percent' ? 'PERCENT' : ec.discountType === 'fixed' ? 'FIXED' : undefined,
    appliesToPackageIds: legacyPackageIds,
    usageLimit: ec.limit > 0 ? ec.limit : undefined,
    usedCount: ec.usedCount,
    expiresAt: ec.expiresAt,
    isDisabled: ec.status === 'EXPIRED',
    displayStatus,
    lockedAt: ec.lockedAt ?? undefined,
  }
}

/** Semua kupon untuk tampilan Owner: kelolaan server dulu, lalu legacy
 *  lokal (undian/publikasi era lokal) yang id-nya tidak ada di server. */
export function couponViews(state: Pick<AppState, 'coupons' | 'eventCoupons' | 'events'>): Coupon[] {
  const server = (state.eventCoupons ?? []).map((ec) => eventCouponToCouponView(ec, state.events))
  const serverIds = new Set(server.map((c) => c.id))
  const legacy = (state.coupons ?? []).filter((c) => !serverIds.has(c.id))
  return [...server, ...legacy]
}

/** Label Indonesia status kupon untuk tampilan/ekspor (enum internal
 *  LOCKED/REDEEMED tidak pernah tampil mentah). */
export const couponDisplayStatusLabel = (status: string | undefined): string =>
  status === 'AKTIF' ? 'Aktif'
  : status === 'LOCKED' ? 'Terkunci (menunggu verifikasi)'
  : status === 'REDEEMED' ? 'Sudah dipakai'
  : status === 'KEDALUWARSA' ? 'Kedaluwarsa'
  : status === 'HABIS' ? 'Habis'
  : status === 'NONAKTIF' ? 'Nonaktif'
  : 'Tercatat'
