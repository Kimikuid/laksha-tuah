import { useMemo, useState } from 'react'
import { GalleryVerticalEnd, Search } from 'lucide-react'
import { useStore } from '../../store/store'
import { Card, EmptyState, Input, Lightbox, SectionTitle, Select, Tabs } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { categoryLabel, enabledCategoriesOf, isApprovedStatus, isTestEventTitle, padNumber } from '../../lib/utils'
import { resolvePhotoUrls } from '../../lib/gasPhoto'
import { OfflineBanner } from './OfflineBanner'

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
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => (e.status === 'OPEN' || e.status === 'ANNOUNCED') && !isTestEventTitle(e.title))?.id ?? state.events.find((e) => e.status !== 'DRAFT' && !isTestEventTitle(e.title))?.id ?? 0)
  const [category, setCategory] = useState('ALL')
  const [query, setQuery] = useState('')
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  // C3: Lightbox butuh URL mentah — di mode GAS URL diisi lewat getPhoto
  // saat dibuka (bukan URL Telegram). `lbImages` null = pakai URL lokal
  // apa adanya (mode lokal / sebelum resolve selesai).
  const [lbImages, setLbImages] = useState<{ src: string; alt: string; caption: string }[] | null>(null)
  const openLightbox = async (i: number) => {
    setLightboxIdx(i)
    const resolved = await resolvePhotoUrls(items.map((it) => ({ id: it.photo.id, photoIndex: it.photo.photoIndex, rawPhotoUrl: it.photo.url, isShortlisted: false })))
    setLbImages(resolved.map((p, j) => ({ src: p.rawPhotoUrl, alt: items[j].name, caption: `${items[j].name} · No. Peserta ${padNumber(items[j].number ?? 0)} · Foto ke-${p.photoIndex}` })))
  }

  // m28: galeri publik hanya menampilkan peserta yang sudah diposting
  // (PUBLISHED ke atas) — peserta REGISTERED yang belum diposting tidak
  // tampil, sama seperti filter server listGallery. Diurutkan berdasarkan
  // nomor peserta lalu nomor foto (m20: sebelumnya urutan mentah state).
  const galleryRegs = useMemo(() => state.registrations
    .filter((r) => r.eventId === eventId && isApprovedStatus(r.status) && r.status !== 'REGISTERED')
    .sort((a, b) => (a.participantNumber ?? Number.MAX_SAFE_INTEGER) - (b.participantNumber ?? Number.MAX_SAFE_INTEGER))
    .map((r) => ({
      id: r.id,
      participantNumber: r.participantNumber,
      childFullName: r.childFullName,
      category: r.category,
      photos: [...r.photos].sort((x, y) => x.photoIndex - y.photoIndex).map((p) => ({ id: p.id, photoIndex: p.photoIndex, url: p.rawPhotoUrl })),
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
    OPEN: galleryRegs.filter((r) => r.category === 'OPEN').reduce((s, r) => s + r.photos.length, 0),
  }), [galleryRegs])

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <OfflineBanner />
      <Card dense>
        <SectionTitle dense title="Galeri Peserta" subtitle="Ketuk foto untuk melihat besar — geser untuk foto berikutnya" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48" aria-label="Pilih event galeri">
            {/* m20 + OM-34: pemilih event tidak menampilkan event DRAFT
                atau event TEST (data dummy). */}
            {state.events.filter((e) => e.status !== 'DRAFT' && !isTestEventTitle(e.title)).map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={[
            { id: 'ALL', label: 'Semua', count: counts.ALL },
            // Kategori AKTIF event selalu tampil (termasuk Open walau
            // belum ada fotonya), ditambah kategori berfoto yang kini
            // dimatikan agar foto lamanya tetap bisa disaring.
            ...(['BABY', 'KIDS', 'OPEN'] as const)
              .filter((c) => enabledCategoriesOf(state.events.find((e) => e.id === eventId)).includes(c) || counts[c] > 0)
              .map((c) => ({ id: c, label: categoryLabel(c), count: counts[c] })),
          ]}
          active={category}
          onChange={setCategory}
        />
        <div className="relative mb-3">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama anak atau nomor peserta…" aria-label="Cari foto peserta" />
        </div>
        {/* m26: 2 kolom di HP (sebelumnya 3 — thumbnail terlalu kecil);
            m19: foto tampil UTUH tanpa crop (object-contain dalam bingkai
            persegi, bukan object-cover 4:5 yang memotong foto). */}
        {items.length === 0 ? (
          <EmptyState icon={<GalleryVerticalEnd size={28} />} title={query ? 'Tidak ditemukan' : 'Belum ada foto'} description={query ? `Tidak ada foto yang cocok dengan “${query}”.` : category !== 'ALL' ? `Belum ada foto kategori ${categoryLabel(category as 'BABY' | 'KIDS' | 'OPEN')} yang diposting di event ini.` : 'Foto akan tampil setelah diposting panitia.'} />
        ) : (
          <div key={`${category}-${query}`} className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item, i) => (
              <button key={item.photo.id} onClick={() => void openLightbox(i)} aria-label={`Lihat foto ${item.name} nomor ${padNumber(item.number ?? 0)}`} className="group overflow-hidden rounded-2xl border border-[var(--line)] bg-white text-left transition-colors duration-200 hover:border-brand-200">
                <span className="block aspect-square overflow-hidden bg-[var(--surface-alt)]">
                  {/* C3: foto lewat proksi getPhoto (PhotoImg), bukan URL mentah. */}
                  <PhotoImg photoId={item.photo.id} src={item.photo.url} alt={item.name} className="h-full w-full object-contain" />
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
        images={lbImages ?? items.map((item) => ({ src: item.photo.url, alt: item.name, caption: `${item.name} · No. Peserta ${padNumber(item.number ?? 0)} · Foto ke-${item.photo.photoIndex}` }))}
        index={lightboxIdx}
        onClose={() => { setLightboxIdx(null); setLbImages(null) }}
        onIndex={setLightboxIdx}
      />
    </div>
  )
}
