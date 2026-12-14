import { buildFinance, catalogUsage, packageOf, paymentMethodLabelOf, type FinanceSummary } from './finance'
import { categoryLabel, formatDate } from './utils'
import type { AppState, ContestEvent, CostItem, Registration, Winner } from '../types'

/**
 * Model data Laporan Keuangan — SATU-SATUNYA tempat laporan dirakit.
 *
 * Semua angka uang berasal dari `buildFinance` (definisi tunggal, sama
 * dengan server) dan total efektif buku modal; file ini TIDAK menghitung ulang
 * rumus keuangan apa pun — hanya menyusun baris tampilannya (nama paket,
 * nama pemenang, label event) untuk halaman laporan, CSV, dan Excel.
 */

export interface LaporanTransactionRow {
  eventLabel: string
  name: string
  participantNumber?: number
  category: string
  packageName: string
  method: string
  date: string
  status: string
  original: number
  discount: number
  total: number
}

export interface LaporanCostRow {
  item: CostItem
  prizeTitle?: string
  /** Jumlah efektif untuk event ini (basis), bukan quantity tersimpan. */
  qty: number
  /** Total efektif baris — sama dengan tab Biaya & laba. */
  total: number
  /** Baris Voucher / Golden Ticket TIDAK masuk hitung laba — nilainya
   *  sudah tercermin sebagai biaya kupon (lihat finance.ts). */
  excludedFromPL: boolean
}

export interface LaporanWinnerRow {
  winner: Winner
  name: string
  participantNumber?: number
  category: string
}

export interface LaporanKeuanganData {
  eventId: number
  scopeLabel: string
  event?: ContestEvent
  theme?: string
  periodLabel: string
  printedAt: string
  finance: FinanceSummary
  costRows: LaporanCostRow[]
  winnerRows: LaporanWinnerRow[]
  /** Transaksi yang disetujui saja, urut tanggal — TANPA batas 40. */
  transactions: LaporanTransactionRow[]
  /** Semua pendaftaran dalam cakupan (untuk CSV) — termasuk yang belum
   *  disetujui / ditolak, urut tanggal dibuat. */
  csvRows: LaporanTransactionRow[]
  plannedCost: number
  realizedCost: number
  allCost: number
}

const toTransactionRow = (state: AppState, r: Registration): LaporanTransactionRow => {
  const event = state.events.find((e) => e.id === r.eventId)
  return {
    eventLabel: `Event Ke-${event?.eventNumber ?? r.eventId}`,
    name: r.childFullName,
    participantNumber: r.participantNumber,
    category: categoryLabel(r.category),
    packageName: packageOf(state, r)?.packageName ?? '-',
    method: paymentMethodLabelOf(state, r),
    date: (r.approvedAt ?? r.createdAt).slice(0, 10),
    status: r.status,
    original: r.originalAmount,
    discount: r.discountAmount,
    total: r.finalAmount,
  }
}

export function buildLaporanData(state: AppState, eventId: number): LaporanKeuanganData {
  const finance = buildFinance(state, eventId)
  const event = eventId ? state.events.find((e) => e.id === eventId) : undefined
  const byDate = (a: Registration, b: Registration) =>
    (a.approvedAt ?? a.createdAt).localeCompare(b.approvedAt ?? b.createdAt)
  const transactions = [...finance.approved].sort(byDate).map((r) => toTransactionRow(state, r))
  const csvRows = [...finance.registrations].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => toTransactionRow(state, r))

  const usage = catalogUsage(state, eventId)
  const costRows: LaporanCostRow[] = usage.map((l) => ({
    item: l.item,
    prizeTitle: l.usedBy.join(', ') || undefined,
    qty: l.forecastQty,
    total: l.forecastTotal,
    excludedFromPL: l.excludedFromPL,
  }))
  const plannedCost = costRows.filter((c) => !c.excludedFromPL).reduce((s, c) => s + c.total, 0)
  const realizedCost = usage.filter((l) => !l.excludedFromPL).reduce((s, l) => s + l.actualTotal, 0)

  const winners = state.winners.filter((w) => !eventId || w.eventId === eventId)
  const winnerRows: LaporanWinnerRow[] = winners.map((winner) => {
    const reg = state.registrations.find((r) => r.id === winner.registrationId)
    return {
      winner,
      name: reg?.childFullName ?? winner.childFullName ?? '-',
      participantNumber: reg?.participantNumber ?? winner.participantNumber,
      category: categoryLabel(winner.category ?? reg?.category),
    }
  })

  return {
    eventId,
    scopeLabel: event ? `Event Ke-${event.eventNumber}` : 'Semua Event',
    event,
    theme: event?.theme,
    periodLabel: event
      ? `Pendaftaran ${formatDate(event.openDate)} – ${formatDate(event.closeDate)} · Pengumuman ${formatDate(event.announcementDate)}`
      : 'Semua event',
    printedAt: new Date().toISOString(),
    finance,
    costRows,
    winnerRows,
    transactions,
    csvRows,
    plannedCost,
    realizedCost,
    allCost: plannedCost,
  }
}

export function laporanFileBase(eventId: number): string {
  return eventId ? `laporan-keuangan-event-${eventId}` : 'laporan-keuangan-semua-event'
}

const csvCell = (value: string | number | undefined) =>
  `"${String(value ?? '').replace(/"/g, '""')}"`

/** CSV polos (tanpa gaya — format CSV memang teks polos), bentuk kolom
 *  sama dengan ekspor CSV di Pusat Keuangan. */
export function buildLaporanCsv(state: AppState, eventId: number): string {
  const data = buildLaporanData(state, eventId)
  const b = data.finance.business
  const rows: (string | number)[][] = [
    ['LAPORAN LABA RUGI (INCOME STATEMENT)', data.scopeLabel],
    // Selisih bertanda sama dengan tampilan laporan/Keuangan: baris
    // biaya/diskon (tampil dalam kurung) selisihnya prakiraan − aktual,
    // positif = biaya aktual lebih kecil dari prakiraan.
    ['Uraian', 'Prakiraan (Rp)', 'Aktual (Rp)', 'Selisih aktual − prakiraan (Rp; baris biaya bertanda terbalik)'],
    ...b.incomeStatement.map((r) => [
      r.label, r.forecast, r.actual,
      (r.kind === 'deduction' || r.kind === 'cogs' || r.kind === 'opex')
        ? r.forecast - r.actual : r.actual - r.forecast,
    ]),
    [],
    ['KPI BISNIS'],
    ['Laba Bersih Prakiraan (Rp)', b.netProfitForecast],
    ['Margin Bersih Prakiraan (%)', b.netMarginForecastPct],
    ['Margin Kotor Prakiraan (%)', b.grossMarginForecastPct],
    ['Peserta Berbayar', b.paidParticipants],
    ['Pendapatan rata-rata per peserta berbayar (Rp)', b.arpu],
    ['Konversi Verifikasi (%)', b.verificationConversionPct],
    ['Saldo Kas Berjalan (Rp)', b.cashBalance],
    ['Kewajiban Hadiah Tunai (Rp)', b.cashPrizePayable],
    ...b.warnings.map((w) => ['Peringatan', w]),
    ...(b.swapScenarioNote ? [['Skenario tukar piala', b.swapScenarioNote]] : []),
    [],
    ['TITIK IMPAS', 'Peserta Minimal', 'Pendapatan saat Impas (Rp)', 'Kontribusi per Peserta (Rp)'],
    ...b.breakEven.map((s) => [s.label, s.participants ?? '', s.revenueAtBreakEven ?? '', s.contributionPerParticipant]),
    [],
    ['MARGIN PER PAKET', 'Harga (Rp)', 'Modal Langsung (Rp)', 'Margin (Rp)', 'Margin (%)', 'Terjual'],
    ...b.packageMargins.map((p) => [p.name, p.price, p.directCost, p.margin, p.marginPct, p.sold]),
    [],
    ['TRANSAKSI'],
    ['Event', 'Nama Anak', 'Status', 'Paket', 'Metode', 'Tanggal', 'Harga', 'Diskon', 'Total'],
    ...data.csvRows.map((r) => [
      r.eventLabel, r.name, r.status, r.packageName, r.method, r.date,
      r.original, r.discount, r.total,
    ]),
  ]
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}
