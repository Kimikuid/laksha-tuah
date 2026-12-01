import { useMemo, useState } from 'react'
import { Award, Check, Gavel, Heart, MessageCircle, Search, Star, Trophy } from 'lucide-react'
import { useStore, type WinnerSelection } from '../../store/store'
import { Button, Card, ConfirmDialog, EmptyState, Input, SectionTitle, Select, Tabs, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { getEvent, isApprovedStatus, MAIN_AWARDS, padNumber, sortByPopularity, totalEngagement } from '../../lib/utils'
import type { Category, TrophyType } from '../../types'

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

export function Penjurian() {
  const { state, toggleShortlist, publishWinners } = useStore()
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

  const pick = (regId: string, photoId: string, photoUrl: string, name: string) => {
    if (!activeSlot) { toast('Pilih slot penghargaan terlebih dahulu.', 'info'); return }
    setSelections((prev) => ({ ...prev, [activeSlot]: { registrationId: regId, photoId, photoUrl, name } }))
    toast(`${name} ditetapkan untuk ${slots.find((s) => s.id === activeSlot)?.label ?? 'slot'}!`)
  }

  const doPublish = () => {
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
    if (!chosen.length) { toast('Belum ada pemenang yang ditetapkan.', 'error'); return }
    publishWinners(eventId, chosen)
    setSelections({}); setActiveSlot(null)
    toast(`${chosen.length} pemenang diterbitkan. Kupon retensi otomatis dibuat.`)
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Panel Penjurian" subtitle="Tandai favorit, tetapkan pemenang, lalu terbitkan hasil" action={
          <div className="flex flex-wrap gap-2">
            <Select value={eventId} onChange={(e) => { setEventId(Number(e.target.value)); setSelections({}); setActiveSlot(null) }} className="w-44">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={() => setPublishOpen(true)}><Gavel size={16} /> Publish Winners</Button>
          </div>
        } />
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-4">
            <Tabs tabs={groupTabs} active={tab} onChange={(id) => { setTab(id as GroupTab); setActiveSlot(null) }} />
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
                  <button key={slot.id} onClick={() => setActiveSlot(isActive ? null : slot.id)} className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition ${isActive ? 'bg-brand-100 ring-1 ring-brand-300' : picked ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}>
                    {picked ? <img src={picked.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">{slot.group === 'MAIN_CATEGORY' ? <Trophy size={16} /> : slot.group === 'GIVEAWAY_LUCKY' ? <Award size={16} /> : <span className="text-xs">#</span>}</div>}
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700">{slot.label}</p><p className="truncate text-[11px] text-slate-400">{picked ? picked.name : 'Klik lalu pilih foto'}</p></div>
                    {picked && <Check size={14} className="shrink-0 text-emerald-600" />}
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-slate-400">Slot terpilih: <strong className="text-brand-600">{slots.find((s) => s.id === activeSlot)?.label ?? '-'}</strong></p>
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
                {items.map(({ reg, photo }) => (
                  <div key={photo.id} className="group relative aspect-[4/5] overflow-hidden rounded-xl border border-slate-200">
                    <button className="h-full w-full" onClick={() => pick(reg.id, photo.id, photo.rawPhotoUrl, reg.childFullName)}>
                      <img src={photo.rawPhotoUrl} alt={reg.childFullName} className="h-full w-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/85 to-transparent px-1.5 pb-1 pt-5 text-left text-[10px] text-white"><span className="block truncate font-semibold">{reg.childFullName}</span>#{padNumber(reg.participantNumber ?? 0)} · ❤ {reg.likes ?? 0} · 💬 {reg.comments ?? 0}</span>
                    </button>
                    <button title="Favorit" onClick={() => toggleShortlist(photo.id)} className={`absolute right-1 top-1 rounded-md p-1 ${photo.isShortlisted ? 'bg-amber-400 text-white' : 'bg-slate-900/50 text-slate-200'}`}><Star size={12} fill={photo.isShortlisted ? 'currentColor' : 'none'} /></button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2"><Search size={14} className="text-slate-400" /><span className="text-xs text-slate-500">{items.length} foto ditampilkan · {Object.keys(selections).length} pemenang dipilih</span></div>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title="Terbitkan pemenang?"
        message="Hasil penjurian akan dikunci, status event berubah menjadi ANNOUNCED, dan kupon retensi akan dibuat ulang untuk pemenang yang dipilih."
        confirmLabel="Ya, terbitkan"
        onConfirm={doPublish}
      />
    </div>
  )
}
