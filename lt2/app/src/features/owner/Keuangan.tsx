import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { ExternalLink, Landmark, Link2, ListOrdered, Pencil, PieChart, Plus, Receipt, Scale, Ticket, Trash2, Wallet } from 'lucide-react'
import { CashflowPanel, IncomeStatementPanel, KpiPanel, PackageBreakEvenPanel } from './KeuanganBisnis'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, PanelTabs, SectionTitle, Select, useFokusSorot, useTabDariUrl } from '../../components/ui'
import { useToast } from '../../components/ui'
import { buildFinance, catalogUsage, financeByEvent, packageOf, paymentMethodLabelOf } from '../../lib/finance'
import { enabledCategoriesOf, formatDate, formatGrams, prizeDisplayTitle, prizeGiftLabel, prizeSlotCount, registrationStatusLabel, rupiah } from '../../lib/utils'
import { automaticCostQty, costNeedsOwnerCheck, deriveCostQtyBasis, effectiveCostQty } from '../../lib/costBasis'
import { KATALOG_KIND_META, katalogGroups, katalogVariantName } from '../../lib/katalogHadiah'
import type { CostCategory, CostItem, CostQtyBasis, CostStatus, CostUnitBasis } from '../../types'
import { gasFetchPurchaseImage, isGasEnabled } from '../../lib/gas'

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
  qtyBasis: CostQtyBasis
  qtyManual: boolean
  quantity: string
  unitCost: string
  unitBasis: CostUnitBasis
  gramsPerUnit: string
  status: CostStatus
  purchaseUrl: string
  purchaseImageUrl: string
  notes: string
}

const emptyCostForm: CostForm = { name: '', category: 'PIALA', prizeId: '', qtyBasis: 'RENCANA', qtyManual: false, quantity: '1', unitCost: '0', unitBasis: 'PER_UNIT', gramsPerUnit: '', status: 'RENCANA', purchaseUrl: '', purchaseImageUrl: '', notes: '' }

/** Buang parameter pelacakan iklan dari link pembelian tersimpan. */
export const cleanPurchaseUrl = (raw: string): string => {
  if (!raw) return raw
  try {
    const u = new URL(raw)
    for (const k of [...u.searchParams.keys()]) {
      if (/^(gads_|utm_|fbclid|gclid|msclkid|sp_atk|smtt|_ga)/i.test(k)) u.searchParams.delete(k)
    }
    return u.toString()
  } catch { return raw }
}

export function Keuangan() {
  const { state, saveCostItem, deleteCostItem } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(() => state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[state.events.length - 1]?.id ?? 0)
  const location = useLocation()
  const deep = parseDeepLink(location.search)
  const [tab, setTab] = useTabDariUrl(['kpi', 'laba', 'impas', 'kas', 'biaya', 'transaksi'] as const, 'kpi')
  useFokusSorot(deep.fokus)
  const [selectedMonth, setSelectedMonth] = useState('')
  const [query, setQuery] = useState('')
  const [costFormOpen, setCostFormOpen] = useState(false)
  const [costEditing, setCostEditing] = useState<CostItem | null>(null)
  const [costForm, setCostForm] = useState<CostForm>(emptyCostForm)
  const [costSaving, setCostSaving] = useState(false)
  const [costDelete, setCostDelete] = useState<CostItem | null>(null)

  const finance = useMemo(() => buildFinance(state, eventId), [state, eventId])
  // Angka inti buildFinance sama dengan server; panel KPI/Laba Rugi/
  // Impas/Arus Kas membaca finance.business (lapisan akuntansi).
  const {
    approved,
    coupons: couponScope, redeemed, eventCoupons, eventRedeemed, redemptionRate: rate,
    byPayment: paymentBreakdown, byPackage: packageBreakdown,
    monthly, antiZonk, regular,
  } = finance
  // Tabel per-event harus konsisten dengan laba prakiraan bisnis:
  // Hadiah Tunai = KOMITMEN penuh semua slot (mis. Rp 1.275.000 untuk
  // Baby+Kids+Open), bukan tunai pemenang yang masih Rp 0 sebelum
  // pengumuman; Biaya Modal & Operasional = HPP non-tunai + operasional
  // prakiraan. Omzet − kupon − promo − tunai − modal = laba prakiraan.
  const perEvent = financeByEvent(state).map(({ event, finance: f }) => ({
    event, count: f.counted.length, grossIncome: f.grossIncome, couponCost: f.couponCost,
    promoDiscount: f.promoDiscount,
    cashPrizes: f.business.cashPrizeCommitment,
    cashPrizesActual: f.cashPrizes,
    goodsCost: f.business.cogsForecast - f.business.cashPrizeCommitment + f.business.opexForecast,
    profitForecast: f.business.netProfitForecast, profitActual: f.business.netProfitActual,
  }))
  const maxMonth = Math.max(1, ...monthly.map((m) => m.income))
  const maxPackage = Math.max(1, ...packageBreakdown.map((p) => p.total))
  const splitTotal = Math.max(1, regular.total + antiZonk.total)

  // ===== Buku biaya modal & untung/rugi =====
  const costScope = useMemo(
    () => state.costItems.filter((c) => !eventId || c.eventId === eventId),
    [state.costItems, eventId],
  )
  // Total baris & footer SATU sumber: total efektif basis
  // (effectiveCostItemTotal) — sama dengan yang tampil per baris dan
  // yang mengurangi laba. Bukan totalCost/quantity tersimpan yang
  // bisa basi (selisih live 2026-12-14: footer Rp1.110.000 vs baris
  // Rp1.260.000).
  // Dua total terpisah: yang DIHITUNG laba vs Voucher/Golden Ticket yang
  // TIDAK dihitung laba (nilainya sudah tercermin sebagai diskon kupon
  // saat ditebus — menghitung baris ini lagi = dobel). Dulu satu total
  // "Semua biaya modal" mencampur keduanya sehingga terlihat lebih besar
  // dari biaya yang benar-benar mengurangi laba.
  const usageLines = catalogUsage(state, eventId)
  const usageOf = (c: CostItem) => usageLines.find((l) => String(l.item.id) === String(c.id))
  const countedCost = usageLines.filter((l) => !l.excludedFromPL).reduce((s, l) => s + l.forecastTotal, 0)
  const countedActualCost = usageLines.filter((l) => !l.excludedFromPL).reduce((s, l) => s + l.actualTotal, 0)
  const excludedCost = usageLines.filter((l) => l.excludedFromPL).reduce((s, l) => s + l.forecastTotal, 0)
  const excludedActualCost = usageLines.filter((l) => l.excludedFromPL).reduce((s, l) => s + l.actualTotal, 0)
  // Buku modal = harga satuan murni; jumlah hidup per event.
  // Basis menentukan default otomatis jumlah; Owner boleh menimpanya
  // per event (qtyManual) tanpa mengubah harga satuan/event lain.
  const linkedPrizeOf = (c: CostItem) => (c.prizeId ? state.prizes.find((x) => x.id === c.prizeId) : undefined)
  const basisOf = (c: CostItem): CostQtyBasis => deriveCostQtyBasis(c, linkedPrizeOf(c))
  const azBuyersOf = (c: CostItem): number => {
    const kaki = /2\s*kaki/i.test(c.name) ? '2' : /1\s*kaki/i.test(c.name) ? '1' : ''
    return state.registrations.filter((r) => {
      if (r.eventId !== c.eventId || r.status === 'REJECTED') return false
      const pkg = packageOf(state, r)
      if (!pkg?.includesTrophy) return false
      if (!kaki) return true
      const pkgKaki = pkg.trophyType === '2_LEGS' || /2\s*kaki/i.test(pkg.trophyText ?? '') ? '2' : '1'
      return pkgKaki === kaki
    }).length
  }
  const qtyCtxOf = (c: CostItem) => {
    const prize = linkedPrizeOf(c)
    const ev = state.events.find((e) => e.id === c.eventId)
    return {
      prizeSlots: prize ? prizeSlotCount(prize, ev ? enabledCategoriesOf(ev) : undefined) : undefined,
      packageBuyers: azBuyersOf(c),
    }
  }
  // Katalog hadiah datar per JENIS (Piala / Golden Ticket & Voucher /
  // Piagam / Lainnya) — bukan basis jumlah (protes Owner 2026-12-14).
  const costGroups = katalogGroups(costScope)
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
  // Deep-link Wizard Setup: langsung buka form biaya yang dimaksud.
  const deepDone = useRef(false)
  useEffect(() => {
    if (deepDone.current || !deep.aksi) return
    if (deep.aksi === 'tambah-biaya') { deepDone.current = true; openCostCreate() }
    else if (deep.aksi.startsWith('edit-biaya-')) {
      const item = state.costItems.find((c) => `edit-biaya-${c.id}` === deep.aksi)
      if (item) { deepDone.current = true; openCostEdit(item) }
    }
  })
  const openCostEdit = (item: CostItem) => {
    setCostEditing(item)
    const basis = basisOf(item)
    setCostForm({
      name: item.name, category: item.category,
      prizeId: item.prizeId ? String(item.prizeId) : '',
      qtyBasis: basis,
      qtyManual: !!item.qtyManual,
      quantity: String(effectiveCostQty(basis, item, qtyCtxOf(item))),
      unitCost: String(item.unitCost),
      unitBasis: item.unitBasis,
      gramsPerUnit: item.gramsPerUnit != null ? String(item.gramsPerUnit) : '',
      status: item.status,
      purchaseUrl: item.purchaseUrl ?? '', purchaseImageUrl: item.purchaseImageUrl ?? '', notes: item.notes ?? '',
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
    // Per peserta tanpa timpaan: quantity tersimpan penanda 1 (jumlah
    // sebenarnya pembeli paket); total tersimpan = 1 x harga satuan
    // supaya total tab/laba tidak berubah hanya karena membuka form.
    // Basis jumlah internal diturunkan dari jenis + predikat pemakai;
    // Owner tidak lagi memilihnya (katalog hadiah datar).
    const derivedBasis = deriveCostQtyBasis(
      { category: costForm.category, prizeId: costForm.prizeId ? Number(costForm.prizeId) : undefined, qtyBasis: costEditing?.qtyBasis },
      formPrize,
    )
    const azMarker = derivedBasis === 'PER_PESERTA' && !costForm.qtyManual
    const formQty = Math.max(0, Math.floor(Number(costForm.quantity) || 0))
    const formUnit = Math.max(0, Math.floor(Number(costForm.unitCost) || 0))
    const item: CostItem = {
      id: costEditing?.id ?? (numericCostIds.length ? Math.max(...numericCostIds) + 1 : costEventId * 100 + 1),
      eventId: costEditing?.eventId ?? costEventId,
      name: costForm.name.trim(),
      category: costForm.category,
      prizeId: costForm.prizeId ? Number(costForm.prizeId) : undefined,
      qtyBasis: derivedBasis,
      qtyManual: (costForm.qtyManual && derivedBasis !== 'RENCANA') || undefined,
      quantity: azMarker ? 1 : formQty,
      unitCost: formUnit,
      unitBasis: costForm.unitBasis,
      gramsPerUnit: costForm.unitBasis === 'PER_GRAM' ? costFormGrams : undefined,
      totalCost: azMarker ? formUnit : costFormTotal,
      status: costForm.status,
      purchaseUrl: cleanPurchaseUrl(costForm.purchaseUrl.trim()) || undefined,
      purchaseImageUrl: costForm.purchaseImageUrl.trim() || undefined,
      notes: costForm.notes.trim() || undefined,
    }
    const link = cleanPurchaseUrl(costForm.purchaseUrl.trim())
    if (link && !/^https?:\/\//i.test(link)) { toast('Link pembelian harus diawali http:// atau https://', 'error'); return }
    const fotoManual = costForm.purchaseImageUrl.trim()
    if (fotoManual && !/^https?:\/\//i.test(fotoManual)) { toast('Link foto produk harus diawali http:// atau https://', 'error'); return }
    // Foto produk: link foto manual menang; bila kosong dan ada link
    // pembelian, server mengambil og:image halaman toko. Gagal ambil
    // tidak menggagalkan simpan — katalog tetap menampilkan tombol toko.
    if (!item.purchaseImageUrl && link && isGasEnabled()) {
      try {
        const fetched = await gasFetchPurchaseImage(link)
        if (fetched.imageUrl) item.purchaseImageUrl = fetched.imageUrl
      } catch { /* tombol Lihat di toko tetap tampil */ }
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

  return (
    <div className="space-y-3">
      <PanelTabs ariaLabel="Bagian keuangan" active={tab} onChange={(id) => setTab(id as typeof tab)} tabs={[
        { id: 'kpi', label: 'KPI', icon: PieChart, hint: 'Untung & indikator' },
        { id: 'laba', label: 'Laba Rugi', icon: Scale, hint: 'Laporan laba rugi' },
        { id: 'impas', label: 'Impas', icon: Landmark, hint: 'Titik impas & margin paket' },
        { id: 'kas', label: 'Arus Kas', icon: Wallet, hint: 'Uang masuk harian' },
        { id: 'biaya', label: 'Biaya', icon: Receipt, badge: costScope.length ? String(costScope.length) : undefined, hint: 'Katalog hadiah' },
        { id: 'transaksi', label: 'Transaksi', icon: ListOrdered, badge: transactions.length ? String(transactions.length) : undefined, hint: 'Semua pembayaran' },
      ]} />
      <div className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3.5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone="amber"><PieChart size={12} /> Khusus Owner</Badge>
            <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Pusat Keuangan</h1>
            <p className="mt-1 text-sm text-slate-500">KPI bisnis, laporan laba rugi, titik impas, margin paket, dan arus kas — bahasa akuntansi yang mudah dimengerti.</p>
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

      <div className={tab === 'kpi' ? '' : 'hidden'}><KpiPanel f={finance} /></div>
      <div className={tab === 'laba' ? '' : 'hidden'}><IncomeStatementPanel f={finance} /></div>
      <div className={tab === 'impas' ? '' : 'hidden'}><PackageBreakEvenPanel f={finance} /></div>

      <div className={tab === 'biaya' ? '' : 'hidden'}>
      <Card>
        <SectionTitle
          title="Buku Modal — Katalog Hadiah"
          subtitle="Seluruh katalog hadiah dengan harga modalnya: varian piala, Golden Ticket, voucher, piagam, dan hadiah lain. Satu baris = satu jenis hadiah + harga modal per biji. Hadiah event ini — predikat mana pakai piala yang mana, uang tunainya berapa — kamu tentukan di menu Hadiah."
          action={<span data-fokus="tambah-biaya"><Button size="sm" onClick={openCostCreate}><Plus size={14} /> Tambah ke Katalog</Button></span>}
        />
        {!eventId && <p className="-mt-1 mb-2 text-[11px] text-slate-400">Menampilkan semua event. Item baru ditambahkan ke event yang sedang dibuka/aktif — pilih event di atas untuk mempersempit.</p>}
        {costScope.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Katalog hadiah masih kosong pada cakupan ini.</p>
        ) : (
          <div className="space-y-4">
            {costGroups.map(({ kind, items }) => (
              <section key={kind} aria-label={`Katalog ${KATALOG_KIND_META[kind].label}`}>
                <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
                  <h3 className="text-[13px] font-extrabold text-brand-800">{KATALOG_KIND_META[kind].label}</h3>
                  <span className="text-[11px] text-slate-400">{items.length} varian</span>
                </div>
                <p className="mb-2 text-[11px] leading-relaxed text-slate-500">{KATALOG_KIND_META[kind].desc}</p>
                <div className="space-y-2">
                  {items.map((c) => {
                    const basis = basisOf(c)
                    const usage = usageOf(c)
                    const qty = usage?.forecastQty ?? 0
                    const rowTotal = usage?.forecastTotal ?? 0
                    const linkedPrize = linkedPrizeOf(c)
                    // Hadiah bisa-ditukar: baris piala lama yang tertaut
                    // (mis. Piala 4 Kaki untuk Juara Harapan) BUKAN
                    // pemakai piala itu — janji publiknya tunai atau
                    // piala tukar. Label tidak boleh menyebutnya
                    // "Hadiah: Juara Harapan · Piala 4 Kaki".
                    const linkedSwap = linkedPrize?.swapTrophyText?.trim()
                    const linkedIsSwapRow = !!linkedSwap
                      && katalogVariantName(c.name).toLowerCase() === linkedSwap.toLowerCase()
                    const linkedTitle = linkedPrize
                      ? prizeDisplayTitle(linkedPrize, state.prizes, enabledCategoriesOf(state.events.find((e) => e.id === linkedPrize.eventId)))
                      : ''
                    return (
                      <div key={c.id} data-fokus={`biaya-${c.id}`} className="rounded-xl border border-[var(--line)] p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          {c.purchaseImageUrl && (
                            <a href={c.purchaseUrl || c.purchaseImageUrl} target="_blank" rel="noreferrer" className="w-full basis-full" aria-label={`Foto ${c.name} di toko`}>
                              <img src={c.purchaseImageUrl} alt={`Foto ${c.name}`} loading="lazy" referrerPolicy="no-referrer"
                                className="h-32 w-full rounded-xl border border-[var(--line)] object-cover"
                                onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none' }} />
                            </a>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="break-words text-sm font-bold text-slate-900">{c.name}</p>
                              <Badge tone="slate">{costCategoryLabel(c.category)}</Badge>
                              <Badge tone={c.status === 'RENCANA' ? 'amber' : c.status === 'DIBELI' ? 'blue' : 'green'}>{costStatusLabel(c.status)}</Badge>
                              {!eventId && <Badge tone="slate">Event Ke-{state.events.find((e) => e.id === c.eventId)?.eventNumber ?? c.eventId}</Badge>}
                              {linkedPrize && (
                                <Badge tone="amber"><Link2 size={10} /> {linkedSwap && !linkedIsSwapRow
                                  ? `Tautan lama: ${linkedTitle} bisa ditukar ${linkedSwap} — piala ini bukan termasuk, tidak dihitung biaya`
                                  : linkedSwap
                                    ? `Hadiah: ${linkedTitle} · piala tukar (potensi)`
                                    : `Hadiah: ${linkedTitle}${(linkedPrize.trophyText?.trim() || prizeGiftLabel(linkedPrize)) ? ` · ${linkedPrize.trophyText?.trim() || prizeGiftLabel(linkedPrize)}` : ''}`}</Badge>
                              )}
                              {costNeedsOwnerCheck(c) && <Badge tone="red">Perlu dicek Owner</Badge>}
                            </div>
                            <p className="mt-1 text-sm text-slate-700">
                              Harga modal <strong className="font-display text-base font-extrabold text-brand-700">{rupiah(c.unitCost)}</strong>
                              <span className="text-xs text-slate-500"> {c.unitBasis === 'PER_GRAM' ? 'per gram' : 'per biji'}</span>
                              {c.unitCost === 0 && <span className="text-xs text-amber-700"> · harga modal belum diisi Owner</span>}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {c.unitBasis === 'PER_GRAM'
                                ? <>{qty} keping × {formatGrams(c.gramsPerUnit ?? 0)} gram × {rupiah(c.unitCost)}/gram = <strong className="text-slate-800">{rupiah(rowTotal)}</strong></>
                                : <>{qty} × {rupiah(c.unitCost)} = <strong className="text-slate-800">{rupiah(rowTotal)}</strong></>}
                              <span className="text-slate-400"> · {usage && usage.forecastQty > 0 ? `dipakai: ${usage.usedBy.join(', ')}` : usage && usage.potentialQty > 0 ? 'belum terhitung biaya (lihat potensi tukar di bawah)' : 'belum dipakai hadiah/paket mana pun — tidak dihitung biaya'}</span>
                            </p>
                            {usage && usage.potentialQty > 0 && (
                              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-700">
                                Potensi tukar: maks {usage.potentialQty} biji ({rupiah(usage.potentialTotal)}) untuk {usage.potentialBy.join(', ')}.
                                Belum dianggarkan sebagai biaya karena prakiraan memakai uang tunai penuh — hanya pemenang yang benar-benar menukar yang masuk modal, supaya tidak dobel.
                              </p>
                            )}
                            {basis === 'PER_PESERTA' && (
                              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Jumlahnya mengikuti peserta paket Anti Zonk yang masuk.</p>
                            )}
                            {costNeedsOwnerCheck(c) && (
                              <p className="mt-0.5 text-[11px] leading-relaxed text-rose-600">Item ini belum jelas klasifikasinya — cek apakah memang biaya barang, atau hadiah tunai yang sudah dihitung di menu Hadiah. Tidak dihapus otomatis.</p>
                            )}
                            {(c.category === 'VOUCHER' || c.category === 'GOLDEN_TICKET') && (
                              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">Harga modal = nilai {c.category === 'VOUCHER' ? 'potongan' : 'hadiah'} per klaim; berapa biji untuk event ini diatur di menu Hadiah (mis. 20 atau 40).</p>
                            )}
                            {c.notes && <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">{c.notes}</p>}
                            {c.purchaseUrl && (
                              <a href={c.purchaseUrl} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-100">
                                <ExternalLink size={11} /> Lihat di toko — cek produknya sesuai varian ini
                              </a>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <Button size="sm" variant="ghost" onClick={() => openCostEdit(c)} aria-label={`Edit katalog ${c.name}`}><Pencil size={13} /> Edit</Button>
                            <Button size="sm" variant="ghost" onClick={() => setCostDelete(c)} aria-label={`Hapus katalog ${c.name}`} className="text-rose-600 hover:text-rose-700"><Trash2 size={13} /></Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
        <div className="mt-3 grid gap-2 border-t border-[var(--line)] pt-3 sm:grid-cols-2">
          <div className="rounded-xl bg-brand-50/70 px-3 py-2.5 text-center ring-1 ring-brand-100">
            <p className="text-[10px] font-semibold text-slate-500">Total rencana + terealisasi — dihitung laba</p>
            <p className="mt-0.5 font-display text-base font-extrabold text-brand-700">{rupiah(countedCost)}</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">Prakiraan pemakaian {rupiah(countedCost)} · Sudah pasti/dibeli {rupiah(countedActualCost)} · varian yang tidak dipakai tidak dihitung</p>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-center ring-1 ring-slate-200">
            <p className="text-[10px] font-semibold text-slate-500">Voucher / Golden Ticket — tidak dihitung laba</p>
            <p className="mt-0.5 font-display text-base font-extrabold text-slate-700">{rupiah(excludedCost)}</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">Prakiraan {rupiah(excludedCost)} · Sudah ditebus {rupiah(excludedActualCost)} · hanya catatan — nilainya sudah mengurangi pendapatan sebagai diskon kupon saat ditebus</p>
          </div>
        </div>
      </Card>

      </div>
      <div className={tab === 'kas' ? 'space-y-3' : 'hidden'}>
      <CashflowPanel f={finance} />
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
            <p className="flex items-center gap-2 text-xs font-semibold text-brand-900"><Ticket size={14} /> Penukaran Kupon</p>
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
        <SectionTitle title="Rincian per Event" subtitle="Hadiah tunai = komitmen penuh semua slot kategori aktif (konsisten dengan laba prakiraan), bukan hanya pemenang yang sudah ditetapkan" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-3">Event</th><th>Pendaftar</th><th>Omzet Kotor</th><th>Biaya Kupon</th><th>Diskon Promo</th><th>Hadiah Tunai (komitmen)</th><th>Biaya Modal &amp; Operasional</th><th>Laba Prakiraan</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perEvent.map((e) => (
                <tr key={e.event.id} className="transition hover:bg-slate-50">
                  <td className="py-3 font-semibold text-slate-800">Event Ke-{e.event.eventNumber}</td>
                  <td>{e.count}</td>
                  <td>{rupiah(e.grossIncome)}</td>
                  <td className="text-rose-500">-{rupiah(e.couponCost)}</td>
                  <td className="text-rose-500">-{rupiah(e.promoDiscount)}</td>
                  <td className="text-amber-600" title={`Sudah jadi pemenang: ${rupiah(e.cashPrizesActual)}`}>{rupiah(e.cashPrizes)}</td>
                  <td>{rupiah(e.goodsCost)}</td>
                  <td className={`font-bold ${e.profitForecast >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{e.profitForecast < 0 ? `−${rupiah(-e.profitForecast)}` : rupiah(e.profitForecast)}</td>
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
          <Input className="max-w-xs" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari peserta…" aria-label="Cari transaksi" />
        } />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
              <tr><th className="py-3">Peserta</th><th>Nomor</th><th>Event</th><th>Status</th><th>Paket</th><th>Metode</th><th>Tanggal</th><th className="text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((r) => (
                <tr key={r.id} className="transition hover:bg-slate-50">
                  <td className="py-3 font-semibold text-slate-800">{r.childFullName}</td>
                  <td className="text-slate-500">{r.participantNumber ? `#${String(r.participantNumber).padStart(3, '0')}` : '-'}</td>
                  <td className="text-slate-500">Ke-{state.events.find((e) => e.id === r.eventId)?.eventNumber ?? r.eventId}</td>
                  <td className="text-slate-500">{registrationStatusLabel(r.status)}</td>
                  <td className="text-slate-500">{packageOf(state, r)?.packageName ?? '-'}</td>
                  <td className="text-slate-500">{paymentMethodLabelOf(state, r)}</td>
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
      <Modal open={costFormOpen} onClose={() => { setCostFormOpen(false); setCostEditing(null) }} title={costEditing ? 'Edit Katalog Hadiah' : 'Tambah ke Katalog Hadiah'}>
        <div className="space-y-3">
          <Input label="Nama hadiah / varian *" value={costForm.name} onChange={(e) => setCostForm((f) => ({ ...f, name: e.target.value }))} placeholder="Contoh: Piala 4 Kaki, Piala Marmer, Golden Ticket" />
          <Select label="Dipakai untuk predikat (opsional)" value={costForm.prizeId} onChange={(e) => pickFormPrize(e.target.value)}>
            <option value="">Belum dipakai predikat mana pun</option>
            {formPrizes.map((p) => (
              <option key={p.id} value={p.id}>{p.title}{(p.trophyText?.trim() || prizeGiftLabel(p)) ? ` — ${p.trophyText?.trim() || prizeGiftLabel(p)}` : ''}{p.cashAmount > 0 ? ` · tunai ${rupiah(p.cashAmount)}` : ''}</option>
            ))}
          </Select>
          {formPrize && (
            <p className="rounded-lg bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900">
              Hadiah ini dipakai untuk predikat <strong>"{formPrize.title}"</strong> — modalnya tampil di kartu predikat itu di menu Hadiah dan terhitung satu kali di untung/rugi.
              {formPrize.prizeType === 'EMAS' && ' Karena hadiahnya emas, biayanya dihitung per gram.'}
              {formPrize.prizeType === 'MEDALI' && ' Harga modal medali diisi per keping.'}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Select label="Jenis hadiah" value={costForm.category} onChange={(e) => setCostForm((f) => ({ ...f, category: e.target.value as CostCategory }))}>
              {COST_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
            <Select label="Status" value={costForm.status} onChange={(e) => setCostForm((f) => ({ ...f, status: e.target.value as CostStatus }))}>
              {COST_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </div>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            Katalog hanya menyimpan <strong>harga modal per biji</strong>. Jumlah di bawah adalah jumlah <strong>di event ini</strong> — untuk piala predikat mengikuti slot kategori, untuk Anti Zonk mengikuti peserta paketnya; ubah angkanya bila event ini butuh jumlah lain.
            {costForm.qtyBasis !== 'RENCANA' && costForm.qtyManual && (
              <> Jumlah ini sedang kamu atur sendiri untuk event ini. <button type="button" className="font-bold text-brand-700 underline" onClick={() => setCostForm((f) => ({ ...f, qtyManual: false, quantity: costEditing ? String(automaticCostQty(f.qtyBasis, costEditing, qtyCtxOf(costEditing))) : f.quantity }))}>Kembali ke jumlah otomatis</button></>
            )}
          </p>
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
                <Input label="Jumlah di event ini" type="number" min={0} value={costForm.quantity} onChange={(e) => setCostForm((f) => ({ ...f, quantity: e.target.value, qtyManual: f.qtyBasis === 'RENCANA' ? f.qtyManual : true }))} />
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
                <Input label="Jumlah di event ini" type="number" min={0} value={costForm.quantity} onChange={(e) => setCostForm((f) => ({ ...f, quantity: e.target.value, qtyManual: f.qtyBasis === 'RENCANA' ? f.qtyManual : true }))} />
                <Input label={unitCostLabel(costForm.category)} type="number" min={0} value={costForm.unitCost} onChange={(e) => setCostForm((f) => ({ ...f, unitCost: e.target.value }))} />
              </div>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Total biaya: <strong className="text-slate-900">{Number(costForm.quantity) || 0} × {rupiah(Number(costForm.unitCost) || 0)} = {rupiah(costFormTotal)}</strong> (dihitung otomatis)
              </p>
            </>
          )}
          <Input label="Link pembelian (opsional)" type="url" value={costForm.purchaseUrl} onChange={(e) => setCostForm((f) => ({ ...f, purchaseUrl: e.target.value }))} placeholder="https://tokopedia.com/… atau https://shopee.co.id/…"
            hint="Tempel link produknya — foto pialanya diambil otomatis dari halaman toko dan tampil di katalog. Sebagian marketplace memblokir pengambilan foto; bila gagal, tombol Lihat di toko tetap tampil." />
          <Input label="Link foto produk (opsional, cadangan)" type="url" value={costForm.purchaseImageUrl} onChange={(e) => setCostForm((f) => ({ ...f, purchaseImageUrl: e.target.value }))} placeholder="https://…/foto-piala.jpg"
            hint="Isi hanya bila foto otomatis tidak muncul: salin alamat gambar produknya lalu tempel di sini." />
          {costForm.purchaseImageUrl.trim() && (
            <img src={costForm.purchaseImageUrl.trim()} alt="Pratinjau foto produk" referrerPolicy="no-referrer"
              className="h-24 w-24 rounded-xl border border-[var(--line)] object-cover"
              onError={(e) => { e.currentTarget.style.display = 'none' }} />
          )}
          <label className="block">
            <span className="label">Catatan (opsional)</span>
            <textarea className="input min-h-[64px]" value={costForm.notes} onChange={(e) => setCostForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Contoh: toko langganan, ukuran piala, tenggat pesan" />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => { setCostFormOpen(false); setCostEditing(null) }}>Batal</Button>
            <Button onClick={saveCost} disabled={costSaving}>{costSaving ? 'Menyimpan…' : costEditing ? 'Simpan Perubahan' : 'Tambah ke Katalog'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!costDelete}
        onClose={() => setCostDelete(null)}
        title="Hapus dari katalog?"
        message={costDelete ? `Item "${costDelete.name}" (${rupiah(usageOf(costDelete)?.forecastTotal ?? 0)} terpakai) akan dihapus dari katalog hadiah. Ringkasan untung/rugi ikut berubah.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={confirmDeleteCost}
      />
    </div>
  )
}
