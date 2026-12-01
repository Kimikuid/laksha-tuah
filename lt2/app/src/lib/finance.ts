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
  prizes: number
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
  antiZonk: { count: number; total: number }
  regular: { count: number; total: number }
}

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
    profit: net - prizes,
    pendingValue: pending.reduce((s, r) => s + r.finalAmount, 0),
    coupons, redeemed,
    redemptionRate: coupons.length ? Math.round((redeemed / coupons.length) * 100) : 0,
    byPayment, byPackage, monthly,
    avgOrder: approved.length ? Math.round(net / approved.length) : 0,
    margin: net ? Math.round(((net - prizes) / net) * 100) : 0,
    antiZonk: { count: antiItems.length, total: antiItems.reduce((s, r) => s + r.finalAmount, 0) },
    regular: { count: regularItems.length, total: regularItems.reduce((s, r) => s + r.finalAmount, 0) },
  }
}

export const financeByEvent = (state: AppState) =>
  state.events.map((event) => ({ event, finance: buildFinance(state, event.id) }))
