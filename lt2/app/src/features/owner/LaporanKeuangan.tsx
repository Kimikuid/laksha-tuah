import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet, Printer, ReceiptText } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, SectionTitle, Select, useToast } from '../../components/ui'
import { buildLaporanCsv, buildLaporanData, laporanFileBase } from '../../lib/laporanKeuangan'
import { downloadLaporanExcel } from '../../lib/laporanExcel'
import { downloadDataUrl, formatDate, rupiah } from '../../lib/utils'
import { COST_STATUSES, costCategoryLabel, costStatusLabel } from './Keuangan'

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
  const [eventId, setEventId] = useState(0)
  const [excelBusy, setExcelBusy] = useState(false)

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

  const onCsv = () => {
    const csv = buildLaporanCsv(state, eventId)
    downloadDataUrl(`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, `${laporanFileBase(eventId)}.csv`)
    toast('Laporan CSV diunduh.')
  }

  const trxOriginal = data.transactions.reduce((s, t) => s + t.original, 0)
  const trxDiscount = data.transactions.reduce((s, t) => s + t.discount, 0)
  const trxTotal = data.transactions.reduce((s, t) => s + t.total, 0)

  const summaryRows: { label: string; value: number; negative?: boolean; bold?: boolean; note?: string }[] = [
    { label: 'Omzet Kotor', value: f.grossIncome, note: `${f.counted.length} pendaftar dihitung · ${f.approved.length} disetujui` },
    { label: 'Biaya Kupon (Hadiah)', value: f.couponCost, negative: true, note: 'Golden Ticket + Voucher yang sudah ditebus' },
    { label: 'Potongan Special Offer', value: f.promoDiscount, negative: true, note: 'Promo terbatas Beranda yang dipakai pendaftar' },
    { label: 'Pemasukan Bersih', value: f.netIncome, bold: true },
    { label: 'Hadiah Tunai', value: f.cashPrizes, negative: true, note: `${data.winnerRows.length} baris pemenang · dihitung per baris` },
    { label: 'Biaya Modal (Prakiraan)', value: f.goodsCostForecast, negative: true, note: `Rencana ${rupiah(data.plannedCost)} · sudah dibeli/dibayar ${rupiah(data.realizedCost)}` },
    { label: 'Biaya Modal (Aktual)', value: f.goodsCostActual, negative: true },
    { label: 'Laba (Prakiraan)', value: f.profitForecast, bold: true, note: `Margin ${f.marginForecast}% · ${f.verdict}` },
    { label: 'Laba (Aktual)', value: f.profitActual, bold: true },
  ]

  return (
    <div className="space-y-3">
      {/* ===== Kontrol layar (tidak ikut tercetak) ===== */}
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-7 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone="amber"><ReceiptText size={12} /> Owner Only</Badge>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Laporan Keuangan</h1>
            <p className="mt-1 text-sm text-slate-500">Dokumen laporan per event — cetak / simpan PDF, atau unduh Excel berformat.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              <option value={0}>Semua Event</option>
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button variant="ghost" onClick={onPrint}><Printer size={15} /> Cetak / Simpan PDF</Button>
            <Button variant="ghost" onClick={onExcel} disabled={excelBusy}><FileSpreadsheet size={15} /> {excelBusy ? 'Membuat Excel…' : 'Unduh Excel'}</Button>
            <Button variant="ghost" onClick={onCsv}><Download size={15} /> Unduh CSV</Button>
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
          CSV adalah format teks polos sehingga tidak bisa diwarnai — untuk laporan berformat, gunakan Excel (.xlsx) atau Cetak / Simpan PDF.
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

        {/* Ringkasan untung / rugi */}
        <section className="mt-6">
          <h2 className="font-display text-base font-bold text-slate-900">Ringkasan Untung / Rugi</h2>
          <p className="text-xs text-slate-500">Mode: {f.mode} · {f.verdict} · {f.counted.length} pendaftar dihitung · {f.approved.length} disetujui · {f.pending.length} menunggu verifikasi</p>
          <table className="report-table mt-3 w-full text-left text-sm">
            <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-2">Uraian</th><th className="py-2 text-right">Jumlah</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2.5">
                    <span className={row.bold ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}>{row.label}</span>
                    {row.note && <span className="block text-[11px] font-normal text-slate-400">{row.note}</span>}
                  </td>
                  <td className={`py-2.5 text-right ${row.bold ? 'font-extrabold text-slate-900' : 'font-semibold text-slate-800'}`}>
                    {row.negative ? `-${rupiah(row.value)}` : rupiah(row.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            Pemasukan dihitung KOTOR (harga paket penuh); diskon kupon yang sudah ditebus dihitung sebagai biaya hadiah.
            Hadiah tunai dihitung per baris pemenang. Baris buku biaya kategori Voucher / Golden Ticket tidak masuk hitung laba —
            nilainya sudah tercermin sebagai biaya kupon di atas.
          </p>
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
                    <td className="py-2.5 text-right">{p.share}%</td>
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
                      <td className="py-2.5 text-right">{c.item.quantity}</td>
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
          Laba prakiraan = omzet kotor − biaya kupon − hadiah tunai − biaya modal (semua status).
          Laba aktual memakai biaya modal yang sudah dibeli/dibayar saja. Hadiah tunai dihitung per baris pemenang;
          kupon Golden Ticket / Voucher yang ditebus dihitung sebagai biaya hadiah, bukan sebagai potongan pemasukan.
        </p>
      </Card>
    </div>
  )
}
