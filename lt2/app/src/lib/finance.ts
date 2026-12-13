import type { AppState, CostItem, EventCoupon, EventPackage, Prize, Registration } from '../types'
import { isApprovedStatus } from './utils'

export const isAntiZonk = (pkg?: EventPackage) => !!pkg?.includesTrophy

export const packageOf = (state: AppState, registration: Registration) =>
  state.events.flatMap((e) => e.packages).find((p) => p.id === registration.packageId)

/** Total satu baris buku biaya — SATU-SATUNYA rumus total biaya (OM-2).
 *  - PER_GRAM: quantity × gramsPerUnit × unitCost (harga per gram).
 *  - PER_UNIT: totalCost tersimpan bila ada, jika tidak quantity × unitCost.
 *  Sengaja TIDAK memakai `totalCost` apa adanya untuk PER_GRAM: nilai itu
 *  bisa basi/salah setelah round-trip Sheets (OM-2: 2 × 0,5 g × Rp 1,9 jt
 *  tersimpan sebagai 2 × Rp 1,9 jt = Rp 3,8 jt). Hitung ulang dari basis
 *  + gram selalu benar selama kedua field itu ada; bila gramsPerUnit
 *  hilang, jatuh ke 1 gram/unit (perilaku lama) dan dicatat di spek. */
export const costItemTotal = (c: {
  totalCost?: number
  quantity: number
  unitCost: number
  unitBasis?: string
  gramsPerUnit?: number
}): number => {
  if (c.unitBasis === 'PER_GRAM') {
    return Math.round(c.quantity * (c.gramsPerUnit ?? 1) * c.unitCost)
  }
  return c.totalCost ?? c.quantity * c.unitCost
}

/** Pembacaan defensif dua bentuk (jembatan migrasi F1): data runtime
 *  (seed/test) masih berbentuk lt2 lama (kategori/status Indonesia,
 *  tanpa totalCost, Prize.name/cash, id string), sedangkan tipe kini
 *  berbentuk live. Setelah seed/gasMap termigrasi ke bentuk live,
 *  fallback lama di bawah bisa dihapus. */
const costTotal = costItemTotal
const isPromoCategory = (category: string) =>
  category === 'VOUCHER' || category === 'GOLDEN_TICKET'
  || category === 'Voucher' || category === 'Golden Ticket'
const isSpentStatus = (status: string) =>
  status === 'DIBELI' || status === 'DIBAYAR'
  || status === 'Sudah dibeli' || status === 'Sudah dibayar'
const isPlannedStatus = (status: string) => status === 'RENCANA' || status === 'Rencana'

export interface FinanceSummary {
  registrations: Registration[]
  /** Pendaftar yang dihitung pemasukannya: semua status KECUALI REJECTED
   *  (definisi server buildFinance_: PENDING_VERIFY ikut dihitung). */
  counted: Registration[]
  approved: Registration[]
  pending: Registration[]
  /** Pendapatan KOTOR = Σ originalAmount pendaftar belum ditolak
   *  (server: grossIncome). */
  gross: number
  /** Alias gross (nama server). */
  grossIncome: number
  discount: number
  net: number
  /** Pendapatan setelah biaya kupon = grossIncome − couponCost (server: net). */
  netIncome: number
  /** Biaya kupon = Σ discountAmount pendaftar belum ditolak yang kuponnya
   *  REDEEMED (GT = harga paket penuh, Voucher = jumlah diskon; LOCKED
   *  belum dihitung; server: couponCostForEvent_). */
  couponCost: number
  /** Potongan Special Offer = Σ promoDiscountAmount pendaftar belum
   *  ditolak yang memakai promo (server: promoDiscountForEvent_). Baris
   *  tersendiri seperti couponCost — omzet kotor tetap harga normal,
   *  bersih/laba memakai harga promo yang dibayar. Tidak dobel dengan
   *  kupon: promo dan kupon tidak pernah ditumpuk. */
  promoDiscount: number
  /** Jumlah cashPrize pemenang — PER BARIS Winner (OM-23). */
  prizes: number
  /** Alias prizes (nama server: cashPrizes). */
  cashPrizes: number
  /** Total nilai hadiah = cashPrizes + couponCost (server: totalPrizeValue). */
  totalPrizeValue: number
  /** Total biaya buku biaya yang sudah dibeli/dibayar, TANPA kategori Voucher/Golden Ticket. */
  costItemsTotal: number
  /** Nilai baris Voucher/Golden Ticket yang dikecualikan dari P&L (transparansi). */
  excludedCosts: number
  /** @deprecated — alias cashPrizes (per baris Winner, OM-23). Dulu
   *  dihitung sekali per prizeId; jangan dipakai untuk tampilan baru. */
  prizeCash: number
  /** @deprecated — total biaya P&L lama = goodsCostActual + cashPrizes.
   *  Jangan dipakai untuk tampilan baru. */
  totalCosts: number
  /** @deprecated — alias profitActual (server juga mempertahankannya
   *  sebagai alias). Satu-satunya definisi laba adalah
   *  profitForecast/profitActual di bawah. */
  profit: number
  pendingValue: number
  coupons: AppState['coupons']
  redeemed: number
  /** Kupon event (Golden Ticket / Voucher) pada cakupan ini. */
  eventCoupons: EventCoupon[]
  /** Kupon event yang sudah REDEEMED. */
  eventRedeemed: number
  redemptionRate: number
  byPayment: { method: string; count: number; total: number; share: number }[]
  byPackage: { code: string; name: string; count: number; gross: number; discount: number; total: number; share: number }[]
  monthly: { month: string; income: number; count: number }[]
  avgOrder: number
  /** @deprecated — margin dari profitActual / netIncome (cermin server
   *  marginPct). Jangan dipakai untuk tampilan baru. */
  margin: number
  /** @deprecated — selalu 0 (server menetapkan 0; titik impas tidak lagi
   *  ditampilkan di halaman Keuangan, OC-6). */
  breakEvenRegistrations: number
  /** 'Aktual' bila event sudah final (CLOSED_JUDGING/ANNOUNCED/ARCHIVED), 'Prakiraan' bila masih berjalan. */
  mode: 'Aktual' | 'Prakiraan'
  /** 'Untung' | 'Impas' | 'Rugi' dari profitActual. */
  verdict: 'Untung' | 'Impas' | 'Rugi'
  antiZonk: { count: number; total: number }
  regular: { count: number; total: number }
  /** Total biaya modal non-Voucher/Golden-Ticket SEMUA status (prakiraan). */
  costForecast: number
  /** Total biaya modal non-Voucher/Golden-Ticket status DIBELI/DIBAYAR. */
  costActual: number
  /** Alias costForecast / costActual (nama server: goodsCostForecast /
   *  goodsCostActual). */
  goodsCostForecast: number
  goodsCostActual: number
  /** Nilai baris Voucher/Golden Ticket (semua status) — hanya catatan,
   *  SUDAH tercermin sebagai biaya kupon dari pendaftaran REDEEMED;
   *  menghitungnya lagi = double-count. */
  couponCostExcluded: number
  /** Laba prakiraan = grossIncome − couponCost − cashPrizes − goodsCostForecast. */
  profitForecast: number
  /** Laba aktual = grossIncome − couponCost − cashPrizes − goodsCostActual. */
  profitActual: number
  /** Margin prakiraan (%) = profitForecast / netIncome. */
  marginForecast: number
}

/**
 * Laba/rugi per event — SATU-SATUNYA sumber perhitungan keuangan (dipakai
 * Keuangan + Histori + CSV). Definisi TUNGGAL, sama PERSIS dengan server
 * (`buildFinance_` di Code.gs, OC-5/OC-6/OM-23):
 * - Pendapatan = Σ originalAmount pendaftar BELUM DITOLAK (termasuk
 *   PENDING_VERIFY) — cara KOTOR, bukan bersih.
 * - Biaya kupon = Σ discountAmount pendaftar belum ditolak yang kuponnya
 *   REDEEMED (GT = harga paket penuh, Voucher = jumlah diskon). Kupon
 *   LOCKED belum dihitung; kupon retensi dihitung saat REDEEMED.
 * - Hadiah tunai = Σ cashPrize PER BARIS Winner (bukan per prizeId —
 *   satu peserta boleh menang dua predikat, OM-23).
 * - Biaya barang = Σ totalCost CostItems kecuali kategori Voucher /
 *   Golden Ticket (baris itu hanya catatan — nilainya sudah dihitung
 *   sebagai biaya kupon di atas); prakiraan = semua status, aktual =
 *   status DIBELI/DIBAYAR saja.
 * - totalPrizeValue = cashPrizes + couponCost.
 * - profitForecast = grossIncome − couponCost − cashPrizes − goodsCostForecast.
 * - profitActual = grossIncome − couponCost − cashPrizes − goodsCostActual.
 * Contoh yang harus lolos: GT Rp 30.000 + pemenang Rp 200.000 +
 * operasional Rp 50.000 → laba −Rp 250.000.
 */
export const buildFinance = (state: AppState, eventId = 0): FinanceSummary => {
  const registrations = state.registrations.filter((r) => !eventId || r.eventId === eventId)
  const counted = registrations.filter((r) => r.status !== 'REJECTED')
  const approved = registrations.filter((r) => isApprovedStatus(r.status))
  const pending = registrations.filter((r) => r.status === 'PENDING_VERIFY')
  const winners = state.winners.filter((w) => !eventId || w.eventId === eventId)
  const coupons = state.coupons.filter((c) => !eventId || c.issuedFromEventId === eventId)
  const eventCoupons = (state.eventCoupons ?? []).filter((c) => !eventId || c.eventId === eventId)
  const grossIncome = counted.reduce((s, r) => s + r.originalAmount, 0)
  const discount = approved.reduce((s, r) => s + r.discountAmount, 0)
  const net = approved.reduce((s, r) => s + r.finalAmount, 0)
  // Biaya kupon: hanya pendaftaran belum ditolak yang kuponnya REDEEMED.
  // Cari di kupon event (eventCouponId) dulu, lalu kupon legacy (couponId).
  const eventCouponById = new Map(eventCoupons.map((c) => [c.id, c]))
  const legacyCouponById = new Map(coupons.map((c) => [c.id, c]))
  const couponCost = counted.reduce((s, r) => {
    const eventCoupon = r.eventCouponId ? eventCouponById.get(r.eventCouponId) : undefined
    if (eventCoupon?.status === 'REDEEMED') return s + r.discountAmount
    const legacy = r.couponId ? legacyCouponById.get(r.couponId) : undefined
    if (legacy?.status === 'REDEEMED') return s + r.discountAmount
    return s
  }, 0)
  const promoDiscount = counted.reduce(
    (s, r) => s + (r.specialOfferId ? (r.promoDiscountAmount ?? 0) : 0), 0,
  )
  const netIncome = grossIncome - couponCost - promoDiscount
  const cashPrizes = winners.reduce((s, w) => s + w.cashPrize, 0)
  const totalPrizeValue = cashPrizes + couponCost
  const redeemed = coupons.filter((c) => c.status === 'REDEEMED').length
  const eventRedeemed = eventCoupons.filter((c) => c.status === 'REDEEMED').length

  const costItems = (state.costItems ?? []).filter((c) => !eventId || c.eventId === eventId)
  const spent = costItems.filter((c) => isSpentStatus(c.status))
  const costItemsTotal = spent
    .filter((c) => !isPromoCategory(c.category))
    .reduce((s, c) => s + costTotal(c), 0)
  const excludedCosts = spent
    .filter((c) => isPromoCategory(c.category))
    .reduce((s, c) => s + costTotal(c), 0)
  const plCosts = costItems.filter((c) => !isPromoCategory(c.category))
  const costForecast = plCosts.reduce((s, c) => s + costTotal(c), 0)
  const costActual = plCosts
    .filter((c) => !isPlannedStatus(c.status))
    .reduce((s, c) => s + costTotal(c), 0)
  const couponCostExcluded = costItems
    .filter((c) => isPromoCategory(c.category))
    .reduce((s, c) => s + costTotal(c), 0)
  const profitForecast = grossIncome - couponCost - promoDiscount - cashPrizes - costForecast
  const profitActual = grossIncome - couponCost - promoDiscount - cashPrizes - costActual

  const avgOrder = approved.length ? Math.round(net / approved.length) : 0
  const scopedEvent = eventId ? state.events.find((e) => e.id === eventId) : undefined
  const isFinal = (status: string) => status === 'CLOSED_JUDGING' || status === 'ANNOUNCED' || status === 'ARCHIVED'
  const mode: 'Aktual' | 'Prakiraan' = scopedEvent
    ? (isFinal(scopedEvent.status) ? 'Aktual' : 'Prakiraan')
    : (state.events.length > 0 && state.events.every((e) => isFinal(e.status)) ? 'Aktual' : 'Prakiraan')
  const verdict: 'Untung' | 'Impas' | 'Rugi' = profitActual > 0 ? 'Untung' : profitActual < 0 ? 'Rugi' : 'Impas'

  // Live: metode bayar tak dikenal masuk 'Lainnya'; baris kosong disaring.
  const byPayment = ['QRIS', 'TRANSFER', 'EWALLET', 'Lainnya'].map((method) => {
    const items = approved.filter((r) => (r.paymentMethod ?? 'Lainnya') === method)
    const total = items.reduce((s, r) => s + r.finalAmount, 0)
    return { method, count: items.length, total, share: net ? Math.round((total / net) * 100) : 0 }
  }).filter((row) => row.count > 0)

  const packageMap = new Map<string, { code: string; name: string; count: number; gross: number; discount: number; total: number; share: number }>()
  approved.forEach((r) => {
    const pkg = packageOf(state, r)
    const code = pkg?.packageCode ?? 'LAIN'
    const current = packageMap.get(code) ?? { code, name: pkg?.packageName ?? 'Lainnya', count: 0, gross: 0, discount: 0, total: 0, share: 0 }
    current.count += 1
    current.gross += r.originalAmount
    current.discount += r.discountAmount
    current.total += r.finalAmount
    packageMap.set(code, current)
  })
  const byPackage = [...packageMap.values()].map((p) => ({ ...p, share: net ? Math.round((p.total / net) * 100) : 0 }))

  const monthlyMap = new Map<string, { month: string; income: number; count: number }>()
  approved.forEach((r) => {
    const month = (r.approvedAt ?? r.createdAt).slice(0, 7)
    const current = monthlyMap.get(month) ?? { month, income: 0, count: 0 }
    current.income += r.finalAmount
    current.count += 1
    monthlyMap.set(month, current)
  })
  const monthly = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month))

  const antiItems = approved.filter((r) => isAntiZonk(packageOf(state, r)))
  const regularItems = approved.filter((r) => !isAntiZonk(packageOf(state, r)))
  const allCouponCount = coupons.length + eventCoupons.length
  const allRedeemed = redeemed + eventRedeemed

  return {
    registrations, counted, approved, pending,
    gross: grossIncome, grossIncome, discount, net, netIncome, couponCost, promoDiscount,
    prizes: cashPrizes, cashPrizes, totalPrizeValue,
    costItemsTotal, excludedCosts,
    prizeCash: cashPrizes,
    totalCosts: costActual + cashPrizes,
    profit: profitActual,
    pendingValue: pending.reduce((s, r) => s + r.finalAmount, 0),
    coupons, redeemed, eventCoupons, eventRedeemed,
    redemptionRate: allCouponCount ? Math.round((allRedeemed / allCouponCount) * 100) : 0,
    byPayment, byPackage, monthly,
    avgOrder,
    margin: netIncome ? Math.round((profitActual / netIncome) * 100) : 0,
    breakEvenRegistrations: 0,
    mode, verdict,
    antiZonk: { count: antiItems.length, total: antiItems.reduce((s, r) => s + r.finalAmount, 0) },
    regular: { count: regularItems.length, total: regularItems.reduce((s, r) => s + r.finalAmount, 0) },
    costForecast, costActual, goodsCostForecast: costForecast, goodsCostActual: costActual,
    couponCostExcluded, profitForecast, profitActual,
    marginForecast: netIncome ? Math.round((profitForecast / netIncome) * 100) : 0,
  }
}

export const financeByEvent = (state: AppState) =>
  state.events.map((event) => ({ event, finance: buildFinance(state, event.id) }))

/** Saklar kategori berubah jumlah slot (2026-12-14): qty item buku
 *  biaya yang tertaut hadiah UTAMA dan qty-nya persis jumlah slot lama
 *  ikut menjadi jumlah slot baru (piala per predikat per kategori).
 *  Item lain (giveaway qty tetap, Anti Zonk per peserta, qty manual
 *  yang tidak sama slot lama) tidak disentuh. Harga satuan tetap. */
export const adjustLinkedCostQuantities = (
  costItems: CostItem[], prizes: Prize[], eventId: number, oldSlots: number, newSlots: number,
): CostItem[] => {
  if (oldSlots === newSlots || oldSlots < 1 || newSlots < 1) return costItems
  const mainPrizeIds = new Set(prizes.filter((p) => p.eventId === eventId && p.awardGroup === 'MAIN_CATEGORY').map((p) => p.id))
  return costItems.map((c) => {
    if (c.eventId !== eventId || c.prizeId === undefined || !mainPrizeIds.has(c.prizeId)) return c
    if (c.quantity !== oldSlots) return c
    const quantity = newSlots
    const totalCost = c.unitBasis === 'PER_GRAM'
      ? Math.round(quantity * (c.gramsPerUnit ?? 1) * c.unitCost)
      : quantity * c.unitCost
    return { ...c, quantity, totalCost }
  })
}
