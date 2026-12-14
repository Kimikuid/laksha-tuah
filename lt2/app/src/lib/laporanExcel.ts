import type ExcelJS from 'exceljs'
import { formatDate } from './utils'
import { laporanFileBase, type LaporanKeuanganData } from './laporanKeuangan'

/**
 * Workbook Excel (.xlsx) PROFESIONAL + RUMUS HIDUP untuk Laporan Keuangan.
 *
 * Memakai `exceljs` (SheetJS komunitas tidak bisa menulis gaya sel),
 * di-import dinamis saat tombol diklik supaya bundle awal tidak
 * membengkak. Semua angka dasar dari LaporanKeuanganData/buildFinance.
 *
 * Hidup (keputusan Owner 2026-12-14): sel turunan adalah formula Excel
 * sungguhan ({ formula, result } — result = nilai cache webapp untuk
 * pembaca non-Excel), dan sel INPUT berlatar krem boleh diubah Owner:
 * harga satuan & qty buku modal, hadiah tunai pemenang, harga/diskon
 * transaksi, asumsi titik impas. Rujukan antar-sheet membuat perubahan
 * input mengalir: Biaya Modal → Laba Rugi (HPP/operasional) → KPI &
 * Impas (margin, titik impas) → Ringkasan eksekutif. Definisi formula
 * mengikuti buildFinance persis (pembulatan persen 1 desimal, ARPU,
 * ROUNDUP titik impas) sehingga hasil Excel = angka webapp.
 * CSV tetap nilai jadi; cetak/PDF nilai jadi.
 */

const MAROON = 'FF7C1D3E'
const MAROON_DARK = 'FF5E142E'
const GOLD = 'FFBD8A24'
const CREAM = 'FFFAF6EF'
const INPUT_CREAM = 'FFF7ECD2'
const SLATE = 'FF64748B'
const LINE = 'FFE7DDD2'
const RP_FMT = '"Rp" #,##0;[Red]("Rp" #,##0)'
const PCT_FMT = '0"%";[Red]-0"%"'
const PCT1_FMT = '0.0"%";[Red]-0.0"%"'
const RATIO_PCT_FMT = '0.0%;[Red]-0.0%'

type Workbook = ExcelJS.Workbook
type Worksheet = ExcelJS.Worksheet

const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MAROON } }
const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
const titleFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: MAROON_DARK }, size: 16 }
const subtitleFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: MAROON_DARK }, size: 11 }
const noteFont: Partial<ExcelJS.Font> = { size: 10, italic: true, color: { argb: SLATE } }
const totalFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }
const inputFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_CREAM } }
const topBorder: Partial<ExcelJS.Borders> = { top: { style: 'thin', color: { argb: GOLD } } }
const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: LINE } },
  left: { style: 'thin', color: { argb: LINE } },
  bottom: { style: 'thin', color: { argb: LINE } },
  right: { style: 'thin', color: { argb: LINE } },
}

const INPUT_NOTE = 'Sel berlatar krem = input yang boleh diubah — total, laba, margin, dan titik impas menghitung ulang otomatis.'

function styleHeaderRow(ws: Worksheet, rowNumber: number, count: number) {
  const row = ws.getRow(rowNumber)
  for (let i = 1; i <= count; i += 1) {
    const cell = row.getCell(i)
    cell.fill = headerFill
    cell.font = headerFont
    cell.alignment = { vertical: 'middle', wrapText: true }
  }
  row.height = 28
}

function borderRange(ws: Worksheet, r1: number, r2: number, c1: number, c2: number) {
  for (let r = r1; r <= r2; r += 1) {
    for (let c = c1; c <= c2; c += 1) {
      const cell = ws.getRow(r).getCell(c)
      if (!cell.border?.top) cell.border = thinBorder
    }
  }
}

/** Kop profesional + print setup + freeze untuk satu sheet. */
function setupSheet(
  ws: Worksheet, data: LaporanKeuanganData, title: string,
  orientation: 'portrait' | 'landscape', freezeRow: number, printTitlesRow: string,
) {
  ws.pageSetup = {
    paperSize: 9, orientation, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    horizontalCentered: true, printTitlesRow,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
  }
  ws.headerFooter.oddFooter = '&C&I Laksha Tuah Photo Contest — Laporan Keuangan&R Halaman &P dari &N'
  ws.views = [{ state: 'frozen', ySplit: freezeRow, showGridLines: false }]
  void title
  void data
}

function kop(ws: Worksheet, data: LaporanKeuanganData, title: string, cols: number) {
  ws.getCell('A1').value = title
  ws.getCell('A1').font = titleFont
  ws.getCell('A2').value =
    `Laksha Tuah Photo Contest · ${data.scopeLabel}${data.theme ? ` · Tema: ${data.theme}` : ''} · ${data.periodLabel} · Diekspor: ${formatDate(data.printedAt, true)}`
  ws.getCell('A2').font = { size: 10, color: { argb: SLATE } }
  ws.getCell('A3').value = INPUT_NOTE
  ws.getCell('A3').font = noteFont
  const last = String.fromCharCode(64 + cols)
  ws.mergeCells(`A2:${last}2`)
  ws.mergeCells(`A3:${last}3`)
}

function moneyCell(cell: ExcelJS.Cell, value: number, bold = false) {
  cell.value = value
  cell.numFmt = RP_FMT
  if (bold) cell.font = { bold: true }
}

/** Sel input Owner: latar krem, boleh diubah tanpa merusak struktur. */
function inputCell(cell: ExcelJS.Cell, value: number, numFmt = RP_FMT) {
  cell.value = value
  cell.numFmt = numFmt
  cell.fill = inputFill
}

/** Sel rumus hidup: formula Excel + nilai cache dari webapp. */
function formulaCell(
  cell: ExcelJS.Cell, formula: string, result: number | string, numFmt = RP_FMT, bold = false,
) {
  cell.value = { formula, result }
  cell.numFmt = numFmt
  if (bold) cell.font = { bold: true }
}

function totalRow(
  ws: Worksheet, rowNumber: number, label: string, col: number,
  value: number, labelCol = 1, formula?: string,
) {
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
  if (formula) formulaCell(row.getCell(col), formula, value, RP_FMT, true)
  else moneyCell(row.getCell(col), value, true)
  row.getCell(col).fill = totalFill
  row.getCell(col).border = topBorder
}

export function buildLaporanWorkbook(excel: typeof ExcelJS, data: LaporanKeuanganData): Workbook {
  const wb = new excel.Workbook()
  wb.creator = 'Laksha Tuah Photo Contest'
  wb.created = new Date(data.printedAt)
  const f = data.finance
  const b = f.business

  // ===== Peta baris (dihitung di muka untuk rujukan antar-sheet) =====
  const labaRowOf = new Map(b.incomeStatement.map((r, i) => [r.key, 5 + i]))
  const LR = (key: string, col: 'B' | 'C') => `'Laba Rugi'!${col}${labaRowOf.get(key)}`
  const isRow = (key: string) => b.incomeStatement.find((r) => r.key === key)!

  const nTrx = data.transactions.length
  const trxFirst = 5
  const trxLast = trxFirst + nTrx - 1
  const trxTotalRow = trxFirst + nTrx

  const nCost = data.costRows.length
  const costFirst = 5
  const costLast = costFirst + nCost - 1
  const costTotalRow = costFirst + nCost
  const classHeaderRow = costTotalRow + 3
  const fixedForecastRow = classHeaderRow + 1
  const fixedActualRow = classHeaderRow + 2
  const opexForecastRow = classHeaderRow + 3
  const opexActualRow = classHeaderRow + 4
  const azFlagRow = classHeaderRow + 5
  const BM = (row: number) => `'Biaya Modal'!G${row}`

  const prizeTotalRow = 5 + data.winnerRows.length

  const kpiRowCount = 14
  const fixedCostsRow = 3 + kpiRowCount - 1
  const bepHeaderRow = 3 + kpiRowCount + 1 + b.warnings.length + 1
  const bepFirstRow = bepHeaderRow + 1
  const marginHeaderRow = bepFirstRow + b.breakEven.length + 1
  const marginFirstRow = marginHeaderRow + 1
  const marginLastRow = marginFirstRow + b.packageMargins.length - 1
  const KPI = (addr: string) => `'KPI & Impas'!${addr}`

  // Baris buku modal untuk modal langsung paket Anti Zonk.
  const azCostRowIdx = (kaki: string) => {
    const byName = data.costRows.findIndex(
      (c) => c.item.category === 'PIALA_ANTI_ZONK' && c.item.name.includes(`${kaki} Kaki`),
    )
    if (byName >= 0) return byName
    return data.costRows.findIndex((c) => c.item.category === 'PIALA_ANTI_ZONK')
  }
  const shipRowIdx = data.costRows.findIndex((c) => /ongkir|ongkos kirim|pengiriman/i.test(c.item.name))

  // ===== Ringkasan (eksekutif, merujuk sheet lain) =====
  const ringkasan = wb.addWorksheet('Ringkasan')
  ringkasan.columns = [{ width: 34 }, { width: 24 }]
  ringkasan.getCell('A1').value = 'LAPORAN KEUANGAN'
  ringkasan.getCell('A1').font = titleFont
  ringkasan.getCell('A2').value = 'Laksha Tuah Photo Contest'
  ringkasan.getCell('A2').font = subtitleFont
  ringkasan.getCell('A3').value = data.scopeLabel + (data.theme ? ` · Tema: ${data.theme}` : '')
  ringkasan.getCell('A4').value = `Periode: ${data.periodLabel}`
  ringkasan.getCell('A5').value = `Dicetak: ${formatDate(data.printedAt, true)}`
  ringkasan.getCell('A6').value = INPUT_NOTE
  ringkasan.getCell('A6').font = noteFont
  ringkasan.mergeCells('A6:B6')
  ringkasan.getRow(7).values = ['Uraian', 'Jumlah (Rp)']
  styleHeaderRow(ringkasan, 7, 2)
  // Baris 8..17; laba ringkasan = definisi lama buildFinance
  // (pendapatan bersih − hadiah tunai pemenang − biaya modal).
  const summaryRows: { label: string; value: number; formula: string; fmt?: string }[] = [
    { label: 'Omzet Kotor', value: f.grossIncome, formula: LR('gross', 'B') },
    { label: 'Biaya Kupon (Hadiah)', value: f.couponCost, formula: LR('coupon', 'B') },
    { label: 'Potongan Special Offer', value: f.promoDiscount, formula: LR('promo', 'B') },
    { label: 'Pemasukan Bersih', value: f.netIncome, formula: LR('net', 'B') },
    { label: 'Hadiah Tunai', value: f.cashPrizes, formula: LR('cash', 'C') },
    {
      label: 'Biaya Modal (Prakiraan)', value: f.goodsCostForecast,
      formula: `${LR('goods', 'B')}+${LR('az', 'B')}+${LR('opex', 'B')}`,
    },
    {
      label: 'Biaya Modal (Aktual)', value: f.goodsCostActual,
      formula: `${LR('goods', 'C')}+${LR('az', 'C')}+${LR('opex', 'C')}`,
    },
    { label: 'Laba (Prakiraan)', value: f.profitForecast, formula: 'B11-B12-B13' },
    { label: 'Laba (Aktual)', value: f.profitActual, formula: 'B11-B12-B14' },
    {
      label: 'Margin Prakiraan', value: f.marginForecast, fmt: PCT_FMT,
      formula: 'IF(B11=0,0,ROUND(B15/B11*100,0))',
    },
  ]
  summaryRows.forEach(({ label, value, formula, fmt }, i) => {
    const row = ringkasan.getRow(8 + i)
    row.getCell(1).value = label
    const bold = label.startsWith('Laba')
    formulaCell(row.getCell(2), formula, value, fmt ?? RP_FMT, bold)
    if (bold) row.getCell(1).font = { bold: true }
  })
  borderRange(ringkasan, 8, 17, 1, 2)

  // Ringkasan eksekutif: verdict + KPI utama + titik impas (semua rujukan).
  const execHeaderRow = 19
  ringkasan.getCell(`A${execHeaderRow}`).value = 'RINGKASAN EKSEKUTIF'
  ringkasan.getCell(`A${execHeaderRow}`).font = subtitleFont
  const execRows: { label: string; value: number | string; formula?: string; fmt?: string }[] = [
    { label: `Verdict (${f.mode})`, value: b.headlineVerdict },
    { label: 'Laba Bersih Prakiraan (Net Profit)', value: b.netProfitForecast, formula: KPI('B3') },
    { label: 'Margin Bersih Prakiraan', value: b.netMarginForecastPct, formula: KPI('B6'), fmt: PCT1_FMT },
    { label: 'Peserta Berbayar', value: b.paidParticipants, formula: KPI('B8'), fmt: '0' },
    { label: 'ARPU (pendapatan bersih/peserta)', value: b.arpu, formula: KPI('B10') },
    { label: 'Saldo Kas Berjalan', value: b.cashBalance, formula: KPI('B14') },
    {
      label: 'Titik Impas (bauran sekarang, peserta)',
      value: b.breakEven[0]?.participants ?? '', formula: KPI(`B${bepFirstRow}`), fmt: '0',
    },
    { label: 'Kewajiban Hadiah Tunai Belum Dibayar', value: b.cashPrizePayable, formula: KPI('B15') },
  ]
  execRows.forEach(({ label, value, formula, fmt }, i) => {
    const row = ringkasan.getRow(execHeaderRow + 1 + i)
    row.getCell(1).value = label
    row.getCell(1).font = { bold: i === 0 }
    if (formula) formulaCell(row.getCell(2), formula, value, fmt ?? RP_FMT, i === 1)
    else {
      row.getCell(2).value = value
      row.getCell(2).font = { bold: true, color: { argb: b.headlineVerdict === 'Rugi' ? 'FFB91C1C' : MAROON_DARK } }
    }
  })
  borderRange(ringkasan, execHeaderRow + 1, execHeaderRow + execRows.length, 1, 2)

  const noteRow = execHeaderRow + execRows.length + 2
  ringkasan.getCell(`A${noteRow}`).value =
    `Pendaftar dihitung: ${f.counted.length} · Disetujui: ${f.approved.length} · Menunggu verifikasi: ${f.pending.length} · Mode: ${f.mode} (${f.verdict})`
  ringkasan.getCell(`A${noteRow}`).font = { size: 10, color: { argb: SLATE } }
  ringkasan.getCell(`A${noteRow + 1}`).value =
    'Catatan: pemasukan dihitung KOTOR (harga paket penuh); diskon kupon yang sudah ditebus dihitung sebagai biaya hadiah. ' +
    'Hadiah tunai dihitung per baris pemenang. Baris buku biaya kategori Voucher / Golden Ticket tidak masuk hitung laba (nilainya sudah tercermin sebagai biaya kupon). ' +
    'File Excel ini laporan hidup: ubah sel krem (harga/qty buku modal, hadiah, transaksi, asumsi impas) dan semua total menghitung ulang lewat formula antar-sheet.'
  ringkasan.getCell(`A${noteRow + 1}`).font = { size: 10, color: { argb: SLATE } }
  ringkasan.getCell(`A${noteRow + 1}`).alignment = { wrapText: true, vertical: 'top' }
  ringkasan.mergeCells(`A${noteRow}:B${noteRow}`)
  ringkasan.mergeCells(`A${noteRow + 1}:B${noteRow + 1}`)
  ringkasan.getRow(noteRow + 1).height = 52
  setupSheet(ringkasan, data, 'Ringkasan', 'portrait', 7, '1:7')

  // ===== Laba Rugi =====
  const laba = wb.addWorksheet('Laba Rugi')
  laba.columns = [
    { width: 44 }, { width: 20 }, { width: 20 }, { width: 20 },
    { width: 17 }, { width: 17 },
  ]
  kop(laba, data, 'LAPORAN LABA RUGI (INCOME STATEMENT)', 6)
  laba.getRow(4).values = [
    'Uraian', 'Prakiraan (Rp)', 'Aktual (Rp)', 'Selisih (Rp)',
    '% Pendapatan Bersih (Prakiraan)', '% Pendapatan Bersih (Aktual)',
  ]
  styleHeaderRow(laba, 4, 6)
  const derivedFormula = (key: string, col: 'B' | 'C'): string | null => {
    const r = (k: string) => `${col}${labaRowOf.get(k)}`
    switch (key) {
      case 'net': return `${r('gross')}-${r('coupon')}-${r('promo')}`
      case 'cogs': return `SUM(${r('cash')}:${r('az')})`
      case 'grossProfit': return `${r('net')}-${r('cogs')}`
      case 'netProfit': return `${r('grossProfit')}-${r('opex')}`
      case 'goods': return BM(col === 'B' ? fixedForecastRow : fixedActualRow)
      case 'opex': return BM(col === 'B' ? opexForecastRow : opexActualRow)
      case 'az':
        return col === 'B'
          ? (b.packageMargins.length
            ? `SUMPRODUCT(${KPI(`C${marginFirstRow}`)}:${KPI(`C${marginLastRow}`).split('!')[1]},${KPI(`F${marginFirstRow}`)}:${KPI(`F${marginLastRow}`).split('!')[1]})`
            : null)
          : `IF(${BM(azFlagRow)}=1,B${labaRowOf.get('az')},0)`
      case 'cash':
        return col === 'C' ? `'Hadiah'!F${prizeTotalRow}` : null
      default: return null
    }
  }
  const pctOfNet = (value: number, net: number) => (net ? value / net : 0)
  b.incomeStatement.forEach((row, i) => {
    const rowNumber = 5 + i
    const r = laba.getRow(rowNumber)
    const bold = row.kind === 'subtotal' || row.kind === 'profit'
    r.getCell(1).value = row.label
    if (bold) r.getCell(1).font = { bold: true }
    const fB = derivedFormula(row.key, 'B')
    const fC = derivedFormula(row.key, 'C')
    // Angka dasar prakiraan (pendapatan, diskon, komitmen tunai) = input krem;
    // aktual pendapatan/diskon mengikuti prakiraan seperti buildFinance.
    if (fB) formulaCell(r.getCell(2), fB, row.forecast, RP_FMT, bold)
    else inputCell(r.getCell(2), row.forecast)
    if (fC) formulaCell(r.getCell(3), fC, row.actual, RP_FMT, bold)
    else formulaCell(r.getCell(3), `B${rowNumber}`, row.actual)
    formulaCell(r.getCell(4), `C${rowNumber}-B${rowNumber}`, row.actual - row.forecast)
    formulaCell(
      r.getCell(5), `IF($B$${labaRowOf.get('net')}=0,0,B${rowNumber}/$B$${labaRowOf.get('net')})`,
      pctOfNet(row.forecast, b.netRevenue), RATIO_PCT_FMT,
    )
    formulaCell(
      r.getCell(6), `IF($C$${labaRowOf.get('net')}=0,0,C${rowNumber}/$C$${labaRowOf.get('net')})`,
      pctOfNet(row.actual, b.netRevenue), RATIO_PCT_FMT,
    )
    if (bold) for (let c = 1; c <= 6; c += 1) {
      if (r.getCell(c).fill !== inputFill) r.getCell(c).fill = totalFill
    }
  })
  borderRange(laba, 5, 5 + b.incomeStatement.length - 1, 1, 6)
  setupSheet(laba, data, 'Laba Rugi', 'landscape', 4, '1:4')

  // ===== KPI & Impas =====
  const kpi = wb.addWorksheet('KPI & Impas')
  kpi.columns = [
    { width: 44 }, { width: 22 }, { width: 24 }, { width: 24 },
    { width: 24 }, { width: 24 },
  ]
  kop(kpi, data, 'KPI BISNIS, TITIK IMPAS & MARGIN PAKET', 6)
  // Baris KPI 3..16 (kop menempati 1..3? — kop memakai baris 1-3, jadi
  // KPI mulai baris 4; sesuaikan rujukan: lihat kpiBase di bawah).
  // CATATAN: peta baris di atas mengasumsikan KPI mulai baris 3; kop
  // digeser: judul baris 1, subjudul+catatan digabung baris 2.
  kpi.getCell('A2').value =
    `Laksha Tuah Photo Contest · ${data.scopeLabel} · Diekspor: ${formatDate(data.printedAt, true)} — ${INPUT_NOTE}`
  kpi.unMergeCells('A3:F3')
  const kpiRows: { label: string; value: number; formula?: string; fmt?: string; input?: boolean }[] = [
    { label: 'Laba Bersih Prakiraan (Rp)', value: b.netProfitForecast, formula: LR('netProfit', 'B') },
    { label: 'Laba Kotor Prakiraan (Rp)', value: b.grossProfitForecast, formula: LR('grossProfit', 'B') },
    { label: 'Pendapatan Bersih (Rp)', value: b.netRevenue, formula: LR('net', 'B') },
    {
      label: 'Margin Bersih Prakiraan (%)', value: b.netMarginForecastPct, fmt: PCT1_FMT,
      formula: 'IF(B5=0,0,ROUND(B3/B5*1000)/10)',
    },
    {
      label: 'Margin Kotor Prakiraan (%)', value: b.grossMarginForecastPct, fmt: PCT1_FMT,
      formula: 'IF(B5=0,0,ROUND(B4/B5*1000)/10)',
    },
    {
      label: 'Peserta Berbayar', value: b.paidParticipants, fmt: '0',
      formula: nTrx ? `COUNTA('Transaksi'!B${trxFirst}:B${trxLast})` : undefined, input: !nTrx,
    },
    { label: 'Total Pendaftar', value: f.registrations.length, fmt: '0', input: true },
    {
      label: 'ARPU (Rp)', value: b.arpu,
      formula: 'IF(B8=0,0,ROUND(B5/B8,0))',
    },
    {
      label: 'Konversi Verifikasi (%)', value: b.verificationConversionPct, fmt: PCT1_FMT,
      formula: 'IF(B9=0,0,ROUND(B8/B9*1000)/10)',
    },
    { label: 'Uang Masuk Terverifikasi (Rp)', value: b.cashInVerified, formula: `'Transaksi'!J${trxTotalRow}` },
    {
      label: 'Pengeluaran Terealisasi (Rp)', value: b.cashOutRealized + f.cashPrizes,
      formula: `${LR('cash', 'C')}+${LR('goods', 'C')}+${LR('az', 'C')}+${LR('opex', 'C')}`,
    },
    { label: 'Saldo Kas Berjalan (Rp)', value: b.cashBalance, formula: 'B12-B13' },
    {
      label: 'Kewajiban Hadiah Tunai (Rp)', value: b.cashPrizePayable,
      formula: `MAX(0,${LR('cash', 'B')}-${LR('cash', 'C')})`,
    },
    {
      label: 'Biaya Tetap Komitmen Penuh (Rp)', value: b.fixedCosts,
      formula: `${LR('cash', 'B')}+${LR('goods', 'B')}+${LR('opex', 'B')}`,
    },
  ]
  kpiRows.forEach(({ label, value, formula, fmt, input }, i) => {
    const r = kpi.getRow(3 + i)
    r.getCell(1).value = label
    if (formula) formulaCell(r.getCell(2), formula, value, fmt ?? RP_FMT)
    else if (input) inputCell(r.getCell(2), value, fmt ?? RP_FMT)
    else {
      r.getCell(2).value = value
      r.getCell(2).numFmt = fmt ?? RP_FMT
    }
  })
  borderRange(kpi, 3, 3 + kpiRows.length - 1, 1, 2)
  const fixedCostsCell = `$B$${fixedCostsRow}`
  let kr = 3 + kpiRows.length + 1
  b.warnings.forEach((w) => { kpi.getCell(`A${kr}`).value = `Peringatan: ${w}`; kpi.mergeCells(`A${kr}:F${kr}`); kr += 1 })
  kr += 1
  kpi.getRow(kr).values = [
    'Skenario Titik Impas', 'Peserta Minimal', 'Pendapatan saat Impas (Rp)',
    'Kontribusi/Peserta (Rp)', 'Harga Bersih Rata-rata (Rp) — asumsi', 'Biaya Variabel/Peserta (Rp) — asumsi',
  ]
  styleHeaderRow(kpi, kr, 6)
  b.breakEven.forEach((s, i) => {
    const rowNumber = kr + 1 + i
    const r = kpi.getRow(rowNumber)
    r.getCell(1).value = s.label
    formulaCell(r.getCell(4), `ROUND(E${rowNumber}-F${rowNumber},0)`, s.contributionPerParticipant)
    formulaCell(
      r.getCell(2), `IF(D${rowNumber}<=0,"",ROUNDUP(${fixedCostsCell}/D${rowNumber},0))`,
      s.participants ?? '', '0',
    )
    formulaCell(
      r.getCell(3), `IF(B${rowNumber}="","",ROUND(B${rowNumber}*E${rowNumber},0))`,
      s.revenueAtBreakEven ?? '',
    )
    inputCell(r.getCell(5), s.avgNetPriceExact)
    inputCell(r.getCell(6), s.variablePerParticipantExact)
  })
  borderRange(kpi, kr + 1, kr + b.breakEven.length, 1, 6)
  kr += 1 + b.breakEven.length + 1
  kpi.getRow(kr).values = [
    'Margin per Paket', 'Harga (Rp) — input', 'Modal Langsung (Rp)',
    'Margin (Rp)', 'Margin (%)', 'Terjual',
  ]
  styleHeaderRow(kpi, kr, 6)
  b.packageMargins.forEach((p, i) => {
    const rowNumber = kr + 1 + i
    const r = kpi.getRow(rowNumber)
    r.getCell(1).value = p.name
    inputCell(r.getCell(2), p.price)
    // Modal langsung paket berpiala merujuk harga satuan buku modal,
    // jadi mengubah harga piala mengubah margin + HPP Anti Zonk.
    const isAz = /anti zonk/i.test(p.name) || /ANTI_ZONK/.test(p.code)
    const kaki = /2/.test(p.code) || /2\s*kaki/i.test(p.name) ? '2' : '1'
    const azIdx = isAz ? azCostRowIdx(kaki) : -1
    if (azIdx >= 0) {
      const ship = shipRowIdx >= 0 ? `+'Biaya Modal'!F${costFirst + shipRowIdx}` : ''
      formulaCell(r.getCell(3), `'Biaya Modal'!F${costFirst + azIdx}${ship}`, p.directCost)
    } else {
      moneyCell(r.getCell(3), p.directCost)
    }
    formulaCell(r.getCell(4), `B${rowNumber}-C${rowNumber}`, p.margin, RP_FMT, true)
    formulaCell(
      r.getCell(5), `IF(B${rowNumber}=0,0,ROUND(D${rowNumber}/B${rowNumber}*1000)/10)`,
      p.marginPct, PCT1_FMT,
    )
    inputCell(r.getCell(6), p.sold, '0')
  })
  borderRange(kpi, kr + 1, kr + b.packageMargins.length, 1, 6)
  setupSheet(kpi, data, 'KPI & Impas', 'landscape', 2, '1:2')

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
  kop(transaksi, data, 'TRANSAKSI PENDAFTARAN TERSETUJUI', 10)
  const trxHeader = ['No', 'Nama Anak', 'No. Peserta', 'Kategori', 'Paket', 'Metode', 'Tanggal', 'Harga (Rp)', 'Diskon (Rp)', 'Total (Rp)']
  transaksi.getRow(4).values = trxHeader
  styleHeaderRow(transaksi, 4, trxHeader.length)
  data.transactions.forEach((t, i) => {
    const rowNumber = trxFirst + i
    const row = transaksi.getRow(rowNumber)
    row.getCell(1).value = i + 1
    row.getCell(2).value = t.name
    row.getCell(3).value = t.participantNumber ? `#${String(t.participantNumber).padStart(3, '0')}` : '-'
    row.getCell(4).value = t.category
    row.getCell(5).value = t.packageName
    row.getCell(6).value = t.method
    row.getCell(7).value = t.date
    inputCell(row.getCell(8), t.original)
    inputCell(row.getCell(9), t.discount)
    formulaCell(row.getCell(10), `H${rowNumber}-I${rowNumber}`, t.total)
  })
  if (nTrx) borderRange(transaksi, trxFirst, trxLast, 1, 10)
  const trxSum = (col: string) => (nTrx ? `SUM(${col}${trxFirst}:${col}${trxLast})` : undefined)
  totalRow(
    transaksi, trxTotalRow, 'TOTAL', 10,
    data.transactions.reduce((s, t) => s + t.total, 0), 1, trxSum('J'),
  )
  const trxTotals: [number, string, number][] = [
    [8, 'H', data.transactions.reduce((s, t) => s + t.original, 0)],
    [9, 'I', data.transactions.reduce((s, t) => s + t.discount, 0)],
  ]
  trxTotals.forEach(([col, letter, value]) => {
    const cell = transaksi.getRow(trxTotalRow).getCell(col)
    const formula = trxSum(letter)
    if (formula) formulaCell(cell, formula, value, RP_FMT, true)
    else moneyCell(cell, value, true)
    cell.fill = totalFill
    cell.border = topBorder
  })
  setupSheet(transaksi, data, 'Transaksi', 'landscape', 4, '1:4')

  // ===== Biaya Modal =====
  const biaya = wb.addWorksheet('Biaya Modal')
  biaya.columns = [
    { width: 5 }, { width: 34 }, { width: 16 }, { width: 24 }, { width: 9 },
    { width: 16 }, { width: 16 }, { width: 13 }, { width: 24 },
  ]
  kop(biaya, data, 'BUKU MODAL (BIAYA)', 9)
  const costHeader = ['No', 'Item', 'Kategori', 'Hadiah Tertaut', 'Jumlah', 'Harga / Unit', 'Total', 'Status', 'Keterangan']
  biaya.getRow(4).values = costHeader
  styleHeaderRow(biaya, 4, costHeader.length)
  data.costRows.forEach((c, i) => {
    const rowNumber = costFirst + i
    const row = biaya.getRow(rowNumber)
    row.getCell(1).value = i + 1
    row.getCell(2).value = c.item.name
    row.getCell(3).value = c.item.category
    row.getCell(4).value = c.prizeTitle ?? '-'
    inputCell(row.getCell(5), c.item.quantity, '0.##')
    inputCell(row.getCell(6), c.item.unitCost)
    // Total baris = jumlah × harga satuan (× gram/unit untuk PER_GRAM).
    // Selisih total tersimpan ditambahkan sebagai konstanta agar hasil
    // Excel sama dengan webapp (costItemTotal) sambil tetap hidup.
    const base = c.item.unitBasis === 'PER_GRAM'
      ? `ROUND(E${rowNumber}*${c.item.gramsPerUnit ?? 1}*F${rowNumber},0)`
      : `E${rowNumber}*F${rowNumber}`
    const baseValue = c.item.unitBasis === 'PER_GRAM'
      ? Math.round(c.item.quantity * (c.item.gramsPerUnit ?? 1) * c.item.unitCost)
      : c.item.quantity * c.item.unitCost
    const diff = c.total - baseValue
    formulaCell(row.getCell(7), diff ? `${base}${diff > 0 ? '+' : ''}${diff}` : base, c.total)
    row.getCell(8).value = c.item.status
    row.getCell(9).value = c.excludedFromPL
      ? 'Tidak masuk hitung laba (sudah sebagai biaya kupon)'
      : c.item.unitBasis === 'PER_GRAM'
        ? `${c.item.gramsPerUnit ?? 1} gram/unit`
        : c.item.unitCost === 0
          ? 'Harga modal belum diisi'
          : ''
  })
  if (nCost) borderRange(biaya, costFirst, costLast, 1, 9)
  const hasCosts = nCost > 0
  const gRange = `G${costFirst}:G${costLast}`
  const cRange = `C${costFirst}:C${costLast}`
  const hRange = `H${costFirst}:H${costLast}`
  totalRow(
    biaya, costTotalRow, 'Total Rencana', 7, data.plannedCost, 1,
    hasCosts ? `SUMIF(${hRange},"RENCANA",${gRange})` : undefined,
  )
  totalRow(
    biaya, costTotalRow + 1, 'Total Sudah Dibeli / Dibayar', 7, data.realizedCost, 1,
    hasCosts ? `SUM(${gRange})-G${costTotalRow}` : undefined,
  )
  totalRow(
    biaya, costTotalRow + 2, 'Total Semua Biaya Modal', 7, data.allCost, 1,
    hasCosts ? `SUM(${gRange})` : undefined,
  )

  // Blok klasifikasi: jembatan hidup Biaya Modal → Laba Rugi.
  biaya.getCell(`A${classHeaderRow}`).value = 'KLASIFIKASI UNTUK LABA RUGI (otomatis)'
  biaya.getCell(`A${classHeaderRow}`).font = subtitleFont
  const sumIfCat = (cats: string[]) =>
    cats.map((c) => `SUMIF(${cRange},"${c}",${gRange})`).join('+')
  const sumIfCatActual = (cats: string[]) =>
    cats.map((c) => `SUMIFS(${gRange},${cRange},"${c}",${hRange},"<>RENCANA")`).join('+')
  const opexCats = ['OPERASIONAL', 'LAINNYA']
  const nonFixedCats = [...opexCats, 'PIALA_ANTI_ZONK', 'VOUCHER', 'GOLDEN_TICKET', 'Golden Ticket']
  const azRealized = data.costRows.some(
    (c) => c.item.category === 'PIALA_ANTI_ZONK'
      && !['RENCANA', 'Rencana'].includes(c.item.status as string),
  )
  const classRows: { row: number; label: string; value: number; formula?: string; fmt?: string }[] = [
    {
      row: fixedForecastRow, label: 'HPP Tetap — Piala Pemenang, Piagam & Giveaway (Prakiraan)',
      value: isRow('goods').forecast,
      formula: hasCosts ? `SUM(${gRange})-(${sumIfCat(nonFixedCats)})` : undefined,
    },
    {
      row: fixedActualRow, label: 'HPP Tetap (Aktual, sudah dibeli/dibayar)',
      value: isRow('goods').actual,
      formula: hasCosts
        ? `SUMIFS(${gRange},${hRange},"<>RENCANA")-(${sumIfCatActual(nonFixedCats)})`
        : undefined,
    },
    {
      row: opexForecastRow, label: 'Beban Operasional (Prakiraan)',
      value: isRow('opex').forecast,
      formula: hasCosts ? sumIfCat(opexCats) : undefined,
    },
    {
      row: opexActualRow, label: 'Beban Operasional (Aktual)',
      value: isRow('opex').actual,
      formula: hasCosts ? sumIfCatActual(opexCats) : undefined,
    },
    {
      row: azFlagRow, label: 'Piala Anti Zonk sudah dibeli? (1 = ya, 0 = belum)',
      value: azRealized ? 1 : 0, fmt: '0',
      formula: hasCosts
        ? `IF(SUMPRODUCT(--(${cRange}="PIALA_ANTI_ZONK"),--(${hRange}<>"RENCANA"))>0,1,0)`
        : undefined,
    },
  ]
  classRows.forEach(({ row, label, value, formula, fmt }) => {
    biaya.mergeCells(`A${row}:F${row}`)
    biaya.getCell(`A${row}`).value = label
    const cell = biaya.getRow(row).getCell(7)
    if (formula) formulaCell(cell, formula, value, fmt ?? RP_FMT, true)
    else {
      cell.value = value
      cell.numFmt = fmt ?? RP_FMT
      cell.font = { bold: true }
    }
    cell.fill = totalFill
    cell.border = topBorder
  })
  setupSheet(biaya, data, 'Biaya Modal', 'landscape', 4, '1:4')

  // ===== Hadiah =====
  const hadiah = wb.addWorksheet('Hadiah')
  hadiah.columns = [
    { width: 5 }, { width: 26 }, { width: 24 }, { width: 12 }, { width: 10 }, { width: 18 },
  ]
  kop(hadiah, data, 'HADIAH PEMENANG', 6)
  const prizeHeader = ['No', 'Predikat', 'Pemenang', 'No. Peserta', 'Kategori', 'Hadiah Tunai']
  hadiah.getRow(4).values = prizeHeader
  styleHeaderRow(hadiah, 4, prizeHeader.length)
  data.winnerRows.forEach((w, i) => {
    const row = hadiah.getRow(5 + i)
    row.getCell(1).value = i + 1
    row.getCell(2).value = w.winner.awardTitle
    row.getCell(3).value = w.name
    row.getCell(4).value = w.participantNumber ? `#${String(w.participantNumber).padStart(3, '0')}` : '-'
    row.getCell(5).value = w.category
    inputCell(row.getCell(6), w.winner.cashPrize)
  })
  if (data.winnerRows.length) borderRange(hadiah, 5, prizeTotalRow - 1, 1, 6)
  totalRow(
    hadiah, prizeTotalRow, 'TOTAL', 6,
    data.winnerRows.reduce((s, w) => s + w.winner.cashPrize, 0), 1,
    data.winnerRows.length ? `SUM(F5:F${prizeTotalRow - 1})` : undefined,
  )
  setupSheet(hadiah, data, 'Hadiah', 'portrait', 4, '1:4')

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
