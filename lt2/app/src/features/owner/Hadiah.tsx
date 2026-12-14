import { useState } from 'react'
import { Award, Banknote, Coins, Gem, Gift, Link2, Medal, Pencil, Plus, Trash2, Trophy, Unlink } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, useToast } from '../../components/ui'
import { PRIZE_TYPES, categoryLabel, certificateLabel, enabledCategoriesOf, eventPrizes, formatGrams, prizeCashBreakdown, prizeCategories, prizeDisplayTitle, prizeGiftLabel, prizePublicLabel, prizeSlotCount, prizeTypeLabel, rupiah, totalPrizeCash } from '../../lib/utils'
import type { Category, CostItem, Prize, PrizeType } from '../../types'
import { katalogPiala, katalogVariantName } from '../../lib/katalogHadiah'
import { prizeCatalogCost } from '../../lib/finance'

const TROPHY_CHIPS = ['Piala 1 Kaki', 'Piala 2 Kaki', 'Piala 4 Kaki', 'Piala Marmer']

/** Ikon per jenis hadiah — medali/emas tidak lagi ditampilkan sebagai piala. */
export const prizeTypeIcon = (t: PrizeType) =>
  t === 'MEDALI' ? Medal : t === 'EMAS' ? Gem : t === 'UANG_TUNAI' ? Banknote : t === 'PIAGAM' ? Award : t === 'LAINNYA' ? Gift : Trophy

interface PrizeForm {
  title: string
  cashAmount: number
  prizeType: PrizeType
  trophyText: string
  typeDetail: string
  goldGrams: string
  certificate: Prize['certificate']
  categoryScope: Prize['categoryScope']
  awardGroup: Prize['awardGroup']
  sortOrder: number
  createCostItem: boolean
  /** Id baris katalog piala yang dipilih untuk predikat ini ('' = tanpa piala katalog). */
  katalogPialaId: string
  /** Slot bebas: '' = otomatis per kategori yang dipakai. */
  slotCount: string
  categories: Category[]
  swapTrophy: boolean
}

const emptyForm = (sortOrder: number): PrizeForm => ({
  title: '', cashAmount: 0, prizeType: 'PIALA', trophyText: '', typeDetail: '', goldGrams: '',
  certificate: 'E_PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder,
  createCostItem: true, katalogPialaId: '', slotCount: '', categories: [], swapTrophy: false,
})

export function Hadiah() {
  const { state, setActiveEvent, savePrize, deletePrize, saveCostItem, deleteCostItem, linkPrizeCost } = useStore()
  const toast = useToast()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? activeEvent?.id ?? 0
  const setEventId = setActiveEvent
  const event = state.events.find((e) => e.id === eventId) ?? activeEvent
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Prize | null>(null)
  const [form, setForm] = useState<PrizeForm>(emptyForm(1))
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Prize | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const prizes = event ? eventPrizes(event.id, state.prizes) : []
  // Kategori aktif event menentukan jumlah slot: Baby+Kids+Open = 3 slot
  // per predikat ALL (total SOP Rp 425.000/kategori × 3 = Rp 1.275.000),
  // Baby+Kids saja = 2 slot. Teks di bawah WAJIB mengikuti ini, bukan
  // hardcode 2× — itu akar selisih menu Hadiah vs Beranda publik.
  const activeCategories = enabledCategoriesOf(event)
  const activeCategoryNames = activeCategories.map(categoryLabel).join(' + ')
  const totalCash = totalPrizeCash(prizes, activeCategories)
  const cashBreakdown = prizeCashBreakdown(prizes, activeCategories)
  // Tautan biaya dihitung dari costItems (sumber kebenaran), BUKAN dari
  // Prize.linkedCostCount yang bisa basi 0 di state (hidrasi/preset).
  // Number() karena id dari Sheets bisa datang sebagai string.
  const linkedCostsOf = (prizeId: number) => state.costItems.filter(
    (c) => Number(c.eventId) === Number(event?.id) && c.prizeId != null && Number(c.prizeId) === Number(prizeId),
  )
  // Total baris tertaut: hitung dari qty × harga satuan (totalCost
  // tersimpan bisa basi 0); PER_GRAM = qty × gram × harga/gram.
  const linkedCostTotal = (c: CostItem) => c.unitBasis === 'PER_GRAM'
    ? Math.round(c.quantity * (c.gramsPerUnit ?? 1) * c.unitCost)
    : c.quantity * c.unitCost

  const katalogPialaEvent = event ? katalogPiala(state.costItems, event.id) : []
  const katalogItem = (cat: CostItem['category']) => state.costItems.find(
    (c) => Number(c.eventId) === Number(event?.id) && c.category === cat,
  )

  if (!event) return null

  const openCreate = () => {
    setEditing(null)
    setForm({
      ...emptyForm(prizes.length + 1),
      categories: activeCategories,
    })
    setFormOpen(true)
  }

  const openEdit = (p: Prize) => {
    setEditing(p)
    setForm({
      title: p.title,
      cashAmount: p.cashAmount,
      prizeType: p.prizeType,
      trophyText: p.trophyText ?? '',
      typeDetail: p.typeDetail ?? '',
      goldGrams: p.goldGrams != null ? String(p.goldGrams) : '',
      certificate: p.certificate,
      categoryScope: p.categoryScope,
      awardGroup: p.awardGroup,
      sortOrder: p.sortOrder,
      createCostItem: false,
      katalogPialaId: String(katalogPialaEvent.find((c) => katalogVariantName(c.name).toLowerCase() === (p.trophyText ?? '').trim().toLowerCase())?.id ?? linkedCostsOf(p.id).find((c) => c.category === 'PIALA' || c.category === 'PIALA_ANTI_ZONK')?.id ?? ''),
      slotCount: p.slotCount ? String(p.slotCount) : '',
      categories: prizeCategories(p, activeCategories),
      swapTrophy: !!p.swapTrophyText?.trim(),
    })
    setFormOpen(true)
  }

  const save = async () => {
    if (!form.title.trim()) { toast('Nama hadiah wajib diisi, misalnya "Best Kostum".', 'error'); return }
    if (!Number.isFinite(form.cashAmount) || form.cashAmount < 0) { toast('Uang tunai tidak boleh negatif.', 'error'); return }
    const grams = form.goldGrams.trim() ? Number(form.goldGrams.replace(',', '.')) : null
    if (form.prizeType === 'EMAS' && (grams == null || !Number.isFinite(grams) || grams <= 0)) {
      toast('Berat emas (gram) wajib diisi untuk hadiah jenis Emas — misalnya 1.', 'error'); return
    }
    setSaving(true)
    // ADAPTASI KOLISI: lt2 tidak punya PrizeInput dan savePrize lt2
    // sinkron (prize: Prize) => void — bukan Promise<ActionResult>.
    // Dibangun Prize lengkap dari formulir; id baru = max id numerik + 1.
    const numericPrizeIds = state.prizes.map((p) => Number(p.id)).filter((n) => Number.isFinite(n))
    const prizeId = editing?.id ?? (numericPrizeIds.length ? Math.max(...numericPrizeIds) + 1 : event.id * 100 + 1)
    const prize: Prize = {
      id: prizeId,
      eventId: event.id,
      title: form.title.trim(),
      cashAmount: Math.round(form.cashAmount),
      prizeType: form.prizeType,
      trophyText: form.trophyText.trim() || undefined,
      typeDetail: form.typeDetail.trim() || undefined,
      goldGrams: form.prizeType === 'EMAS' ? (grams ?? undefined) : undefined,
      certificate: form.certificate,
      categoryScope: form.categoryScope,
      awardGroup: form.awardGroup,
      sortOrder: Math.round(form.sortOrder) || 1,
      slotCount: Math.floor(Number(form.slotCount) || 0) > 0 ? Math.floor(Number(form.slotCount)) : undefined,
      categories: form.categories.length && form.categories.length < activeCategories.length ? form.categories.join(',') : undefined,
      swapTrophyText: form.swapTrophy ? 'Piala 1 Kaki' : undefined,
      usageCount: editing?.usageCount ?? 0,
      // Dari costItems saat ini, bukan nilai lama di state hadiah.
      linkedCostCount: editing ? linkedCostsOf(editing.id).length : 0,
      linkedCostTotal: editing ? linkedCostsOf(editing.id).reduce((sum, c) => sum + linkedCostTotal(c), 0) : 0,
    }
    const res = await savePrize(prize)
    if (!res.ok) { setSaving(false); toast(res.message, 'error'); return }
    // Pilihan katalog: piala varian mana untuk predikat ini. Tautan
    // lama dilepas, pilihan baru ditautkan; teks piala mengikuti nama
    // varian katalog. Jumlah Golden Ticket/Voucher event ini disimpan
    // ke baris katalognya (harga modal per biji tidak berubah).
    // Varian katalog ditautkan lewat trophyText hadiah (nama varian),
    // bukan prizeId baris katalog — satu varian boleh dipakai banyak
    // predikat tanpa saling mencuri tautan.
    // Satu-satunya pengaturan jumlah GT/Voucher = Jumlah slot hadiah
    // ini (protes Owner 2026-12-14: field biji GT/Voucher muncul di
    // semua hadiah). Jumlah katalog mengikuti slot supaya keuangan
    // menghitung biji yang sama.
    if (form.prizeType === 'GOLDEN_TICKET' || form.prizeType === 'VOUCHER') {
      const item = katalogItem(form.prizeType)
      const qty = prizeSlotCount(prize, activeCategories)
      if (item && qty !== item.quantity) {
        await saveCostItem({ ...item, quantity: qty, qtyManual: true, totalCost: qty * item.unitCost })
      }
    }
    // ADAPTASI: checkbox "sekalian buat baris biaya" — live server
    // membuatnya (Rp 0 / RENCANA, per-gram untuk emas); savePrize lt2
    // tidak melakukannya, jadi dibuat di sini lewat saveCostItem +
    // linkPrizeCost dengan konvensi yang sama seperti server live.
    let costFailed = false
    if (!editing && !form.katalogPialaId && form.createCostItem && (form.prizeType !== 'UANG_TUNAI' || form.trophyText.trim())) {
      const gift = prize.trophyText?.trim() || prizeGiftLabel(prize)
      const costCategory = form.prizeType === 'PIALA' || form.trophyText.trim() ? 'PIALA' as const
        : form.prizeType === 'MEDALI' ? 'MEDALI' as const
        : form.prizeType === 'EMAS' ? 'EMAS' as const
        : form.prizeType === 'PIAGAM' ? 'SERTIFIKAT' as const : 'LAINNYA' as const
      const numericCostIds = state.costItems.map((c) => Number(c.id)).filter((n) => Number.isFinite(n))
      const costId = numericCostIds.length ? Math.max(...numericCostIds) + 1 : event.id * 100 + 1
      const costItem: CostItem = {
        id: costId,
        eventId: event.id,
        name: gift ? `${prize.title} — ${gift}` : prize.title,
        category: costCategory,
        prizeId: typeof prizeId === 'number' ? prizeId : undefined,
        quantity: form.categoryScope === 'ALL' ? activeCategories.length : 1,
        unitCost: 0,
        unitBasis: form.prizeType === 'EMAS' ? 'PER_GRAM' : 'PER_UNIT',
        gramsPerUnit: form.prizeType === 'EMAS' ? (grams ?? undefined) : undefined,
        totalCost: 0,
        status: 'RENCANA',
        notes: form.prizeType === 'EMAS'
          ? `Baris biaya otomatis dari hadiah "${prize.title}" — isi harga modal per gram di sini; total = jumlah × gram × harga per gram.`
          : `Baris biaya otomatis dari hadiah "${prize.title}" — isi harga modalnya di Keuangan.`,
      }
      const costRes = await saveCostItem(costItem)
      if (costRes.ok) await linkPrizeCost(String(prizeId), String(costId))
      else { costFailed = true; toast(costRes.message, 'error') }
    }
    setSaving(false)
    if (!costFailed) toast(res.message)
    setFormOpen(false)
    setEditing(null)
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    setBusyId(target.id)
    // OM-28: guard "dipakai pemenang" ditegakkan store + server
    // (deleteBlocked di view); server juga menolak bila dipakai Winner.
    const res = await deletePrize(String(target.id))
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const deleteWithCosts = async (handling: 'UNLINK' | 'DELETE') => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    setBusyId(target.id)
    // deletePrize selalu melepas tautan biaya (tidak menghapus barisnya).
    // Untuk 'DELETE', baris tertaut dihapus dulu lewat deleteCostItem.
    if (handling === 'DELETE') {
      for (const c of linkedCostsOf(target.id)) await deleteCostItem(String(c.id))
    }
    const res = await deletePrize(String(target.id))
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const deleteLinked = deleteTarget ? linkedCostsOf(deleteTarget.id) : []
  const deleteBlocked = !!deleteTarget && deleteTarget.usageCount > 0
  const deleteNeedsChoice = !!deleteTarget && !deleteBlocked && deleteLinked.length > 0

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Daftar Hadiah"
          subtitle="Hadiah yang tampil di Beranda, Detail Paket, poster SOP, dan Panel Penjurian — semua membaca daftar ini"
          action={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Select value={event.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-40" aria-label="Pilih event">
                {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
              </Select>
              <Button onClick={openCreate}><Plus size={15} /> Tambah Hadiah</Button>
            </div>
          }
        />
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone="amber">Total hadiah uang tunai: {rupiah(totalCash)}</Badge>
          <span>Dihitung otomatis dari hadiah utama di daftar ini — <strong className="text-slate-700">uang tunai per slot × jumlah slot nyata tiap predikat</strong> (rinciannya di chip bawah). Jumlah slot mengikuti kategori yang dipakai predikat itu dari kategori aktif ({activeCategoryNames}), atau jumlah slot yang kamu atur sendiri di form Edit Hadiah bila diisi. Hadiah undian tidak ikut total ini. Angka yang sama tampil sebagai total hadiah uang tunai di Beranda. Jenis hadiah tidak harus piala — medali, emas, uang tunai, piagam, atau lainnya. Modal barangnya dari katalog hadiah (Keuangan → tab Biaya): tiap predikat memilih varian katalognya di form Edit Hadiah.</span>
        </div>
        {cashBreakdown.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {cashBreakdown.map((b) => (
              <span key={b.prizeId} className="chip bg-gold-50 text-gold-800 ring-1 ring-gold-200">
                {prizeDisplayTitle(prizes.find((x) => x.id === b.prizeId) ?? ({ title: b.name } as Prize), prizes, activeCategories)}: {rupiah(b.cashPerSlot)} × {b.slots} slot = <strong>{rupiah(b.totalCash)}</strong>
              </span>
            ))}
          </div>
        )}

        {prizes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-brand-200 bg-brand-50/50 px-4 py-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white"><Gift size={22} /></span>
            <p className="mt-3 font-display text-base font-bold text-slate-900">Belum ada hadiah untuk Event Ke-{event.eventNumber}</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Tambahkan hadiah pertama — misalnya "Best of the Best" Rp 200.000 + Piala 4 Kaki + Piagam.
            </p>
            <div className="mt-4 flex justify-center">
              <Button onClick={openCreate}><Plus size={15} /> Tambah Hadiah</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {prizes.map((p, prizeIndex) => {
              const Icon = p.swapTrophyText?.trim() ? Banknote : p.trophyText?.trim() ? Trophy : prizeTypeIcon(p.prizeType)
              // trophyText tampil apa adanya seperti Beranda publik —
              // prizeGiftLabel kosong untuk UANG_TUNAI, padahal Best of
              // the Best membawa "Piala 4 Kaki" di trophyText-nya.
              const giftLabel = p.swapTrophyText?.trim() ? '' : prizeGiftLabel(p)
              const trophy = p.swapTrophyText?.trim() ? '' : (p.trophyText?.trim() ?? '')
              const gift = [trophy, giftLabel].filter((x, i, arr) => !!x && arr.indexOf(x) === i).join(' · ')
              const catalogCost = prizeCatalogCost(state, p)
              const modalBarang = catalogCost.modalTotal
              // Uang tunai cashAmount adalah PER SLOT pemenang (hadiah ALL
              // = satu slot per kategori aktif; giveaway dihitung sekali,
              // sama seperti finance). Modal barang tertaut adalah total
              // event (qty baris biaya sudah mencakup semua slot), jadi
              // total modal WAJIB memakai tunai × slot — bukan tunai
              // 1 slot + barang 3 slot (Rp 200rb + Rp 450rb = Rp 650rb
              // yang menyesatkan; yang benar Rp 600rb + Rp 450rb).
              const slots = prizeSlotCount(p, activeCategories)
              const totalTunai = p.cashAmount * slots
              const hasPhysicalGift = catalogCost.missing
              return (
                <div key={p.id} className="rounded-2xl border border-[var(--line)] bg-white p-3 sm:p-4">
                  <div className="flex items-start gap-3">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${p.awardGroup === 'GIVEAWAY_LUCKY' ? 'bg-violet-50 text-violet-600 ring-violet-100' : 'bg-gold-50 text-gold-600 ring-gold-200'}`}>
                      <Icon size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="break-words text-sm font-bold text-slate-900">{prizeDisplayTitle(p, prizes, activeCategories)}</p>
                        <Badge tone={p.awardGroup === 'GIVEAWAY_LUCKY' ? 'purple' : 'amber'}>{p.awardGroup === 'GIVEAWAY_LUCKY' ? 'Undian' : 'Utama'}</Badge>
                        <Badge tone="slate">{prizeTypeLabel(p.prizeType)}</Badge>
                        <Badge tone="slate">{prizeCategories(p, activeCategories).map(categoryLabel).join(' + ') || 'Kategori mati'}</Badge>
                        <Badge tone="slate">{prizeSlotCount(p, activeCategories)} slot{p.slotCount ? ' (diatur Owner)' : ''}</Badge>
                        {p.swapTrophyText?.trim() && <Badge tone="amber">Bisa ditukar {p.swapTrophyText.trim()}</Badge>}
                        {p.usageCount > 0 && <Badge tone="amber">Dipakai {p.usageCount} pemenang</Badge>}
                      </div>
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                        {prizePublicLabel(p, activeCategories)}
                        {gift && !prizePublicLabel(p, activeCategories).includes(gift) ? ` · ${gift}` : ''}
                        {` · ${certificateLabel(p.certificate)}`}
                      </p>
                      {p.usageCount > 0 && (
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-700">Sudah dipakai pemenang — hadiah ini tidak bisa dihapus sampai pemenangnya dihapus atau dipindahkan.</p>
                      )}
                      <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2">
                        {catalogCost.rows.length > 0 ? (
                          <>
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600"><Link2 size={11} /> Dari katalog hadiah</p>
                            <ul className="mt-1 space-y-0.5">
                              {catalogCost.rows.map((l) => (
                                <li key={l.item.id} className="flex items-baseline justify-between gap-2 text-[11px] leading-relaxed text-slate-500">
                                  <span className="min-w-0 break-words">{l.item.name} · {rupiah(l.item.unitCost)}/biji × {slots} slot</span>
                                  <span className="shrink-0 font-semibold text-slate-700">{rupiah(l.item.unitCost * slots)}</span>
                                </li>
                              ))}
                            </ul>
                            {catalogCost.rows.some((l) => l.item.unitCost === 0) && (
                              <p className="mt-1 text-[11px] leading-relaxed text-amber-700">Sudah tertaut, tetapi harga modalnya belum diisi (masih Rp 0) — isi harga modalnya di katalog (Keuangan → tab Biaya) agar laba nyata.</p>
                            )}
                            <div className="mt-1.5 space-y-0.5 border-t border-slate-200 pt-1.5 text-[11px] leading-relaxed text-slate-500">
                              <p className="flex justify-between gap-2"><span>Modal barang tertaut (total event)</span><strong className="text-slate-800">{rupiah(modalBarang)}</strong></p>
                              <p className="flex justify-between gap-2">
                                <span>Uang tunai hadiah{slots > 1 ? ` (${rupiah(p.cashAmount)} per kategori × ${slots} slot)` : ' (1 slot)'}{p.usageCount > 0 ? ' — pemenang sudah ditetapkan, terhitung biaya' : ' — jadi biaya bila pemenang ditetapkan'}</span>
                                <strong className="text-slate-800">{rupiah(totalTunai)}</strong>
                              </p>
                              <p className="flex justify-between gap-2"><span>Total modal hadiah ini (total event)</span><strong className="text-brand-700">{rupiah(modalBarang + totalTunai)}</strong></p>
                              {p.swapTrophyText?.trim() && (
                                <p className="text-amber-700">Skenario tukar: total di atas menganggarkan uang tunai penuh. Bila {catalogCost.swapPotentialQty} slot yang belum ada pemenangnya semua menukar jadi {p.swapTrophyText.trim()}, tunai {rupiah(p.cashAmount * catalogCost.swapPotentialQty)} tidak keluar dan modal piala tukar {rupiah(catalogCost.swapPotentialTotal)} ({rupiah(catalogCost.swapModalPerSlot)}/biji dari katalog) yang keluar — piala tukar tidak dianggarkan bersamaan dengan tunainya supaya tidak dobel.</p>
                              )}
                            </div>
                          </>
                        ) : hasPhysicalGift ? (
                          <p className="text-[11px] leading-relaxed text-amber-700">
                            Belum memilih katalog untuk {gift || 'hadiah fisik ini'}. Modal barang hadiah ini: <strong>{rupiah(0)}</strong>
                            {p.cashAmount > 0 && <> · uang tunai {rupiah(p.cashAmount)} per slot{slots > 1 ? ` × ${slots} slot = ${rupiah(totalTunai)}` : ''} menjadi biaya bila pemenang ditetapkan</>}.
                            {p.prizeType === 'GOLDEN_TICKET' || p.prizeType === 'VOUCHER'
                              ? 'Baris katalognya belum ada — tambahkan di Keuangan → tab Biaya.'
                              : 'Pilih variannya lewat Edit Hadiah → Piala dari katalog.'}
                          </p>
                        ) : (
                          <p className="text-[11px] leading-relaxed text-slate-500">
                            {p.swapTrophyText?.trim()
                              ? `Tanpa piala termasuk — pemenang boleh menukar uangnya jadi ${p.swapTrophyText.trim()} (modal ${rupiah(catalogCost.swapModalPerSlot)}/biji dari katalog; potensi maks ${catalogCost.swapPotentialQty} biji = ${rupiah(catalogCost.swapPotentialTotal)} bila semua slot yang belum ada pemenangnya menukar, dan tunainya tidak keluar)`
                              : 'Hadiah uang tunai murni — tidak ada modal barang yang perlu ditautkan'}
                            {p.cashAmount > 0 && <>. Uang tunai {rupiah(p.cashAmount)} per slot menjadi biaya bila pemenang ditetapkan</>}.
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-400" title="Urutan tampil di daftar ini">Urutan #{prizeIndex + 1}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5">
                    <span className="flex-1" />
                    <Button size="sm" variant="ghost" onClick={() => openEdit(p)} disabled={busyId === p.id}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(p)} disabled={busyId === p.id} className="text-rose-600 hover:text-rose-700">
                      <Trash2 size={13} /> Hapus
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Modal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null) }} title={editing ? 'Edit Hadiah' : 'Tambah Hadiah'}>
        <div className="space-y-3">
          <Input
            label="Nama hadiah *"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder='Contoh: Best Kostum, Juara Favorit Juri'
          />
          <Select label="Jenis hadiah" value={form.prizeType} onChange={(e) => setForm((f) => ({ ...f, prizeType: e.target.value as PrizeType }))}>
            {PRIZE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>

          {(form.prizeType === 'PIALA' || form.prizeType === 'UANG_TUNAI') && (
            <Select
              label="Piala dari katalog"
              value={form.katalogPialaId}
              onChange={(e) => {
                const item = katalogPialaEvent.find((c) => String(c.id) === e.target.value)
                setForm((f) => ({ ...f, katalogPialaId: e.target.value, trophyText: item ? katalogVariantName(item.name) : f.trophyText }))
              }}
            >
              <option value="">Tanpa piala dari katalog</option>
              {katalogPialaEvent.map((c) => (
                <option key={c.id} value={c.id}>{katalogVariantName(c.name)} — modal {rupiah(c.unitCost)}/biji</option>
              ))}
            </Select>
          )}

          {(form.prizeType === 'PIALA' || form.prizeType === 'UANG_TUNAI') && (
            <div>
              <Input
                label={form.prizeType === 'UANG_TUNAI' ? 'Piala pendamping (opsional)' : 'Piala'}
                value={form.trophyText}
                onChange={(e) => setForm((f) => ({ ...f, trophyText: e.target.value }))}
                placeholder='Contoh: Piala 4 Kaki, Piala Marmer'
                hint="Teks ini tampil apa adanya di Beranda dan menu Hadiah. Kosong = tanpa piala."
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {TROPHY_CHIPS.map((c) => (
                  <button key={c} type="button" onClick={() => setForm((f) => ({ ...f, trophyText: c }))} className={`app-press rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${form.trophyText === c ? 'border-brand-700 bg-brand-50 text-brand-700' : 'border-[var(--line)] text-slate-500 hover:border-brand-300'}`}>{c}</button>
                ))}
                <button type="button" onClick={() => setForm((f) => ({ ...f, trophyText: '' }))} className="app-press rounded-full border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:border-brand-300">Tanpa piala</button>
              </div>
            </div>
          )}

          {form.prizeType === 'MEDALI' && (
            <Input
              label="Bahan / finishing medali"
              value={form.typeDetail}
              onChange={(e) => setForm((f) => ({ ...f, typeDetail: e.target.value }))}
              placeholder='Contoh: Medali emas, Medali perak'
              hint="Teks ini tampil apa adanya di tabel hadiah. Harga modal per keping dicatat di Buku Biaya."
            />
          )}

          {form.prizeType === 'EMAS' && (
            <div className="space-y-2">
              <Input
                label="Berat emas per hadiah (gram) *"
                type="number"
                min={0}
                step="0.1"
                value={form.goldGrams}
                onChange={(e) => setForm((f) => ({ ...f, goldGrams: e.target.value }))}
                placeholder="Contoh: 1"
                hint={`Tampil sebagai "Emas ${form.goldGrams ? `${formatGrams(Number(form.goldGrams.replace(',', '.')) || 0)} gram` : '… gram'}". Biayanya dihitung harga per gram × gram di Buku Biaya, jadi harga emas yang berubah cukup diperbarui di sana.`}
              />
              <Input
                label="Keterangan emas (opsional)"
                value={form.typeDetail}
                onChange={(e) => setForm((f) => ({ ...f, typeDetail: e.target.value }))}
                placeholder="Contoh: Emas Antam, kadar 24 karat"
              />
            </div>
          )}

          {form.prizeType === 'UANG_TUNAI' && (
            <p className="rounded-lg bg-gold-50 px-3 py-2 text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200">
              Isikan jumlahnya di kolom Uang tunai di bawah. Uangnya otomatis terhitung sebagai biaya di Keuangan begitu pemenang hadiah ini ditetapkan. Bila ada piala pendamping (mis. Piala 4 Kaki), isi teks pialanya di atas dan modal pialanya dicatat lewat baris biaya tertaut.
            </p>
          )}

          {form.prizeType === 'PIAGAM' && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
              Hadiah berupa piagam/sertifikat — pilih jenisnya di kolom Sertifikat / piagam di bawah. Biaya desain/cetaknya dicatat di Buku Biaya.
            </p>
          )}

          {form.prizeType === 'LAINNYA' && (
            <Input
              label="Nama jenis hadiah *"
              value={form.typeDetail}
              onChange={(e) => setForm((f) => ({ ...f, typeDetail: e.target.value }))}
              placeholder="Contoh: Bingkisan mainan, Voucher belanja"
              hint="Teks ini tampil apa adanya di tabel hadiah."
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Uang tunai (Rp)"
              type="number"
              min={0}
              value={form.cashAmount}
              onChange={(e) => setForm((f) => ({ ...f, cashAmount: Number(e.target.value) }))}
              hint="0 = tanpa uang tunai."
            />
            <Input
              label="Urutan tampil"
              type="number"
              min={1}
              value={form.sortOrder}
              onChange={(e) => setForm((f) => ({ ...f, sortOrder: Number(e.target.value) }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Sertifikat / piagam" value={form.certificate} onChange={(e) => setForm((f) => ({ ...f, certificate: e.target.value as Prize['certificate'] }))}>
              <option value="E_PIAGAM">E-Piagam</option>
              <option value="PIAGAM">Piagam</option>
              <option value="NONE">Tanpa sertifikat</option>
            </Select>
            <Select label="Kategori" value={form.categoryScope} onChange={(e) => setForm((f) => ({ ...f, categoryScope: e.target.value as Prize['categoryScope'] }))}>
              <option value="ALL">Semua kategori</option>
              <option value="BABY">Baby</option>
              <option value="KIDS">Kids</option>
              <option value="OPEN">Open</option>
            </Select>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-slate-50 px-3 py-2.5">
            <p className="text-xs font-bold text-slate-800">Slot & kategori hadiah ini — bebas kamu atur</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeCategories.map((c) => (
                <button key={c} type="button" onClick={() => setForm((f) => ({ ...f, categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] }))}
                  className={`app-press rounded-full border px-3 py-1.5 text-xs font-semibold ${form.categories.includes(c) ? 'border-brand-700 bg-brand-50 text-brand-700' : 'border-[var(--line)] bg-white text-slate-500'}`}>
                  {categoryLabel(c)}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Kategori yang dipakai hadiah ini. Semua terpilih = semua kategori aktif.</p>
            <div className="mt-2">
              <Input label="Jumlah slot (kosong = otomatis per kategori)" type="number" min={0} value={form.slotCount}
                onChange={(e) => setForm((f) => ({ ...f, slotCount: e.target.value }))}
                hint={form.prizeType === 'GOLDEN_TICKET' || form.prizeType === 'VOUCHER'
                  ? `Jumlah ${form.prizeType === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher'} event ini = jumlah slot ini${katalogItem(form.prizeType) ? ` · modal ${rupiah(katalogItem(form.prizeType)!.unitCost)}/biji dari katalog` : ''}.`
                  : 'Mis. Golden Ticket 40, atau Best of the Best hanya 1 slot.'} />
            </div>
            <label className="mt-2 flex cursor-pointer items-start gap-2.5">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]" checked={form.swapTrophy}
                onChange={(e) => setForm((f) => ({ ...f, swapTrophy: e.target.checked }))} />
              <span className="text-xs leading-relaxed text-slate-600"><strong className="text-slate-800">Pemenang boleh menukar uang tunai jadi Piala 1 Kaki</strong> — pilih salah satu, bukan keduanya (mis. Juara Harapan/Favorite tanpa piala).</span>
            </label>
          </div>
          <Select label="Kelompok hadiah" value={form.awardGroup} onChange={(e) => setForm((f) => ({ ...f, awardGroup: e.target.value as Prize['awardGroup'] }))}>
            <option value="MAIN_CATEGORY">Utama — tampil di tabel hadiah Beranda</option>
            <option value="GIVEAWAY_LUCKY">Undian — hadiah undian di luar juara utama</option>
          </Select>

          {!editing && (form.prizeType !== 'UANG_TUNAI' || form.trophyText.trim()) && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--line)] bg-slate-50 px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]"
                checked={form.createCostItem}
                onChange={(e) => setForm((f) => ({ ...f, createCostItem: e.target.checked }))}
              />
              <span className="text-xs leading-relaxed text-slate-600">
                <strong className="text-slate-800">Sekalian buat baris biaya tertaut di Buku Biaya.</strong>{' '}
                Baris katalognya dibuat dengan harga modal Rp 0 — isi harga modalnya kapan saja di Owner → Keuangan → tab Biaya
                {form.prizeType === 'EMAS' ? ' (dihitung per gram × berat emas hadiah ini)' : form.prizeType === 'MEDALI' ? ' (harga modal per keping)' : ''}.
              </span>
            </label>
          )}

          {editing && linkedCostsOf(editing.id).length > 0 && (
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600"><Coins size={11} /> Katalog hadiah ini</p>
              <ul className="mt-1 space-y-0.5">
                {linkedCostsOf(editing.id).map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-2 text-[11px] leading-relaxed text-slate-500">
                    <span className="min-w-0 break-words">{c.name}</span>
                    <span className="shrink-0 font-semibold text-slate-700">{rupiah(linkedCostTotal(c))}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-slate-400">Harga modal per biji diubah di katalog (Owner → Keuangan → tab Biaya); varian yang dipakai diganti di form ini.</p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => { setFormOpen(false); setEditing(null) }}>Batal</Button>
            <Button onClick={save} disabled={saving}><Gift size={15} /> {saving ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : 'Tambah Hadiah'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget && !deleteNeedsChoice}
        onClose={() => setDeleteTarget(null)}
        title="Hapus hadiah?"
        message={
          deleteTarget
            ? deleteBlocked
              ? `Hadiah "${deleteTarget.title}" sudah dipakai oleh ${deleteTarget.usageCount} pemenang, jadi tidak bisa dihapus — hapus atau pindahkan dulu pemenang tersebut di Panel Penjurian.`
              : `Hadiah "${deleteTarget.title}" akan dihapus permanen dari Event Ke-${event.eventNumber} dan tidak tampil lagi di Beranda maupun Panel Penjurian.`
            : ''
        }
        confirmLabel={deleteBlocked ? 'Mengerti' : 'Ya, hapus'}
        danger={!deleteBlocked}
        onConfirm={() => { if (deleteTarget && !deleteBlocked) void confirmDelete() }}
      />

      <Modal open={deleteNeedsChoice} onClose={() => setDeleteTarget(null)} title="Hapus hadiah — ada katalog tertaut">
        {deleteTarget && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-slate-600">
              Hadiah <strong className="text-slate-900">"{deleteTarget.title}"</strong> memakai {deleteLinked.length} item katalog hadiah:
            </p>
            <ul className="space-y-1 rounded-xl bg-slate-50 px-3 py-2">
              {deleteLinked.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between gap-2 text-xs leading-relaxed text-slate-600">
                  <span className="min-w-0 break-words">{c.name}</span>
                  <span className="shrink-0 font-semibold text-slate-800">{rupiah(linkedCostTotal(c))}</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-1 text-xs font-bold text-slate-800">
                <span>Total modal tertaut</span>
                <span>{rupiah(deleteLinked.reduce((s, c) => s + linkedCostTotal(c), 0))}</span>
              </li>
            </ul>
            <p className="text-xs leading-relaxed text-slate-500">Pilih nasib item biaya tersebut — tidak ada yang dihapus atau dibiarkan yatim tanpa keputusanmu:</p>
            <div className="space-y-2">
              <Button className="w-full justify-start" variant="ghost" onClick={() => void deleteWithCosts('UNLINK')}>
                <Unlink size={15} /> Lepas tautan — biaya tetap tercatat tanpa hadiah
              </Button>
              <Button className="w-full justify-start" variant="danger" onClick={() => void deleteWithCosts('DELETE')}>
                <Trash2 size={15} /> Hapus hadiah beserta {deleteLinked.length} item biayanya
              </Button>
              <Button className="w-full" variant="ghost" onClick={() => setDeleteTarget(null)}>Batal</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
