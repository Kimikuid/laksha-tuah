import { useMemo, useState } from 'react'
import { GalleryVerticalEnd, Hash } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Card, EmptyState, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { isApprovedStatus, padNumber } from '../../lib/utils'
import type { RegistrationPhoto } from '../../types'

export function Galeri() {
  const { state } = useStore()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN' || e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [category, setCategory] = useState('ALL')
  const [selected, setSelected] = useState<{ regId: string; photo: RegistrationPhoto; name: string; number: number | undefined } | null>(null)

  const items = useMemo(() => state.registrations
    .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    .filter((r) => category === 'ALL' || r.category === category)
    .flatMap((r) => r.photos.map((p) => ({ regId: r.id, photo: p, name: r.childFullName, number: r.participantNumber }))),
  [state.registrations, eventId, category])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Card>
        <SectionTitle title="Galeri Peserta" subtitle="Karya peserta terverifikasi dari setiap seri event" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={[{ id: 'ALL', label: 'Semua' }, { id: 'BABY', label: 'Baby' }, { id: 'KIDS', label: 'Kids' }]}
          active={category}
          onChange={setCategory}
        />
        {items.length === 0 ? (
          <EmptyState icon={<GalleryVerticalEnd size={28} />} title="Belum ada foto" description="Foto akan tampil setelah peserta disetujui admin." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item) => (
              <button key={item.photo.id} onClick={() => setSelected(item)} className="group relative aspect-[4/5] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <img src={item.photo.rawPhotoUrl} alt={item.name} className="h-full w-full object-cover transition group-hover:scale-105" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/85 to-transparent px-2 pb-2 pt-6 text-left">
                  <p className="truncate text-xs font-semibold text-white">{item.name}</p>
                  <p className="flex items-center gap-1 text-[10px] text-slate-300"><Hash size={10} /> {padNumber(item.number ?? 0)} · Foto {item.photo.photoIndex}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ''} width="max-w-xl">
        {selected && (
          <div>
            <img src={selected.photo.rawPhotoUrl} alt={selected.name} className="mx-auto max-h-[60vh] rounded-xl object-contain" />
            <div className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Badge tone="green">No. {padNumber(selected.number ?? 0)}</Badge> Foto ke-{selected.photo.photoIndex}</div>
          </div>
        )}
      </Modal>
    </div>
  )
}
