import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, ExternalLink, Gift, Link2, ListOrdered, Pencil, PieChart, Plus, Receipt, Scale, Sparkles, Ticket, Trash2, Wallet } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, PanelTabs, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { buildFinance, costItemTotal, financeByEvent, packageOf } from '../../lib/finance'
import { formatDate, formatGrams, prizeGiftLabel, rupiah } from '../../lib/utils'
import type { CostCategory, CostItem, CostStatus, CostUnitBasis } from '../../types'

export const COST_CATEGORIES: { id: CostCategory; label: string }[] = [
  { id: 'PIALA', label: 'Piala' },
  { id: 'MEDALI', label: 'Medali' },
  { id: 'EMAS', label: 'Emas' },
  { id: 'SERTIFIKAT', label: 'Sertifikat' },
  { id: 'PIALA_ANTI_ZONK', label: 'Piala Anti Zonk' },
  { id: 'VOUCHER', label: 'Voucher Potongan' },
  { id: 'GOLDEN_TICKET', label: 'Golden Ticket' },
  { id: 'OPERASIONAL', label: 'Operasional' },
  { id: 'LAINNYA', label: 'Lainnya' },
]

export const COST_STATUSES: { id: CostStatus; label: string }[] = [
  { id: 'RENCANA', label: 'Rencana' },
  { id: 'DIBELI', label: 'Sudah dibeli' },
  { id: 'DIBAYAR', label: 'Sudah dibayar' },
]

export const costCategoryLabel = (c: CostCategory) => COST_CATEGORIES.find((x) => x.id === c)?.label ?? c
export const costStatusLabel = (s: CostStatus) => COST_STATUSES.find((x) => x.id === s)?.label ?? s

/** Label kolom biaya per unit: per gram untuk emas; voucher & golden ticket dari nilai klaimnya. */
export const unitCostLabel = (c: CostCategory, basis: CostUnitBasis = 'PER_UNIT') =>
  basis === 'PER_GRAM'
    ? 'Harga modal per gram (Rp)'
    : c === 'VOUCHER'
      ? 'Nilai potongan per klaim (Rp)'
      : c === 'GOLDEN_TICKET'
        ? 'Nilai hadiah per klaim (Rp)'
        : c === 'MEDALI'
          ? 'Harga modal per keping (Rp)'
          : 'Harga modal per unit (Rp)'

const plStatus = (v: number) => (v > 0 ? 'Untung' : v < 0 ? 'Rugi' : 'Impas')

const MONTH_LABELS: Record<string, string> = {
  '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'Mei', '06': 'Jun',
  '07': 'Jul', '08': 'Agu', '09': 'Sep', '10': 'Okt', '11': 'Nov', '12': 'Des',
}

const monthLabel = (month: string) => {
  const [year = '', id = ''] = month.split('-')
  return `${MONTH_LABELS[id] ?? id} ${year}`
}

interface CostForm {
  name: string
  category: CostCategory
  prizeId: string
  quantity: string
  unitCost: string
  unitBasis: CostUnitBasis
  gramsPerUnit: string
  status: CostStatus
  purchaseUrl: string
  notes: string
}

const emptyCostForm: CostForm = { name: '', category: 'PIALA', prizeId: '', quantity: '1', unitCost: '0', unitBasis: 'PER_UNIT', gramsPerUnit: '', status: 'RENCANA', purchaseUrl: '', notes: '' }

export function Keuangan() {
  const { state, saveCostItem, deleteCostItem } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(0)
  const [tab, setTab] = useState<'ringkasan' | 'biaya' | 'transaksi'>('ringkasan')
  const [selectedMonth, setSelectedMonth] = useState('')
  const [query, setQuery] = useState('')
  const [costFormOpen, setCostFormOpen] = useState(false)
  const [costEditing, setCostEditing] = useState<CostItem | null>(null)
  const [costForm, setCostForm] = useState<CostForm>(emptyCostForm)
  const [costSaving, setCostSaving] = useState(false)
  const [costDelete, setCostDelete] = useState<CostItem | null>(null)

  const finance = useMemo(() => buildFinance(state, eventId), [state, eventId])
  // OC-6: SATU definisi laba (sama persis dengan server buildFinance_).
  // Field deprecated (profit/prizeCash/margin/breakEvenRegistrations)
  // TIDAK dipakai lagi di tampilan ini — hanya profitForecast /
  // profitActual, grossIncome, couponCost, cashPrizes, totalPrizeValue,
  // goodsCostForecast / goodsCostActual.
  const {
    approved, counted, grossIncome, netIncome, couponCost, promoDiscount,
    cashPrizes, totalPrizeValue, goodsCostForecast, goodsCostActual,
    coupons: couponScope, redeemed, eventCoupons, eventRedeemed, redemptionRate: rate,
    byPayment: paymentBreakdown, byPackage: packageBreakdown,
    monthly, antiZonk, regular,
    profitForecast, profitActual, marginForecast, couponCostExcluded,
  } = finance
  const perEvent = financeByEvent(state).map(({ event, finance: f }) => ({
    event, count: f.counted.length, grossIncome: f.grossIncome, couponCost: f.couponCost,
    cashPrizes: f.cashPrizes, goodsCost: f.goodsCostForecast,
    profitForecast: f.profitForecast, profitActual: f.profitActual,
  }))
  const maxMonth = Math.max(1, ...monthly.map((m) => m.income))
  const maxPackage = Math.max(1, ...packageBreakdown.map((p) => p.total))
  const splitTotal = Math.max(1, regular.total + antiZonk.total)

  const winnerCount = useMemo(
    () => state.winners.filter((w) => !eventId || w.eventId === eventId).length,
    [state.winners, eventId],
  )

  // ===== Buku biaya modal & untung/rugi =====
  const costScope = useMemo(
    () => state.costItems.filter((c) => !eventId || c.eventId === eventId),
    [state.costItems, eventId],
  )
  // OM-4: total baris lewat costItemTotal (PER_GRAM dihitung ulang).
  const plannedCost = costScope.filter((c) => c.status === 'RENCANA').reduce((s, c) => s + costItemTotal(c), 0)
  const realizedCost = costScope.filter((c) => c.status !== 'RENCANA').reduce((s, c) => s + costItemTotal(c), 0)
  const allCost = plannedCost + realizedCost
  // OC-6 (cara KOTOR): total biaya P&L = biaya barang + hadiah tunai
  // per baris Winner + biaya kupon REDEEMED. Baris buku biaya kategori
  // Voucher/Golden Ticket TIDAK masuk goodsCost — nilainya sudah dihitung
  // sebagai couponCost di atas (menghitung lagi = double-count).
  const totalCostForecast = goodsCostForecast + cashPrizes + couponCost + promoDiscount
  const totalCostActual = goodsCostActual + cashPrizes + couponCost + promoDiscount
  const costFormGrams = Number(costForm.gramsPerUnit.replace(',', '.')) || 0
  const costFormTotal = costForm.unitBasis === 'PER_GRAM'
    ? Math.round((Number(costForm.quantity) || 0) * costFormGrams * (Number(costForm.unitCost) || 0))
    : (Number(costForm.quantity) || 0) * (Number(costForm.unitCost) || 0)
  const costEventId = eventId || state.events.find((e) => e.status === 'OPEN')?.id || state.events[state.events.length - 1]?.id || 0
  /** Hadiah yang bisa ditautkan pada formulir biaya (event item yang sedang dibuat/diedit). */
  const formEventId = costEditing?.eventId ?? costEventId
  const formPrizes = state.prizes.filter((p) => p.eventId === formEventId)
  const formPrize = formPrizes.find((p) => String(p.id) === costForm.prizeId)

  const openCostCreate = () => { setCostEditing(null); setCostForm(emptyCostForm); setCostFormOpen(true) }
  const openCostEdit = (item: CostItem) => {
    setCostEditing(item)
    setCostForm({
      name: item.name, category: item.category,
      prizeId: item.prizeId ? String(item.prizeId) : '',
      quantity: String(item.quantity),
      unitCost: String(item.unitCost),
      unitBasis: item.unitBasis,
      gramsPerUnit: item.gramsPerUnit != null ? String(item.gramsPerUnit) : '',
      status: item.status,
      purchaseUrl: item.purchaseUrl ?? '', notes: item.notes ?? '',
    })
    setCostFormOpen(true)
  }
  /** Memilih hadiah pada formulir: kategori & basis harga mengikuti jenis hadiahnya. */
  const pickFormPrize = (prizeId: string) => {
    const prize = formPrizes.find((p) => String(p.id) === prizeId)
    setCostForm((f) => {
      if (!prize) return { ...f, prizeId: '' }
      const next: CostForm = { ...f, prizeId }
      if (prize.prizeType === 'EMAS') {
        next.category = 'EMAS'
        next.unitBasis = 'PER_GRAM'
        next.gramsPerUnit = prize.goldGrams != null ? String(prize.goldGrams) : f.gramsPerUnit
      } else if (prize.prizeType === 'MEDALI') {
        next.category = 'MEDALI'
        next.unitBasis = 'PER_UNIT'
      } else if (prize.prizeType === 'PIALA') {
        next.category = 'PIALA'
        next.unitBasis = 'PER_UNIT'
      } else if (prize.prizeType === 'PIAGAM') {
        next.category = 'SERTIFIKAT'
        next.unitBasis = 'PER_UNIT'
      }
      return next
    })
  }
  const saveCost = async () => {
    if (!costForm.name.trim()) { toast('Nama item biaya wajib diisi.', 'error'); return }
    if (!costEditing && !costEventId) { toast('Belum ada event untuk diberi item biaya.', 'error'); return }
    if (costForm.unitBasis === 'PER_GRAM' && !(costFormGrams > 0)) { toast('Berat gram per unit wajib diisi untuk biaya per gram.', 'error'); return }
    setCostSaving(true)
    // Id lokal numerik (max+1) dipakai sebagai id baris; di mode GAS
    // upsertRow membuat baris baru dengan id itu bila belum ada
    // (perilaku CREATE server terverifikasi) — hanya Events yang wajib
    // memakai jalur tanpa-id (createGasRow).
    const numericCostIds = state.costItems.map((c) => Number(c.id)).filter((n) => Number.isFinite(n))
    const item: CostItem = {
      id: costEditing?.id ?? (numericCostIds.length ? Math.max(...numericCostIds) + 1 : costEventId * 100 + 1),
      eventId: costEditing?.eventId ?? costEventId,
      name: costForm.name.trim(),
      category: costForm.category,
      prizeId: costForm.prizeId ? Number(costForm.prizeId) : undefined,
      quantity: Math.max(0, Math.floor(Number(costForm.quantity) || 0)),
      unitCost: Math.max(0, Math.floor(Number(costForm.unitCost) || 0)),
      unitBasis: costForm.unitBasis,
      gramsPerUnit: costForm.unitBasis === 'PER_GRAM' ? costFormGrams : undefined,
      totalCost: costFormTotal,
      status: costForm.status,
      purchaseUrl: costForm.purchaseUrl.trim() || undefined,
      notes: costForm.notes.trim() || undefined,
    }
    const res = await saveCostItem(item)
    setCostSaving(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (!res.ok) return
    setCostFormOpen(false)
    setCostEditing(null)
  }
  const confirmDeleteCost = async () => {
    if (!costDelete) return
    const target = costDelete
    setCostDelete(null)
    const res = await deleteCostItem(String(target.id))
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const transactions = useMemo(() => {
    const q = query.trim().toLowerCase()
    return approved
      .filter((r) => !selectedMonth || (r.approvedAt ?? r.createdAt).startsWith(selectedMonth))
      .filter((r) => !q || r.childFullName.toLowerCase().includes(q) || (r.instagramHandle ?? '').toLowerCase().includes(q))
      .slice(0, 40)
  }, [approved, selectedMonth, query])

  // OC-5/OC-6: kartu memakai definisi tunggal cara KOTOR. Tidak ada lagi
  // kartu "margin" / "titik impas" — breakEvenRegistrations sudah
  // deprecated (server menetapkan 0).
  const stats = [
    { label: 'Omzet Kotor', value: rupiah(grossIncome), sub: `${counted.length} pendaftar dihitung · ${approved.length} disetujui`, icon: Wallet },
    { label: 'Biaya Kupon (Hadiah)', value: rupiah(couponCost), sub: `Golden Ticket + Voucher ditebus · total nilai hadiah ${rupiah(totalPrizeValue)}`, icon: Ticket },
    { label: 'Potongan Special Offer', value: rupiah(promoDiscount), sub: 'Promo terbatas Beranda yang dipakai pendaftar', icon: Sparkles },
    { label: 'Hadiah Tunai', value: rupiah(cashPrizes), sub: `${winnerCount} baris pemenang · per baris Winner (satu peserta boleh dua predikat)`, icon: Gift },
    { label: 'Laba (prakiraan)', value: rupiah(profitForecast), sub: `Kotor − kupon − promo − hadiah tunai − biaya modal · aktual ${rupiah(profitActual)}`, icon: Banknote },
  ]

  return (
    <div className="space-y-3">
      <PanelTabs ariaLabel="Bagian keuangan" active={tab} onChange={(id) => setTab(id as typeof tab)} tabs={[
        { id: 'ringkasan', label: 'Ringkasan', icon: PieChart, hint: 'Untung, tren, rincian' },
        { id: 'biaya', label: 'Biaya', icon: Receipt, badge: costScope.length ? String(costScope.length) : undefined, hint: 'Buku biaya modal' },
        { id: 'transaksi', label: 'Transaksi', icon: ListOrdered, badge: transactions.length ? String(transactions.length) : undefined, hint: 'Semua pembayaran' },
      ]} />
      <div className={tab === 'ringkasan' ? 'space-y-3' : 'hidden'}>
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
            <Link to="/owner/laporan-keuangan" className="btn btn-ghost px-3 py-2 text-xs font-semibold">Unduh laporan di Laporan Keuangan</Link>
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

      <Card className="border-brand-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          {/* OC-6: rumus laba TUNGGAL cara KOTOR (sama dengan server):
              pemasukan kotor − biaya kupon − hadiah tunai − biaya modal. */}
          <SectionTitle title="Untung / Rugi Event" subtitle="Pemasukan kotor pendaftaran dikurangi biaya kupon, hadiah tunai, dan buku biaya modal" dense />
          <div className="flex flex-wrap gap-1.5 pb-1">
            <Badge tone={profitForecast > 0 ? 'green' : profitForecast < 0 ? 'red' : 'amber'}>
              <Scale size={12} /> Prakiraan: {plStatus(profitForecast)}
            </Badge>
            <Badge tone={profitActual > 0 ? 'green' : profitActual < 0 ? 'red' : 'amber'}>
              Aktual: {plStatus(profitActual)}
            </Badge>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div className="rounded-xl bg-brand-50/70 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Total pemasukan (kotor)</p>
            <p className="mt-1 font-display text-lg font-extrabold leading-none text-slate-900 sm:text-xl">{rupiah(grossIncome)}</p>
            <p className="mt-1 text-[11px] text-slate-400">{counted.length} pendaftar dihitung (belum ditolak) · setelah kupon & promo {rupiah(netIncome)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Total biaya (hadiah + modal + promo)</p>
            <p className="mt-1 font-display text-lg font-extrabold leading-none text-slate-900 sm:text-xl">{rupiah(totalCostForecast)}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Prakiraan {rupiah(totalCostForecast)} · aktual (sudah dibeli/dibayar) {rupiah(totalCostActual)}
            </p>
          </div>
          <div className={`rounded-xl p-3 ${profitForecast >= 0 ? 'bg-emerald-50' : 'bg-rose-50'}`}>
            <p className="text-[11px] font-semibold text-slate-500">Untung / rugi (prakiraan)</p>
            <p className={`mt-1 font-display text-lg font-extrabold leading-none sm:text-xl ${profitForecast >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{rupiah(profitForecast)}</p>
            <p className="mt-1 text-[11px] text-slate-500">Margin {marginForecast}% dari pemasukan setelah kupon & promo · aktual {rupiah(profitActual)}</p>
          </div>
          <div className="rounded-xl bg-gold-50 p-3">
            <p className="text-[11px] font-semibold text-gold-800">Total nilai hadiah</p>
            <p className="mt-1 font-display text-lg font-extrabold leading-none text-gold-900 sm:text-xl">{rupiah(totalPrizeValue)}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-gold-800">Tunai {rupiah(cashPrizes)} + kupon ditebus {rupiah(couponCost)} — kupon Golden Ticket &amp; Voucher juga hadiah bernilai uang.</p>
          </div>
        </div>
        <div className="mt-2 grid gap-1.5 text-[11px] leading-relaxed text-slate-500 sm:grid-cols-3">
          <p className="rounded-lg bg-slate-50 px-2.5 py-2">Biaya <strong className="text-slate-700">Rencana</strong>: {rupiah(plannedCost)} — baru prakiraan, belum dikeluarkan. Item yang tertaut ke hadiah dihitung satu kali di sini.</p>
          <p className="rounded-lg bg-slate-50 px-2.5 py-2">Biaya <strong className="text-slate-700">sudah dibeli/dibayar</strong>: {rupiah(realizedCost)} — aktual dari buku biaya.</p>
          <p className="rounded-lg bg-slate-50 px-2.5 py-2">Uang tunai hadiah: {rupiah(cashPrizes)} — dihitung <strong className="text-slate-700">per baris pemenang</strong>; satu peserta yang menang dua predikat dihitung dua kali. Hadiah tanpa pemenang belum menjadi biaya.</p>
          <p className="rounded-lg bg-slate-50 px-2.5 py-2 sm:col-span-3">Metode: pemasukan dihitung <strong className="text-slate-700">kotor</strong> (harga paket penuh), dan diskon kupon yang sudah ditebus dihitung sebagai <strong className="text-slate-700">biaya hadiah</strong> ({rupiah(couponCost)}: Golden Ticket = harga paket penuh, Voucher = jumlah diskon; kupon yang masih terkunci/belum ditebus belum dihitung). Baris buku biaya kategori Voucher &amp; Golden Ticket hanya catatan — nilainya sudah tercermin sebagai biaya kupon di atas, jadi <strong className="text-slate-700">tidak dihitung lagi</strong> di untung/rugi ini.{couponCostExcluded > 0 && <> Nilai baris biaya kupon yang dikecualikan: {rupiah(couponCostExcluded)} (tetap tampil di Buku Biaya Modal untuk pelacakan).</>}</p>
        </div>
      </Card>

      </div>
      <div className={tab === 'biaya' ? '' : 'hidden'}>
      <Card>
        <SectionTitle
          title="Buku Biaya Modal"
          subtitle="Harga modal hadiah & operasional per event — total otomatis; item dapat ditautkan ke hadiahnya di Daftar Hadiah"
          action={<Button size="sm" onClick={openCostCreate}><Plus size={14} /> Tambah Biaya</Button>}
        />
        {!eventId && <p className="-mt-1 mb-2 text-[11px] text-slate-400">Menampilkan semua event. Item baru ditambahkan ke event yang sedang dibuka/aktif — pilih event di atas untuk mempersempit.</p>}
        {costScope.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada item biaya pada cakupan ini.</p>
        ) : (
          <div className="space-y-2">
            {costScope.map((c) => (
              <div key={c.id} className="rounded-xl border border-[var(--line)] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="break-words text-sm font-bold text-slate-900">{c.name}</p>
                      <Badge tone="slate">{costCategoryLabel(c.category)}</Badge>
                      <Badge tone={c.status === 'RENCANA' ? 'amber' : c.status === 'DIBELI' ? 'blue' : 'green'}>{costStatusLabel(c.status)}</Badge>
                      {!eventId && <Badge tone="slate">Event Ke-{state.events.find((e) => e.id === c.eventId)?.eventNumber ?? c.eventId}</Badge>}
                      {(() => {
                        const linkedPrize = c.prizeId ? state.prizes.find((p) => p.id === c.prizeId) : undefined
                        return linkedPrize ? (
                          <Badge tone="amber"><Link2 size={10} /> Hadiah: {linkedPrize.title}{prizeGiftLabel(linkedPrize) ? ` · ${prizeGiftLabel(linkedPrize)}` : ''}</Badge>
                        ) : null
                      })()}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {c.unitBasis === 'PER_GRAM'
                        ? <>{c.quantity} keping × {formatGrams(c.gramsPerUnit ?? 0)} gram × {rupiah(c.unitCost)}/gram = <strong className="text-slate-800">{rupiah(costItemTotal(c))}</strong></>
                        : <>{c.quantity} × {rupiah(c.unitCost)} = <strong className="text-slate-800">{rupiah(costItemTotal(c))}</strong></>}
                      {c.unitCost === 0 && <span className="text-amber-700"> · harga modal belum diisi Owner</span>}
                    </p>
                    {c.unitBasis === 'PER_GRAM' && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Harga per gram mengikuti harga emas terakhir yang kamu isi — ubah harga per gramnya saja, total terhitung ulang otomatis.</p>
                    )}
                    {(c.category === 'VOUCHER' || c.category === 'GOLDEN_TICKET') && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Biaya per unit = nilai {c.category === 'VOUCHER' ? 'potongan' : 'hadiah'} yang ditanggung saat diklaim/ditebus peserta.</p>
                    )}
                    {c.notes && <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">{c.notes}</p>}
                    {c.purchaseUrl && (
                      <a href={c.purchaseUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-800">
                        <ExternalLink size={11} /> Link pembelian
                      </a>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => openCostEdit(c)} aria-label={`Edit biaya ${c.name}`}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setCostDelete(c)} aria-label={`Hapus biaya ${c.name}`} className="text-rose-600 hover:text-rose-700"><Trash2 size={13} /></Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--line)] pt-3 text-center">
          <div><p className="text-[10px] font-semibold text-slate-400">Rencana</p><p className="font-display text-sm font-extrabold text-slate-900">{rupiah(plannedCost)}</p></div>
          <div><p className="text-[10px] font-semibold text-slate-400">Sudah dibeli/dibayar</p><p className="font-display text-sm font-extrabold text-slate-900">{rupiah(realizedCost)}</p></div>
          <div><p className="text-[10px] font-semibold text-slate-400">Semua biaya modal</p><p className="font-display text-sm font-extrabold text-brand-700">{rupiah(allCost)}</p></div>
        </div>
      </Card>

      </div>
      <div className={tab === 'ringkasan' ? 'space-y-3' : 'hidden'}>
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionTitle title="Tren Omzet" subtitle="Klik bulan untuk menyaring transaksi di tab Transaksi" dense />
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
          <div className="space-y-3">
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
            <p className="mt-1 text-xs text-brand-800">{redeemed + eventRedeemed} dari {couponScope.length + eventCoupons.length} kupon terpakai · <strong>{rate}%</strong></p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${rate}%` }} /></div>
          </div>
        </Card>

        <Card>
          <SectionTitle title="Komposisi Paket" subtitle="Kontribusi pemasukan per paket (setelah diskon)" />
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
        <SectionTitle title="Rincian per Event" subtitle="Omzet kotor, biaya kupon, hadiah tunai, biaya modal, dan laba (cara kotor, sama dengan server)" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-3">Event</th><th>Pendaftar</th><th>Omzet Kotor</th><th>Biaya Kupon</th><th>Hadiah Tunai</th><th>Biaya Modal</th><th>Laba Prakiraan</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perEvent.map((e) => (
                <tr key={e.event.id} className="transition hover:bg-slate-50">
                  <td className="py-3 font-semibold text-slate-800">Event Ke-{e.event.eventNumber}</td>
                  <td>{e.count}</td>
                  <td>{rupiah(e.grossIncome)}</td>
                  <td className="text-rose-500">-{rupiah(e.couponCost)}</td>
                  <td className="text-amber-600">{rupiah(e.cashPrizes)}</td>
                  <td>{rupiah(e.goodsCost)}</td>
                  <td className={`font-bold ${e.profitForecast >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{rupiah(e.profitForecast)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      </div>
      <div className={tab === 'transaksi' ? '' : 'hidden'}>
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
        {(() => {
          const upgrades = (state.packageUpgrades ?? []).filter((u) => u.status === 'APPROVED' && (!eventId || u.eventId === eventId))
          if (upgrades.length === 0) return null
          return (
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <p className="text-[13px] font-bold text-slate-800">Pembayaran Upgrade Paket ({upgrades.length})</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">Sisa selisih yang dibayar peserta saat naik paket. Jumlah ini sudah termasuk dalam total pendaftaran peserta di tabel atas — omzet tidak dihitung dobel.</p>
              <ul className="mt-2 space-y-1.5">
                {upgrades.map((u) => {
                  const r = state.registrations.find((x) => x.id === u.registrationId)
                  return (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-50/60 px-3 py-2 text-xs">
                      <span className="min-w-0 break-words text-slate-700"><strong>{r?.childFullName ?? 'Peserta'}</strong> · {u.fromPackageName} → {u.toPackageName} · {formatDate(u.decidedAt ?? u.createdAt)}</span>
                      <strong className="text-brand-700">+{rupiah(u.amountDue)}</strong>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })()}
      </Card>

      </div>
      <Modal open={costFormOpen} onClose={() => { setCostFormOpen(false); setCostEditing(null) }} title={costEditing ? 'Edit Item Biaya' : 'Tambah Item Biaya'}>
        <div className="space-y-3">
          <Input label="Nama item *" value={costForm.name} onChange={(e) => setCostForm((f) => ({ ...f, name: e.target.value }))} placeholder="Contoh: Piala Best of the Best (4 Kaki)" />
          <Select label="Tertaut ke hadiah (opsional)" value={costForm.prizeId} onChange={(e) => pickFormPrize(e.target.value)}>
            <option value="">Tanpa tautan — biaya mandiri (mis. operasional)</option>
            {formPrizes.map((p) => (
              <option key={p.id} value={p.id}>{p.title}{prizeGiftLabel(p) ? ` — ${prizeGiftLabel(p)}` : ''}{p.cashAmount > 0 ? ` · tunai ${rupiah(p.cashAmount)}` : ''}</option>
            ))}
          </Select>
          {formPrize && (
            <p className="rounded-lg bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
              Item ini tertaut ke hadiah <strong>"{formPrize.title}"</strong> — totalnya tampil di kartu hadiah itu di Daftar Hadiah dan terhitung satu kali di untung/rugi.
              {formPrize.prizeType === 'EMAS' && ' Karena hadiahnya emas, biayanya dihitung per gram.'}
              {formPrize.prizeType === 'MEDALI' && ' Harga modal medali diisi per keping.'}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Select label="Kategori" value={costForm.category} onChange={(e) => setCostForm((f) => ({ ...f, category: e.target.value as CostCategory }))}>
              {COST_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
            <Select label="Status" value={costForm.status} onChange={(e) => setCostForm((f) => ({ ...f, status: e.target.value as CostStatus }))}>
              {COST_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </div>
          {(costForm.category === 'VOUCHER' || costForm.category === 'GOLDEN_TICKET') && (
            <p className="rounded-lg bg-gold-50 px-3 py-2 text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200">
              Untuk {costForm.category === 'VOUCHER' ? 'Voucher Potongan' : 'Golden Ticket'}, biaya per unit adalah <strong>nilai {costForm.category === 'VOUCHER' ? 'potongan' : 'hadiah'} yang ditanggung panitia setiap kali diklaim/ditebus</strong> — bukan harga beli fisik. Jumlah = perkiraan jumlah klaim.
            </p>
          )}
          {(costForm.category === 'EMAS' || formPrize?.prizeType === 'EMAS') && costForm.unitBasis === 'PER_UNIT' && (
            <button type="button" onClick={() => setCostForm((f) => ({ ...f, unitBasis: 'PER_GRAM', gramsPerUnit: f.gramsPerUnit || (formPrize?.goldGrams != null ? String(formPrize.goldGrams) : '') }))} className="w-full rounded-lg bg-gold-50 px-3 py-2 text-left text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200">
              Biaya emas ini masih dihitung per keping. <strong>Ketuk untuk beralih ke hitungan per gram</strong> — total = jumlah keping × gram × harga per gram, jadi harga emas yang berubah cukup diperbarui di harga per gramnya.
            </button>
          )}
          {costForm.unitBasis === 'PER_GRAM' ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Input label="Jumlah keping" type="number" min={0} value={costForm.quantity} onChange={(e) => setCostForm((f) => ({ ...f, quantity: e.target.value }))} />
                <Input label="Gram per keping" type="number" min={0} step="0.1" value={costForm.gramsPerUnit} onChange={(e) => setCostForm((f) => ({ ...f, gramsPerUnit: e.target.value }))} />
                <Input label={unitCostLabel(costForm.category, 'PER_GRAM')} type="number" min={0} value={costForm.unitCost} onChange={(e) => setCostForm((f) => ({ ...f, unitCost: e.target.value }))} />
              </div>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Total biaya: <strong className="text-slate-900">{Number(costForm.quantity) || 0} keping × {formatGrams(costFormGrams)} gram × {rupiah(Number(costForm.unitCost) || 0)}/gram = {rupiah(costFormTotal)}</strong> (dihitung otomatis)
              </p>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Jumlah" type="number" min={0} value={costForm.quantity} onChange={(e) => setCostForm((f) => ({ ...f, quantity: e.target.value }))} />
                <Input label={unitCostLabel(costForm.category)} type="number" min={0} value={costForm.unitCost} onChange={(e) => setCostForm((f) => ({ ...f, unitCost: e.target.value }))} />
              </div>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Total biaya: <strong className="text-slate-900">{Number(costForm.quantity) || 0} × {rupiah(Number(costForm.unitCost) || 0)} = {rupiah(costFormTotal)}</strong> (dihitung otomatis)
              </p>
            </>
          )}
          <Input label="Link pembelian (opsional)" type="url" value={costForm.purchaseUrl} onChange={(e) => setCostForm((f) => ({ ...f, purchaseUrl: e.target.value }))} placeholder="https://tokopedia.com/… atau https://shopee.co.id/…" />
          <label className="block">
            <span className="label">Catatan (opsional)</span>
            <textarea className="input min-h-[64px]" value={costForm.notes} onChange={(e) => setCostForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Contoh: toko langganan, ukuran piala, tenggat pesan" />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => { setCostFormOpen(false); setCostEditing(null) }}>Batal</Button>
            <Button onClick={saveCost} disabled={costSaving}>{costSaving ? 'Menyimpan…' : costEditing ? 'Simpan Perubahan' : 'Tambah Biaya'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!costDelete}
        onClose={() => setCostDelete(null)}
        title="Hapus item biaya?"
        message={costDelete ? `Item "${costDelete.name}" (${rupiah(costItemTotal(costDelete))}) akan dihapus dari buku biaya. Ringkasan untung/rugi ikut berubah.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={confirmDeleteCost}
      />
    </div>
  )
}
