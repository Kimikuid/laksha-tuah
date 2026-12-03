import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ChevronDown, ChevronUp, Eye, EyeOff, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select, Textarea, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { deleteArtwork, resolveArtwork, saveArtwork } from '../../lib/assetStore'
import { defaultHomeConfig, readFileAsDataURL, uid, validateTestimonial } from '../../lib/utils'
import { HOME_SECTION_IDS } from '../../types'
import type { FaqItem, HomeConfig, HomeSlide, Testimonial, TestimonialStatus } from '../../types'

const SECTION_LABELS: Record<string, string> = {
  hero: 'Hero',
  howTo: 'Cara Ikut',
  packages: 'Paket',
  requirements: 'Syarat Lomba',
  criteria: 'Kriteria Penilaian',
  prizes: 'Hadiah',
  gallery: 'Galeri',
  testimonials: 'Testimoni',
}

export function Konten() {
  const { state, saveHomeSlide, deleteHomeSlide, saveFaqItem, deleteFaqItem, setTestimonialStatus, saveHomeConfig, restoreHomeConfig } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [slideAlt, setSlideAlt] = useState('')
  const [slidePreviews, setSlidePreviews] = useState<Record<string, string>>({})
  const slideRef = useRef<HTMLInputElement>(null)
  const [faqForm, setFaqForm] = useState<FaqItem | null>(null)
  const [faqOpen, setFaqOpen] = useState(false)
  const [faqQ, setFaqQ] = useState('')
  const [faqA, setFaqA] = useState('')
  const [faqOrder, setFaqOrder] = useState(1)
  const [pendingDeleteSlide, setPendingDeleteSlide] = useState<HomeSlide | null>(null)
  const [pendingDeleteFaq, setPendingDeleteFaq] = useState<FaqItem | null>(null)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [homeForm, setHomeForm] = useState<HomeConfig | null>(null)

  const slides = (state.homeSlides ?? []).filter((s) => s.eventId === eventId).sort((a, b) => a.sortOrder - b.sortOrder)
  const faqs = (state.faqItems ?? []).filter((f) => f.eventId === eventId).sort((a, b) => a.sortOrder - b.sortOrder)
  const testimonials = (state.testimonials ?? []).filter((t) => t.eventId === eventId)
  const homeConfig = (state.homeConfigs ?? []).find((c) => c.eventId === eventId) ?? defaultHomeConfig(eventId)

  useEffect(() => {
    let alive = true
    const load = async () => {
      const next: Record<string, string> = {}
      for (const s of slides) {
        if (s.imageUrl) { next[s.id] = s.imageUrl; continue }
        const url = await resolveArtwork(s.imageKey)
        if (url) next[s.id] = url
      }
      if (alive) setSlidePreviews(next)
    }
    void load()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.homeSlides, eventId])

  useEffect(() => { setHomeForm(null) }, [eventId])
  const cfg = homeForm ?? homeConfig

  const onSlideUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('Gunakan PNG, JPG, atau WEBP.', 'error'); return }
    const dataUrl = await readFileAsDataURL(file)
    const key = await saveArtwork(file, dataUrl)
    saveHomeSlide({
      id: uid('sld'), eventId, imageKey: key,
      alt: slideAlt.trim() || file.name, sortOrder: slides.length + 1, visible: true,
    })
    setSlideAlt('')
    toast('Slide carousel ditambahkan.')
  }

  const moveSlide = (slide: HomeSlide, dir: -1 | 1) => {
    const sorted = [...slides]
    const i = sorted.findIndex((s) => s.id === slide.id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= sorted.length) return
    const a = { ...sorted[i], sortOrder: sorted[j].sortOrder }
    const b = { ...sorted[j], sortOrder: sorted[i].sortOrder }
    saveHomeSlide(a); saveHomeSlide(b)
  }

  const saveFaq = () => {
    if (!faqQ.trim() || !faqA.trim()) { toast('Pertanyaan dan jawaban wajib diisi.', 'error'); return }
    saveFaqItem({ id: faqForm?.id ?? uid('faq'), eventId, question: faqQ.trim(), answer: faqA.trim(), sortOrder: faqForm?.sortOrder ?? faqOrder })
    setFaqForm(null); setFaqOpen(false); setFaqQ(''); setFaqA('')
    toast('FAQ disimpan.')
  }

  const moderate = (t: Testimonial, status: TestimonialStatus) => {
    setTestimonialStatus(t.id, status)
    toast(status === 'APPROVED' ? 'Testimoni disetujui dan tampil di Beranda.' : status === 'HIDDEN' ? 'Testimoni disembunyikan dari publik (baris tetap di moderasi).' : 'Testimoni dikembalikan ke antrean.')
  }

  const saveHome = () => {
    if (!homeForm) return
    saveHomeConfig(homeForm)
    setHomeForm(null)
    toast('Tampilan Beranda disimpan.')
  }

  const setSection = (id: string, v: boolean) =>
    setHomeForm({ ...cfg, sections: { ...cfg.sections, [id]: v } })
  const setStep = (i: number, v: string) => {
    const steps = [...cfg.howToSteps]
    steps[i] = v
    setHomeForm({ ...cfg, howToSteps: steps })
  }

  return (
    <div className="space-y-6">
      {state.currentRole !== 'OWNER' && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
      )}

      <Card>
        <SectionTitle
          title="Konten Beranda — Carousel"
          subtitle="Slide carousel Beranda per event"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Input className="w-44" value={slideAlt} onChange={(e) => setSlideAlt(e.target.value)} placeholder="Teks alt slide…" aria-label="Teks alt slide" />
            <Button size="sm" onClick={() => slideRef.current?.click()}><ImagePlus size={15} /> Tambah Slide</Button>
            <input ref={slideRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onSlideUpload} />
          </div>}
        />
        {slides.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Belum ada slide carousel untuk event ini.</p>
        ) : (
          <div className="space-y-3">
            {slides.map((s, i) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
                {slidePreviews[s.id]
                  ? <img src={slidePreviews[s.id]} alt={s.alt} className="h-16 w-24 rounded-lg border border-slate-200 object-cover" />
                  : <div className="flex h-16 w-24 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">Tanpa gambar</div>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{s.alt}</p>
                  <p className="text-xs text-slate-400">Urutan {s.sortOrder} · {s.visible ? 'Tampil' : 'Disembunyikan'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button aria-label="Naik" disabled={i === 0} onClick={() => moveSlide(s, -1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronUp size={16} /></button>
                  <button aria-label="Turun" disabled={i === slides.length - 1} onClick={() => moveSlide(s, 1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronDown size={16} /></button>
                  <button aria-label={s.visible ? 'Sembunyikan' : 'Tampilkan'} onClick={() => saveHomeSlide({ ...s, visible: !s.visible })} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">{s.visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
                  <button aria-label={`Hapus slide ${s.alt}`} onClick={() => setPendingDeleteSlide(s)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="FAQ" subtitle="Pertanyaan yang sering ditanyakan per event" action={<Button size="sm" onClick={() => { setFaqForm(null); setFaqOpen(true); setFaqQ(''); setFaqA(''); setFaqOrder(faqs.length + 1) }}><Plus size={15} /> Tambah FAQ</Button>} />
        {faqs.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada FAQ untuk event ini.</p>
        ) : (
          <div className="space-y-3">
            {faqs.map((f) => (
              <div key={f.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">{f.question}</p>
                  <div className="flex gap-1">
                    <button aria-label={`Edit ${f.question}`} onClick={() => { setFaqForm(f); setFaqOpen(true); setFaqQ(f.question); setFaqA(f.answer); setFaqOrder(f.sortOrder) }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={15} /></button>
                    <button aria-label={`Hapus ${f.question}`} onClick={() => setPendingDeleteFaq(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                  </div>
                </div>
                <p className="mt-1 text-sm text-slate-600">{f.answer}</p>
              </div>
            ))}
          </div>
        )}
        {faqOpen && (
          <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4">
            <Input label="Pertanyaan" value={faqQ} onChange={(e) => setFaqQ(e.target.value)} />
            <Textarea label="Jawaban" value={faqA} onChange={(e) => setFaqA(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setFaqForm(null); setFaqOpen(false); setFaqQ(''); setFaqA('') }}>Batal</Button>
              <Button onClick={saveFaq}>Simpan FAQ</Button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Moderasi Testimoni" subtitle="Testimoni hanya dari data yang masuk — tidak ada contoh hardcode. Yang disetujui tapi bermasalah disembunyikan dari publik, barisnya tetap di sini." />
        {testimonials.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">Belum ada testimoni masuk untuk event ini.</p>
        ) : (
          <div className="space-y-3">
            {testimonials.map((t) => {
              const junk = !validateTestimonial(t.body).ok
              return (
                <div key={t.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-800">{t.name}</p>
                    <span className="text-xs text-slate-400">{t.role} · {t.eventLabel}</span>
                    <Badge tone={t.status === 'APPROVED' ? 'green' : t.status === 'HIDDEN' ? 'slate' : 'amber'}>{t.status}</Badge>
                    {junk && t.status === 'APPROVED' && <Badge tone="red">Tidak lolos filter publik</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{t.body}</p>
                  {junk && t.status === 'APPROVED' && (
                    <p className="mt-1 text-xs text-rose-600">Testimoni ini sudah disetujui sebelumnya tapi tidak lolos filter kualitas, jadi tidak tampil di Beranda publik. Baris tidak dihapus — sembunyikan atau perbaiki isinya.</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {t.status !== 'APPROVED' && <Button size="sm" variant="ghost" onClick={() => moderate(t, 'APPROVED')}>Setujui</Button>}
                    {t.status !== 'HIDDEN' && <Button size="sm" variant="ghost" onClick={() => moderate(t, 'HIDDEN')}><EyeOff size={14} /> Sembunyikan</Button>}
                    {t.status !== 'PENDING' && <Button size="sm" variant="ghost" onClick={() => moderate(t, 'PENDING')}>Kembalikan ke antrean</Button>}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle
          title="Tampilan Beranda"
          subtitle={`Pengaturan Beranda untuk Event Ke-${state.events.find((e) => e.id === eventId)?.eventNumber ?? eventId}`}
          action={<Button size="sm" variant="ghost" onClick={() => setRestoreOpen(true)}>Pulihkan default</Button>}
        />
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Judul hero" value={cfg.heroTitle ?? ''} onChange={(e) => setHomeForm({ ...cfg, heroTitle: e.target.value })} />
            <Input label="Label tombol (CTA)" value={cfg.ctaLabel ?? ''} onChange={(e) => setHomeForm({ ...cfg, ctaLabel: e.target.value })} />
          </div>
          <Textarea label="Teks hero" value={cfg.heroText ?? ''} onChange={(e) => setHomeForm({ ...cfg, heroText: e.target.value })} />
          <div>
            <p className="label">Bagian yang ditampilkan (8 seksi)</p>
            <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
              {HOME_SECTION_IDS.map((id) => (
                <Toggle key={id} checked={cfg.sections[id] !== false} onChange={(v) => setSection(id, v)} label={SECTION_LABELS[id] ?? id} />
              ))}
            </div>
          </div>
          <div>
            <p className="label">Cara Ikut (maksimal 6 langkah)</p>
            <div className="space-y-2">
              {cfg.howToSteps.slice(0, 6).map((step, i) => (
                <Input key={i} value={step} onChange={(e) => setStep(i, e.target.value)} placeholder={`Langkah ${i + 1}`} />
              ))}
              {cfg.howToSteps.length < 6 && (
                <Button size="sm" variant="ghost" onClick={() => setHomeForm({ ...cfg, howToSteps: [...cfg.howToSteps, ''] })}><Plus size={14} /> Tambah langkah</Button>
              )}
              {cfg.howToSteps.length > 1 && (
                <Button size="sm" variant="ghost" onClick={() => setHomeForm({ ...cfg, howToSteps: cfg.howToSteps.slice(0, -1) })}>Hapus langkah terakhir</Button>
              )}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Catatan kategori" value={cfg.categoryNote ?? ''} onChange={(e) => setHomeForm({ ...cfg, categoryNote: e.target.value })} />
            <Input label="Judul kartu kontak" value={cfg.contactTitle ?? ''} onChange={(e) => setHomeForm({ ...cfg, contactTitle: e.target.value })} />
          </div>
          <Textarea label="Teks kartu kontak" value={cfg.contactText ?? ''} onChange={(e) => setHomeForm({ ...cfg, contactText: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setHomeForm(null)}>Batalkan perubahan</Button>
            <Button onClick={saveHome} disabled={!homeForm}>Simpan Tampilan Beranda</Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={!!pendingDeleteSlide}
        onClose={() => setPendingDeleteSlide(null)}
        title="Hapus slide?"
        message={pendingDeleteSlide ? `Slide "${pendingDeleteSlide.alt}" akan dihapus dari carousel.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDeleteSlide) { const s = pendingDeleteSlide; deleteHomeSlide(s.id); if (s.imageKey) void deleteArtwork(s.imageKey); toast('Slide dihapus.'); setPendingDeleteSlide(null) } }}
      />
      <ConfirmDialog
        open={!!pendingDeleteFaq}
        onClose={() => setPendingDeleteFaq(null)}
        title="Hapus FAQ?"
        message={pendingDeleteFaq ? `FAQ "${pendingDeleteFaq.question}" akan dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDeleteFaq) { deleteFaqItem(pendingDeleteFaq.id); toast('FAQ dihapus.'); setPendingDeleteFaq(null) } }}
      />
      <ConfirmDialog
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        title="Pulihkan Tampilan Beranda?"
        message="Semua pengaturan Beranda event ini kembali ke default (hero, 8 seksi aktif, 4 langkah Cara Ikut)."
        confirmLabel="Ya, pulihkan"
        onConfirm={() => { restoreHomeConfig(eventId); setHomeForm(null); toast('Tampilan Beranda dipulihkan ke default.') }}
      />
    </div>
  )
}
