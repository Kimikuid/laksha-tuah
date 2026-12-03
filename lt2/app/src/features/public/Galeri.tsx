import { useMemo, useState } from 'react'
import { GalleryVerticalEnd, Search } from 'lucide-react'
import { useStore } from '../../store/store'
import { Card, EmptyState, Input, Lightbox, SectionTitle, Select, Tabs } from '../../components/ui'
import { isApprovedStatus, padNumber } from '../../lib/utils'

/**
 * ADAPTASI PORT (W3): live memakai react-query + api.getPublicGallery
 * (server hanya mengembalikan field publik peserta terverifikasi).
 * lt2 tidak punya react-query/api — datanya diambil dari store yang sudah
 * terhidrasi dari GAS/lokal (GasHydrationGate menjamin hidrasi selesai
 * sebelum halaman tampil). Filternya sama dengan server live: hanya
 * peserta terverifikasi (status REGISTERED ke atas) di event terpilih,
 * dan foto dipetakan ke bentuk galeri live ({ id, photoIndex, url }).
 * Tidak ada dropdown sort di file live — penyalinan ini otomatis
 * menghilangkan kontrol "Terpopuler (like …" lt2 yang terpotong.
 */
export function Galeri() {
  const { state } = useStore()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN' || e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [category, setCategory] = useState('ALL')
  const [query, setQuery] = useState('')
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)

  const galleryRegs = useMemo(() => state.registrations
    .filter((r) => r.eventId === eventId && isApprovedStatus(r.status))
    .map((r) => ({
      id: r.id,
      participantNumber: r.participantNumber,
      childFullName: r.childFullName,
      category: r.category,
      photos: r.photos.map((p) => ({ id: p.id, photoIndex: p.photoIndex, url: p.rawPhotoUrl })),
    })), [state.registrations, eventId])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    return galleryRegs
      .filter((r) => category === 'ALL' || r.category === category)
      .filter((r) => !q || r.childFullName.toLowerCase().includes(q) || (typeof r.participantNumber === 'number' && (String(r.participantNumber) === q || padNumber(r.participantNumber) === q)))
      .flatMap((r) => r.photos.map((p) => ({ regId: r.id, photo: p, name: r.childFullName, number: r.participantNumber })))
  }, [galleryRegs, category, query])

  const counts = useMemo(() => ({
    ALL: galleryRegs.reduce((s, r) => s + r.photos.length, 0),
    BABY: galleryRegs.filter((r) => r.category === 'BABY').reduce((s, r) => s + r.photos.length, 0),
    KIDS: galleryRegs.filter((r) => r.category === 'KIDS').reduce((s, r) => s + r.photos.length, 0),
  }), [galleryRegs])

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <Card dense>
        <SectionTitle dense title="Galeri Peserta" subtitle="Ketuk foto untuk melihat besar — geser untuk foto berikutnya" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48" aria-label="Pilih event galeri">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={[
            { id: 'ALL', label: 'Semua', count: counts.ALL },
            { id: 'BABY', label: 'Baby', count: counts.BABY },
            { id: 'KIDS', label: 'Kids', count: counts.KIDS },
          ]}
          active={category}
          onChange={setCategory}
        />
        <div className="relative mb-3">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama anak atau nomor peserta…" aria-label="Cari foto peserta" />
        </div>
        {items.length === 0 ? (
          <EmptyState icon={<GalleryVerticalEnd size={28} />} title={query ? 'Tidak ditemukan' : 'Belum ada foto'} description={query ? `Tidak ada foto yang cocok dengan “${query}”.` : 'Foto akan tampil setelah peserta disetujui admin.'} />
        ) : (
          <div key={`${category}-${query}`} className="grid grid-cols-3 gap-2 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item, i) => (
              <button key={item.photo.id} onClick={() => setLightboxIdx(i)} aria-label={`Lihat foto ${item.name} nomor ${padNumber(item.number ?? 0)}`} className="group overflow-hidden rounded-2xl border border-[var(--line)] bg-white text-left transition-colors duration-200 hover:border-brand-200">
                <span className="block aspect-[4/5] overflow-hidden bg-[var(--surface-alt)]">
                  <img src={item.photo.url} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
                </span>
                <span className="block px-2 py-1.5">
                  <span className="block truncate text-xs font-semibold text-slate-800">{item.name}</span>
                  <span className="block text-[10px] text-[var(--dim)]">Peserta {padNumber(item.number ?? 0)} · Foto {item.photo.photoIndex}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Lightbox
        images={items.map((item) => ({ src: item.photo.url, alt: item.name, caption: `${item.name} · No. Peserta ${padNumber(item.number ?? 0)} · Foto ke-${item.photo.photoIndex}` }))}
        index={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
        onIndex={setLightboxIdx}
      />
    </div>
  )
}
