import { useMemo, useState } from 'react'
import { Banknote, Download, Gift, Link2, Pencil, PieChart, Plus, Ticket, Trash2, TrendingUp, Wallet } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Textarea } from '../../components/ui'
import { useToast } from '../../components/ui'
import { buildFinance, financeByEvent, packageOf } from '../../lib/finance'
import { downloadDataUrl, formatDate, rupiah, uid } from '../../lib/utils'
import type { CostCategory, CostItem, CostStatus } from '../../types'

const MONTH_LABELS: Record<string, string> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'Mei', '06': 'Jun',
  '07': 'Jul', '08': 'Agu', '09': 'Sep', '10': 'Okt', '11': 'Nov', '12': 'Des',
}

const monthLabel = (month: string) => {
  const [year, id] = month.split('-')
  return `${MONTH_LABELS[id] ?? id} ${year}`
}

export function Keuangan() {
  const { state, saveCostItem, deleteCostItem, linkPrizeCost, unlinkPrizeCost } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(0)
  const [selectedMonth, setSelectedMonth] = useState('')
  const [query, setQuery] = useState('')
  const [costForm, setCostForm] = useState<CostItem | null>(null)
  const [costName, setCostName] = useState('')
  const [costCategory, setCostCategory] = useState<CostCategory>('Piala')
  const [costQty, setCostQty] = useState(1)
  const [costUnit, setCostUnit] = useState(0)
  const [costStatus, setCostStatus] = useState<CostStatus>('Rencana')
  const [costLink, setCostLink] = useState('')
  const [costNotes, setCostNotes] = useState('')
  const [costPrizeId, setCostPrizeId] = useState('')
  const [pendingDeleteCost, setPendingDeleteCost] = useState<CostItem | null>(null)
  const [costOpen, setCostOpen] = useState(false)

  const finance = useMemo(() => buildFinance(state, eventId), [state, eventId])
  const {
    registrations: scope, approved, gross, discount, net, prizes, profit,
    pendingValue, coupons: couponScope, redeemed, redemptionRate: rate,
    byPayment: paymentBreakdown, byPackage: packageBreakdown,
    monthly, avgOrder, margin, antiZonk, regular,
    costItemsTotal, excludedCosts, prizeCash, totalCosts, breakEvenRegistrations, mode, verdict,
  } = finance
  const costItems = useMemo(
    () => (state.costItems ?? []).filter((c) => !eventId || c.eventId === eventId),
    [state.costItems, eventId],
  )
  const eventPrizes = useMemo(
    () => (state.prizes ?? []).filter((p) => !eventId || p.eventId === eventId),
    [state.prizes, eventId],
  )

  const openCostNew = () => {
    setCostOpen(true)
    setCostForm(null); setCostName(''); setCostCategory('Piala'); setCostQty(1); setCostUnit(0)
    setCostStatus('Rencana'); setCostLink(''); setCostNotes(''); setCostPrizeId('')
  }
  const openCostEdit = (c: CostItem) => {
    setCostOpen(true)
    setCostForm(c); setCostName(c.name); setCostCategory(c.category); setCostQty(c.quantity); setCostUnit(c.unitCost)
    setCostStatus(c.status); setCostLink(c.purchaseLink ?? ''); setCostNotes(c.notes ?? ''); setCostPrizeId(c.prizeId ?? '')
  }
  const saveCost = () => {
    if (!costName.trim()) { toast('Nama biaya wajib diisi.', 'error'); return }
    const targetEventId = costForm?.eventId ?? (eventId || (state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0))
    const item: CostItem = {
      id: costForm?.id ?? uid('cost'), eventId: targetEventId, name: costName.trim(),
      category: costCategory, quantity: Math.max(1, costQty || 1), unitCost: Math.max(0, costUnit || 0),
      status: costStatus, purchaseLink: costLink.trim() || undefined, notes: costNotes.trim() || undefined,
      prizeId: costPrizeId || null,
    }
    saveCostItem(item)
    // Kaitan hadiah ↔ biaya dijaga dua arah lewat linkPrizeCost.
    if (costPrizeId) linkPrizeCost(costPrizeId, item.id)
    else if (costForm?.prizeId) unlinkPrizeCost(costForm.prizeId)
    setCostForm(null); setCostOpen(false)
    toast(`Baris biaya "${item.name}" disimpan.`)
  }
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
        <SectionTitle
          title="Laporan Laba / Rugi"
          subtitle={`Satu-satunya sumber hitungan adalah buildFinance — ${mode === 'Aktual' ? 'angka aktual (event sudah final)' : 'prakiraan (event masih berjalan)'} · Voucher & Golden Ticket tidak dihitung sebagai biaya (nilainya sudah tercermin sebagai diskon)`}
          action={<Badge tone={verdict === 'Untung' ? 'green' : verdict === 'Rugi' ? 'red' : 'amber'}>{verdict}</Badge>}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Pemasukan (omzet bersih)', value: rupiah(net), sub: `Kotor ${rupiah(gross)} − diskon ${rupiah(discount)}` },
            { label: 'Biaya buku biaya', value: rupiah(costItemsTotal), sub: 'Baris Sudah dibeli / Sudah dibayar, tanpa Voucher & Golden Ticket' },
            { label: 'Hadiah tunai (bila ada pemenang)', value: rupiah(prizeCash), sub: 'Cash Prize yang sudah dimenangkan' },
            { label: 'Total biaya', value: rupiah(totalCosts), sub: 'Biaya buku biaya + hadiah tunai' },
            { label: 'Laba / rugi bersih', value: rupiah(profit), sub: `Margin ${margin}% dari omzet bersih`, strong: true },
            { label: 'Break-even', value: `${breakEvenRegistrations} pendaftar`, sub: `Rata-rata order ${rupiah(avgOrder)}` },
            { label: 'Mode laporan', value: mode, sub: verdict === 'Untung' ? 'Untung' : verdict === 'Rugi' ? 'Rugi' : 'Impas' },
            { label: 'Biaya promo dikecualikan', value: rupiah(excludedCosts), sub: 'Voucher & Golden Ticket — sudah jadi diskon, jangan dihitung dua kali' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold text-slate-500">{s.label}</p>
              <p className={`mt-1 font-display text-xl font-bold ${s.strong ? (profit >= 0 ? 'text-emerald-600' : 'text-rose-600') : 'text-slate-900'}`}>{s.value}</p>
              <p className="mt-1 text-[11px] text-slate-400">{s.sub}</p>
            </div>
          ))}
        </div>
      </Card>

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
        <SectionTitle
          title="Buku Biaya Modal"
          subtitle="Biaya hadiah & operasional — baris Voucher / Golden Ticket jelas dikecualikan dari P&L (sudah tercermin sebagai diskon)"
          action={<Button size="sm" onClick={openCostNew}><Plus size={15} /> Tambah Biaya</Button>}
        />
        {costItems.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada baris biaya untuk filter ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <tr><th className="py-3">Biaya</th><th>Kategori</th><th>Jumlah × Harga</th><th className="text-right">Total</th><th>Status</th><th>Hadiah terkait</th><th></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {costItems.map((c) => {
                  const prize = eventPrizes.find((p) => p.id === c.prizeId)
                  const excluded = c.category === 'Voucher' || c.category === 'Golden Ticket'
                  return (
                    <tr key={c.id} className="transition hover:bg-slate-50">
                      <td className="py-3">
                        <p className="font-semibold text-slate-800">{c.name}</p>
                        {c.purchaseLink && <a href={c.purchaseLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"><Link2 size={11} /> Beli</a>}
                        {c.notes && <p className="text-xs text-slate-400">{c.notes}</p>}
                      </td>
                      <td><Badge tone={excluded ? 'amber' : 'slate'}>{c.category}</Badge>{excluded && <p className="mt-1 text-[10px] text-amber-700">Dikecualikan dari P&L</p>}</td>
                      <td className="text-slate-500">{c.quantity} × {rupiah(c.unitCost)}</td>
                      <td className="text-right font-semibold text-slate-800">{rupiah(c.quantity * c.unitCost)}</td>
                      <td><Badge tone={c.status === 'Rencana' ? 'slate' : 'green'}>{c.status}</Badge></td>
                      <td className="text-slate-500">{prize?.name ?? '-'}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <button aria-label={`Edit ${c.name}`} onClick={() => openCostEdit(c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={15} /></button>
                          <button aria-label={`Hapus ${c.name}`} onClick={() => setPendingDeleteCost(c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-400">Baris berstatus Sudah dibeli / Sudah dibayar masuk P&L, kecuali kategori Voucher dan Golden Ticket. Baris terkait hadiah dihitung sekali sebagai biayanya sendiri.</p>
      </Card>

      <Modal open={costOpen} onClose={() => { setCostOpen(false); setCostForm(null) }} title={costForm ? `Edit Biaya — ${costForm.name}` : 'Tambah Baris Biaya'}>
        <div className="space-y-4">
          <Input label="Nama biaya" value={costName} onChange={(e) => setCostName(e.target.value)} placeholder="Contoh: Piala Best of the Best" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Kategori" value={costCategory} onChange={(e) => setCostCategory(e.target.value as CostCategory)}>
              {(['Piala', 'Sertifikat', 'Piala Anti Zonk', 'Voucher', 'Golden Ticket', 'Operasional', 'Lainnya'] as CostCategory[]).map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select label="Status" value={costStatus} onChange={(e) => setCostStatus(e.target.value as CostStatus)}>
              <option value="Rencana">Rencana</option>
              <option value="Sudah dibeli">Sudah dibeli</option>
              <option value="Sudah dibayar">Sudah dibayar</option>
            </Select>
            <Input label="Jumlah" type="number" min={1} value={costQty} onChange={(e) => setCostQty(Number(e.target.value))} />
            <Input label="Harga satuan (Rp)" type="number" min={0} value={costUnit} onChange={(e) => setCostUnit(Number(e.target.value))} />
          </div>
          <p className="text-sm text-slate-600">Total baris: <strong>{rupiah((costQty || 0) * (costUnit || 0))}</strong></p>
          <Input label="Tautan pembelian (opsional)" value={costLink} onChange={(e) => setCostLink(e.target.value)} placeholder="https://…" />
          <Textarea label="Catatan (opsional)" value={costNotes} onChange={(e) => setCostNotes(e.target.value)} />
          <Select label="Tautkan ke hadiah (opsional)" value={costPrizeId} onChange={(e) => setCostPrizeId(e.target.value)}>
            <option value="">Tanpa hadiah</option>
            {eventPrizes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setCostOpen(false); setCostForm(null) }}>Batal</Button>
            <Button onClick={saveCost}>Simpan Biaya</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!pendingDeleteCost}
        onClose={() => setPendingDeleteCost(null)}
        title="Hapus baris biaya?"
        message={pendingDeleteCost ? `Baris "${pendingDeleteCost.name}" akan dihapus. Kaitan hadiah yang menunjuk baris ini dilepas.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDeleteCost) { deleteCostItem(pendingDeleteCost.id); toast('Baris biaya dihapus.'); setPendingDeleteCost(null) } }}
      />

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
