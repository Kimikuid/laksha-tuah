import { AlertTriangle, Scale, TrendingDown, TrendingUp } from 'lucide-react'
import { Badge, Card, SectionTitle } from '../../components/ui'
import type { BusinessFinance, FinanceSummary } from '../../lib/finance'
import { formatDate, rupiah } from '../../lib/utils'

/**
 * Panel keuangan bisnis Owner (2026-12-14): KPI, Laporan Laba Rugi,
 * Paket & Titik Impas, Arus Kas. Semua angka dari finance.business
 * (buildFinance) — komponen ini hanya menampilkan, tidak menghitung
 * ulang rumus uang. Istilah akuntansi berdampingan bahasa manusia.
 */

const pct = (v: number) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
const signed = (v: number) => (v < 0 ? `−${rupiah(-v)}` : rupiah(v))

const KpiCard = ({ label, value, sub, tone }: {
  label: string; value: string; sub: string; tone?: 'green' | 'red' | 'gold' | 'plain'
}) => (
  <div className={`rounded-xl p-3 ${tone === 'green' ? 'bg-emerald-50' : tone === 'red' ? 'bg-rose-50' : tone === 'gold' ? 'bg-gold-50' : 'bg-slate-50'}`}>
    <p className="text-[11px] font-semibold leading-tight text-slate-500">{label}</p>
    <p className={`mt-1 font-display text-base font-extrabold leading-none sm:text-lg ${tone === 'green' ? 'text-emerald-700' : tone === 'red' ? 'text-rose-700' : 'text-slate-900'}`}>{value}</p>
    <p className="mt-1 text-[10px] leading-snug text-slate-500">{sub}</p>
  </div>
)

export const FinanceWarnings = ({ b }: { b: BusinessFinance }) => (
  b.warnings.length ? (
    <div className="space-y-1.5">
      {b.warnings.map((w) => (
        <p key={w} className="flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{w}</span>
        </p>
      ))}
    </div>
  ) : null
)

export function KpiPanel({ f }: { f: FinanceSummary }) {
  const b = f.business
  const untung = b.headlineProfit >= 0
  return (
    <div className="space-y-3">
      <Card className={untung ? 'border-emerald-200' : 'border-rose-200'}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500">
              {f.mode === 'Aktual' ? 'Laba Bersih Aktual' : 'Prakiraan Laba Bersih'}
            </p>
            <p className={`mt-1 font-display text-3xl font-extrabold leading-none ${untung ? 'text-emerald-700' : 'text-rose-700'}`}>
              {signed(b.headlineProfit)}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Event ini {b.headlineVerdict.toLowerCase()} <strong>{rupiah(Math.abs(b.headlineProfit))}</strong> dari{' '}
              <strong>{b.countedParticipants} peserta</strong> · margin bersih {pct(b.headlineMarginPct)}
              {b.netRevenue > 0 && (b.headlineProfit >= 0
                ? <> — dari tiap Rp100rb pendapatan bersih, {rupiah(Math.round(b.headlineMarginPct * 1000))} jadi laba</>
                : <> — biaya melebihi pendapatan bersih sebesar {rupiah(Math.abs(b.headlineProfit))}, jadi marginnya negatif</>)}.
            </p>
            {f.mode !== 'Aktual' && (
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Prakiraan sudah mengasumsikan hadiah tunai penuh {rupiah(b.cashPrizeCommitment)} untuk semua slot,
                jadi tidak terlihat untung semu sebelum pengumuman.
              </p>
            )}
            {b.swapScenarioNote && (
              <p className="mt-1 text-[11px] leading-relaxed text-amber-700">{b.swapScenarioNote}</p>
            )}
          </div>
          <Badge tone={b.headlineVerdict === 'Untung' ? 'green' : b.headlineVerdict === 'Rugi' ? 'red' : 'amber'}>
            {untung ? <TrendingUp size={12} /> : <TrendingDown size={12} />} {b.headlineVerdict}
          </Badge>
        </div>
        <div className="mt-3">
          <FinanceWarnings b={b} />
        </div>
      </Card>

      <Card>
        <SectionTitle title="KPI Bisnis" subtitle="Indikator kunci event ini — istilah akuntansi + artinya" dense />
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <KpiCard label="Pendapatan Kotor" value={rupiah(b.grossRevenue)} sub="Harga paket penuh semua peserta belum ditolak" />
          <KpiCard label="Diskon Kupon + Promo" value={`−${rupiah(b.discountTotal)}`} sub="Golden Ticket, Voucher, dan promo yang dipakai" />
          <KpiCard label="Pendapatan Bersih" value={rupiah(b.netRevenue)} sub="Uang yang benar-benar jadi hak panitia" tone="gold" />
          <KpiCard label="HPP prakiraan" value={rupiah(b.cogsForecast)} sub="Hadiah tunai + piala/piagam + piala Anti Zonk" />
          <KpiCard label="Laba Kotor" value={signed(b.grossProfitForecast)} sub={`Margin kotor ${pct(b.grossMarginForecastPct)} dari pendapatan bersih`} tone={b.grossProfitForecast >= 0 ? 'green' : 'red'} />
          <KpiCard label="Beban Operasional" value={rupiah(b.opexForecast)} sub="Biaya jalan event di luar hadiah" />
          <KpiCard label="Laba Bersih" value={signed(b.netProfitForecast)} sub={`Margin bersih ${pct(b.netMarginForecastPct)} · aktual ${signed(b.netProfitActual)}`} tone={b.netProfitForecast >= 0 ? 'green' : 'red'} />
          <KpiCard label="Pendapatan rata-rata per peserta berbayar" value={rupiah(b.arpu)} sub={`Pendapatan bersih rata-rata · tiket kotor ${rupiah(b.avgGrossTicket)}`} />
          <KpiCard label="Peserta berbayar" value={String(b.paidParticipants)} sub={`${b.countedParticipants} dihitung · ${b.pendingParticipants} menunggu verifikasi · ${b.rejectedParticipants} ditolak`} />
          <KpiCard label="Konversi verifikasi" value={pct(b.verificationConversionPct)} sub="Pendaftar yang lolos verifikasi pembayaran" />
          <KpiCard label="Titik impas (bauran sekarang)" value={b.breakEven[0].participants === null ? '—' : `${b.breakEven[0].participants} peserta`} sub={b.breakEvenRemaining === null ? 'Kontribusi per peserta belum positif' : b.breakEvenRemaining === 0 ? 'Sudah melewati titik impas' : `Kurang ${b.breakEvenRemaining} peserta lagi menuju impas`} tone={b.breakEvenRemaining === 0 ? 'green' : 'plain'} />
          <KpiCard label="Saldo kas berjalan" value={signed(b.cashBalance)} sub={`Masuk terverifikasi ${rupiah(b.cashInVerified)} · kewajiban tunai belum dibayar ${rupiah(b.cashPrizePayable)}`} tone={b.cashBalance >= 0 ? 'green' : 'red'} />
        </div>
        {f.byPackage.length > 0 && (
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <p className="text-xs font-bold text-slate-800">Bauran paket</p>
            <div className="mt-2 space-y-1.5">
              {f.byPackage.map((p) => (
                <div key={p.code} className="flex items-center gap-2 text-[11px]">
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{p.name}</span>
                  <span className="shrink-0 text-slate-500">{p.count} peserta · {rupiah(p.total)}</span>
                  <span className="w-10 shrink-0 text-right font-bold text-brand-700">{p.share}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

export function IncomeStatementPanel({ f }: { f: FinanceSummary }) {
  const b = f.business
  const pctOf = (v: number) => (b.netRevenue ? pct(Math.round((v / b.netRevenue) * 1000) / 10) : '—')
  return (
    <Card>
      <SectionTitle
        title="Laporan Laba Rugi (Income Statement)"
        subtitle="Prakiraan = komitmen penuh sebelum pengumuman · Aktual = yang sudah terjadi · % dari pendapatan bersih"
        dense
      />
      <FinanceWarnings b={b} />
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-[13px]">
          <thead className="border-b-2 border-brand-700 text-[11px] font-semibold text-slate-500">
            <tr>
              <th className="py-2 pr-2">Uraian</th>
              <th className="py-2 text-right">Prakiraan</th>
              <th className="py-2 text-right">Aktual</th>
              <th className="hidden py-2 text-right sm:table-cell">Selisih (aktual−prakiraan)</th>
              <th className="py-2 text-right">% Pendapatan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {b.incomeStatement.map((row) => {
              const bold = row.kind === 'subtotal' || row.kind === 'profit'
              const negative = row.kind === 'deduction' || row.kind === 'cogs' || row.kind === 'opex'
              const fmt = (v: number) => (negative ? `(${rupiah(v)})` : signed(v))
              return (
                <tr key={row.key} className={row.kind === 'profit' ? 'bg-brand-50/70' : bold ? 'bg-slate-50' : ''}>
                  <td className={`py-2 pr-2 ${bold ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                    {row.label}
                    {row.note && <span className="block text-[10px] font-normal leading-snug text-slate-400">{row.note}</span>}
                  </td>
                  <td className={`py-2 text-right tabular-nums ${bold ? 'font-extrabold text-slate-900' : 'text-slate-700'}`}>{fmt(row.forecast)}</td>
                  <td className={`py-2 text-right tabular-nums ${bold ? 'font-extrabold text-slate-900' : 'text-slate-700'}`}>{fmt(row.actual)}</td>
                  <td className="hidden py-2 text-right tabular-nums text-slate-500 sm:table-cell">{signed(negative ? row.forecast - row.actual : row.actual - row.forecast)}</td>
                  <td className="py-2 text-right tabular-nums text-slate-500">{pctOf(row.forecast)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        Margin kotor prakiraan {pct(b.grossMarginForecastPct)} · margin bersih prakiraan {pct(b.netMarginForecastPct)} ·
        margin bersih aktual {pct(b.netMarginActualPct)}. Selisih = aktual − prakiraan dengan tanda sesuai
        tampilan barisnya: pada baris biaya/diskon (bertanda kurung), selisih positif berarti biaya aktual
        lebih kecil dari prakiraan. Diskon kupon Golden Ticket/Voucher ditampilkan sebagai
        potongan pendapatan (bukan HPP) supaya tidak dihitung dobel dengan baris buku modalnya.
      </p>
    </Card>
  )
}

export function PackageBreakEvenPanel({ f }: { f: FinanceSummary }) {
  const b = f.business
  return (
    <div className="space-y-3">
      <Card className="border-gold-200">
        <SectionTitle
          title="Titik Impas"
          subtitle={`Biaya tetap yang harus tertutup: ${rupiah(b.fixedCosts)} (hadiah tunai penuh + piala pemenang/piagam + operasional)`}
          dense
        />
        <FinanceWarnings b={b} />
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {b.breakEven.map((s) => (
            <div key={s.key} className={`rounded-xl p-3 ${s.key === 'mix' ? 'bg-brand-50 ring-1 ring-brand-200' : 'bg-slate-50'}`}>
              <p className="flex items-center gap-1.5 text-[11px] font-bold leading-tight text-slate-700"><Scale size={13} className="shrink-0 text-brand-600" /> {s.label}</p>
              <p className="mt-1.5 font-display text-2xl font-extrabold leading-none text-slate-900">
                {s.participants === null ? '—' : `${s.participants} peserta`}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-slate-500">
                {s.participants === null
                  ? 'Kontribusi per peserta tidak positif — harga tidak menutup modal langsungnya.'
                  : <>Pendapatan ±{rupiah(s.revenueAtBreakEven ?? 0)} · kontribusi {rupiah(s.contributionPerParticipant)}/peserta</>}
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{s.note}</p>
            </div>
          ))}
        </div>
        {b.breakEven[0].participants !== null && (
          <div className="mt-3">
            <div className="flex justify-between text-[11px] font-semibold text-slate-600">
              <span>Progres menuju impas (bauran sekarang)</span>
              <span>{b.countedParticipants} / {b.breakEven[0].participants} peserta · {pct(b.breakEvenProgressPct)}</span>
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Progres titik impas ${pct(b.breakEvenProgressPct)}`}>
              <div className={`h-full rounded-full transition-all duration-500 ${b.breakEvenProgressPct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${b.breakEvenProgressPct}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {b.breakEvenRemaining === 0
                ? 'Sudah impas — peserta berikutnya menambah laba.'
                : `Kurang ${b.breakEvenRemaining} peserta lagi dengan bauran paket seperti sekarang.`}
            </p>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Margin per Paket" subtitle="Harga jual dikurangi modal langsung per peserta (piala Anti Zonk + ongkir bila ada barisnya)" dense />
        <div className="space-y-2">
          {b.packageMargins.map((p) => {
            const thin = p.marginPct < 20
            return (
              <div key={`${p.packageId}-${p.code}`} className={`rounded-xl border p-3 ${p.margin < 0 ? 'border-rose-200 bg-rose-50/60' : thin ? 'border-amber-200 bg-amber-50/50' : 'border-[var(--line)]'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-slate-900">{p.name}</p>
                    <p className="text-[11px] text-slate-500">
                      Harga {rupiah(p.price)} − modal langsung {rupiah(p.directCost)} ({p.directCostLabel})
                      {p.costMissing && <span className="font-semibold text-amber-700"> · harga modal belum diisi, margin belum nyata</span>}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`font-display text-base font-extrabold leading-none ${p.margin < 0 ? 'text-rose-700' : thin ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {signed(p.margin)} · {pct(p.marginPct)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">{p.sold} terjual · {pct(p.sharePct)} peserta</p>
                  </div>
                </div>
                {p.margin < 0 && <p className="mt-1 text-[11px] font-semibold text-rose-700">Margin negatif — tiap penjualan paket ini menambah rugi sebelum biaya tetap.</p>}
                {p.margin >= 0 && thin && !p.costMissing && <p className="mt-1 text-[11px] text-amber-800">Margin tipis — hati-hati bila harga modal/ongkir naik.</p>}
              </div>
            )
          })}
          {b.packageMargins.length === 0 && <p className="py-3 text-center text-sm text-slate-500">Belum ada paket pada cakupan ini.</p>}
        </div>
      </Card>
    </div>
  )
}

export function CashflowPanel({ f }: { f: FinanceSummary }) {
  const b = f.business
  const maxInflow = Math.max(1, ...b.cashflowDaily.map((d) => d.inflow))
  const recent = b.cashflowDaily.slice(-14)
  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle title="Arus Kas" subtitle="Uang masuk terverifikasi per hari — hanya pembayaran yang sudah disetujui Admin" dense />
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <KpiCard label="Uang masuk terverifikasi" value={rupiah(b.cashInVerified)} sub={`${b.paidParticipants} peserta berbayar`} tone="green" />
          <KpiCard label="Uang keluar terealisasi" value={rupiah(b.cashOutRealized + b.cashPrizeActual)} sub="Biaya sudah dibeli/dibayar + hadiah tunai pemenang" />
          <KpiCard label="Saldo kas berjalan" value={signed(b.cashBalance)} sub="Masuk terverifikasi dikurangi keluar terealisasi" tone={b.cashBalance >= 0 ? 'green' : 'red'} />
          <KpiCard label="Kewajiban hadiah tunai" value={rupiah(b.cashPrizePayable)} sub={b.announcementDate ? `Komitmen penuh dibayar sekitar pengumuman ${formatDate(b.announcementDate)}` : 'Komitmen hadiah tunai yang belum dibayar'} tone="gold" />
        </div>
        {recent.length ? (
          <>
            <div className="mt-4 flex h-36 items-end gap-1.5 border-b border-[var(--line)] pb-1" role="img" aria-label="Grafik uang masuk per hari">
              {recent.map((d) => (
                <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${formatDate(`${d.date}T00:00:00.000Z`)} · ${rupiah(d.inflow)} · ${d.count} peserta`}>
                  <span className="w-full rounded-t-md bg-emerald-400" style={{ height: `${Math.max(4, (d.inflow / maxInflow) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-slate-400">
              <span>{formatDate(`${recent[0].date}T00:00:00.000Z`)}</span>
              <span>{recent.length} hari terakhir ada pembayaran</span>
              <span>{formatDate(`${recent[recent.length - 1].date}T00:00:00.000Z`)}</span>
            </div>
            <div className="mt-3 space-y-1">
              {[...recent].reverse().slice(0, 7).map((d) => (
                <div key={d.date} className="flex justify-between gap-2 text-[11px]">
                  <span className="text-slate-600">{formatDate(`${d.date}T00:00:00.000Z`)} · {d.count} peserta</span>
                  <span className="font-semibold text-emerald-700">+{rupiah(d.inflow)}</span>
                  <span className="w-28 shrink-0 text-right text-slate-400">kumulatif {rupiah(d.cumulative)}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Belum ada pembayaran terverifikasi pada cakupan ini.</p>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
          Arus kas berbeda dari laba: laba prakiraan menghitung komitmen hadiah penuh dan peserta yang menunggu
          verifikasi, sedangkan kas hanya uang yang benar-benar sudah masuk dan keluar.
        </p>
      </Card>
    </div>
  )
}
