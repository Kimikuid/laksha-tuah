import { useEffect, useMemo, useState } from 'react'
import { Award, Camera, Check, Gavel, Heart, Images, ListChecks, MessageCircle, Pencil, Plus, Search, Star, Trash2, Trophy, Users, X } from 'lucide-react'
import { useStore, type WinnerSelection } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PanelTabs, SectionTitle, Select, Tabs, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { autoGenerateJobBadge, posterJobKey } from '../../lib/autoGenerate'
import { categoryLabel, certificateLabel, enabledCategoriesOf, eventPrizes, getEvent, isApprovedStatus, mainPrizes, padNumber, prizeCategories, prizeDisplayTitle, prizeGiftLabel, prizeSlotCount, rupiah, sortByPopularity, totalEngagement, trophyTextToCode, winnerTrophyLabel } from '../../lib/utils'
import { eventApprovedCount } from './Dashboard'
import { PenjurianFunnel } from './PenjurianFunnel'
import { judgingCategories, judgingCurrentRound, judgingIsEliminated, judgingRoundProgress } from '../../lib/judging'
import type { Category, Prize, Registration, TrophyType, Winner } from '../../types'

interface Slot {
  id: string
  label: string
  /** Judul hadiah polos untuk awardTitle (tanpa " · BABY/KIDS"). BUG-7
   *  (uji live 2026-12-05): publish mengirim slot.label ("Best of the
   *  Best · KIDS") sebagai awardTitle, sementara baris Winner dari
   *  "Tambah Pemenang" menyimpan "Best of the Best" — server lalu tidak
   *  mengenali penetapan ulang (CA-4) dan menolak karena status JUDGED. */
  title: string
  group: WinnerSelection['awardGroup']
  scope: Category | 'ALL'
  cash: number
  trophy?: TrophyType
  prizeId?: number
}
interface Picked { registrationId: string; photoId: string; name: string; photoUrl: string }
type GroupTab = 'main' | 'lucky' | 'gt' | 'vo'
type PanelTab = 'seleksi' | 'kandidat' | 'pemenang' | 'galeri'

/** Bentuk seleksi publish dari slot + pilihan (murni, untuk test). BUG-7:
 *  awardTitle memakai slot.title (judul hadiah polos), BUKAN slot.label
 *  ("Best of the Best · KIDS") — label hanya untuk tampilan. */
export const buildPublishSelections = (
  allSlots: Slot[],
  selections: Record<string, Picked>,
): WinnerSelection[] => allSlots.flatMap((slot) => {
  const picked = selections[slot.id]
  if (!picked) return []
  return [{
    registrationId: picked.registrationId, photoId: picked.photoId,
    awardGroup: slot.group, awardTitle: slot.title, categoryScope: slot.scope,
    cashPrize: slot.cash, trophyType: slot.trophy, prizeId: slot.prizeId,
  }]
})

/** Pilihan slot yang belum diterbitkan (BUG-5, uji live 2026-12-05):
 *  sebelumnya hanya state komponen — hilang saat pindah halaman.
 *  Disimpan ke localStorage per event (hanya id peserta + id foto + nama;
 *  URL foto di-resolve ulang dari state agar tidak menyimpan data URL). */
const SELECTIONS_KEY = 'laksha-penjurian-selections-v1'
export interface SavedPick { registrationId: string; photoId: string; name: string }
export type SavedSelections = Record<string, Record<string, SavedPick>>
export const readSavedSelections = (): SavedSelections => {
  try {
    const raw = localStorage.getItem(SELECTIONS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as SavedSelections
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}
export const writeSavedSelections = (all: SavedSelections): void => {
  try {
    // Bila tidak ada pilihan tersisa di event mana pun, hapus kuncinya
    // sekalian — jangan simpan objek kosong.
    if (Object.keys(all).length === 0) localStorage.removeItem(SELECTIONS_KEY)
    else localStorage.setItem(SELECTIONS_KEY, JSON.stringify(all))
  } catch { /* kuota penuh — pilihan tetap di memori sesi ini */ }
}
export const slimSelections = (sels: Record<string, Picked>): Record<string, SavedPick> => {
  const slim: Record<string, SavedPick> = {}
  for (const [slotId, p] of Object.entries(sels)) slim[slotId] = { registrationId: p.registrationId, photoId: p.photoId, name: p.name }
  return slim
}
/** Pulihkan pilihan tersimpan satu event (foto yang sudah tidak ada dilewati). */
export const restoreSelections = (forEventId: number, registrations: Registration[]): Record<string, Picked> => {
  const saved = readSavedSelections()[String(forEventId)] ?? {}
  const out: Record<string, Picked> = {}
  for (const [slotId, p] of Object.entries(saved)) {
    const reg = registrations.find((r) => r.id === p.registrationId)
    if (!reg) continue
    // Foto yang sudah tidak ada dilewati — jangan diam-diam menggantinya
    // dengan foto pertama peserta (slot akan terisi foto yang salah).
    const photo = reg.photos.find((ph) => ph.id === p.photoId)
    if (!photo) continue
    out[slotId] = { registrationId: p.registrationId, photoId: photo.id, name: p.name, photoUrl: photo.rawPhotoUrl ?? '' }
  }
  return out
}

export function Penjurian() {
  const { state, setActiveEvent, toggleShortlist, publishWinners, addCustomWinner, updateWinnerAward, deleteWinner } = useStore()
  const toast = useToast()
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN' || e.status === 'CLOSED_JUDGING')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [panelTab, setPanelTab] = useState<PanelTab>('seleksi')
  const [tab, setTab] = useState<GroupTab>('main')
  const [category, setCategory] = useState('ALL')
  const [packageFilter, setPackageFilter] = useState(0)
  const [query, setQuery] = useState('')
  const [shortlistOnly, setShortlistOnly] = useState(false)
  const [sort, setSort] = useState<'popular' | 'number' | 'name'>('popular')
  const [activeSlot, setActiveSlot] = useState<string | null>(null)
  const [selections, setSelections] = useState<Record<string, Picked>>(() => restoreSelections(eventId, state.registrations))
  // BUG-5: kegagalan publish / tambah pemenang juga ditampilkan menetap di
  // halaman (bukan hanya toast sesaat) supaya tidak terlewat diam-diam.
  const [actionError, setActionError] = useState('')
  const [luckyLabels, setLuckyLabels] = useState(['Giveaway Baby', 'Giveaway Kids', 'Giveaway Open'])
  const [publishOpen, setPublishOpen] = useState(false)
  // Tambah pemenang predikat baru (bebas).
  const [customRegId, setCustomRegId] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [customPrizeId, setCustomPrizeId] = useState<number | ''>('')
  const [customNotes, setCustomNotes] = useState('')
  const [customPhotoId, setCustomPhotoId] = useState('')
  const [customSaving, setCustomSaving] = useState(false)
  // Edit / hapus pemenang yang sudah ditetapkan.
  const [editWinner, setEditWinner] = useState<Winner | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPrizeId, setEditPrizeId] = useState<number | ''>('')
  const [editNotes, setEditNotes] = useState('')
  const [editPhotoId, setEditPhotoId] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [deleteWinnerTarget, setDeleteWinnerTarget] = useState<Winner | null>(null)

  const currentEvent = getEvent(state.events, eventId)
  const approved = state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status))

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

  /** Slot juara utama dibaca dari daftar hadiah event (bukan daftar tetap):
      satu slot per kategori AKTIF (Open aktif = slot ketiga), ditambah
      kategori berpeserta/berpemenang yang kemudian dimatikan supaya
      tetap bisa diumumkan. Hadiah scope kategori tertentu hanya membuka
      slot kategori itu. */
  const judgeCats = judgingCategories(
    enabledCategoriesOf(currentEvent), approved,
    state.winners.filter((w) => w.eventId === eventId),
  )
  const mainSlots: Slot[] = mainPrizes(eventId, state.prizes)
    .filter((p) => p.prizeType !== 'GOLDEN_TICKET' && p.prizeType !== 'VOUCHER')
    .flatMap((p) => {
      const cats = prizeCategories(p, judgeCats)
      const slots = prizeSlotCount(p, judgeCats)
      return Array.from({ length: slots }, (_, i) => {
        const c = cats.length ? cats[i % cats.length] : 'ALL' as const
        const suffix = slots > cats.length || p.slotCount ? ` #${i + 1}` : ''
        return {
          id: `main-${p.id > 0 ? p.id : p.title}-${c}${suffix}`, label: `${prizeDisplayTitle(p, state.prizes, judgeCats)} · ${c === 'ALL' ? 'Semua kategori' : categoryLabel(c)}${suffix}`, title: p.title, group: 'MAIN_CATEGORY' as const, scope: c, cash: p.cashAmount, trophy: p.prizeType === 'PIALA' ? trophyTextToCode(p.trophyText) : undefined, prizeId: p.id > 0 ? p.id : undefined,
        }
      })
    })
  const giveawayPrizes = eventPrizes(eventId, state.prizes).filter((p) => p.awardGroup === 'GIVEAWAY_LUCKY' && p.prizeType !== 'GOLDEN_TICKET' && p.prizeType !== 'VOUCHER')
  const luckySlots: Slot[] = currentEvent?.isGiveawayActive === false ? [] : giveawayPrizes.length
    ? giveawayPrizes.flatMap((p) => Array.from({ length: prizeSlotCount(p, judgeCats) }, (_, i) => ({
        id: `lucky-${p.id}-${i}`, label: `${prizeDisplayTitle(p, state.prizes, judgeCats)}${prizeSlotCount(p, judgeCats) > 1 ? ` #${i + 1}` : ''} · ${prizeCategories(p, judgeCats).map(categoryLabel).join(' + ') || 'Semua kategori'}`,
        title: p.title, group: 'GIVEAWAY_LUCKY' as const, scope: 'ALL' as const, cash: p.cashAmount, prizeId: p.id > 0 ? p.id : undefined,
      })))
    : luckyLabels.map((label, i) => ({
        id: `lucky-${i}`, label, title: label, group: 'GIVEAWAY_LUCKY' as const, scope: 'ALL' as const, cash: 0, trophy: '1_LEG' as const,
      }))
  const gtPrize = mainPrizes(eventId, state.prizes).find((p) => p.prizeType === 'GOLDEN_TICKET')
  const voPrize = mainPrizes(eventId, state.prizes).find((p) => p.prizeType === 'VOUCHER')
  const gtCount = gtPrize ? prizeSlotCount(gtPrize, judgeCats) : 0
  const voCount = voPrize ? prizeSlotCount(voPrize, judgeCats) : 0
  const gtSlots: Slot[] = Array.from({ length: gtCount }, (_, i) => ({ id: `gt-${i}`, label: `${gtPrize ? prizeDisplayTitle(gtPrize, state.prizes, judgeCats) : 'Golden Ticket'} #${i + 1}`, title: `Golden Ticket #${i + 1}`, group: 'GOLDEN_TICKET' as const, scope: 'ALL' as const, cash: 0 }))
  const voSlots: Slot[] = Array.from({ length: voCount }, (_, i) => ({ id: `vo-${i}`, label: `${voPrize ? prizeDisplayTitle(voPrize, state.prizes, judgeCats) : 'Voucher 10rb'} #${i + 1}`, title: `Voucher 10rb #${i + 1}`, group: 'VOUCHER_EXTRA' as const, scope: 'ALL' as const, cash: 0 }))
  const slots = tab === 'main' ? mainSlots : tab === 'lucky' ? luckySlots : tab === 'gt' ? gtSlots : voSlots
  const groupTabs = [
    { id: 'main', label: 'Utama' },
    ...(currentEvent?.isGiveawayActive === false ? [] : [{ id: 'lucky', label: 'Lucky' }]),
    ...(gtCount > 0 ? [{ id: 'gt', label: `GT ${gtCount}` }] : []),
    ...(voCount > 0 ? [{ id: 'vo', label: `Voucher ${voCount}` }] : []),
  ]

  const pick = (regId: string, photoId: string, photoUrl: string, name: string) => {
    if (!activeSlot) { toast('Pilih slot penghargaan dulu di tab Pemenang.', 'info'); setPanelTab('pemenang'); return }
    setSelections((prev) => ({ ...prev, [activeSlot]: { registrationId: regId, photoId, photoUrl, name } }))
    toast(`${name} ditetapkan untuk ${slots.find((s) => s.id === activeSlot)?.label ?? 'slot'}!`)
    setPanelTab('pemenang')
  }

  const clearPick = (slotId: string) => {
    setSelections((prev) => {
      const next = { ...prev }
      delete next[slotId]
      return next
    })
  }

  // BUG-5: simpan pilihan slot per event setiap kali berubah — pindah
  // halaman / ganti tab tidak lagi menghapus pilihan yang belum diterbitkan.
  useEffect(() => {
    const all = readSavedSelections()
    const slim = slimSelections(selections)
    if (Object.keys(slim).length) all[String(eventId)] = slim
    else delete all[String(eventId)]
    writeSavedSelections(all)
  }, [selections, eventId])

  /** Foto yang sudah dipilih untuk slot mana pun (photoId → label slot):
      galeri menandainya dengan bingkai emas agar juri tidak memilih foto
      yang sama dua kali tanpa sadar. */
  const pickedByPhoto = useMemo(() => {
    const all: Slot[] = [...mainSlots, ...luckySlots, ...gtSlots, ...voSlots]
    const map = new Map<string, string>()
    for (const slot of all) {
      const picked = selections[slot.id]
      if (picked) map.set(picked.photoId, slot.label)
    }
    return map
  }, [selections, state.prizes, eventId, luckyLabels])

  const totalPhotos = useMemo(() => approved.reduce((n, r) => n + r.photos.length, 0), [approved])
  const pickedCount = Object.keys(selections).length
  const tabFilled = slots.filter((s) => selections[s.id]).length

  const doPublish = async () => {
    const all: Slot[] = [...mainSlots, ...luckySlots, ...gtSlots, ...voSlots]
    const chosen: WinnerSelection[] = buildPublishSelections(all, selections)
    if (!chosen.length) { toast('Belum ada pemenang yang ditetapkan.', 'error'); return }
    // OM-22: publish async + gate CLOSED_JUDGING (dijaga store); sukses
    // hanya bila server menjawab ok. TIDAK ada kupon retensi yang dibuat
    // — server tidak punya aksi itu, jadi klaimnya dihapus dari UI.
    const res = await publishWinners(eventId, chosen)
    if (!res.ok) { setActionError(res.message); toast(res.message, 'error'); return }
    setActionError('')
    setSelections({}); setActiveSlot(null)
    toast(`${chosen.length} pemenang diterbitkan.`)
  }

  const eventWinners = state.winners.filter((w) => w.eventId === eventId)
  const eventPrizeList: Prize[] = currentEvent ? eventPrizes(currentEvent.id, state.prizes) : []
  const titleSuggestions = [...new Set([...eventPrizeList.map((p) => p.title), ...eventWinners.map((w) => w.awardTitle)])]

  const saveCustomWinner = async () => {
    if (!customRegId) { toast('Pilih dulu peserta yang menjadi pemenang.', 'error'); return }
    if (!customTitle.trim()) { toast('Predikat / gelar pemenang wajib diisi.', 'error'); return }
    setCustomSaving(true)
    const res = await addCustomWinner({
      eventId,
      registrationId: customRegId,
      awardTitle: customTitle.trim(),
      prizeId: customPrizeId === '' ? null : customPrizeId,
      notes: customNotes,
      selectedPhotoId: customPhotoId || undefined,
    })
    setCustomSaving(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (!res.ok) { setActionError(res.message); return }
    setActionError('')
    setCustomRegId(''); setCustomTitle(''); setCustomPrizeId(''); setCustomNotes(''); setCustomPhotoId('')
  }

  const openEditWinner = (w: Winner) => {
    const reg = state.registrations.find((r) => r.id === w.registrationId)
    setEditWinner(w)
    setEditTitle(w.awardTitle)
    // ADAPTASI: Winner.prizeId lt2 number | string | null — slot edit
    // memakai id numerik legacy; id katalog (string) tidak muat di sini.
    setEditPrizeId(typeof w.prizeId === 'number' ? w.prizeId : '')
    setEditNotes(w.notes ?? '')
    // Foto kemenangan saat ini: foto terpilih tersimpan, atau foto pertama
    // peserta (tampilan server memakai cadangan yang sama).
    setEditPhotoId(w.selectedPhotoId || reg?.photos[0]?.id || '')
  }

  const saveEditWinner = async () => {
    if (!editWinner) return
    if (!editTitle.trim()) { toast('Predikat / gelar pemenang wajib diisi.', 'error'); return }
    setEditSaving(true)
    const res = await updateWinnerAward(editWinner.id, {
      awardTitle: editTitle.trim(),
      prizeId: editPrizeId === '' ? null : editPrizeId,
      notes: editNotes,
      selectedPhotoId: editPhotoId || undefined,
    })
    setEditSaving(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setEditWinner(null)
  }

  // Badge tab: sisa kerja tiap tahap sekilas.
  const pendingCount = judgeCats.reduce((n, c) => {
    const catMarks = (state.judgingMarks ?? []).filter((m) => m.eventId === eventId && m.category === c)
    const photos = approved.filter((r) => r.category === c).flatMap((r) => r.photos.map((ph) => ({ photoId: ph.id, registrationId: r.id })))
    return n + judgingRoundProgress(photos, catMarks, judgingCurrentRound(catMarks, c)).alive
  }, 0)
  // Badge tab Kandidat menghitung kandidat yang masih hidup saja —
  // kandidat yang sudah gugur tetap tampil berlabel Gugur di tab
  // Kandidat, tapi bukan lagi pekerjaan yang menunggu ditetapkan.
  const candidateCount = approved.reduce((n, r) => n + r.photos.filter((ph) => {
    const mark = (state.judgingMarks ?? []).find((m) => m.eventId === eventId && m.photoId === ph.id)
    return (ph.isShortlisted || !!mark?.isCandidate) && !judgingIsEliminated(mark)
  }).length, 0)
  const panelTabs: { id: PanelTab; label: string; icon: typeof ListChecks; badge?: string; hint: string }[] = [
    { id: 'seleksi', label: 'Seleksi', icon: ListChecks, badge: pendingCount > 0 ? String(pendingCount) : undefined, hint: 'Babak bertahap + Seleksi Fokus' },
    { id: 'kandidat', label: 'Kandidat', icon: Star, badge: candidateCount > 0 ? String(candidateCount) : undefined, hint: 'Bandingkan & tetapkan predikat' },
    { id: 'pemenang', label: 'Pemenang', icon: Trophy, badge: eventWinners.length > 0 ? String(eventWinners.length) : undefined, hint: 'Slot predikat & terbitkan' },
    { id: 'galeri', label: 'Galeri', icon: Images, badge: totalPhotos > 0 ? String(totalPhotos) : undefined, hint: 'Semua foto, favorit, Best Popular' },
  ]

  const customReg = customRegId ? state.registrations.find((r) => r.id === customRegId) : undefined
  const editReg = editWinner ? state.registrations.find((r) => r.id === editWinner.registrationId) : undefined

  return (
    <div className="space-y-3">
      <Card dense>
        <SectionTitle dense title="Panel Penjurian" subtitle="Tandai favorit, tetapkan pemenang, lalu terbitkan hasil" action={
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => { const id = Number(e.target.value); setEventId(id); setSelections(restoreSelections(id, state.registrations)); setActiveSlot(null); setActionError('') }} className="w-44">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <span className="flex flex-col items-end gap-0.5"><Button onClick={() => setPublishOpen(true)} disabled={pickedCount === 0}><Gavel size={16} /> Terbitkan Pemenang{pickedCount > 0 ? ` (${pickedCount})` : ''}</Button>{pickedCount === 0 && <span className="text-[10px] text-slate-400">Tetapkan pemenang di slot dulu</span>}</span>
          </div>
        } />
        {actionError && (
          <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium leading-relaxed text-rose-800">
            {actionError}
          </p>
        )}
        {/* Ringkasan panel: sekilas kemajuan penjurian event ini. */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 lg:grid-cols-4">
          {[
            { icon: Users, label: 'Peserta terverifikasi', value: eventApprovedCount(state, eventId) },
            { icon: Images, label: 'Foto dinilai', value: totalPhotos },
            { icon: Trophy, label: 'Pilihan belum diterbitkan', value: pickedCount },
            { icon: Award, label: 'Pemenang sudah ditetapkan', value: eventWinners.length },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-2.5 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><s.icon size={14} /></span>
              <div className="min-w-0 leading-tight">
                <p className="text-sm font-bold text-slate-900">{s.value}</p>
                <p className="truncate text-[10px] text-slate-500">{s.label}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Tab mengikuti alur kerja juri: Seleksi → Kandidat → Pemenang,
          Galeri sebagai pendukung. Semua panel tetap ter-mount (hanya
          disembunyikan) supaya babak/kategori/filter tidak reset saat
          pindah tab. Bilah tab lengket di atas saat scroll. */}
      <PanelTabs tabs={panelTabs} active={panelTab} onChange={(id) => setPanelTab(id as PanelTab)} ariaLabel="Tahap penjurian" />

      <div className={panelTab === 'seleksi' || panelTab === 'kandidat' ? '' : 'hidden'}>
        {currentEvent && <PenjurianFunnel key={eventId} event={currentEvent} approved={approved} activeSection={panelTab === 'kandidat' ? 'kandidat' : 'seleksi'} />}
      </div>

      <div className={panelTab === 'pemenang' ? 'space-y-3' : 'hidden'}>
      <Card dense>
        <SectionTitle dense title="Tetapkan Pemenang — Slot Predikat" subtitle="Pilih slot penghargaan, lalu pilih fotonya di tab Galeri — atau tetapkan dari tab Kandidat" />
        <div className="mx-auto max-w-xl space-y-3">
          <div className="space-y-3">
            <Tabs tabs={groupTabs} active={tab} onChange={(id) => { setTab(id as GroupTab); setActiveSlot(null) }} />
            {tab === 'lucky' && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <p className="label">Label Giveaway</p>
                {luckyLabels.map((label, i) => <Input key={i} value={label} onChange={(e) => setLuckyLabels((prev) => prev.map((x, idx) => idx === i ? e.target.value : x))} />)}
              </div>
            )}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-600">Slot terisi {tabFilled} dari {slots.length}</span>
                <span className="text-slate-400">{slots.length ? Math.round((tabFilled / slots.length) * 100) : 0}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={slots.length} aria-valuenow={tabFilled} aria-label="Kemajuan pengisian slot">
                <div className="h-full rounded-full bg-gold-400 transition-[width] duration-500" style={{ width: `${slots.length ? (tabFilled / slots.length) * 100 : 0}%` }} />
              </div>
            </div>
            <div key={tab} className={`max-h-[560px] space-y-2 overflow-y-auto rounded-xl border p-2 ${activeSlot ? 'border-brand-300' : 'border-slate-200'}`}>
              {slots.length === 0 && <EmptyState title="Belum ada slot di tab ini" description="Slot tab ini mengikuti hadiah yang diatur Owner untuk event ini. Tab lain tidak ditampilkan di sini." />}
              {slots.map((slot) => {
                const picked = selections[slot.id]
                const isActive = activeSlot === slot.id
                return (
                  <div key={slot.id} className={`flex w-full items-center gap-2.5 rounded-lg p-2 transition ${isActive ? 'bg-brand-100 ring-1 ring-brand-300' : picked ? 'bg-emerald-50 ring-1 ring-emerald-100' : 'hover:bg-slate-50'}`}>
                    <button onClick={() => setActiveSlot(isActive ? null : slot.id)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-pressed={isActive} aria-label={`Slot ${slot.label}${picked ? `, terisi ${picked.name}` : ''}`}>
                      {picked ? <PhotoImg photoId={picked.photoId} src={picked.photoUrl} alt={`Foto pemenang ${slot.label}`} className="photo-frame-sm h-11 w-11 shrink-0 object-cover" /> : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">{slot.group === 'MAIN_CATEGORY' ? <Trophy size={16} /> : slot.group === 'GIVEAWAY_LUCKY' ? <Award size={16} /> : <span className="text-xs">#</span>}</div>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-700">{slot.label}</p>
                        <p className="truncate text-[11px] text-slate-400">{picked ? picked.name : isActive ? 'Ketuk foto di galeri untuk mengisi' : 'Klik lalu pilih foto'}</p>
                        {slot.cash > 0 && <p className="mt-0.5 text-[10px] font-semibold text-gold-600">{rupiah(slot.cash)}</p>}
                      </div>
                    </button>
                    {picked ? (
                      <span className="flex shrink-0 items-center gap-0.5">
                        <Check size={14} className="text-emerald-600" aria-hidden="true" />
                        <button onClick={() => clearPick(slot.id)} className="app-press rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-rose-600" aria-label={`Batalkan pilihan untuk ${slot.label}`} title="Batalkan pilihan"><X size={13} /></button>
                      </span>
                    ) : isActive ? <span className="h-2 w-2 shrink-0 rounded-full bg-brand-500 ring-4 ring-brand-100" aria-hidden="true" /> : null}
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-slate-400">Slot terpilih: <strong className="text-brand-600">{slots.find((s) => s.id === activeSlot)?.label ?? '-'}</strong>{activeSlot ? ' — ketuk foto di tab Galeri untuk menetapkan pemenangnya.' : ''}</p>
            {activeSlot && (
              <Button className="w-full" onClick={() => setPanelTab('galeri')}><Images size={15} /> Pilih foto di Galeri untuk slot ini</Button>
            )}
            <Button className="w-full" variant="ghost" onClick={() => setPublishOpen(true)} disabled={pickedCount === 0}><Gavel size={15} /> Terbitkan Pemenang{pickedCount > 0 ? ` (${pickedCount} pilihan)` : ''}</Button>
            {pickedCount === 0 && eventWinners.length === 0 && (
              <p className="text-[11px] leading-relaxed text-slate-400">Belum ada pemenang. Selesaikan seleksi di tab Seleksi, tandai kandidat, lalu tetapkan predikatnya di tab Kandidat atau lewat slot di sini.</p>
            )}
          </div>
        </div>
      </Card>
      </div>

      <div className={panelTab === 'galeri' ? '' : 'hidden'}>
      <Card dense>
        <SectionTitle dense title="Galeri Foto Peserta" subtitle="Semua foto terverifikasi — tandai favorit, lihat peringkat Best Popular, ketuk foto untuk mengisi slot terpilih" />
        {activeSlot ? (
          <p className="mb-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-900">
            Mengisi slot: {slots.find((sl) => sl.id === activeSlot)?.label} — ketuk foto untuk menetapkan pemenangnya.
            <button type="button" className="ml-2 font-bold underline" onClick={() => setPanelTab('pemenang')}>Kembali ke slot</button>
          </p>
        ) : (
          <p className="mb-3 rounded-xl border border-[var(--line)] bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Belum ada slot terpilih — ketuk foto hanya akan mengingatkan memilih slot. Pilih slot dulu di tab Pemenang, atau tandai favorit di sini.
            <button type="button" className="ml-2 font-bold text-brand-700 underline" onClick={() => setPanelTab('pemenang')}>Ke tab Pemenang</button>
          </p>
        )}
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Tabs tabs={[{ id: 'ALL', label: 'Semua' }, ...judgeCats.map((c) => ({ id: c, label: categoryLabel(c) }))]} active={category} onChange={setCategory} />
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
            <div className="mb-3 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5">
              <p className="text-xs font-semibold text-amber-900">Peringkat Best Popular — akumulasi like &amp; komentar terbanyak</p>
              {popularRanking.length === 0 ? (
                <p className="mt-1 text-xs text-amber-700">Belum ada interaksi tercatat. Admin mencatat like &amp; komentar di halaman Verifikasi / tab Peserta (Aset & Generate).</p>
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
                  const pickedFor = pickedByPhoto.get(photo.id)
                  const isActivePick = !!activeSlot && selections[activeSlot]?.photoId === photo.id
                  return (
                    <div key={photo.id} className={`group relative aspect-[4/5] overflow-hidden rounded-xl border ${isActivePick ? 'border-brand-500 ring-2 ring-brand-300' : pickedFor ? 'border-gold-300 ring-2 ring-gold-200' : photo.isShortlisted ? 'border-amber-300' : 'border-slate-200'}`}>
                      <button className="h-full w-full" onClick={() => pick(reg.id, photo.id, photo.rawPhotoUrl, reg.childFullName)} aria-label={`Pilih foto ${reg.childFullName} untuk slot aktif`}>
                        {/* C3: foto lewat proksi getPhoto (PhotoImg). */}
                        <PhotoImg photoId={photo.id} src={photo.rawPhotoUrl} alt={reg.childFullName} className="h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-1.5 pb-1 pt-5 text-left text-[10px] text-white">
                          <span className="block truncate font-semibold">{reg.childFullName}</span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-slate-200">
                            <span>#{padNumber(reg.participantNumber ?? 0)}</span>
                            <span className="inline-flex items-center gap-0.5"><Heart size={9} className="text-rose-400" />{reg.likes ?? 0}</span>
                            <span className="inline-flex items-center gap-0.5"><MessageCircle size={9} />{reg.comments ?? 0}</span>
                          </span>
                        </span>
                      </button>
                      <span className="absolute left-1 top-1 rounded-md bg-slate-900/60 px-1 py-0.5 text-[9px] font-bold text-white">#{padNumber(reg.participantNumber ?? 0)}</span>
                      {pickedFor && (
                        <span className="absolute bottom-9 left-1 inline-flex max-w-[calc(100%-0.5rem)] items-center gap-0.5 rounded-md bg-gold-400 px-1 py-0.5 text-[8.5px] font-bold text-gold-900" title={`Sudah dipilih untuk ${pickedFor}`}>
                          <Check size={9} strokeWidth={3.5} /><span className="truncate">{pickedFor}</span>
                        </span>
                      )}
                      <button title="Favorit" aria-label={`Tandai favorit foto ${reg.childFullName}`} aria-pressed={photo.isShortlisted} onClick={() => toggleShortlist(photo.id)} className={`absolute right-1 top-1 rounded-md p-1 ${photo.isShortlisted ? 'bg-amber-400 text-white' : 'bg-slate-900/50 text-slate-200'}`}><Star size={12} fill={photo.isShortlisted ? 'currentColor' : 'none'} /></button>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="mt-3 flex items-center gap-2"><Search size={14} className="text-slate-400" /><span className="text-xs text-slate-500">{items.length} foto ditampilkan · {Object.keys(selections).length} pemenang dipilih</span></div>
          </div>
      </Card>
      </div>

      <div className={panelTab === 'pemenang' ? 'space-y-3' : 'hidden'}>
      <Card dense>
        <SectionTitle dense title="Tambah Pemenang Predikat Baru" subtitle="Predikat bebas — ketik gelar baru apa pun, misalnya Juara Favorit Juri atau Best Kostum, lalu tautkan ke hadiah dari Daftar Hadiah" />
        {approved.length === 0 ? (
          <EmptyState title="Belum ada peserta terverifikasi" description="Pemenang hanya bisa ditambahkan dari peserta yang sudah Terdaftar ke atas." />
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Select label="Peserta *" value={customRegId} onChange={(e) => { setCustomRegId(e.target.value); setCustomPhotoId('') }}>
                <option value="">Pilih peserta…</option>
                {[...approved].sort((a, b) => (a.participantNumber ?? 0) - (b.participantNumber ?? 0)).map((r) => (
                  <option key={r.id} value={r.id}>#{padNumber(r.participantNumber ?? 0)} — {r.childFullName} ({categoryLabel(r.category)})</option>
                ))}
              </Select>
              <Select label="Hadiah" value={customPrizeId} onChange={(e) => setCustomPrizeId(e.target.value === '' ? '' : Number(e.target.value))}>
                <option value="">Tanpa hadiah (hanya predikat)</option>
                {eventPrizeList.map((p) => (
                  <option key={p.id} value={p.id}>{prizeDisplayTitle(p, state.prizes, judgeCats)}{p.cashAmount > 0 ? ` — ${rupiah(p.cashAmount)}` : ''}{prizeGiftLabel(p) ? ` + ${prizeGiftLabel(p)}` : ''}</option>
                ))}
              </Select>
            </div>
            {customReg && customReg.photos.length > 0 && (
              <div>
                <p className="label flex items-center gap-1.5"><Camera size={13} className="text-brand-600" /> Foto pemenang</p>
                <div className="flex flex-wrap gap-2">
                  {customReg.photos.map((p) => {
                    const isSel = (customPhotoId || customReg.photos[0]?.id) === p.id
                    return (
                      <button key={p.id} type="button" onClick={() => setCustomPhotoId(p.id)} aria-pressed={isSel} aria-label={`Jadikan foto ke-${p.photoIndex} sebagai foto pemenang`} className={`app-press relative overflow-hidden rounded-lg ${isSel ? 'ring-2 ring-brand-500 ring-offset-1' : 'opacity-70 hover:opacity-100'}`}>
                        <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ke-${p.photoIndex} ${customReg.childFullName}`} className="h-16 w-14 object-cover" />
                        {isSel && <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-white"><Check size={10} strokeWidth={3.5} /></span>}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">Foto ini yang tampil sebagai foto kemenangan di halaman Pemenang, sertifikat, dan poster. Bila tidak dipilih, foto pertama dipakai.</p>
              </div>
            )}
            <Input
              label="Predikat / gelar baru *"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder='Contoh: Juara Favorit Juri, Best Kostum'
            />
            <div className="flex flex-wrap gap-1.5">
              <span className="w-full text-[11px] font-semibold text-slate-400">Pilih cepat:</span>
              {titleSuggestions.map((t) => (
                <button key={t} type="button" onClick={() => setCustomTitle(t)} className={`app-press rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${customTitle === t ? 'border-brand-700 bg-brand-50 text-brand-700' : 'border-[var(--line)] text-slate-500 hover:border-brand-300'}`}>{t}</button>
              ))}
            </div>
            <Input label="Catatan (opsional)" value={customNotes} onChange={(e) => setCustomNotes(e.target.value)} placeholder="Contoh: Kostum paling kreatif menurut dewan juri" />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={saveCustomWinner} disabled={customSaving}><Plus size={15} /> {customSaving ? 'Menyimpan…' : 'Tambah Pemenang'}</Button>
              <p className="text-[11px] leading-relaxed text-slate-400">Peserta langsung masuk tahap Dinilai. Pemenang custom tidak hilang saat Terbitkan Pemenang ditekan.</p>
            </div>
          </div>
        )}
      </Card>

      <Card dense>
        <SectionTitle dense title="Pemenang yang Sudah Ditetapkan" subtitle="Tiap pemenang tampil dengan foto kemenangannya — edit predikat, hadiah & foto, atau hapus penetapan" />
        {eventWinners.length === 0 ? (
          <EmptyState icon={<Trophy size={28} />} title="Belum ada pemenang" description="Tetapkan pemenang lewat slot di atas, atau tambah predikat baru." />
        ) : (
          <div className="space-y-1.5">
            {eventWinners.map((w) => {
              const reg = state.registrations.find((r) => r.id === w.registrationId)
              // Foto kemenangan selalu tampil di baris pemenang: id foto
              // terpilih dipakai PhotoImg (getPhoto); selectedPhotoUrl
              // kosong di mode GAS.
              const winPhotoObj = reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
              const winPhoto = winPhotoObj?.rawPhotoUrl ?? w.selectedPhotoUrl
              // Detail hadiah dirender sebagai segmen yang membungkus utuh
              // per frasa (bukan satu kalimat panjang yang terpotong di
              // tengah frasa). Judul hadiah yang sudah termuat di predikat
              // tidak diulang — duplikasi itu yang membuat baris meta
              // terlihat berdesakan.
              const detailSegments = [
                w.cashPrize > 0 ? rupiah(w.cashPrize) : null,
                winnerTrophyLabel(w) || null,
                w.prizeTitle && !w.awardTitle.toLowerCase().includes(w.prizeTitle.toLowerCase()) ? `Hadiah: ${w.prizeTitle}` : null,
                w.prizeCertificate ? certificateLabel(w.prizeCertificate) : null,
              ].filter((s): s is string => !!s)
              // Auto-generate: penanda poster otomatis untuk pemenang ini.
              const posterJob = state.autoGenerateJobs?.[posterJobKey(w.id)]
              const posterBadge = autoGenerateJobBadge(posterJob, 'Poster')
              return (
                <div key={w.id} className="rounded-xl border border-[var(--line)] p-2.5 sm:flex sm:items-center sm:gap-2.5">
                  {/* HP: ikon + teks memakai lebar penuh; tombol aksi pindah
                      ke baris sendiri di bawah (pola yang sama dengan kartu
                      slide Konten Beranda) agar teks tidak terjepit kolom
                      sempit oleh tombol Edit/Hapus. Layar ≥sm kembali satu
                      baris seperti sebelumnya. */}
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {winPhoto ? (
                      <PhotoImg photoId={winPhotoObj?.id} src={winPhoto} alt={`Foto pemenang ${reg?.childFullName ?? w.awardTitle}`} className="photo-frame-sm h-16 w-[52px] shrink-0 object-cover sm:h-[72px] sm:w-14" />
                    ) : (
                      <span className="flex h-16 w-[52px] shrink-0 items-center justify-center rounded-lg bg-gold-50 text-gold-600 ring-1 ring-gold-200 sm:h-[72px] sm:w-14"><Trophy size={17} /></span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[13px] font-bold leading-snug text-slate-900">{w.awardTitle}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-slate-500">
                        <span className="font-semibold text-slate-700">{reg?.childFullName ?? '—'}</span>
                        <span aria-hidden="true" className="text-slate-300">•</span>
                        <span>#{padNumber(reg?.participantNumber ?? 0)}</span>
                        <span aria-hidden="true" className="text-slate-300">•</span>
                        <span>{categoryLabel(w.categoryScope)}</span>
                        {posterBadge && <span title={posterJob?.message}><Badge tone={posterBadge.tone}>{posterBadge.label}</Badge></span>}
                      </p>
                      {detailSegments.length > 0 && (
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-slate-500">
                          {detailSegments.map((seg, i) => (
                            <span key={seg} className="inline-flex items-center gap-1.5">
                              {i > 0 && <span aria-hidden="true" className="text-slate-300">•</span>}
                              <span className="whitespace-nowrap">{seg}</span>
                            </span>
                          ))}
                        </p>
                      )}
                      {w.notes && <p className="mt-0.5 break-words text-[11px] italic leading-snug text-slate-400">{w.notes}</p>}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1 border-t border-[var(--line)] pt-2 sm:mt-0 sm:shrink-0 sm:border-0 sm:pt-0">
                    <Button size="sm" variant="ghost" onClick={() => openEditWinner(w)}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteWinnerTarget(w)} className="text-rose-600 hover:text-rose-700"><Trash2 size={13} /> Hapus</Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      </div>

      <Modal open={!!editWinner} onClose={() => setEditWinner(null)} title={`Edit Pemenang · ${editWinner?.awardTitle ?? ''}`}>
        {editWinner && (
          <div className="space-y-3">
            {editReg && editReg.photos.length > 0 && (
              <div>
                <p className="label flex items-center gap-1.5"><Camera size={13} className="text-brand-600" /> Foto pemenang — {editReg.childFullName}</p>
                <div className="flex flex-wrap gap-2">
                  {editReg.photos.map((p) => {
                    const isSel = editPhotoId === p.id
                    return (
                      <button key={p.id} type="button" onClick={() => setEditPhotoId(p.id)} aria-pressed={isSel} aria-label={`Jadikan foto ke-${p.photoIndex} sebagai foto pemenang`} className={`app-press relative overflow-hidden rounded-lg ${isSel ? 'ring-2 ring-brand-500 ring-offset-1' : 'opacity-70 hover:opacity-100'}`}>
                        <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ke-${p.photoIndex} ${editReg.childFullName}`} className="h-20 w-16 object-cover" />
                        {isSel && <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-white"><Check size={10} strokeWidth={3.5} /></span>}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">Foto terpilih tampil di halaman Pemenang, sertifikat, dan poster pemenang.</p>
              </div>
            )}
            <Input label="Predikat / gelar *" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Contoh: Juara Favorit Juri" />
            <div className="flex flex-wrap gap-1.5">
              {titleSuggestions.map((t) => (
                <button key={t} type="button" onClick={() => setEditTitle(t)} className={`app-press rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${editTitle === t ? 'border-brand-700 bg-brand-50 text-brand-700' : 'border-[var(--line)] text-slate-500 hover:border-brand-300'}`}>{t}</button>
              ))}
            </div>
            <Select label="Hadiah" value={editPrizeId} onChange={(e) => setEditPrizeId(e.target.value === '' ? '' : Number(e.target.value))}>
              <option value="">Tanpa hadiah (hanya predikat)</option>
              {eventPrizeList.map((p) => (
                <option key={p.id} value={p.id}>{prizeDisplayTitle(p, state.prizes, judgeCats)}{p.cashAmount > 0 ? ` — ${rupiah(p.cashAmount)}` : ''}{prizeGiftLabel(p) ? ` + ${prizeGiftLabel(p)}` : ''}</option>
              ))}
            </Select>
            <p className="text-[11px] leading-relaxed text-slate-400">Uang tunai &amp; piala pemenang mengikuti hadiah yang dipilih. Hadiah lama yang sudah dipakai pemenang lain tetap tersimpan sebagai riwayat.</p>
            <Input label="Catatan (opsional)" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={() => setEditWinner(null)}>Batal</Button>
              <Button onClick={saveEditWinner} disabled={editSaving}>{editSaving ? 'Menyimpan…' : 'Simpan Perubahan'}</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteWinnerTarget}
        onClose={() => setDeleteWinnerTarget(null)}
        title="Hapus pemenang?"
        message={deleteWinnerTarget ? `Penetapan "${deleteWinnerTarget.awardTitle}" untuk ${state.registrations.find((r) => r.id === deleteWinnerTarget.registrationId)?.childFullName ?? 'peserta ini'} akan dihapus. Pendaftaran peserta tetap tersimpan.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteWinnerTarget) return
          const res = await deleteWinner(deleteWinnerTarget.id)
          toast(res.message, res.ok ? 'success' : 'error')
          if (res.ok) setDeleteWinnerTarget(null)
        }}
      />

      <ConfirmDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title="Terbitkan pemenang?"
        message="Hasil penjurian akan dikunci dan status event berubah menjadi ANNOUNCED. Penerbitan hanya bisa dilakukan saat event berstatus CLOSED_JUDGING."
        confirmLabel="Ya, terbitkan"
        onConfirm={doPublish}
      />
    </div>
  )
}
