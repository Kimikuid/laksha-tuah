import { useMemo, useState } from 'react'
import { GalleryVerticalEnd, Hash, Heart, MessageCircle } from 'lucide-react'
import { useStore } from '../../store/store'
import { Card, EmptyState, SectionTitle, Select, Tabs } from '../../components/ui'
import { Lightbox } from '../../components/Lightbox'
import { isApprovedStatus, padNumber, sortByPopularity, totalEngagement } from '../../lib/utils'
import type { Registration } from '../../types'

export function Galeri() {
  const { state } = useStore()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [category, setCategory] = useState('ALL')
  const [sort, setSort] = useState<'TERPOPULER' | 'TERBARU'>('TERPOPULER')
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)

  const regs = useMemo(() => {
    const list = state.registrations
      .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
      .filter((r) => category === 'ALL' || r.category === category)
    return sort === 'TERPOPULER' ? sortByPopularity(list) : [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [state.registrations, eventId, category, sort])

  const items = useMemo(() => regs.flatMap((r: Registration) => r.photos.map((p) => ({
    regId: r.id, photo: p, name: r.childFullName, number: r.participantNumber,
    likes: r.likes ?? 0, comments: r.comments ?? 0, engagement: totalEngagement(r),
  }))), [regs])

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
        <div className="mb-4 flex items-center gap-2">
          <label htmlFor="galeri-sort" className="text-xs font-semibold text-slate-500">Urutkan:</label>
          <Select id="galeri-sort" value={sort} onChange={(e) => setSort(e.target.value as 'TERPOPULER' | 'TERBARU')} className="w-44">
            <option value="TERPOPULER">Terpopuler (like + komentar)</option>
            <option value="TERBARU">Terbaru</option>
          </Select>
        </div>
        {items.length === 0 ? (
          <EmptyState icon={<GalleryVerticalEnd size={28} />} title="Belum ada foto" description="Foto akan tampil setelah peserta disetujui admin." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item, i) => (
              <button key={item.photo.id} onClick={() => setLightboxIndex(i)} className="group relative aspect-[4/5] overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <img src={item.photo.rawPhotoUrl} alt={item.name} className="h-full w-full object-cover transition group-hover:scale-105" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/85 to-transparent px-2 pb-2 pt-6 text-left">
                  <p className="truncate text-xs font-semibold text-white">{item.name}</p>
                  <p className="flex items-center gap-1 text-[10px] text-slate-300"><Hash size={10} /> {padNumber(item.number ?? 0)} · Foto {item.photo.photoIndex}</p>
                  <p className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-300">
                    <span className="flex items-center gap-0.5"><Heart size={10} /> {item.likes}</span>
                    <span className="flex items-center gap-0.5"><MessageCircle size={10} /> {item.comments}</span>
                  </p>
                </div>
                {sort === 'TERPOPULER' && i < 3 && (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-white">{`#${i + 1} Terpopuler`}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </Card>

      {lightboxIndex !== null && (
        <Lightbox
          photos={items.map((item) => ({
            src: item.photo.rawPhotoUrl,
            alt: item.name,
            caption: `No. ${padNumber(item.number ?? 0)} · Foto ${item.photo.photoIndex} · ${item.likes} like · ${item.comments} komentar`,
          }))}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
    </div>
  )
}
