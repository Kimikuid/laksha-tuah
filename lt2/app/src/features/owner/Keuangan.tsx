import { useMemo, useState } from 'react'
import { Banknote, Download, Gift, PieChart, Ticket, TrendingUp, Wallet } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { buildFinance, financeByEvent, packageOf } from '../../lib/finance'
import { downloadDataUrl, formatDate, rupiah } from '../../lib/utils'

const MONTH_LABELS: Record<string, string> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'Mei', '06': 'Jun',
  '07': 'Jul', '08': 'Agu', '09': 'Sep', '10': 'Okt', '11': 'Nov', '12': 'Des',
}

const monthLabel = (month: string) => {
  const [year, id] = month.split('-')
  return `${MONTH_LABELS[id] ?? id} ${year}`
}

export function Keuangan() {
  const { state } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(0)
  const [selectedMonth, setSelectedMonth] = useState('')
  const [query, setQuery] = useState('')

  const finance = useMemo(() => buildFinance(state, eventId), [state, eventId])
  const {
    registrations: scope, approved, gross, discount, net, prizes, profit,
    pendingValue, coupons: couponScope, redeemed, redemptionRate: rate,
    byPayment: paymentBreakdown, byPackage: packageBreakdown,
    monthly, avgOrder, margin, antiZonk, regular,
  } = finance
  const perEvent = financeByEvent(state).map(({ event, finance: f }) => ({
    event, count: f.approved.length, income: f.net, cost: f.prizes, profit: f.profit, discount: f.discount,
  }))
  const maxMonth = Math.max(1, ...monthly.map((m) => m.income))
  const maxPackage = Math.max(1, ...packageBreakdown.map((p) => p.total))
  const splitTotal = Math.max(1, regular.total + antiZonk.total)

  const transactions = useMemo(() => {
    const q = query.trim().toLowerCase()
    return approved
      .filter((r) => !selectedMonth || (r.approvedAt ?? r.createdAt).startsWith(selectedMonth))
      .filter((r) => !q || r.childFullName.toLowerCase().includes(q) || (r.instagramHandle ?? '').toLowerCase().includes(q))
      .slice(0, 40)
  }, [approved, selectedMonth, query])

  const exportCsv = () => {
    const rows = [
      ['Event', 'Nama Anak', 'Status', 'Paket', 'Metode', 'Tanggal', 'Harga', 'Diskon', 'Total'],
      ...scope.map((r) => {
        const event = state.events.find((e) => e.id === r.eventId)
        const pkg = packageOf(state, r)
        return [
          `Event Ke-${event?.eventNumber ?? r.eventId}`, r.childFullName, r.status,
          pkg?.packageName ?? '-', r.paymentMethod ?? '-', (r.approvedAt ?? r.createdAt).slice(0, 10),
          r.originalAmount, r.discountAmount, r.finalAmount,
        ]
      }),
    ]
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
    downloadDataUrl(`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`, `laporan-keuangan-event-${eventId || 'semua'}.csv`)
    toast('Laporan CSV diunduh.')
  }

  const stats = [
    { label: 'Omzet Kotor', value: rupiah(gross), sub: `${approved.length} pendaftar disetujui`, icon: Wallet },
    { label: 'Omzet Bersih', value: rupiah(net), sub: `Diskon ${rupiah(discount)} · rata-rata ${rupiah(avgOrder)}`, icon: TrendingUp },
    { label: 'Hadiah Tunai', value: rupiah(prizes), sub: `Margin ${margin}% dari omzet`, icon: Gift },
    { label: 'Laba Kotor', value: rupiah(profit), sub: `Potensial ${rupiah(pendingValue)}`, icon: Banknote },
  ]

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone="amber"><PieChart size={12} /> Owner Only</Badge>
            <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Pusat Keuangan</h1>
            <p className="mt-1 text-sm text-slate-500">Omzet, margin, paket, metode bayar, dan kupon dalam satu tempat.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setSelectedMonth('') }} className="w-44" aria-label="Pilih event">
              <option value={0}>Semua Event</option>
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button variant="ghost" onClick={exportCsv}><Download size={15} /> Ekspor CSV</Button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="transition duration-200 hover:-translate-y-0.5 hover:border-brand-300">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">{s.label}</p>
                <p className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900">{s.value}</p>
                <p className="mt-1 text-[11px] text-slate-400">{s.sub}</p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><s.icon size={17} /></span>
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionTitle title="Tren Omzet" subtitle="Klik bulan untuk menyaring transaksi di bawah" dense />
          <div className="flex flex-wrap items-center gap-1.5 pb-2">
            <button onClick={() => setSelectedMonth('')} aria-pressed={!selectedMonth} className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${!selectedMonth ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>Semua</button>
            {monthly.map((m) => (
              <button key={m.month} onClick={() => setSelectedMonth(m.month === selectedMonth ? '' : m.month)} aria-pressed={selectedMonth === m.month} aria-label={`${monthLabel(m.month)}, omzet ${rupiah(m.income)}`} className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${selectedMonth === m.month ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {monthLabel(m.month)}
              </button>
            ))}
          </div>
        </div>
        {monthly.length ? (
          <div className="flex h-40 items-end gap-2 border-b border-[var(--line)] pb-2" role="img" aria-label="Grafik omzet per bulan">
            {monthly.map((m) => (
              <button key={m.month} onClick={() => setSelectedMonth(m.month === selectedMonth ? '' : m.month)} aria-label={`${monthLabel(m.month)}: ${rupiah(m.income)}, ${m.count} transaksi`} className="group flex h-full min-w-[36px] flex-1 flex-col justify-end" title={`${monthLabel(m.month)} · ${rupiah(m.income)}`}>
                <span className="mb-1 text-center text-[9px] font-semibold text-slate-400 opacity-0 transition group-hover:opacity-100">{rupiah(m.income)}</span>
                <span className={`w-full rounded-t-md transition-all duration-300 ${selectedMonth === m.month ? 'bg-brand-600' : 'bg-brand-200 group-hover:bg-brand-400'}`} style={{ height: `${Math.max(6, (m.income / maxMonth) * 100)}%` }} />
              </button>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">Belum ada transaksi disetujui.</p>}
        <p className="mt-3 text-[11px] text-slate-400">{selectedMonth ? `Menampilkan transaksi ${monthLabel(selectedMonth)}.` : 'Menampilkan seluruh transaksi.'}</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle title="Metode Pembayaran" subtitle="Distribusi transaksi yang sudah disetujui" />
          <div className="space-y-4">
            {paymentBreakdown.map((p) => (
              <div key={p.method}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">{p.method}</span>
                  <span className="text-slate-500">{p.count} transaksi · {rupiah(p.total)} · {p.share}%</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-violet-500 transition-all duration-500" style={{ width: `${p.share}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl bg-brand-50 p-4">
            <p className="flex items-center gap-2 text-xs font-semibold text-brand-900"><Ticket size={14} /> Redemption Kupon</p>
            <p className="mt-1 text-xs text-brand-800">{redeemed} dari {couponScope.length} kupon terpakai · <strong>{rate}%</strong></p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${rate}%` }} /></div>
          </div>
        </Card>

        <Card>
          <SectionTitle title="Komposisi Paket" subtitle="Kontribusi omzet bersih per paket" />
          <div className="space-y-3">
            {packageBreakdown.map((p) => (
              <div key={p.code}>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="min-w-0 truncate font-semibold text-slate-700">{p.name}</span>
                  <span className="shrink-0 text-slate-500">{p.count} · {rupiah(p.total)} · {p.share}%</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-400 transition-all duration-500" style={{ width: `${Math.min(100, (p.total / maxPackage) * 100)}%` }} />
                </div>
                <p className="mt-0.5 text-[10px] text-slate-400">Kotor {rupiah(p.gross)} · diskon {rupiah(p.discount)}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-slate-100 p-4">
            <p className="text-xs font-semibold text-slate-700">Reguler vs Anti Zonk</p>
            <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Reguler ${rupiah(regular.total)}, Anti Zonk ${rupiah(antiZonk.total)}`}>
              <div className="bg-slate-700 transition-all duration-500" style={{ width: `${(regular.total / splitTotal) * 100}%` }} />
              <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${(antiZonk.total / splitTotal) * 100}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-slate-500">
              <span>Reguler {regular.count} · {rupiah(regular.total)}</span>
              <span>Anti Zonk {antiZonk.count} · {rupiah(antiZonk.total)}</span>
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <SectionTitle title="Rincian per Event" subtitle="Detail pendapatan, diskon, hadiah, dan laba" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-3">Event</th><th>Pendaftar</th><th>Omzet</th><th>Diskon</th><th>Hadiah</th><th>Laba</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perEvent.map((e) => (
                <tr key={e.event.id} className="transition hover:bg-slate-50">
                  <td className="py-3 font-semibold text-slate-800">Event Ke-{e.event.eventNumber}</td>
                  <td>{e.count}</td>
                  <td>{rupiah(e.income)}</td>
                  <td className="text-rose-500">-{rupiah(e.discount)}</td>
                  <td className="text-amber-600">{rupiah(e.cost)}</td>
                  <td className={`font-bold ${e.profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{rupiah(e.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Transaksi" subtitle={`${transactions.length} transaksi ditampilkan`} action={
          <Input className="max-w-xs" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama / IG..." aria-label="Cari transaksi" />
        } />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-3">Peserta</th><th>Paket</th><th>Metode</th><th>Tanggal</th><th className="text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((r) => (
                <tr key={r.id} className="transition hover:bg-slate-50">
                  <td className="py-3 font-semibold text-slate-800">{r.childFullName}</td>
                  <td className="text-slate-500">{packageOf(state, r)?.packageName ?? '-'}</td>
                  <td className="text-slate-500">{r.paymentMethod ?? '-'}</td>
                  <td className="text-slate-500">{formatDate(r.approvedAt ?? r.createdAt)}</td>
                  <td className="text-right font-semibold text-brand-600">{rupiah(r.finalAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!transactions.length && <p className="py-6 text-center text-sm text-slate-500">Tidak ada transaksi untuk filter ini.</p>}
        </div>
      </Card>
    </div>
  )
}
