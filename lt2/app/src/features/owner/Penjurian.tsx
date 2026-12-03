import { useEffect, useMemo, useRef, useState } from 'react'
import { Award, Check, Gavel, Heart, MessageCircle, Pencil, Plus, Search, Star, Trophy, X } from 'lucide-react'
import { useStore, type WinnerSelection } from '../../store/store'
import { Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, Tabs, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { checkCooldown, getEvent, isApprovedStatus, MAIN_AWARDS, padNumber, resolveWinnerPhoto, sortByPopularity, totalEngagement } from '../../lib/utils'
import type { Category, TrophyType, Winner } from '../../types'

interface Slot {
  id: string
  label: string
  group: WinnerSelection['awardGroup']
  scope: Category | 'ALL'
  cash: number
  trophy?: TrophyType
}
interface Picked { registrationId: string; photoId: string; name: string; photoUrl: string }
type GroupTab = 'main' | 'lucky' | 'gt' | 'vo'

const trophyTypeOf = (trophyText?: string): TrophyType | undefined => {
  if (!trophyText) return undefined
  if (trophyText.includes('4 Kaki')) return '4_LEGS'
  if (trophyText.includes('2 Kaki')) return '2_LEGS'
  if (trophyText.includes('1 Kaki')) return '1_LEG'
  return undefined
}

export function Penjurian() {
  const { state, toggleShortlist, publishWinners, updateWinner, deleteWinner } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN' || e.status === 'CLOSED_JUDGING')?.id ?? state.events[0]?.id ?? 0)
  const [tab, setTab] = useState<GroupTab>('main')
  const [category, setCategory] = useState('ALL')
  const [packageFilter, setPackageFilter] = useState(0)
  const [query, setQuery] = useState('')
  const [shortlistOnly, setShortlistOnly] = useState(false)
  const [sort, setSort] = useState<'popular' | 'number' | 'name'>('popular')
  const [activeSlot, setActiveSlot] = useState<string | null>(null)
  const [selections, setSelections] = useState<Record<string, Picked>>({})
  const [luckyLabels, setLuckyLabels] = useState(['Lucky Winners Kids', 'Lucky Winners Baby', 'Lucky Winners Special'])
  const [publishOpen, setPublishOpen] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customRegId, setCustomRegId] = useState('')
  const [customPredicate, setCustomPredicate] = useState('')
  const [customPrizeId, setCustomPrizeId] = useState('')
  const [customPhotoId, setCustomPhotoId] = useState('')
  const [customConfirmOpen, setCustomConfirmOpen] = useState(false)
  const [editWinner, setEditWinner] = useState<Winner | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPrizeId, setEditPrizeId] = useState('')
  const [editPhotoId, setEditPhotoId] = useState('')
  const [editCash, setEditCash] = useState(0)
  const [editTrophy, setEditTrophy] = useState('')
  const [editFulfillment, setEditFulfillment] = useState<Winner['fulfillmentStatus']>('PENDING')
  const [editTracking, setEditTracking] = useState('')
  const [pendingDeleteWinner, setPendingDeleteWinner] = useState<Winner | null>(null)

  const currentEvent = getEvent(state.events, eventId)
  const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
  const existingWinners = state.winners.filter((w) => w.eventId === eventId)
  const eventPrizes = (state.prizes ?? []).filter((p) => p.eventId === eventId)

  /**
   * publishWinners di store mengganti SELURUH pemenang event — pemenang custom
   * di luar slot harus ikut disertakan ulang, kalau tidak hilang. Karena itu
   * setiap publish selalu menggabungkan pilihan slot + pemenang yang sudah ada.
   * Data pengiriman/prize pemenang lama dipulihkan lewat efek di bawah.
   */
  const restoreRef = useRef<Map<string, Winner>>(new Map())
  const restoredRef = useRef<Set<string>>(new Set())
  const snapshotWinners = (extra?: { key: string; winner: Partial<Winner> }) => {
    const map = new Map<string, Winner>()
    for (const w of existingWinners) map.set(`${w.registrationId}|${w.awardTitle}`, w)
    if (extra) map.set(extra.key, { ...(map.get(extra.key) ?? {}), ...extra.winner } as Winner)
    restoreRef.current = map
  }
  useEffect(() => {
    if (restoreRef.current.size === 0) return
    for (const [key, snap] of restoreRef.current) {
      const [regId, title] = key.split('|')
      const fresh = state.winners.find((w) => w.registrationId === regId && w.awardTitle === title)
      if (!fresh || restoredRef.current.has(fresh.id)) continue
      const patch: Partial<Winner> = {}
      if (snap.prizeId !== undefined && fresh.prizeId !== snap.prizeId) patch.prizeId = snap.prizeId
      if (snap.cashPrize !== undefined && fresh.cashPrize !== snap.cashPrize) patch.cashPrize = snap.cashPrize
      if (snap.trophyType !== undefined && fresh.trophyType !== snap.trophyType) patch.trophyType = snap.trophyType
      if (snap.selectedPhotoId && fresh.selectedPhotoId !== snap.selectedPhotoId) patch.selectedPhotoId = snap.selectedPhotoId
      if (snap.fulfillmentStatus && fresh.fulfillmentStatus !== snap.fulfillmentStatus) patch.fulfillmentStatus = snap.fulfillmentStatus
      if (snap.trackingNumber && fresh.trackingNumber !== snap.trackingNumber) patch.trackingNumber = snap.trackingNumber
      if (snap.shippingAddress && fresh.shippingAddress !== snap.shippingAddress) {
        patch.shippingAddress = snap.shippingAddress
        patch.recipientName = snap.recipientName
        patch.addressLine = snap.addressLine
        patch.districtCity = snap.districtCity
        patch.postalCode = snap.postalCode
        patch.recipientPhone = snap.recipientPhone
        patch.shippingSubmittedBy = snap.shippingSubmittedBy
        patch.shippingSubmittedAt = snap.shippingSubmittedAt
      }
      if (snap.paymentAccount && fresh.paymentAccount !== snap.paymentAccount) patch.paymentAccount = snap.paymentAccount
      if (Object.keys(patch).length > 0) updateWinner(fresh.id, patch)
      restoredRef.current.add(fresh.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.winners])

  /** Peringkat Best Popular: akumulasi like + komentar terbanyak (SOP Bagian I butir 6). */
  const popularRanking = useMemo(() => sortByPopularity(approved), [approved])

  const items = useMemo(() => {
    const filtered = approved
      .filter((r) => category === 'ALL' || r.category === category)
      .filter((r) => !packageFilter || r.packageId === packageFilter)
      .filter((r) => {
        const q = query.trim().toLowerCase()
        if (!q) return true
        return r.childFullName.toLowerCase().includes(q) || r.instagramHandle.toLowerCase().includes(q.replace(/^@/, '')) || String(r.participantNumber) === q || padNumber(r.participantNumber ?? 0) === q
      })
      .filter((r) => !shortlistOnly || r.photos.some((p) => p.isShortlisted))
    const ordered = sort === 'popular'
      ? sortByPopularity(filtered)
      : sort === 'name'
        ? [...filtered].sort((a, b) => a.childFullName.localeCompare(b.childFullName))
        : [...filtered].sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0))
    return ordered.flatMap((r) => r.photos.map((p) => ({ reg: r, photo: p })))
  }, [approved, category, packageFilter, query, shortlistOnly, sort])

  const mainSlots: Slot[] = MAIN_AWARDS.flatMap((a) => (['BABY', 'KIDS'] as Category[]).map((c) => ({
    id: `main-${a.title}-${c}`, label: `${a.title} · ${c}`, group: 'MAIN_CATEGORY' as const, scope: c, cash: a.cash, trophy: a.trophy,
  })))
  const luckySlots: Slot[] = currentEvent?.isGiveawayActive === false ? [] : luckyLabels.map((label, i) => ({
    id: `lucky-${i}`, label, group: 'GIVEAWAY_LUCKY' as const, scope: 'ALL' as const, cash: 0, trophy: '1_LEG' as const,
  }))
  const gtSlots: Slot[] = Array.from({ length: 20 }, (_, i) => ({ id: `gt-${i}`, label: `Golden Ticket #${i + 1}`, group: 'GOLDEN_TICKET' as const, scope: 'ALL' as const, cash: 0 }))
  const voSlots: Slot[] = Array.from({ length: 20 }, (_, i) => ({ id: `vo-${i}`, label: `Voucher 10rb #${i + 1}`, group: 'VOUCHER_EXTRA' as const, scope: 'ALL' as const, cash: 0 }))
  const slots = tab === 'main' ? mainSlots : tab === 'lucky' ? luckySlots : tab === 'gt' ? gtSlots : voSlots
  const groupTabs = [
    { id: 'main', label: 'Utama' },
    ...(currentEvent?.isGiveawayActive === false ? [] : [{ id: 'lucky', label: 'Lucky' }]),
    { id: 'gt', label: 'GT 20' },
    { id: 'vo', label: 'Voucher 20' },
  ]

  // Ringkasan 4 angka: peserta terverifikasi, foto dinilai, pilihan belum terbit, pemenang ditetapkan.
  const judgedPhotoIds = useMemo(() => {
    const ids = new Set<string>()
    for (const r of approved) for (const p of r.photos) if (p.isShortlisted) ids.add(p.id)
    for (const s of Object.values(selections)) ids.add(s.photoId)
    for (const w of existingWinners) {
      const resolved = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId)
      if (resolved) ids.add(resolved)
    }
    return ids
  }, [approved, selections, existingWinners, state.registrations])
  const summary = [
    { label: 'Peserta terverifikasi', value: approved.length },
    { label: 'Foto dinilai', value: judgedPhotoIds.size },
    { label: 'Pilihan belum terbit', value: Object.keys(selections).length },
    { label: 'Pemenang ditetapkan', value: existingWinners.length },
  ]
  const filledSlots = slots.filter((s) => selections[s.id]).length
  const tabCash = slots.reduce((s, slot) => s + (selections[slot.id] ? slot.cash : 0), 0)
  const pickedPhotoLabel = useMemo(() => {
    const map = new Map<string, string>()
    for (const [slotId, picked] of Object.entries(selections)) {
      const slot = [...mainSlots, ...luckySlots, ...gtSlots, ...voSlots].find((x) => x.id === slotId)
      if (slot) map.set(picked.photoId, slot.label)
    }
    for (const w of existingWinners) {
      const resolved = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId)
      if (resolved && !map.has(resolved)) map.set(resolved, w.awardTitle)
    }
    return map
  }, [selections, existingWinners, state.registrations, mainSlots, luckySlots, gtSlots, voSlots])

  const pick = (regId: string, photoId: string, photoUrl: string, name: string) => {
    if (!activeSlot) { toast('Pilih slot penghargaan terlebih dahulu.', 'info'); return }
    setSelections((prev) => ({ ...prev, [activeSlot]: { registrationId: regId, photoId, photoUrl, name } }))
    toast(`${name} ditetapkan untuk ${slots.find((s) => s.id === activeSlot)?.label ?? 'slot'}!`)
  }
  const cancelPick = (slotId: string) => {
    setSelections((prev) => {
      const next = { ...prev }
      delete next[slotId]
      return next
    })
    if (activeSlot === slotId) setActiveSlot(null)
  }

  const buildPublishSelections = (): WinnerSelection[] => {
    const all: Slot[] = [...mainSlots, ...luckySlots, ...gtSlots, ...voSlots]
    const chosen: WinnerSelection[] = all.flatMap((slot) => {
      const picked = selections[slot.id]
      if (!picked) return []
      return [{
        registrationId: picked.registrationId, photoId: picked.photoId,
        awardGroup: slot.group, awardTitle: slot.label, categoryScope: slot.scope,
        cashPrize: slot.cash, trophyType: slot.trophy,
      }]
    })
    // Sertakan pemenang yang sudah ditetapkan di luar slot aktif agar tidak terhapus.
    for (const w of existingWinners) {
      const covered = chosen.some((c) => c.registrationId === w.registrationId && c.awardTitle === w.awardTitle)
      if (covered) continue
      chosen.push({
        registrationId: w.registrationId,
        photoId: resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId),
        awardGroup: w.awardGroup, awardTitle: w.awardTitle, categoryScope: w.categoryScope,
        cashPrize: w.cashPrize, trophyType: w.trophyType,
      })
    }
    return chosen
  }

  const doPublish = () => {
    const chosen = buildPublishSelections()
    if (!chosen.length) { toast('Belum ada pemenang yang ditetapkan.', 'error'); return }
    snapshotWinners()
    publishWinners(eventId, chosen)
    setSelections({}); setActiveSlot(null)
    toast(`${chosen.length} pemenang diterbitkan. Kupon retensi otomatis dibuat.`)
  }

  // --- Pemenang predikat baru (custom) ---
  const customReg = approved.find((r) => r.id === customRegId)
  const customPrize = eventPrizes.find((p) => p.id === customPrizeId)
  const submitCustom = () => {
    if (!customReg) { toast('Pilih peserta terverifikasi terlebih dahulu.', 'error'); return }
    if (!customPredicate.trim()) { toast('Predikat pemenang wajib diisi.', 'error'); return }
    if (customPredicate.toLowerCase().includes('best of the best')) {
      const cd = checkCooldown(customReg.childFullName, customReg.instagramHandle, currentEvent?.eventNumber ?? 0, state.winners, state.events, state.registrations)
      if (cd.blocked) { toast(cd.message ?? 'Pemenang Best of the Best masih dalam masa jeda 3 event.', 'error'); return }
    }
    setCustomConfirmOpen(true)
  }
  const doAddCustom = () => {
    if (!customReg) return
    const photoId = customPhotoId || resolveWinnerPhoto(state.registrations, customReg.id, null)
    const selection: WinnerSelection = {
      registrationId: customReg.id, photoId,
      awardGroup: 'MAIN_CATEGORY', awardTitle: customPredicate.trim(),
      categoryScope: customReg.category,
      cashPrize: customPrize?.cash ?? 0, trophyType: trophyTypeOf(customPrize?.trophyText ?? undefined),
    }
    snapshotWinners({
      key: `${customReg.id}|${customPredicate.trim()}`,
      winner: { registrationId: customReg.id, awardTitle: customPredicate.trim(), prizeId: customPrize?.id ?? null, cashPrize: selection.cashPrize, trophyType: selection.trophyType, selectedPhotoId: photoId } as Winner,
    })
    publishWinners(eventId, [...buildPublishSelections(), selection])
    setCustomOpen(false); setCustomConfirmOpen(false)
    setCustomRegId(''); setCustomPredicate(''); setCustomPrizeId(''); setCustomPhotoId('')
    toast(`Pemenang "${customPredicate.trim()}" ditambahkan untuk ${customReg.childFullName}.`)
  }

  const openEditWinner = (w: Winner) => {
    setEditWinner(w)
    setEditTitle(w.awardTitle)
    setEditPrizeId(w.prizeId ?? '')
    setEditPhotoId(resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId))
    setEditCash(w.cashPrize)
    setEditTrophy(w.trophyType ?? '')
    setEditFulfillment(w.fulfillmentStatus)
    setEditTracking(w.trackingNumber)
  }
  const saveEditWinner = () => {
    if (!editWinner) return
    if (!editTitle.trim()) { toast('Predikat wajib diisi.', 'error'); return }
    updateWinner(editWinner.id, {
      awardTitle: editTitle.trim(), prizeId: editPrizeId || null,
      selectedPhotoId: editPhotoId || undefined, cashPrize: Math.max(0, editCash || 0),
      trophyType: (editTrophy || undefined) as TrophyType | undefined,
      fulfillmentStatus: editFulfillment, trackingNumber: editTracking,
    })
    setEditWinner(null)
    toast('Pemenang diperbarui.')
  }

  const winnerPhotoUrl = (w: Winner) => {
    const reg = state.registrations.find((r) => r.id === w.registrationId)
    const photoId = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId)
    return reg?.photos.find((p) => p.id === photoId)?.rawPhotoUrl ?? reg?.photos[0]?.rawPhotoUrl ?? ''
  }
  const winnerReg = (w: Winner) => state.registrations.find((r) => r.id === w.registrationId)
  const winnerPrize = (w: Winner) => eventPrizes.find((p) => p.id === w.prizeId)

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Panel Penjurian" subtitle="Tandai favorit, tetapkan pemenang, lalu terbitkan hasil" action={
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setSelections({}); setActiveSlot(null) }} className="w-44">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={() => setPublishOpen(true)}><Gavel size={16} /> Publish Winners ({Object.keys(selections).length + existingWinners.filter((w) => !Object.values(selections).some((s) => s.registrationId === w.registrationId)).length})</Button>
          </div>
        } />
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {summary.map((s) => (
            <div key={s.label} className="rounded-xl border border-slate-200 p-3">
              <p className="text-[11px] font-semibold text-slate-500">{s.label}</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900">{s.value}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-4">
            <Tabs tabs={groupTabs} active={tab} onChange={(id) => { setTab(id as GroupTab); setActiveSlot(null) }} />
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Progres tab {groupTabs.find((t) => t.id === tab)?.label}: {filledSlots}/{slots.length} slot terisi</span>
                <span className="text-slate-500">Tunai {tabCash > 0 ? `Rp ${tabCash.toLocaleString('id-ID')}` : 'Rp 0'}</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-500 transition-all duration-300" style={{ width: `${slots.length ? (filledSlots / slots.length) * 100 : 0}%` }} />
              </div>
            </div>
            {tab === 'lucky' && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <p className="label">Label Giveaway</p>
                {luckyLabels.map((label, i) => <Input key={i} value={label} onChange={(e) => setLuckyLabels((prev) => prev.map((x, idx) => idx === i ? e.target.value : x))} />)}
              </div>
            )}
            <div className={`max-h-[560px] space-y-2 overflow-y-auto rounded-xl border p-2 ${activeSlot ? 'border-brand-300' : 'border-slate-200'}`}>
              {slots.map((slot) => {
                const picked = selections[slot.id]
                const isActive = activeSlot === slot.id
                return (
                  <div key={slot.id} className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition ${isActive ? 'bg-brand-100 ring-1 ring-brand-300' : picked ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}>
                    <button onClick={() => setActiveSlot(isActive ? null : slot.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      {picked ? <img src={picked.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">{slot.group === 'MAIN_CATEGORY' ? <Trophy size={16} /> : slot.group === 'GIVEAWAY_LUCKY' ? <Award size={16} /> : <span className="text-xs">#</span>}</div>}
                      <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700">{slot.label}</p><p className="truncate text-[11px] text-slate-400">{picked ? picked.name : 'Klik lalu pilih foto'}</p></div>
                      {picked && <Check size={14} className="shrink-0 text-emerald-600" />}
                    </button>
                    {picked && <button aria-label={`Batalkan pilihan ${slot.label}`} onClick={() => cancelPick(slot.id)} className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={14} /></button>}
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-slate-400">
              Slot terpilih: <strong className="text-brand-600">{slots.find((s) => s.id === activeSlot)?.label ?? '-'}</strong>
              {activeSlot && <> — klik foto peserta di galeri untuk menetapkan pemenang slot ini{slots.find((s) => s.id === activeSlot)?.scope !== 'ALL' ? ` (kategori ${slots.find((s) => s.id === activeSlot)?.scope})` : ''}.</>}
              {!activeSlot && ' — pilih slot di atas, lalu klik foto peserta.'}
            </p>
            <Button variant="ghost" className="w-full" onClick={() => { setCustomOpen(true); setCustomRegId(''); setCustomPredicate(''); setCustomPrizeId(''); setCustomPhotoId('') }}><Plus size={15} /> Tambah Pemenang Predikat Baru</Button>
          </div>

          <div>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Tabs tabs={[{ id: 'ALL', label: 'Semua' }, { id: 'BABY', label: 'Baby' }, { id: 'KIDS', label: 'Kids' }]} active={category} onChange={setCategory} />
              <Select className="w-40" value={sort} onChange={(e) => setSort(e.target.value as 'popular' | 'number' | 'name')}>
                <option value="popular">Terpopuler</option>
                <option value="number">Nomor Peserta</option>
                <option value="name">Nama A–Z</option>
              </Select>
              <Select className="w-40" value={packageFilter} onChange={(e) => setPackageFilter(Number(e.target.value))}>
                <option value={0}>Semua paket</option>
                {currentEvent?.packages.map((p) => <option key={p.id} value={p.id}>{p.packageName}</option>)}
              </Select>
              <Input className="max-w-[220px] flex-1" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama / IG / no." />
              <Toggle checked={shortlistOnly} onChange={setShortlistOnly} label="Favorit saja" />
            </div>
            <div className="mb-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
              <p className="text-xs font-semibold text-amber-900">Peringkat Best Popular — akumulasi like &amp; komentar terbanyak</p>
              {popularRanking.length === 0 ? (
                <p className="mt-1 text-xs text-amber-700">Belum ada interaksi tercatat. Admin mencatat like &amp; komentar di halaman Verifikasi / Aset Peserta.</p>
              ) : (
                <ol className="mt-2 space-y-1 text-xs text-amber-900">
                  {popularRanking.slice(0, 3).map((r, i) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">#{i + 1}</span>
                      <span className="font-semibold">{r.childFullName} (#{padNumber(r.participantNumber ?? 0)})</span>
                      <span className="flex items-center gap-1"><Heart size={12} className="text-rose-500" /> {r.likes ?? 0}</span>
                      <span className="flex items-center gap-1"><MessageCircle size={12} /> {r.comments ?? 0}</span>
                      <span>· total {totalEngagement(r)}</span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-2 text-[11px] text-amber-700">Best Popular ditentukan dari data ini; penetapan pemenang utama tetap manual oleh Owner.</p>
            </div>
            {items.length === 0 ? (
              <EmptyState title="Tidak ada foto" description="Pastikan peserta sudah disetujui di halaman Verifikasi." />
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {items.map(({ reg, photo }) => {
                  const pickedLabel = pickedPhotoLabel.get(photo.id)
                  return (
                    <div key={photo.id} className={`group relative aspect-[4/5] overflow-hidden rounded-xl border-2 ${pickedLabel ? 'border-[#BD8A24] ring-2 ring-[#EAD9A8]' : 'border-slate-200'}`}>
                      <button className="h-full w-full" onClick={() => pick(reg.id, photo.id, photo.rawPhotoUrl, reg.childFullName)}>
                        <img src={photo.rawPhotoUrl} alt={reg.childFullName} className="h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/85 to-transparent px-1.5 pb-1 pt-5 text-left text-[10px] text-white">
                          <span className="block truncate font-semibold">{reg.childFullName}</span>
                          <span className="flex items-center gap-1.5">
                            <span>#{padNumber(reg.participantNumber ?? 0)}</span>
                            <span className="flex items-center gap-0.5"><Heart size={10} className="text-rose-400" /> {reg.likes ?? 0}</span>
                            <span className="flex items-center gap-0.5"><MessageCircle size={10} /> {reg.comments ?? 0}</span>
                          </span>
                        </span>
                      </button>
                      <span className="absolute left-1 top-1 rounded-md bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-bold text-white">#{padNumber(reg.participantNumber ?? 0)}</span>
                      {pickedLabel && <span className="absolute inset-x-1 top-7 rounded-md bg-[#7C1D3E] px-1.5 py-0.5 text-center text-[9px] font-bold text-white">{pickedLabel}</span>}
                      <button title="Favorit" onClick={() => toggleShortlist(photo.id)} className={`absolute right-1 top-1 rounded-md p-1 ${photo.isShortlisted ? 'bg-amber-400 text-white' : 'bg-slate-900/50 text-slate-200'}`}><Star size={12} fill={photo.isShortlisted ? 'currentColor' : 'none'} /></button>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2"><Search size={14} className="text-slate-400" /><span className="text-xs text-slate-500">{items.length} foto ditampilkan · {Object.keys(selections).length} pemenang dipilih · bingkai emas = foto sudah ditetapkan sebagai pemenang</span></div>
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Pemenang yang Sudah Ditetapkan" subtitle="Foto pemenang dalam bingkai resmi Laksha (rim marun + pita emas). Pemenang tanpa pilihan foto memakai foto pertama peserta." />
        {existingWinners.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada pemenang untuk event ini.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {existingWinners.map((w) => {
              const reg = winnerReg(w)
              const prize = winnerPrize(w)
              const photoUrl = winnerPhotoUrl(w)
              return (
                <div key={w.id} className="rounded-2xl border border-slate-200 p-3">
                  <div className="overflow-hidden rounded-xl border-2 border-[#7C1D3E] ring-2 ring-[#BD8A24]">
                    {photoUrl ? <img src={photoUrl} alt={reg?.childFullName ?? w.awardTitle} className="aspect-[4/5] w-full object-cover" /> : <div className="flex aspect-[4/5] items-center justify-center bg-slate-100 text-xs text-slate-400">Tanpa foto</div>}
                    <div className="bg-[#7C1D3E] px-3 py-1.5 text-center text-[11px] font-bold tracking-wide text-white">{w.awardTitle}</div>
                  </div>
                  <div className="mt-3 space-y-1 px-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{reg?.childFullName ?? '-'} · #{padNumber(reg?.participantNumber ?? 0)} · {w.categoryScope}</p>
                    <p className="text-xs text-slate-500">
                      {prize ? prize.name : 'Tanpa hadiah'} · {w.cashPrize > 0 ? `Rp ${w.cashPrize.toLocaleString('id-ID')}` : 'tanpa tunai'}
                      {w.trophyType ? ` · ${w.trophyType === '4_LEGS' ? 'Piala 4 Kaki' : w.trophyType === '2_LEGS' ? 'Piala 2 Kaki' : 'Piala 1 Kaki'}` : ''}
                      {' · '}{w.fulfillmentStatus}
                    </p>
                  </div>
                  <div className="mt-2 flex justify-end gap-2 border-t border-slate-100 px-1 pt-2">
                    <Button size="sm" variant="ghost" onClick={() => openEditWinner(w)}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setPendingDeleteWinner(w)}><X size={13} /> Hapus</Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title="Terbitkan pemenang?"
        message="Hasil penjurian akan dikunci, status event berubah menjadi ANNOUNCED, dan kupon retensi akan dibuat ulang untuk pemenang yang dipilih. Pemenang predikat baru yang sudah ditetapkan ikut diterbitkan dan tidak dihapus."
        confirmLabel="Ya, terbitkan"
        onConfirm={doPublish}
      />

      <Modal open={customOpen} onClose={() => setCustomOpen(false)} title="Tambah Pemenang Predikat Baru" width="max-w-lg">
        <div className="space-y-4">
          <Select label="Peserta terverifikasi" value={customRegId} onChange={(e) => { setCustomRegId(e.target.value); setCustomPhotoId('') }}>
            <option value="">Pilih peserta…</option>
            {approved.map((r) => <option key={r.id} value={r.id}>{r.childFullName} · #{padNumber(r.participantNumber ?? 0)} · {r.category}</option>)}
          </Select>
          <Input label="Predikat (teks bebas)" value={customPredicate} onChange={(e) => setCustomPredicate(e.target.value)} placeholder="Contoh: Juara Kostum Terbaik" />
          <Select label="Tautkan hadiah (opsional)" value={customPrizeId} onChange={(e) => setCustomPrizeId(e.target.value)}>
            <option value="">Tanpa hadiah</option>
            {eventPrizes.map((p) => <option key={p.id} value={p.id}>{p.name}{p.cash > 0 ? ` — Rp ${p.cash.toLocaleString('id-ID')}` : ''}</option>)}
          </Select>
          {customReg && (
            <Select label="Foto pemenang" value={customPhotoId} onChange={(e) => setCustomPhotoId(e.target.value)}>
              <option value="">Foto pertama peserta (default)</option>
              {customReg.photos.map((p, i) => <option key={p.id} value={p.id}>Foto {i + 1}</option>)}
            </Select>
          )}
          <p className="text-xs text-slate-400">Pemenang baru diterbitkan bersama pemenang lain; peserta berpindah ke tahap Dinilai (JUDGED). Bila predikat "Best of the Best", masa jeda 3 event diperiksa. Menerbitkan mengubah status event menjadi ANNOUNCED.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCustomOpen(false)}>Batal</Button>
            <Button onClick={submitCustom}>Tambah Pemenang</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={customConfirmOpen}
        onClose={() => setCustomConfirmOpen(false)}
        title="Tambah pemenang predikat baru?"
        message={customReg ? `Pemenang "${customPredicate.trim()}" untuk ${customReg.childFullName}${customPrize ? ` dengan hadiah ${customPrize.name}` : ' tanpa hadiah'} akan diterbitkan bersama pemenang lain dan status event menjadi ANNOUNCED.` : ''}
        confirmLabel="Ya, tambahkan"
        onConfirm={doAddCustom}
      />

      <Modal open={!!editWinner} onClose={() => setEditWinner(null)} title={editWinner ? `Edit Pemenang — ${editWinner.awardTitle}` : 'Edit Pemenang'} width="max-w-lg">
        {editWinner && (
          <div className="space-y-4">
            <Input label="Predikat" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            <Select label="Hadiah terkait" value={editPrizeId} onChange={(e) => setEditPrizeId(e.target.value)}>
              <option value="">Tanpa hadiah</option>
              {eventPrizes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <Select label="Foto pemenang" value={editPhotoId} onChange={(e) => setEditPhotoId(e.target.value)}>
              {(winnerReg(editWinner)?.photos ?? []).map((p, i) => <option key={p.id} value={p.id}>Foto {i + 1}</option>)}
            </Select>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Hadiah tunai (Rp)" type="number" min={0} value={editCash} onChange={(e) => setEditCash(Number(e.target.value))} />
              <Select label="Piala" value={editTrophy} onChange={(e) => setEditTrophy(e.target.value)}>
                <option value="">Tanpa piala</option>
                <option value="1_LEG">Piala 1 Kaki</option>
                <option value="2_LEGS">Piala 2 Kaki</option>
                <option value="4_LEGS">Piala 4 Kaki</option>
              </Select>
              <Select label="Status pengiriman" value={editFulfillment} onChange={(e) => setEditFulfillment(e.target.value as Winner['fulfillmentStatus'])}>
                <option value="PENDING">PENDING</option>
                <option value="TRANSFERRED">TRANSFERRED</option>
                <option value="SHIPPED">SHIPPED</option>
                <option value="COMPLETED">COMPLETED</option>
              </Select>
              <Input label="No. resi" value={editTracking} onChange={(e) => setEditTracking(e.target.value)} />
            </div>
            <p className="text-xs text-slate-400">Tunai dan piala disalin (snapshot) saat pemenang ditetapkan; mengubahnya di sini tidak mengubah daftar hadiah.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditWinner(null)}>Batal</Button>
              <Button onClick={saveEditWinner}>Simpan Perubahan</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDeleteWinner}
        onClose={() => setPendingDeleteWinner(null)}
        title="Cabut pemenang?"
        message={pendingDeleteWinner ? `Pemenang "${pendingDeleteWinner.awardTitle}" (${winnerReg(pendingDeleteWinner)?.childFullName ?? ''}) akan dicabut. Setelah tidak ada pemenang lagi, event bisa dibuka kembali (OPEN).` : ''}
        confirmLabel="Ya, cabut"
        danger
        onConfirm={() => { if (pendingDeleteWinner) { deleteWinner(pendingDeleteWinner.id); toast('Pemenang dicabut.'); setPendingDeleteWinner(null) } }}
      />
    </div>
  )
}
