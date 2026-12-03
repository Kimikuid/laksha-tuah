import type { AppState, EventPackage, Registration } from '../types'
import { isApprovedStatus } from './utils'

export const isAntiZonk = (pkg?: EventPackage) => !!pkg?.includesTrophy

export const packageOf = (state: AppState, registration: Registration) =>
  state.events.flatMap((e) => e.packages).find((p) => p.id === registration.packageId)

export interface FinanceSummary {
  registrations: Registration[]
  approved: Registration[]
  pending: Registration[]
  gross: number
  discount: number
  net: number
  /** Jumlah cashPrize pemenang (legacy) — total hadiah tunai yang tercatat di Winner. */
  prizes: number
  /** Total biaya buku biaya yang sudah dibeli/dibayar, TANPA kategori Voucher/Golden Ticket. */
  costItemsTotal: number
  /** Nilai baris Voucher/Golden Ticket yang dikecualikan dari P&L (transparansi). */
  excludedCosts: number
  /** Hadiah tunai hadiah (Prize) yang sudah ada pemenangnya — tanpa hitung ganda. */
  prizeCash: number
  /** Total biaya P&L = costItemsTotal + prizeCash. */
  totalCosts: number
  /** Laba bersih P&L = omzet bersih − total biaya. */
  profit: number
  pendingValue: number
  coupons: AppState['coupons']
  redeemed: number
  redemptionRate: number
  byPayment: { method: string; count: number; total: number; share: number }[]
  byPackage: { code: string; name: string; count: number; gross: number; discount: number; total: number; share: number }[]
  monthly: { month: string; income: number; count: number }[]
  avgOrder: number
  margin: number
  /** Jumlah pendaftar (pada rata-rata order saat ini) agar biaya tertutup. */
  breakEvenRegistrations: number
  /** 'Aktual' bila event sudah final (CLOSED_JUDGING/ANNOUNCED/ARCHIVED), 'Prakiraan' bila masih berjalan. */
  mode: 'Aktual' | 'Prakiraan'
  /** 'Untung' | 'Impas' | 'Rugi' dari profit. */
  verdict: 'Untung' | 'Impas' | 'Rugi'
  antiZonk: { count: number; total: number }
  regular: { count: number; total: number }
}

/**
 * Laba/rugi per event — SATU-SATUNYA sumber perhitungan keuangan (dipakai
 * Keuangan + Histori). Aturan:
 * - Pemasukan = omzet bersih pendaftar disetujui (kotor − diskon kupon).
 * - Biaya = baris buku biaya berstatus 'Sudah dibeli'/'Sudah dibayar',
 *   KECUALI kategori 'Voucher' dan 'Golden Ticket' (nilai promo itu sudah
 *   tercermin sebagai diskon di pemasukan — jangan dihitung dua kali).
 * - Hadiah tunai (Prize.cash) dihitung sebagai biaya HANYA bila sudah ada
 *   pemenang untuk hadiah itu; satu hadiah dihitung maksimal sekali meski
 *   ada beberapa pemenang dengan nama hadiah sama. Pemenang lama tanpa
 *   baris Prize memakai Winner.cashPrize-nya.
 * - Baris biaya yang terkait hadiah (prizeId) dihitung sekali sebagai
 *   biayanya sendiri; tidak ada penjumlahan ganda dengan hadiah tunai.
 */
export const buildFinance = (state: AppState, eventId = 0): FinanceSummary => {
  const registrations = state.registrations.filter((r) => !eventId || r.eventId === eventId)
  const approved = registrations.filter((r) => isApprovedStatus(r.status))
  const pending = registrations.filter((r) => r.status === 'PENDING_VERIFY')
  const winners = state.winners.filter((w) => !eventId || w.eventId === eventId)
  const coupons = state.coupons.filter((c) => !eventId || c.issuedFromEventId === eventId)
  const gross = approved.reduce((s, r) => s + r.originalAmount, 0)
  const discount = approved.reduce((s, r) => s + r.discountAmount, 0)
  const net = approved.reduce((s, r) => s + r.finalAmount, 0)
  const prizes = winners.reduce((s, w) => s + w.cashPrize, 0)
  const redeemed = coupons.filter((c) => c.status === 'REDEEMED').length

  const costItems = (state.costItems ?? []).filter((c) => !eventId || c.eventId === eventId)
  const spent = costItems.filter((c) => c.status === 'Sudah dibeli' || c.status === 'Sudah dibayar')
  const costTotal = (c: { quantity: number; unitCost: number }) => c.quantity * c.unitCost
  const costItemsTotal = spent
    .filter((c) => c.category !== 'Voucher' && c.category !== 'Golden Ticket')
    .reduce((s, c) => s + costTotal(c), 0)
  const excludedCosts = spent
    .filter((c) => c.category === 'Voucher' || c.category === 'Golden Ticket')
    .reduce((s, c) => s + costTotal(c), 0)

  const prizesForEvent = (state.prizes ?? []).filter((p) => !eventId || p.eventId === eventId)
  const countedPrizeIds = new Set<string>()
  let prizeCash = 0
  for (const w of winners) {
    const prize = prizesForEvent.find((p) => p.id === w.prizeId)
      ?? prizesForEvent.find((p) => p.name === w.awardTitle)
    if (prize) {
      if (!countedPrizeIds.has(prize.id)) {
        countedPrizeIds.add(prize.id)
        prizeCash += prize.cash
      }
    } else {
      prizeCash += w.cashPrize
    }
  }
  const totalCosts = costItemsTotal + prizeCash
  const profit = net - totalCosts
  const avgOrder = approved.length ? Math.round(net / approved.length) : 0
  const scopedEvent = eventId ? state.events.find((e) => e.id === eventId) : undefined
  const isFinal = (status: string) => status === 'CLOSED_JUDGING' || status === 'ANNOUNCED' || status === 'ARCHIVED'
  const mode: 'Aktual' | 'Prakiraan' = scopedEvent
    ? (isFinal(scopedEvent.status) ? 'Aktual' : 'Prakiraan')
    : (state.events.length > 0 && state.events.every((e) => isFinal(e.status)) ? 'Aktual' : 'Prakiraan')
  const verdict: 'Untung' | 'Impas' | 'Rugi' = profit > 0 ? 'Untung' : profit < 0 ? 'Rugi' : 'Impas'

  const byPayment = ['QRIS', 'TRANSFER', 'EWALLET'].map((method) => {
    const items = approved.filter((r) => (r.paymentMethod ?? 'QRIS') === method)
    const total = items.reduce((s, r) => s + r.finalAmount, 0)
    return { method, count: items.length, total, share: net ? Math.round((total / net) * 100) : 0 }
  })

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

  return {
    registrations, approved, pending, gross, discount, net, prizes,
    costItemsTotal, excludedCosts, prizeCash, totalCosts,
    profit,
    pendingValue: pending.reduce((s, r) => s + r.finalAmount, 0),
    coupons, redeemed,
    redemptionRate: coupons.length ? Math.round((redeemed / coupons.length) * 100) : 0,
    byPayment, byPackage, monthly,
    avgOrder,
    margin: net ? Math.round((profit / net) * 100) : 0,
    breakEvenRegistrations: avgOrder > 0 ? Math.ceil(totalCosts / avgOrder) : 0,
    mode, verdict,
    antiZonk: { count: antiItems.length, total: antiItems.reduce((s, r) => s + r.finalAmount, 0) },
    regular: { count: regularItems.length, total: regularItems.reduce((s, r) => s + r.finalAmount, 0) },
  }
}

export const financeByEvent = (state: AppState) =>
  state.events.map((event) => ({ event, finance: buildFinance(state, event.id) }))
