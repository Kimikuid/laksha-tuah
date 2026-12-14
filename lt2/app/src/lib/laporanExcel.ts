import type ExcelJS from 'exceljs'
import { formatDate } from './utils'
import { laporanFileBase, type LaporanKeuanganData } from './laporanKeuangan'

/**
 * Workbook Excel (.xlsx) BERFORMAT untuk Laporan Keuangan.
 *
 * SheetJS komunitas (`xlsx`) TIDAK bisa menulis gaya sel — karena itu
 * builder ini memakai `exceljs` (fill maroon, font tebal, format angka
 * Rupiah, baris total) yang di-import dinamis saat tombol diklik, supaya
 * bundle awal aplikasi tidak membengkak. Semua angka diambil dari
 * LaporanKeuanganData (yang sumbernya buildFinance) — tidak ada rumus
 * uang yang dihitung ulang di sini.
 */

const MAROON = 'FF7C1D3E'
const MAROON_DARK = 'FF5E142E'
const GOLD = 'FFBD8A24'
const CREAM = 'FFFAF6EF'
const SLATE = 'FF64748B'
const RP_FMT = '"Rp" #,##0'
const PCT_FMT = '0"%"'

type Workbook = ExcelJS.Workbook
type Worksheet = ExcelJS.Worksheet

const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAROON } }
const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
const titleFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: MAROON_DARK }, size: 16 }
const subtitleFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: MAROON_DARK }, size: 11 }
const totalFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }
const topBorder: Partial<ExcelJS.Borders> = { top: { style: 'thin', color: { argb: GOLD } } }

function styleHeaderRow(ws: Worksheet, rowNumber: number, count: number) {
  const row = ws.getRow(rowNumber)
  for (let i = 1; i <= count; i += 1) {
    const cell = row.getCell(i)
    cell.fill = headerFill
    cell.font = headerFont
  }
}

function moneyCell(cell: ExcelJS.Cell, value: number, bold = false) {
  cell.value = value
  cell.numFmt = RP_FMT
  if (bold) cell.font = { bold: true }
}

function totalRow(ws: Worksheet, rowNumber: number, label: string, col: number, value: number, labelCol = 1) {
  const row = ws.getRow(rowNumber)
  const labelCell = row.getCell(labelCol)
  labelCell.value = label
  labelCell.font = { bold: true }
  labelCell.fill = totalFill
  labelCell.border = topBorder
  for (let i = labelCol + 1; i <= col; i += 1) {
    const cell = row.getCell(i)
    cell.fill = totalFill
    cell.border = topBorder
  }
  moneyCell(row.getCell(col), value, true)
  row.getCell(col).fill = totalFill
  row.getCell(col).border = topBorder
}

export function buildLaporanWorkbook(excel: typeof ExcelJS, data: LaporanKeuanganData): Workbook {
  const wb = new excel.Workbook()
  wb.creator = 'Laksha Tuah Photo Contest'
  wb.created = new Date(data.printedAt)
  const f = data.finance

  // ===== Ringkasan =====
  const ringkasan = wb.addWorksheet('Ringkasan')
  ringkasan.columns = [{ width: 30 }, { width: 22 }]
  ringkasan.getCell('A1').value = 'LAPORAN KEUANGAN'
  ringkasan.getCell('A1').font = titleFont
  ringkasan.getCell('A2').value = 'Laksha Tuah Photo Contest'
  ringkasan.getCell('A2').font = subtitleFont
  ringkasan.getCell('A3').value = data.scopeLabel + (data.theme ? ` · Tema: ${data.theme}` : '')
  ringkasan.getCell('A4').value = `Periode: ${data.periodLabel}`
  ringkasan.getCell('A5').value = `Dicetak: ${formatDate(data.printedAt, true)}`
  ringkasan.getCell('A7').value = 'Uraian'
  ringkasan.getCell('B7').value = 'Jumlah (Rp)'
  styleHeaderRow(ringkasan, 7, 2)
  const summaryRows: [string, number, string?][] = [
    ['Omzet Kotor', f.grossIncome],
    ['Biaya Kupon (Hadiah)', f.couponCost],
    ['Potongan Special Offer', f.promoDiscount],
    ['Pemasukan Bersih', f.netIncome],
    ['Hadiah Tunai', f.cashPrizes],
    ['Biaya Modal (Prakiraan)', f.goodsCostForecast],
    ['Biaya Modal (Aktual)', f.goodsCostActual],
    ['Laba (Prakiraan)', f.profitForecast],
    ['Laba (Aktual)', f.profitActual],
    ['Margin Prakiraan', f.marginForecast, PCT_FMT],
  ]
  summaryRows.forEach(([label, value, fmt], i) => {
    const row = ringkasan.getRow(8 + i)
    row.getCell(1).value = label
    const bold = label.startsWith('Laba')
    row.getCell(2).value = value
    row.getCell(2).numFmt = fmt ?? RP_FMT
    if (bold) {
      row.getCell(1).font = { bold: true }
      row.getCell(2).font = { bold: true }
    }
  })
  const noteRow = 8 + summaryRows.length + 1
  ringkasan.getCell(`A${noteRow}`).value =
    `Pendaftar dihitung: ${f.counted.length} · Disetujui: ${f.approved.length} · Menunggu verifikasi: ${f.pending.length} · Mode: ${f.mode} (${f.verdict})`
  ringkasan.getCell(`A${noteRow}`).font = { size: 10, color: { argb: SLATE } }
  ringkasan.getCell(`A${noteRow + 1}`).value =
    'Catatan: pemasukan dihitung KOTOR (harga paket penuh); diskon kupon yang sudah ditebus dihitung sebagai biaya hadiah. ' +
    'Hadiah tunai dihitung per baris pemenang. Baris buku biaya kategori Voucher / Golden Ticket tidak masuk hitung laba (nilainya sudah tercermin sebagai biaya kupon).'
  ringkasan.getCell(`A${noteRow + 1}`).font = { size: 10, color: { argb: SLATE } }
  ringkasan.mergeCells(`A${noteRow}:B${noteRow}`)
  ringkasan.mergeCells(`A${noteRow + 1}:B${noteRow + 1}`)
  ringkasan.getRow(noteRow + 1).height = 30

  // ===== Laba Rugi =====
  const b = f.business
  const laba = wb.addWorksheet('Laba Rugi')
  laba.columns = [{ width: 44 }, { width: 20 }, { width: 20 }, { width: 20 }]
  laba.getCell('A1').value = 'LAPORAN LABA RUGI (INCOME STATEMENT)'
  laba.getCell('A1').font = titleFont
  laba.getCell('A2').value = data.scopeLabel + ' — Prakiraan = komitmen hadiah penuh; Aktual = sudah terjadi'
  laba.getRow(4).values = ['Uraian', 'Prakiraan (Rp)', 'Aktual (Rp)', 'Selisih (Rp)']
  styleHeaderRow(laba, 4, 4)
  b.incomeStatement.forEach((row, i) => {
    const r = laba.getRow(5 + i)
    const bold = row.kind === 'subtotal' || row.kind === 'profit'
    r.getCell(1).value = row.label
    if (bold) r.getCell(1).font = { bold: true }
    moneyCell(r.getCell(2), row.forecast, bold)
    moneyCell(r.getCell(3), row.actual, bold)
    moneyCell(r.getCell(4), row.actual - row.forecast)
    if (bold) for (let c = 1; c <= 4; c += 1) r.getCell(c).fill = totalFill
  })
  laba.views = [{ state: 'frozen', ySplit: 4 }]

  // ===== KPI & Impas =====
  const kpi = wb.addWorksheet('KPI & Impas')
  kpi.columns = [{ width: 44 }, { width: 22 }, { width: 22 }, { width: 22 }]
  kpi.getCell('A1').value = 'KPI BISNIS, TITIK IMPAS & MARGIN PAKET'
  kpi.getCell('A1').font = titleFont
  const kpiRows: [string, number, string?][] = [
    ['Laba Bersih Prakiraan (Rp)', b.netProfitForecast],
    ['Margin Bersih Prakiraan (%)', b.netMarginForecastPct, PCT_FMT],
    ['Margin Kotor Prakiraan (%)', b.grossMarginForecastPct, PCT_FMT],
    ['Pendapatan Bersih (Rp)', b.netRevenue],
    ['Peserta Berbayar', b.paidParticipants, '0'],
    ['ARPU (Rp)', b.arpu],
    ['Konversi Verifikasi (%)', b.verificationConversionPct, PCT_FMT],
    ['Saldo Kas Berjalan (Rp)', b.cashBalance],
    ['Kewajiban Hadiah Tunai (Rp)', b.cashPrizePayable],
  ]
  kpiRows.forEach(([label, value, fmt], i) => {
    const r = kpi.getRow(3 + i)
    r.getCell(1).value = label
    r.getCell(2).value = value
    r.getCell(2).numFmt = fmt ?? RP_FMT
  })
  let kr = 3 + kpiRows.length + 1
  b.warnings.forEach((w) => { kpi.getCell(`A${kr}`).value = `Peringatan: ${w}`; kpi.mergeCells(`A${kr}:D${kr}`); kr += 1 })
  kr += 1
  kpi.getRow(kr).values = ['Skenario Titik Impas', 'Peserta Minimal', 'Pendapatan saat Impas (Rp)', 'Kontribusi/Peserta (Rp)']
  styleHeaderRow(kpi, kr, 4)
  b.breakEven.forEach((s, i) => {
    const r = kpi.getRow(kr + 1 + i)
    r.getCell(1).value = s.label
    r.getCell(2).value = s.participants ?? ''
    if (s.revenueAtBreakEven !== null) moneyCell(r.getCell(3), s.revenueAtBreakEven)
    moneyCell(r.getCell(4), s.contributionPerParticipant)
  })
  kr += 1 + b.breakEven.length + 1
  kpi.getRow(kr).values = ['Margin per Paket', 'Harga (Rp)', 'Modal Langsung (Rp)', 'Margin (Rp)']
  styleHeaderRow(kpi, kr, 4)
  b.packageMargins.forEach((p, i) => {
    const r = kpi.getRow(kr + 1 + i)
    r.getCell(1).value = `${p.name} (${p.marginPct}%, terjual ${p.sold})`
    moneyCell(r.getCell(2), p.price)
    moneyCell(r.getCell(3), p.directCost)
    moneyCell(r.getCell(4), p.margin, true)
  })

  // ===== Transaksi =====
  const transaksi = wb.addWorksheet('Transaksi')
  transaksi.columns = [
    { width: 5 }, { width: 24 }, { width: 12 }, { width: 10 }, { width: 30 },
    { width: 12 }, { width: 13 }, { width: 16 }, { width: 16 }, { width: 16 },
  ]
  const trxHeader = ['No', 'Nama Anak', 'No. Peserta', 'Kategori', 'Paket', 'Metode', 'Tanggal', 'Harga (Rp)', 'Diskon (Rp)', 'Total (Rp)']
  transaksi.getRow(1).values = trxHeader
  styleHeaderRow(transaksi, 1, trxHeader.length)
  data.transactions.forEach((t, i) => {
    const row = transaksi.getRow(2 + i)
    row.getCell(1).value = i + 1
    row.getCell(2).value = t.name
    row.getCell(3).value = t.participantNumber ? `#${String(t.participantNumber).padStart(3, '0')}` : '-'
    row.getCell(4).value = t.category
    row.getCell(5).value = t.packageName
    row.getCell(6).value = t.method
    row.getCell(7).value = t.date
    moneyCell(row.getCell(8), t.original)
    moneyCell(row.getCell(9), t.discount)
    moneyCell(row.getCell(10), t.total)
  })
  const trxTotalRow = 2 + data.transactions.length
  totalRow(transaksi, trxTotalRow, 'TOTAL', 10, data.transactions.reduce((s, t) => s + t.total, 0))
  moneyCell(transaksi.getRow(trxTotalRow).getCell(8), data.transactions.reduce((s, t) => s + t.original, 0), true)
  moneyCell(transaksi.getRow(trxTotalRow).getCell(9), data.transactions.reduce((s, t) => s + t.discount, 0), true)
  transaksi.views = [{ state: 'frozen', ySplit: 1 }]

  // ===== Biaya Modal =====
  const biaya = wb.addWorksheet('Biaya Modal')
  biaya.columns = [
    { width: 5 }, { width: 34 }, { width: 16 }, { width: 24 }, { width: 9 },
    { width: 16 }, { width: 16 }, { width: 13 }, { width: 20 },
  ]
  const costHeader = ['No', 'Item', 'Kategori', 'Hadiah Tertaut', 'Jumlah', 'Harga / Unit', 'Total', 'Status', 'Keterangan']
  biaya.getRow(1).values = costHeader
  styleHeaderRow(biaya, 1, costHeader.length)
  data.costRows.forEach((c, i) => {
    const row = biaya.getRow(2 + i)
    row.getCell(1).value = i + 1
    row.getCell(2).value = c.item.name
    row.getCell(3).value = c.item.category
    row.getCell(4).value = c.prizeTitle ?? '-'
    row.getCell(5).value = c.item.quantity
    moneyCell(row.getCell(6), c.item.unitCost)
    moneyCell(row.getCell(7), c.total)
    row.getCell(8).value = c.item.status
    row.getCell(9).value = c.excludedFromPL
      ? 'Tidak masuk hitung laba (sudah sebagai biaya kupon)'
      : c.item.unitBasis === 'PER_GRAM'
        ? `${c.item.gramsPerUnit ?? 1} gram/unit`
        : c.item.unitCost === 0
          ? 'Harga modal belum diisi'
          : ''
  })
  const costTotalRow = 2 + data.costRows.length
  totalRow(biaya, costTotalRow, 'Total Rencana', 7, data.plannedCost)
  totalRow(biaya, costTotalRow + 1, 'Total Sudah Dibeli / Dibayar', 7, data.realizedCost)
  totalRow(biaya, costTotalRow + 2, 'Total Semua Biaya Modal', 7, data.allCost)
  biaya.views = [{ state: 'frozen', ySplit: 1 }]

  // ===== Hadiah =====
  const hadiah = wb.addWorksheet('Hadiah')
  hadiah.columns = [
    { width: 5 }, { width: 26 }, { width: 24 }, { width: 12 }, { width: 10 }, { width: 18 },
  ]
  const prizeHeader = ['No', 'Predikat', 'Pemenang', 'No. Peserta', 'Kategori', 'Hadiah Tunai']
  hadiah.getRow(1).values = prizeHeader
  styleHeaderRow(hadiah, 1, prizeHeader.length)
  data.winnerRows.forEach((w, i) => {
    const row = hadiah.getRow(2 + i)
    row.getCell(1).value = i + 1
    row.getCell(2).value = w.winner.awardTitle
    row.getCell(3).value = w.name
    row.getCell(4).value = w.participantNumber ? `#${String(w.participantNumber).padStart(3, '0')}` : '-'
    row.getCell(5).value = w.category
    moneyCell(row.getCell(6), w.winner.cashPrize)
  })
  totalRow(hadiah, 2 + data.winnerRows.length, 'TOTAL', 6, data.winnerRows.reduce((s, w) => s + w.winner.cashPrize, 0))
  hadiah.views = [{ state: 'frozen', ySplit: 1 }]

  return wb
}

/** Unduh workbook sebagai file .xlsx lewat blob (dipanggil dari tombol
 *  di halaman — import exceljs dilakukan dinamis di sini supaya bundle
 *  awal aplikasi tidak membengkak). Mengembalikan nama file. */
export async function downloadLaporanExcel(data: LaporanKeuanganData): Promise<string> {
  const ExcelJS = (await import('exceljs')).default
  const wb = buildLaporanWorkbook(ExcelJS, data)
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const filename = `${laporanFileBase(data.eventId)}.xlsx`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}
