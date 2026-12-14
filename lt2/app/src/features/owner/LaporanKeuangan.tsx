import { useMemo, useState } from 'react'
import { Archive, Download, FileSpreadsheet, Printer, ReceiptText } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, SectionTitle, Select, useToast } from '../../components/ui'
import { buildLaporanCsv, buildLaporanData, laporanFileBase } from '../../lib/laporanKeuangan'
import { buildLaporanExcelBlob, downloadLaporanExcel } from '../../lib/laporanExcel'
import { archiveTelegramFile, blobToBase64 } from '../../lib/telegramArchive'
import { downloadDataUrl, formatDate, rupiah } from '../../lib/utils'
import { COST_STATUSES, costCategoryLabel, costStatusLabel } from './Keuangan'

/** Format sama persis dengan Pusat Keuangan: persen locale id-ID
 *  (pemisah ribuan + koma desimal) dan rupiah bertanda minus di depan. */
const pct = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
const signed = (v: number) => (v < 0 ? `−${rupiah(-v)}` : rupiah(v))

/**
 * Laporan Keuangan (Owner-only): dokumen laporan per event yang bisa
 * dicetak / disimpan sebagai PDF dan diunduh sebagai Excel berformat.
 *
 * Semua angka berasal dari buildFinance lewat buildLaporanData (definisi
 * tunggal, sama dengan server & Pusat Keuangan) — halaman ini hanya
 * menyusun tampilannya. Saat print, hanya dokumen laporan yang tercetak
 * (kontrol layar + nav disembunyikan lewat print:hidden / @media print
 * di index.css); area tanda tangan sengaja kosong tanpa nama.
 */
export function LaporanKeuangan() {
  const { state } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState(() => state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[state.events.length - 1]?.id ?? 0)
  const [excelBusy, setExcelBusy] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState(false)

  const data = useMemo(() => buildLaporanData(state, eventId), [state, eventId])
  const f = data.finance

  const onPrint = () => window.print()

  const onExcel = async () => {
    setExcelBusy(true)
    try {
      const name = await downloadLaporanExcel(data)
      toast(`File ${name} diunduh.`)
    } catch {
      toast('Gagal membuat file Excel.', 'error')
    } finally {
      setExcelBusy(false)
    }
  }

  const onArchiveTelegram = async () => {
    if (!eventId) {
      toast('Pilih satu event dulu untuk mengarsipkan laporan ke Telegram.', 'error')
      return
    }
    setArchiveBusy(true)
    try {
      const { blob, filename } = await buildLaporanExcelBlob(data)
      const res = await archiveTelegramFile({
        kind: 'FINANCE',
        eventId,
        fileName: filename,
        subject: `Excel rumus hidup · ${data.scopeLabel}`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        base64: await blobToBase64(blob),
      })
      toast(res.message, res.status === 'SENT' ? 'success' : 'error')
    } catch {
      toast('Gagal membuat Excel untuk arsip Telegram.', 'error')
    } finally {
      setArchiveBusy(false)
    }
  }

  const onCsv = () => {
    const csv = buildLaporanCsv(state, eventId)
    downloadDataUrl(`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, `${laporanFileBase(eventId)}.csv`)
    toast('Laporan CSV diunduh.')
  }

  const trxOriginal = data.transactions.reduce((s, t) => s + t.original, 0)
  const trxDiscount = data.transactions.reduce((s, t) => s + t.discount, 0)
  const trxTotal = data.transactions.reduce((s, t) => s + t.total, 0)

  const b = f.business
  const kpiRows: { label: string; value: string }[] = [
    { label: 'Laba Bersih Prakiraan', value: `${signed(b.netProfitForecast)} · margin ${pct(b.netMarginForecastPct)}` },
    { label: 'Laba Bersih Aktual', value: `${signed(b.netProfitActual)} · margin ${pct(b.netMarginActualPct)}` },
    { label: 'Laba Kotor Prakiraan', value: `${signed(b.grossProfitForecast)} · margin ${pct(b.grossMarginForecastPct)}` },
    { label: 'Pendapatan Bersih', value: rupiah(b.netRevenue) },
    { label: 'Peserta Berbayar / Pendapatan Rata-rata per Peserta', value: `${b.paidParticipants} peserta · ${rupiah(b.arpu)} per peserta` },
    { label: 'Konversi Verifikasi', value: pct(b.verificationConversionPct) },
    { label: 'Titik Impas (bauran sekarang)', value: b.breakEven[0].participants === null ? '—' : `${b.breakEven[0].participants} peserta` },
    { label: 'Saldo Kas Berjalan', value: signed(b.cashBalance) },
    { label: 'Kewajiban Hadiah Tunai Belum Dibayar', value: rupiah(b.cashPrizePayable) },
  ]

  return (
    <div className="space-y-3">
      {/* ===== Kontrol layar (tidak ikut tercetak) ===== */}
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-7 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone="amber"><ReceiptText size={12} /> Khusus Owner</Badge>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Laporan Keuangan</h1>
            <p className="mt-1 text-sm text-slate-500">Dokumen laporan per event — cetak / simpan PDF, atau unduh Excel berformat dengan rumus hidup.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              <option value={0}>Semua Event</option>
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button variant="ghost" onClick={onPrint}><Printer size={15} /> Cetak / Simpan PDF</Button>
            <Button variant="ghost" onClick={onExcel} disabled={excelBusy}><FileSpreadsheet size={15} /> {excelBusy ? 'Membuat Excel…' : 'Unduh Excel'}</Button>
            <Button variant="ghost" onClick={onCsv}><Download size={15} /> Unduh CSV</Button>
            <Button variant="ghost" onClick={() => void onArchiveTelegram()} disabled={archiveBusy}>
              <Archive size={15} /> {archiveBusy ? 'Mengarsipkan…' : 'Kirim laporan ke Telegram'}
            </Button>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
          Excel (.xlsx) berisi rumus hidup — total, laba, margin, dan titik impas adalah formula yang menghitung ulang bila angka dasar diubah.
          CSV berisi nilai jadi (format teks polos, tidak bisa rumus/warna); Cetak / Simpan PDF juga nilai jadi.
          Angka laporan sama dengan Pusat Keuangan (satu rumus yang sama).
        </p>
      </div>

      {/* ===== Dokumen laporan (ini yang tercetak) ===== */}
      <div className="report-doc rounded-2xl border border-[var(--line)] bg-white p-5 sm:p-8">
        {/* Kop */}
        <div className="rounded-xl bg-brand-700 px-5 py-4 text-white">
          <p className="font-display text-lg font-bold leading-tight sm:text-xl">Laksha Tuah Photo Contest</p>
          <p className="mt-0.5 text-sm font-semibold text-white/90">Laporan Keuangan — {data.scopeLabel}{data.theme ? ` · Tema ${data.theme}` : ''}</p>
          <p className="mt-1 text-xs text-white/75">{data.periodLabel} · Dicetak {formatDate(data.printedAt, true)} WIB</p>
        </div>

        {/* KPI + Laporan Laba Rugi */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">KPI Bisnis</h2>
          <p className="text-xs text-slate-500">Mode: {f.mode} · {b.headlineVerdict} · {b.countedParticipants} peserta dihitung · {b.paidParticipants} berbayar · {b.pendingParticipants} menunggu verifikasi</p>
          {b.warnings.map((w) => (
            <p key={w} className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 ring-1 ring-amber-200">{w}</p>
          ))}
          <table className="report-table mt-3 w-full text-left text-sm">
            <tbody className="divide-y divide-slate-100">
              {kpiRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 font-medium text-slate-700">{row.label}</td>
                  <td className="py-2 text-right font-bold text-slate-900">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Laporan Laba Rugi (Income Statement)</h2>
          <p className="text-xs text-slate-500">Prakiraan mengasumsikan hadiah tunai penuh semua slot ({rupiah(b.cashPrizeCommitment)}); Aktual hanya pemenang yang sudah ditetapkan dan biaya yang sudah dibeli/dibayar.</p>
          <table className="report-table mt-3 w-full text-left text-sm">
            <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-2">Uraian</th><th className="py-2 text-right">Prakiraan</th><th className="py-2 text-right">Aktual</th><th className="py-2 text-right">Selisih (aktual − prakiraan)</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {b.incomeStatement.map((row) => {
                const bold = row.kind === 'subtotal' || row.kind === 'profit'
                const neg = row.kind === 'deduction' || row.kind === 'cogs' || row.kind === 'opex'
                const fmt = (v: number) => (neg ? `(${rupiah(v)})` : signed(v))
                // Selisih bertanda sama dengan tampilan barisnya (sama
                // dengan Keuangan): baris biaya/diskon tampil dalam
                // kurung, jadi selisihnya prakiraan − aktual; positif
                // berarti biaya aktual lebih kecil dari prakiraan.
                const selisih = neg ? row.forecast - row.actual : row.actual - row.forecast
                return (
                  <tr key={row.key} className={row.kind === 'profit' ? 'bg-brand-50/70' : bold ? 'bg-slate-50' : ''}>
                    <td className={`py-2 ${bold ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>{row.label}</td>
                    <td className={`py-2 text-right tabular-nums ${bold ? 'font-extrabold text-slate-900' : ''}`}>{fmt(row.forecast)}</td>
                    <td className={`py-2 text-right tabular-nums ${bold ? 'font-extrabold text-slate-900' : ''}`}>{fmt(row.actual)}</td>
                    <td className="py-2 text-right tabular-nums text-slate-500">{signed(selisih)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Margin kotor prakiraan {pct(b.grossMarginForecastPct)} · margin bersih prakiraan {pct(b.netMarginForecastPct)} ·
            margin bersih aktual {pct(b.netMarginActualPct)}. Selisih = aktual − prakiraan dengan tanda sesuai
            tampilan barisnya: pada baris biaya/diskon (bertanda kurung), selisih positif berarti biaya aktual
            lebih kecil dari prakiraan. Diskon kupon Golden Ticket/Voucher adalah potongan pendapatan,
            bukan HPP, supaya tidak dihitung dobel dengan baris buku modalnya.
          </p>
        </section>

        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Titik Impas &amp; Margin per Paket</h2>
          <table className="report-table mt-3 w-full text-left text-sm">
            <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-2">Skenario titik impas</th><th className="py-2 text-right">Peserta minimal</th><th className="py-2 text-right">Pendapatan saat impas</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {b.breakEven.map((s) => (
                <tr key={s.key}>
                  <td className="py-2 font-medium text-slate-700">{s.label}</td>
                  <td className="py-2 text-right font-bold text-slate-900">{s.participants ?? '—'}</td>
                  <td className="py-2 text-right">{s.revenueAtBreakEven === null ? '—' : rupiah(s.revenueAtBreakEven)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="report-table mt-4 w-full text-left text-sm">
            <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-2">Paket</th><th className="py-2 text-right">Harga</th><th className="py-2 text-right">Modal langsung</th><th className="py-2 text-right">Margin</th><th className="py-2 text-right">Terjual</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {b.packageMargins.map((p) => (
                <tr key={`${p.packageId}-${p.code}`}>
                  <td className="py-2 font-medium text-slate-700">{p.name}{p.costMissing && <span className="block text-[11px] font-medium text-amber-700">Harga modal belum diisi</span>}</td>
                  <td className="py-2 text-right">{rupiah(p.price)}</td>
                  <td className="py-2 text-right">{rupiah(p.directCost)}</td>
                  <td className={`py-2 text-right font-bold ${p.margin < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{signed(p.margin)} · {pct(p.marginPct)}</td>
                  <td className="py-2 text-right">{p.sold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Pemasukan per paket */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Pemasukan per Paket</h2>
          {f.byPackage.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Belum ada pemasukan pada cakupan ini.</p>
          ) : (
            <table className="report-table mt-3 w-full text-left text-sm">
              <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
                <tr><th className="py-2">Paket</th><th className="py-2 text-right">Jumlah</th><th className="py-2 text-right">Kotor</th><th className="py-2 text-right">Diskon</th><th className="py-2 text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {f.byPackage.map((p) => (
                  <tr key={p.code}>
                    <td className="py-2.5 font-medium text-slate-800">{p.name}</td>
                    <td className="py-2.5 text-right">{p.count}</td>
                    <td className="py-2.5 text-right">{rupiah(p.gross)}</td>
                    <td className="py-2.5 text-right text-rose-500">-{rupiah(p.discount)}</td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">{rupiah(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Metode pembayaran */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Metode Pembayaran</h2>
          {f.byPayment.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Belum ada transaksi disetujui pada cakupan ini.</p>
          ) : (
            <table className="report-table mt-3 w-full text-left text-sm">
              <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
                <tr><th className="py-2">Metode</th><th className="py-2 text-right">Transaksi</th><th className="py-2 text-right">Total</th><th className="py-2 text-right">Pangsa</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {f.byPayment.map((p) => (
                  <tr key={p.method}>
                    <td className="py-2.5 font-medium text-slate-800">{p.method}</td>
                    <td className="py-2.5 text-right">{p.count}</td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">{rupiah(p.total)}</td>
                    <td className="py-2.5 text-right">{pct(p.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Biaya modal */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Biaya Modal</h2>
          {data.costRows.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Belum ada item biaya pada cakupan ini.</p>
          ) : (
            <>
              <table className="report-table mt-3 w-full text-left text-sm">
                <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
                  <tr><th className="py-2">Item</th><th className="py-2 text-right">Jumlah</th><th className="py-2 text-right">Harga / Unit</th><th className="py-2 text-right">Total</th><th className="py-2 text-right">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.costRows.map((c) => (
                    <tr key={c.item.id}>
                      <td className="py-2.5">
                        <span className="font-medium text-slate-800">{c.item.name}</span>
                        <span className="block text-[11px] text-slate-400">
                          {costCategoryLabel(c.item.category)}
                          {c.prizeTitle ? ` · Hadiah: ${c.prizeTitle}` : ''}
                          {c.item.unitBasis === 'PER_GRAM' ? ` · ${c.item.gramsPerUnit ?? 1} gram/unit` : ''}
                          {c.excludedFromPL ? ' · tidak masuk hitung laba' : ''}
                        </span>
                        {c.item.unitCost === 0 && <span className="block text-[11px] font-medium text-amber-700">Harga modal belum diisi Owner</span>}
                      </td>
                      <td className="py-2.5 text-right">{c.qty}</td>
                      <td className="py-2.5 text-right">{rupiah(c.item.unitCost)}{c.item.unitBasis === 'PER_GRAM' ? '/gram' : ''}</td>
                      <td className="py-2.5 text-right font-semibold text-slate-900">{rupiah(c.total)}</td>
                      <td className="py-2.5 text-right">{costStatusLabel(c.item.status)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-brand-700 text-sm font-bold text-slate-900">
                  <tr><td className="py-2.5" colSpan={3}>Total Rencana</td><td className="py-2.5 text-right">{rupiah(data.plannedCost)}</td><td /></tr>
                  <tr><td className="py-2.5" colSpan={3}>Total Sudah Dibeli / Dibayar</td><td className="py-2.5 text-right">{rupiah(data.realizedCost)}</td><td /></tr>
                  <tr><td className="py-2.5" colSpan={3}>Total Semua Biaya Modal</td><td className="py-2.5 text-right">{rupiah(data.allCost)}</td><td /></tr>
                </tfoot>
              </table>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                Status: {COST_STATUSES.map((s) => s.label).join(' · ')}. Total per baris dihitung ulang dari jumlah × harga
                (per gram untuk emas). Baris Voucher / Golden Ticket hanya catatan — nilainya sudah tercermin sebagai biaya kupon.
              </p>
            </>
          )}
        </section>

        {/* Hadiah tunai per pemenang */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Hadiah Tunai per Pemenang</h2>
          {data.winnerRows.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Belum ada pemenang pada cakupan ini.</p>
          ) : (
            <>
              <table className="report-table mt-3 w-full text-left text-sm">
                <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
                  <tr><th className="py-2">Predikat</th><th className="py-2">Pemenang</th><th className="py-2 text-right">No.</th><th className="py-2 text-right">Tunai</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.winnerRows.map((w) => (
                    <tr key={w.winner.id}>
                      <td className="py-2.5 font-medium text-slate-800">{w.winner.awardTitle}</td>
                      <td className="py-2.5">{w.name}</td>
                      <td className="py-2.5 text-right">{w.participantNumber ? `#${String(w.participantNumber).padStart(3, '0')}` : '-'}</td>
                      <td className="py-2.5 text-right font-semibold text-slate-900">{rupiah(w.winner.cashPrize)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-brand-700 text-sm font-bold text-slate-900">
                  <tr><td className="py-2.5" colSpan={3}>Total Hadiah Tunai</td><td className="py-2.5 text-right">{rupiah(f.cashPrizes)}</td></tr>
                </tfoot>
              </table>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                Dihitung per baris pemenang — satu peserta yang menang dua predikat dihitung dua kali.
              </p>
            </>
          )}
        </section>

        {/* Transaksi lengkap */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Daftar Transaksi</h2>
          <p className="text-xs text-slate-500">{data.transactions.length} transaksi disetujui · seluruhnya, tanpa batas tampil</p>
          {data.transactions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Belum ada transaksi disetujui pada cakupan ini.</p>
          ) : (
            <table className="report-table mt-3 w-full text-left text-sm">
              <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
                <tr><th className="py-2">Nama Anak</th><th className="py-2">Paket</th><th className="py-2">Metode</th><th className="py-2">Tanggal</th><th className="py-2 text-right">Harga</th><th className="py-2 text-right">Diskon</th><th className="py-2 text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.transactions.map((t) => (
                  <tr key={`${t.name}-${t.date}-${t.total}`}>
                    <td className="py-2.5">
                      <span className="font-medium text-slate-800">{t.name}</span>
                      <span className="block text-[11px] text-slate-400">
                        {t.participantNumber ? `#${String(t.participantNumber).padStart(3, '0')} · ` : ''}{t.category} · {t.eventLabel}
                      </span>
                    </td>
                    <td className="py-2.5">{t.packageName}</td>
                    <td className="py-2.5">{t.method}</td>
                    <td className="py-2.5">{formatDate(`${t.date}T00:00:00.000Z`)}</td>
                    <td className="py-2.5 text-right">{rupiah(t.original)}</td>
                    <td className="py-2.5 text-right text-rose-500">-{rupiah(t.discount)}</td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">{rupiah(t.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-brand-700 text-sm font-bold text-slate-900">
                <tr>
                  <td className="py-2.5" colSpan={4}>Total {data.transactions.length} transaksi</td>
                  <td className="py-2.5 text-right">{rupiah(trxOriginal)}</td>
                  <td className="py-2.5 text-right text-rose-500">-{rupiah(trxDiscount)}</td>
                  <td className="py-2.5 text-right">{rupiah(trxTotal)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </section>

        {/* Tanda tangan */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Tanda Tangan</h2>
          <div className="mt-3 grid grid-cols-2 gap-8 text-center">
            <div>
              <p className="text-sm font-semibold text-slate-700">Disusun oleh</p>
              <div className="h-12" />
              <p className="border-t border-slate-400 pt-1 text-xs text-slate-500">(........................................)</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700">Disetujui</p>
              <div className="h-12" />
              <p className="border-t border-slate-400 pt-1 text-xs text-slate-500">(........................................)</p>
            </div>
          </div>
          <p className="mt-4 text-center text-[11px] text-slate-400">
            Laporan ini dibuat otomatis dari data Laksha Tuah Photo Contest · {data.scopeLabel} · Dicetak {formatDate(data.printedAt, true)} WIB
          </p>
        </section>
      </div>

      {/* Penjelasan rumus (layar saja) */}
      <Card className="print:hidden">
        <SectionTitle title="Cara baca laporan ini" subtitle="Rumus yang sama dengan Pusat Keuangan dan server" dense />
        <p className="text-xs leading-relaxed text-slate-500">
          Laba prakiraan = omzet kotor − biaya kupon − potongan promo − komitmen hadiah tunai penuh semua slot − biaya modal prakiraan.
          Laba aktual memakai hadiah tunai pemenang yang sudah ditetapkan dan biaya modal yang sudah dibeli/dibayar saja.
          Kupon Golden Ticket / Voucher yang ditebus ditampilkan sebagai potongan pendapatan supaya tidak dobel dengan baris buku modalnya.
          {b.swapScenarioNote ? ` ${b.swapScenarioNote}` : ''}
        </p>
      </Card>
    </div>
  )
}
