import type { AppState, CostItem, EventCoupon, EventPackage, Prize, Registration } from '../types'
import { deriveCostQtyBasis, effectiveCostQty, effectiveCostRowTotal, type CostQtyContext } from './costBasis'
import { enabledCategoriesOf, isApprovedStatus, prizeCashBreakdown, prizeSlotCount } from './utils'

export const isAntiZonk = (pkg?: EventPackage) => !!pkg?.includesTrophy

export const packageOf = (state: AppState, registration: Registration) =>
  state.events.flatMap((e) => e.packages).find((p) => p.id === registration.packageId)

/** Total satu baris buku biaya dari quantity TERSIMPAN (OM-2).
 *  - PER_GRAM: quantity × gramsPerUnit × unitCost (harga per gram).
 *  - PER_UNIT: quantity × unitCost.
 *  `totalCost` tersimpan TIDAK pernah dipercaya: itu nilai turunan yang
 *  bisa basi setelah round-trip Sheets / quantity diubah jalur lain
 *  (OM-2 emas; live 2026-12-14 quantity Piala Best sudah 3 slot tetapi
 *  totalCost masih total 2 slot sehingga footer tab Biaya Rp150.000
 *  lebih kecil dari jumlah baris tampil). Sama dengan costItemTotal_
 *  di Code.gs. Untuk total yang DITAMPILKAN/dihitung laba pakai
 *  effectiveCostItemTotal di bawah (jumlah efektif basis). */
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
  return c.quantity * c.unitCost
}

/** Konteks jumlah otomatis satu baris biaya dari state: slot hadiah
 *  tertaut (kategori aktif eventnya) + pembeli paket Anti Zonk terkait
 *  (pendaftaran belum ditolak, kaki piala cocok — definisi sama dengan
 *  peserta terhitung di buildFinance). */
export const costQtyContextOf = (state: AppState, c: CostItem): CostQtyContext => {
  const prize = c.prizeId !== undefined ? (state.prizes ?? []).find((p) => String(p.id) === String(c.prizeId)) : undefined
  const ev = state.events.find((e) => e.id === c.eventId)
  const kaki = /2\s*kaki/i.test(c.name) ? '2' : /1\s*kaki/i.test(c.name) ? '1' : ''
  const packageBuyers = state.registrations.filter((r) => {
    if (r.eventId !== c.eventId || r.status === 'REJECTED') return false
    const pkg = packageOf(state, r)
    if (!pkg?.includesTrophy) return false
    if (!kaki) return true
    const pkgKaki = pkg.trophyType === '2_LEGS' || /2\s*kaki/i.test(pkg.trophyText ?? '') ? '2' : '1'
    return pkgKaki === kaki
  }).length
  return {
    prizeSlots: prize ? prizeSlotCount(prize, ev ? enabledCategoriesOf(ev) : undefined) : undefined,
    packageBuyers,
  }
}

/** Jumlah efektif satu baris biaya untuk eventnya (basis + timpaan). */
export const effectiveCostItemQty = (state: AppState, c: CostItem): number => {
  const prize = c.prizeId !== undefined ? (state.prizes ?? []).find((p) => String(p.id) === String(c.prizeId)) : undefined
  return effectiveCostQty(deriveCostQtyBasis(c, prize), c, costQtyContextOf(state, c))
}

/** SATU sumber kebenaran total baris buku modal: jumlah efektif basis
 *  × harga satuan. Baris tampil tab Biaya, footer totalnya, laba
 *  prakiraan/aktual, dan laporan semua menjumlah nilai ini — tidak
 *  ada lagi total dari quantity/totalCost tersimpan yang basi. */
export const effectiveCostItemTotal = (state: AppState, c: CostItem): number => {
  const prize = c.prizeId !== undefined ? (state.prizes ?? []).find((p) => String(p.id) === String(c.prizeId)) : undefined
  return effectiveCostRowTotal(deriveCostQtyBasis(c, prize), c, costQtyContextOf(state, c))
}

/** Pembacaan defensif dua bentuk (jembatan migrasi F1): data runtime
 *  (seed/test) masih berbentuk lt2 lama (kategori/status Indonesia,
 *  tanpa totalCost, Prize.name/cash, id string), sedangkan tipe kini
 *  berbentuk live. Setelah seed/gasMap termigrasi ke bentuk live,
 *  fallback lama di bawah bisa dihapus. */
const isPromoCategory = (category: string) =>
  category === 'VOUCHER' || category === 'GOLDEN_TICKET'
  || category === 'Voucher' || category === 'Golden Ticket'
const isSpentStatus = (status: string) =>
  status === 'DIBELI' || status === 'DIBAYAR'
  || status === 'Sudah dibeli' || status === 'Sudah dibayar'
const isPlannedStatus = (status: string) => status === 'RENCANA' || status === 'Rencana'

/** Satu baris Laporan Laba Rugi (Income Statement). forecast = prakiraan
 *  komitmen penuh (hadiah tunai semua slot + semua biaya buku modal);
 *  actual = yang sudah terjadi (pemenang ditetapkan + biaya dibeli/dibayar). */
export interface IncomeStatementRow {
  key: string
  label: string
  kind: 'revenue' | 'deduction' | 'subtotal' | 'cogs' | 'opex' | 'profit'
  forecast: number
  actual: number
  note?: string
}

export interface PackageMarginRow {
  packageId: number
  code: string
  name: string
  price: number
  /** Biaya modal langsung per peserta (piala Anti Zonk + ongkir bila ada barisnya). */
  directCost: number
  directCostLabel: string
  margin: number
  marginPct: number
  sold: number
  sharePct: number
  /** Harga modal langsung belum diisi (Rp0) padahal paket berpiala. */
  costMissing: boolean
}

export interface BreakEvenScenario {
  key: 'mix' | 'regular' | 'antiZonkPromo'
  label: string
  /** Kontribusi per peserta = pendapatan bersih rata-rata − biaya variabel. */
  contributionPerParticipant: number
  avgNetPrice: number
  /** Nilai eksak (belum dibulatkan) untuk rumus hidup Excel — hasil
   *  formula titik impas harus sama persis dengan angka webapp. */
  avgNetPriceExact: number
  variablePerParticipantExact: number
  /** Peserta berbayar minimal agar impas; null bila kontribusi ≤ 0. */
  participants: number | null
  revenueAtBreakEven: number | null
  note: string
}

/** Lapisan bisnis/akuntansi di atas definisi inti buildFinance
 *  (keputusan Owner 2026-12-14: keuangan intuitif + bahasa akuntansi).
 *  Angka inti (grossIncome/couponCost/profitForecast lama) TIDAK berubah
 *  dan tetap sama dengan server; lapisan ini menyusunnya menjadi KPI,
 *  laba rugi, titik impas, margin paket, dan arus kas. Perbedaan
 *  penting: prakiraan bisnis mengasumsikan hadiah tunai PENUH semua
 *  slot kategori aktif (komitmen), bukan hanya pemenang yang sudah
 *  ditetapkan — jadi sebelum pengumuman angkanya jujur, tidak terlihat
 *  untung semu. Cermin server: field business* di buildFinance_ Code.gs. */
export interface BusinessFinance {
  grossRevenue: number
  discountTotal: number
  netRevenue: number
  /** Komitmen hadiah tunai penuh semua slot (prakiraan). */
  cashPrizeCommitment: number
  cashPrizeActual: number
  cogsForecast: number
  cogsActual: number
  grossProfitForecast: number
  grossProfitActual: number
  grossMarginForecastPct: number
  grossMarginActualPct: number
  opexForecast: number
  opexActual: number
  netProfitForecast: number
  netProfitActual: number
  netMarginForecastPct: number
  netMarginActualPct: number
  /** Laba yang dipakai untuk verdict: aktual bila event final, prakiraan komitmen penuh bila masih berjalan. */
  headlineProfit: number
  headlineMarginPct: number
  headlineVerdict: 'Untung' | 'Impas' | 'Rugi'
  paidParticipants: number
  countedParticipants: number
  pendingParticipants: number
  rejectedParticipants: number
  /** Disetujui / semua pendaftaran (%). */
  verificationConversionPct: number
  /** Pendapatan bersih rata-rata per peserta berbayar. */
  arpu: number
  avgGrossTicket: number
  incomeStatement: IncomeStatementRow[]
  packageMargins: PackageMarginRow[]
  fixedCosts: number
  breakEven: BreakEvenScenario[]
  /** Skenario bauran sekarang: peserta tambahan menuju impas + progres. */
  breakEvenRemaining: number | null
  breakEvenProgressPct: number
  cashflowDaily: { date: string; inflow: number; count: number; cumulative: number }[]
  cashInVerified: number
  cashOutRealized: number
  /** Saldo kas berjalan = uang masuk terverifikasi − biaya terealisasi − hadiah tunai pemenang. */
  cashBalance: number
  /** Kewajiban hadiah tunai yang belum dibayar (komitmen − pemenang). */
  cashPrizePayable: number
  announcementDate?: string
  /** Peringatan jujur: harga modal belum diisi dsb. Laba tidak bisa dipercaya penuh bila ada. */
  warnings: string[]
  reliable: boolean
}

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
  /** KPI + laba rugi + titik impas + margin paket + arus kas (2026-12-14). */
  business: BusinessFinance
}

/** Nama metode pembayaran ASLI satu pendaftaran untuk arus kas:
 *  1) label metode dari paymentMethodId (daftar metode Owner),
 *  2) paymentMethodLabel tersimpan di pendaftaran (jalur GAS: id tidak
 *     disimpan, hanya kind + label — mis. "DANA" / "BNI"),
 *  3) kind paymentMethod dipetakan (QRIS/EWALLET/TRANSFER) atau nilai
 *     mentahnya bila sudah berupa nama (mis. "DANA").
 *  "Lainnya" hanya bila ketiganya kosong/tidak dikenal. Dulu byPayment
 *  mencocokkan paymentMethod persis ke ['QRIS','TRANSFER','EWALLET'] —
 *  DANA/BNI tampil sebagai kode kind atau hilang/"Lainnya". */
export const paymentMethodLabelOf = (state: AppState, r: Registration): string => {
  const byId = r.paymentMethodId != null && r.paymentMethodId !== ''
    ? (state.paymentMethods ?? []).find((m) => String(m.id) === String(r.paymentMethodId))
    : undefined
  const rawLabel = (byId?.label ?? r.paymentMethodLabel ?? '').trim()
  const kind = (byId?.methodType ?? r.paymentMethod ?? '').trim()
  if (/qris/i.test(rawLabel) || kind.toUpperCase() === 'QRIS') return 'QRIS'
  if (rawLabel && rawLabel.toLowerCase() !== 'lainnya') return rawLabel
  const upper = kind.toUpperCase()
  if (upper === 'EWALLET' || upper === 'E-WALLET') return 'E-Wallet'
  if (upper === 'TRANSFER') return 'Transfer Bank'
  if (kind && kind.toLowerCase() !== 'lainnya') return kind
  return 'Lainnya'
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
  const cashPrizes = winners.filter((w) => w.prizeChoice !== 'TROPHY').reduce((s, w) => s + w.cashPrize, 0)
  const totalPrizeValue = cashPrizes + couponCost
  const redeemed = coupons.filter((c) => c.status === 'REDEEMED').length
  const eventRedeemed = eventCoupons.filter((c) => c.status === 'REDEEMED').length

  const costItems = (state.costItems ?? []).filter((c) => !eventId || c.eventId === eventId)
  const spent = costItems.filter((c) => isSpentStatus(c.status))
  const costItemsTotal = spent
    .filter((c) => !isPromoCategory(c.category))
    .reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  const excludedCosts = spent
    .filter((c) => isPromoCategory(c.category))
    .reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  const plCosts = costItems.filter((c) => !isPromoCategory(c.category))
  const costForecast = plCosts.reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  const costActual = plCosts
    .filter((c) => !isPlannedStatus(c.status))
    .reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  const couponCostExcluded = costItems
    .filter((c) => isPromoCategory(c.category))
    .reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  // Tukar piala: pemenang Harapan/Favorite memilih Piala 1 Kaki —
  // uang tunainya tidak keluar, modalnya harga katalog piala itu.
  const swappedWinners = winners.filter((w) => w.prizeChoice === 'TROPHY')
  const swapTrophyUnit = (eventIdForSwap: number) => {
    const row = (state.costItems ?? []).find((c) => c.eventId === eventIdForSwap && /piala 1 kaki/i.test(c.name) && c.category === 'PIALA')
      ?? (state.costItems ?? []).find((c) => c.eventId === eventIdForSwap && /piala 1 kaki/i.test(c.name))
    return row?.unitCost ?? 0
  }
  const swapTrophyCost = swappedWinners.reduce((s, w) => s + swapTrophyUnit(w.eventId), 0)
  const swapCashSaved = swappedWinners.reduce((s, w) => {
    const prize = (state.prizes ?? []).find((p) => Number(p.id) === Number(w.prizeId))
    return s + (prize?.cashAmount ?? w.cashPrize ?? 0)
  }, 0)
  const profitForecast = grossIncome - couponCost - promoDiscount - cashPrizes - costForecast - swapTrophyCost
  const profitActual = grossIncome - couponCost - promoDiscount - cashPrizes - costActual - swapTrophyCost

  const avgOrder = approved.length ? Math.round(net / approved.length) : 0
  const scopedEvent = eventId ? state.events.find((e) => e.id === eventId) : undefined
  const isFinal = (status: string) => status === 'CLOSED_JUDGING' || status === 'ANNOUNCED' || status === 'ARCHIVED'
  const mode: 'Aktual' | 'Prakiraan' = scopedEvent
    ? (isFinal(scopedEvent.status) ? 'Aktual' : 'Prakiraan')
    : (state.events.length > 0 && state.events.every((e) => isFinal(e.status)) ? 'Aktual' : 'Prakiraan')
  const verdict: 'Untung' | 'Impas' | 'Rugi' = profitActual > 0 ? 'Untung' : profitActual < 0 ? 'Rugi' : 'Impas'

  // Metode pembayaran per nama asli (QRIS/DANA/BNI/…) — semua transaksi
  // terverifikasi terhitung, jumlahnya sama dengan pendapatan bersih
  // terverifikasi; 'Lainnya' hanya sisa yang benar-benar tak dikenal.
  const paymentMap = new Map<string, { method: string; count: number; total: number; share: number }>()
  approved.forEach((r) => {
    const method = paymentMethodLabelOf(state, r)
    const cur = paymentMap.get(method) ?? { method, count: 0, total: 0, share: 0 }
    cur.count += 1
    cur.total += r.finalAmount
    paymentMap.set(method, cur)
  })
  const paymentOrder = (m: string) => (m === 'QRIS' ? 0 : m === 'DANA' ? 1 : m === 'BNI' ? 2 : m === 'Lainnya' ? 99 : 50)
  const byPayment = [...paymentMap.values()]
    .map((row) => ({ ...row, share: net ? Math.round((row.total / net) * 100) : 0 }))
    .sort((a, b) => paymentOrder(a.method) - paymentOrder(b.method) || b.total - a.total)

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

  // ===== Lapisan bisnis/akuntansi (2026-12-14) =====
  const pct1 = (num: number, den: number) => (den ? Math.round((num / den) * 1000) / 10 : 0)
  const scopedEvents = eventId ? state.events.filter((e) => e.id === eventId) : state.events
  const scopedPrizes = (state.prizes ?? []).filter((p) => !eventId || p.eventId === eventId)
  // Komitmen tunai penuh: hadiah utama per slot kategori aktif eventnya
  // + hadiah giveaway tunai (sekali). Tidak pernah di bawah tunai pemenang.
  const cashCommitmentRaw = scopedEvents.reduce((s, ev) => {
    const evPrizes = scopedPrizes.filter((p) => p.eventId === ev.id)
    const main = prizeCashBreakdown(evPrizes, enabledCategoriesOf(ev)).reduce((a, b) => a + b.totalCash, 0)
    const giveaway = evPrizes.filter((p) => p.awardGroup === 'GIVEAWAY_LUCKY').reduce((a, p) => a + p.cashAmount, 0)
    return s + main + giveaway
  }, 0)
  const cashPrizeCommitment = Math.max(cashCommitmentRaw - swapCashSaved, cashPrizes)

  // Klasifikasi biaya: OPERASIONAL + LAINNYA = beban operasional;
  // PIALA_ANTI_ZONK = biaya variabel per peserta Anti Zonk (qty baris
  // hanya penanda 1 — biaya sebenarnya unit × jumlah peserta paketnya);
  // sisanya (piala pemenang, sertifikat, medali, emas) = HPP tetap.
  // Voucher/Golden Ticket tetap dikecualikan (sudah sebagai diskon kupon).
  const isOpex = (c: CostItem) => c.category === 'OPERASIONAL' || c.category === 'LAINNYA'
  const isAzCost = (c: CostItem) => c.category === 'PIALA_ANTI_ZONK'
  const plItems = costItems.filter((c) => !isPromoCategory(c.category))
  const sumItems = (items: CostItem[]) => items.reduce((s, c) => s + effectiveCostItemTotal(state, c), 0)
  const fixedCogsItems = plItems.filter((c) => !isOpex(c) && !isAzCost(c))
  const opexItems = plItems.filter(isOpex)
  const azCostItems = plItems.filter(isAzCost)
  const fixedCogsForecast = sumItems(fixedCogsItems)
  const fixedCogsActual = sumItems(fixedCogsItems.filter((c) => !isPlannedStatus(c.status)))
  const opexForecast = sumItems(opexItems)
  const opexActual = sumItems(opexItems.filter((c) => !isPlannedStatus(c.status)))

  const scopedPackages = scopedEvents.flatMap((e) => e.packages)
  const azUnitFor = (pkg?: EventPackage): { unit: number; label: string; missing: boolean } => {
    if (!pkg?.includesTrophy) return { unit: 0, label: 'Tanpa piala', missing: false }
    const kaki = pkg.trophyType === '2_LEGS' || /2\s*kaki/i.test(pkg.trophyText ?? '') ? '2' : '1'
    const row = azCostItems.find((c) => c.eventId === pkg.eventId && c.name.includes(`${kaki} Kaki`))
      ?? azCostItems.find((c) => c.eventId === pkg.eventId)
    if (!row) return { unit: 0, label: `Piala ${kaki} Kaki — baris modal belum ada`, missing: true }
    return { unit: row.unitCost, label: row.name, missing: row.unitCost === 0 }
  }
  const shippingUnitFor = (pkg?: EventPackage): number => {
    if (!pkg?.includesTrophy) return 0
    const row = plItems.find((c) => c.eventId === pkg.eventId && /ongkir|ongkos kirim|pengiriman/i.test(c.name))
    return row ? row.unitCost : 0
  }
  const directCostFor = (pkg?: EventPackage) => {
    const az = azUnitFor(pkg)
    const ship = shippingUnitFor(pkg)
    return { total: az.unit + ship, label: ship ? `${az.label} + ongkir` : az.label, missing: az.missing }
  }
  // Biaya Anti Zonk prakiraan = jumlah total EFEKTIF barisnya (pembeli
  // paket x harga satuan, atau timpaan jumlah Owner) — sama persis
  // dengan baris tampil + footer tab Biaya. Menghitung ulang per
  // peserta di sini membuat laba bisa beda dari total buku modal
  // (timpaan jumlah, baris kaki lain) atau dobel dengan baris ongkir
  // yang sudah terhitung di HPP tetap/operasional.
  const azVariableForecast = sumItems(azCostItems)
  const azVariableActual = sumItems(azCostItems.filter((c) => !isPlannedStatus(c.status)))

  const cogsForecast = cashPrizeCommitment + fixedCogsForecast + azVariableForecast + swapTrophyCost
  const cogsActual = cashPrizes + fixedCogsActual + azVariableActual + swapTrophyCost
  const grossProfitForecast = netIncome - cogsForecast
  const grossProfitActual = netIncome - cogsActual
  const netProfitForecast = grossProfitForecast - opexForecast
  const netProfitActual = grossProfitActual - opexActual
  const headlineProfit = mode === 'Aktual' ? netProfitActual : netProfitForecast
  const headlineMarginPct = pct1(headlineProfit, netIncome)

  const paidParticipants = approved.length
  const rejectedParticipants = registrations.filter((r) => r.status === 'REJECTED').length

  const packageMargins: PackageMarginRow[] = scopedPackages
    .filter((p) => p.isActive || counted.some((r) => r.packageId === p.id))
    .sort((a, b) => a.eventId - b.eventId || a.sortOrder - b.sortOrder)
    .map((p) => {
      const direct = directCostFor(p)
      const sold = counted.filter((r) => r.packageId === p.id).length
      return {
        packageId: p.id, code: p.packageCode, name: p.packageName, price: p.price,
        directCost: direct.total, directCostLabel: direct.label,
        margin: p.price - direct.total, marginPct: pct1(p.price - direct.total, p.price),
        sold, sharePct: pct1(sold, counted.length), costMissing: direct.missing,
      }
    })

  // Titik impas: biaya tetap komitmen penuh dibagi kontribusi per peserta.
  const fixedCosts = cashPrizeCommitment + fixedCogsForecast + opexForecast
  const activePackages = scopedPackages.filter((p) => p.isActive)
  const cheapestRegular = activePackages.filter((p) => !p.includesTrophy).sort((a, b) => a.price - b.price)[0]
  const cheapestAz = activePackages.filter((p) => p.includesTrophy).sort((a, b) => a.price - b.price)[0]
  const azPromo = (state.specialOffers ?? [])
    .filter((o) => (!eventId || o.eventId === eventId) && cheapestAz && (o.packageId === cheapestAz.id || o.packageCode === cheapestAz.packageCode))
    .sort((a, b) => a.promoPrice - b.promoPrice)[0]
  const mixAvgNet = counted.length ? netIncome / counted.length : 0
  const mixAvgVariable = counted.length ? azVariableForecast / counted.length : 0
  const bepScenario = (
    key: BreakEvenScenario['key'], label: string, avgNetPrice: number, variable: number, note: string,
  ): BreakEvenScenario => {
    const contribution = Math.round(avgNetPrice - variable)
    const participants = contribution > 0 ? Math.ceil(fixedCosts / contribution) : null
    return {
      key, label, contributionPerParticipant: contribution,
      avgNetPrice: Math.round(avgNetPrice),
      avgNetPriceExact: avgNetPrice, variablePerParticipantExact: variable,
      participants,
      revenueAtBreakEven: participants === null ? null : Math.round(participants * avgNetPrice),
      note,
    }
  }
  const breakEven: BreakEvenScenario[] = [
    bepScenario('mix', 'Bauran paket saat ini', mixAvgNet, mixAvgVariable,
      counted.length ? `Rata-rata ${counted.length} peserta yang sudah masuk` : 'Belum ada peserta — isi setelah pendaftaran masuk'),
    ...(cheapestRegular ? [bepScenario('regular', `Semua ${cheapestRegular.packageName}`, cheapestRegular.price, 0,
      'Skenario terberat: semua peserta ambil paket termurah tanpa piala')] : []),
    ...(cheapestAz ? [bepScenario('antiZonkPromo',
      azPromo ? `Semua Anti Zonk promo (${azPromo.title})` : `Semua ${cheapestAz.packageName}`,
      azPromo ? azPromo.promoPrice : cheapestAz.price, directCostFor(cheapestAz).total,
      azPromo ? 'Harga promo yang sedang berjalan, sesudah modal piala' : 'Harga normal Anti Zonk termurah, sesudah modal piala')] : []),
  ]
  const mixBep = breakEven[0].participants
  const breakEvenRemaining = mixBep === null ? null : Math.max(0, mixBep - counted.length)
  const breakEvenProgressPct = mixBep ? Math.min(100, pct1(counted.length, mixBep)) : 0

  // Arus kas: uang masuk terverifikasi per hari + saldo berjalan.
  const dailyMap = new Map<string, { inflow: number; count: number }>()
  approved.forEach((r) => {
    const date = (r.approvedAt ?? r.createdAt).slice(0, 10)
    const cur = dailyMap.get(date) ?? { inflow: 0, count: 0 }
    cur.inflow += r.finalAmount
    cur.count += 1
    dailyMap.set(date, cur)
  })
  let cumulative = 0
  const cashflowDaily = [...dailyMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => {
    cumulative += v.inflow
    return { date, inflow: v.inflow, count: v.count, cumulative }
  })
  const cashInVerified = net
  const cashOutRealized = fixedCogsActual + opexActual + azVariableActual
  const cashBalance = cashInVerified - cashOutRealized - cashPrizes

  const zeroCostItems = plItems.filter((c) => c.unitCost === 0)
  const warnings: string[] = []
  if (plItems.length === 0) warnings.push('Buku modal kosong — laba terlihat lebih besar dari sebenarnya. Isi harga modal piala, piagam, dan operasional di tab Biaya.')
  else if (zeroCostItems.length) warnings.push(`${zeroCostItems.length} item buku modal harga modalnya masih Rp0 (${zeroCostItems.slice(0, 3).map((c) => c.name).join(', ')}${zeroCostItems.length > 3 ? ', …' : ''}) — laba belum bisa dipercaya penuh sampai harga modalnya diisi.`)
  if (counted.length > 0 && pending.length > 0) warnings.push(`${pending.length} pendaftaran menunggu verifikasi ikut dihitung di pendapatan prakiraan; arus kas hanya menghitung yang sudah terverifikasi.`)

  const incomeStatement: IncomeStatementRow[] = [
    { key: 'gross', label: 'Pendapatan Kotor (Gross Revenue)', kind: 'revenue', forecast: grossIncome, actual: grossIncome, note: `${counted.length} peserta dihitung (belum ditolak), harga paket penuh` },
    { key: 'coupon', label: 'Diskon Kupon — Golden Ticket & Voucher', kind: 'deduction', forecast: couponCost, actual: couponCost, note: 'Kupon yang sudah ditebus; nilai hadiah dari event sebelumnya' },
    { key: 'promo', label: 'Diskon Promo (Special Offer)', kind: 'deduction', forecast: promoDiscount, actual: promoDiscount },
    { key: 'net', label: 'Pendapatan Bersih (Net Revenue)', kind: 'subtotal', forecast: netIncome, actual: netIncome },
    { key: 'cash', label: 'Hadiah Tunai per Predikat', kind: 'cogs', forecast: cashPrizeCommitment, actual: cashPrizes, note: 'Prakiraan = komitmen penuh semua slot kategori aktif' },
    { key: 'goods', label: 'Piala Pemenang, Piagam & Giveaway', kind: 'cogs', forecast: fixedCogsForecast, actual: fixedCogsActual, note: 'Dari buku modal (selain Anti Zonk & operasional)' },
    { key: 'az', label: 'Piala Anti Zonk (per peserta)', kind: 'cogs', forecast: azVariableForecast, actual: azVariableActual, note: 'Modal piala × peserta paket Anti Zonk' },
    { key: 'cogs', label: 'Total HPP (COGS)', kind: 'subtotal', forecast: cogsForecast, actual: cogsActual },
    { key: 'grossProfit', label: 'Laba Kotor (Gross Profit)', kind: 'subtotal', forecast: grossProfitForecast, actual: grossProfitActual },
    { key: 'opex', label: 'Beban Operasional (Operating Expenses)', kind: 'opex', forecast: opexForecast, actual: opexActual },
    { key: 'netProfit', label: 'Laba Bersih (Net Profit)', kind: 'profit', forecast: netProfitForecast, actual: netProfitActual },
  ]

  const business: BusinessFinance = {
    grossRevenue: grossIncome,
    discountTotal: couponCost + promoDiscount,
    netRevenue: netIncome,
    cashPrizeCommitment, cashPrizeActual: cashPrizes,
    cogsForecast, cogsActual,
    grossProfitForecast, grossProfitActual,
    grossMarginForecastPct: pct1(grossProfitForecast, netIncome),
    grossMarginActualPct: pct1(grossProfitActual, netIncome),
    opexForecast, opexActual,
    netProfitForecast, netProfitActual,
    netMarginForecastPct: pct1(netProfitForecast, netIncome),
    netMarginActualPct: pct1(netProfitActual, netIncome),
    headlineProfit, headlineMarginPct,
    headlineVerdict: headlineProfit > 0 ? 'Untung' : headlineProfit < 0 ? 'Rugi' : 'Impas',
    paidParticipants, countedParticipants: counted.length,
    pendingParticipants: pending.length, rejectedParticipants,
    verificationConversionPct: pct1(paidParticipants, registrations.length),
    arpu: paidParticipants ? Math.round(netIncome / paidParticipants) : 0,
    avgGrossTicket: counted.length ? Math.round(grossIncome / counted.length) : 0,
    incomeStatement, packageMargins, fixedCosts, breakEven,
    breakEvenRemaining, breakEvenProgressPct,
    cashflowDaily, cashInVerified, cashOutRealized, cashBalance,
    cashPrizePayable: Math.max(0, cashPrizeCommitment - cashPrizes),
    announcementDate: scopedEvent?.announcementDate,
    warnings, reliable: zeroCostItems.length === 0 && plItems.length > 0,
  }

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
    business,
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
