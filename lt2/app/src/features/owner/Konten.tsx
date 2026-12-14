import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { ArrowDown, ArrowUp, Check, ExternalLink, Eye, EyeOff, HelpCircle, Home, ImagePlus, Images, MessagesSquare, Plus, RotateCcw, Star, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PanelTabs, SectionTitle, Select, Textarea, Toggle, useFokusSorot, useToast, useTabDariUrl } from '../../components/ui'
import { TestimonialMedia } from '../../components/TestimonialMedia'
import { resolveArtwork } from '../../lib/assetStore'
import { dedupeFaqItems } from '../../lib/gasMap'
import { ctaForStatus, enabledCategoriesOf, formatDate, readFileAsDataURL, uid } from '../../lib/utils'
import { homeHeroParagraph, migrateLegacyHomeText, resolveHomeConfig } from '../../lib/homeConfig'
import type { FaqItem, HomeConfig, HomeSlide, TestimonialItem } from '../../types'

// ADAPTASI PORT: live memakai react-query + api.listAllTestimonials dan
// mengimpor 3 gambar .webp dari src/assets; di lt2 gambar bawaan tinggal
// di public/slides/ (path relatif, sama seperti seed) dan testimoni dibaca
// dari store yang sudah terhidrasi.
// ADAPTASI: slide bawaan live memakai `builtin` + `url`; slide lt2 memakai
// `imageUrl` (builtin) atau `imageKey` (blob IndexedDB, diselesaikan lewat
// resolveArtwork ke pratinjau lokal — pola Konten lt2 lama).
const BUILTIN_SRC: Record<string, string> = { hero: 'slides/hero-lomba.webp', foto: 'slides/carousel-foto.webp', piala: 'slides/carousel-piala.webp' }

/** Slide tampil bila tidak disembunyikan — lt2 memakai dua flag: isActive
 *  (live) dan visible (dipakai Beranda publik + setHomeSlideActive). */
const slideVisible = (s: HomeSlide) => s.visible !== false && s.isActive !== false

/**
 * Pengaturan tampilan Beranda per event: judul & teks hero, label tombol,
 * saklar tampil tiap bagian, langkah Cara Ikut, catatan kategori, dan teks
 * kartu kontak. Formulir menampilkan nilai yang sedang berlaku (pengaturan
 * Owner atau baku), jadi yang disimpan Owner adalah yang ia lihat.
 */
function HomeSettingsCard() {
  const { state, setActiveEvent, saveHomeConfig, restoreHomeConfig } = useStore()
  const toast = useToast()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? activeEvent?.id ?? 0
  const setEventId = setActiveEvent
  const event = state.events.find((e) => e.id === eventId) ?? activeEvent
  // ADAPTASI: Beranda publik lt2 membaca konfigurasi dari
  // state.homeConfigs (per eventId), bukan event.homeConfig — dan
  // saveHomeConfig lt2 pun menulis ke sana. Formulir memakai sumber yang
  // sama agar yang disimpan benar-benar tampil.
  const storedConfig = event ? (state.homeConfigs ?? []).find((c) => c.eventId === event.id) ?? event.homeConfig : undefined
  const resolved = resolveHomeConfig(storedConfig, enabledCategoriesOf(event))
  // "Kustom" bila nilai yang berlaku berbeda dari tampilan baku.
  const isCustom = JSON.stringify(resolved) !== JSON.stringify(resolveHomeConfig(null, enabledCategoriesOf(event)))
  const [form, setForm] = useState(() => ({
    heroTitle: resolved.heroTitle,
    heroText: resolved.heroText ?? '',
    ctaPrimaryLabel: resolved.ctaPrimaryLabel,
    ctaSecondaryLabel: resolved.ctaSecondaryLabel,
    showCountdown: resolved.showCountdown,
    showStats: resolved.showStats,
    showSchedule: resolved.showSchedule,
    showSteps: resolved.showSteps,
    stepsTitle: resolved.stepsTitle,
    stepsSubtitle: resolved.stepsSubtitle,
    steps: resolved.steps,
    showCategories: resolved.showCategories,
    categoryNote: resolved.categoryNote,
    showContact: resolved.showContact,
    contactTitle: resolved.contactTitle,
    contactText: resolved.contactText,
    showSeries: resolved.showSeries,
    showFaq: resolved.showFaq,
  }))
  const [saving, setSaving] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  // Ganti event → formulir mengikuti pengaturan event itu.
  useEffect(() => {
    if (!event) return
    const r = resolveHomeConfig((state.homeConfigs ?? []).find((c) => c.eventId === event.id) ?? event.homeConfig, enabledCategoriesOf(event))
    setForm({
      heroTitle: r.heroTitle,
      heroText: r.heroText ?? '',
      ctaPrimaryLabel: r.ctaPrimaryLabel,
      ctaSecondaryLabel: r.ctaSecondaryLabel,
      showCountdown: r.showCountdown,
      showStats: r.showStats,
      showSchedule: r.showSchedule,
      showSteps: r.showSteps,
      stepsTitle: r.stepsTitle,
      stepsSubtitle: r.stepsSubtitle,
      steps: r.steps,
      showCategories: r.showCategories,
      categoryNote: r.categoryNote,
      showContact: r.showContact,
      contactTitle: r.contactTitle,
      contactText: r.contactText,
      showSeries: r.showSeries,
      showFaq: r.showFaq,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id])

  if (!event) return null

  const save = async () => {
    const steps = form.steps.map((s) => ({ title: s.title.trim(), text: s.text.trim() })).filter((s) => s.title && s.text)
    if (form.showSteps && steps.length === 0) { toast('Bagian Cara Ikut aktif tetapi langkahnya kosong — isi minimal satu langkah atau matikan bagiannya.', 'error'); return }
    const config: HomeConfig = {
      ...(form.heroTitle.trim() ? { heroTitle: form.heroTitle.trim() } : {}),
      ...(form.heroText.trim() ? { heroText: form.heroText.trim() } : {}),
      ...(form.ctaPrimaryLabel.trim() ? { ctaPrimaryLabel: form.ctaPrimaryLabel.trim() } : {}),
      ...(form.ctaSecondaryLabel.trim() ? { ctaSecondaryLabel: form.ctaSecondaryLabel.trim() } : {}),
      showCountdown: form.showCountdown,
      showStats: form.showStats,
      showSchedule: form.showSchedule,
      showSteps: form.showSteps,
      ...(form.stepsTitle.trim() ? { stepsTitle: form.stepsTitle.trim() } : {}),
      ...(form.stepsSubtitle.trim() ? { stepsSubtitle: form.stepsSubtitle.trim() } : {}),
      steps,
      showCategories: form.showCategories,
      ...(form.categoryNote.trim() ? { categoryNote: form.categoryNote.trim() } : {}),
      showContact: form.showContact,
      ...(form.contactTitle.trim() ? { contactTitle: form.contactTitle.trim() } : {}),
      ...(form.contactText.trim() ? { contactText: form.contactText.trim() } : {}),
      showSeries: form.showSeries,
      showFaq: form.showFaq,
    }
    setSaving(true)
    // ADAPTASI KOLISI: saveHomeConfig live (eventId, config|null) =>
    // Promise<ActionResult>; lt2 saveHomeConfig(config: HomeConfig) =>
    // void dan eventId dibawa di dalam config (sesuai arahan port).
    saveHomeConfig({ ...config, eventId: event.id })
    setSaving(false)
    toast('Tampilan Beranda disimpan.')
  }

  const toggleRow = (key: 'showCountdown' | 'showStats' | 'showSchedule' | 'showSteps' | 'showCategories' | 'showContact' | 'showSeries' | 'showFaq', label: string) => (
    <Toggle checked={form[key]} onChange={(v) => setForm({ ...form, [key]: v })} label={label} />
  )

  return (
    <Card>
      <SectionTitle
        title="Tampilan Beranda"
        subtitle="Atur judul, teks, tombol, dan bagian yang tampil di Beranda portal publik untuk event ini"
        action={
          <Select value={event.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-40" aria-label="Pilih event untuk pengaturan Beranda">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        }
      />
      <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium leading-relaxed text-emerald-800">Pengaturan ini tersimpan di server — tampil sama di semua perangkat peserta.</p>
      <div className="space-y-3">
        <Input label="Judul besar Beranda" value={form.heroTitle} onChange={(e) => setForm({ ...form, heroTitle: e.target.value })} placeholder="Lomba Foto Anak Laksha Tuah" hint="Kosongkan untuk kembali ke judul baku." />
        <div>
          <Textarea label="Teks pembuka di bawah judul" value={form.heroText} onChange={(e) => setForm({ ...form, heroText: e.target.value })} rows={3} placeholder="Kosongkan untuk memakai deskripsi event + rentang usia otomatis" />
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">Bila diisi, teks ini menggantikan paragraf pembuka Beranda apa adanya.</p>
          <div className="mt-2 rounded-[1.75rem] border border-[var(--line)] bg-white p-3.5 shadow-[var(--shadow-soft)]" aria-label="Pratinjau hero Beranda">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Pratinjau hero (persis yang tampil di Beranda)</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="chip bg-brand-700 text-white">Event Ke-{event.eventNumber}</span>
              <Badge tone={event.status === 'OPEN' ? 'green' : 'slate'}>{event.status === 'OPEN' ? 'Pendaftaran Dibuka' : event.status === 'ANNOUNCED' ? 'Pemenang Diumumkan' : event.status === 'CLOSED_JUDGING' ? 'Penjurian Berlangsung' : event.status === 'DRAFT' ? 'Segera Dibuka' : 'Event Berakhir'}</Badge>
              <span className="chip bg-gold-100 text-gold-800 ring-1 ring-gold-200">Tema: {event.theme}</span>
            </div>
            <p className="font-display mt-2 break-words text-[22px] font-extrabold leading-[1.08] text-slate-900">{migrateLegacyHomeText(form.heroTitle, enabledCategoriesOf(event)) || 'Lomba Foto Laksha Tuah'}</p>
            <p className="mt-1.5 max-w-xl break-words text-xs leading-relaxed text-slate-600">{homeHeroParagraph(event, form.heroText)}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="btn btn-primary px-3.5 py-2 text-[13px]">{event.status === 'OPEN' ? (form.ctaPrimaryLabel.trim() || 'Daftar Sekarang') : ctaForStatus(event.status)}</span>
              {event.status === 'OPEN' && <span className="btn btn-ghost px-3.5 py-2 text-[13px]">{form.ctaSecondaryLabel.trim() || 'Cek Status'}</span>}
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Label tombol utama" value={form.ctaPrimaryLabel} onChange={(e) => setForm({ ...form, ctaPrimaryLabel: e.target.value })} placeholder="Daftar Sekarang" />
          <Input label="Label tombol kedua" value={form.ctaSecondaryLabel} onChange={(e) => setForm({ ...form, ctaSecondaryLabel: e.target.value })} placeholder="Cek Status" />
        </div>

        <div className="rounded-xl border border-[var(--line)] p-3">
          <p className="text-xs font-bold text-slate-900">Bagian yang tampil di Beranda</p>
          <div className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {toggleRow('showCountdown', 'Hitung mundur penutupan')}
            {toggleRow('showStats', 'Statistik pendaftar & hadiah')}
            {toggleRow('showSchedule', 'Strip jadwal (buka/tutup/pengumuman)')}
            {toggleRow('showSteps', 'Cara Ikut Lomba')}
            {toggleRow('showCategories', 'Kategori Peserta')}
            {toggleRow('showContact', 'Kartu kontak bantuan')}
            {toggleRow('showSeries', 'Seri Event Laksha Tuah')}
            {toggleRow('showFaq', 'Sering Ditanyakan (FAQ)')}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Carousel, tab Paket, tab Hadiah, dan tab Syarat selalu tampil — isinya diatur dari menu masing-masing (Paket Pendaftaran, Daftar Hadiah, Manajemen Event).</p>
        </div>

        {form.showSteps && (
          <div className="rounded-xl border border-[var(--line)] p-3">
            <p className="text-xs font-bold text-slate-900">Langkah Cara Ikut</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <Input label="Judul bagian" value={form.stepsTitle} onChange={(e) => setForm({ ...form, stepsTitle: e.target.value })} />
              <Input label="Subjudul bagian" value={form.stepsSubtitle} onChange={(e) => setForm({ ...form, stepsSubtitle: e.target.value })} />
            </div>
            <div className="mt-2 space-y-2">
              {form.steps.map((s, i) => (
                <div key={i} className="rounded-lg bg-[var(--canvas)] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[11px] font-bold text-white">{i + 1}</span>
                    <Input aria-label={`Judul langkah ${i + 1}`} value={s.title} onChange={(e) => setForm({ ...form, steps: form.steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} placeholder="Judul langkah" className="flex-1" />
                    <button type="button" onClick={() => setForm({ ...form, steps: form.steps.filter((_, j) => j !== i) })} disabled={form.steps.length <= 1} aria-label={`Hapus langkah ${i + 1}`} className="app-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-slate-400 transition hover:border-rose-200 hover:text-rose-600 disabled:opacity-40">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <Textarea aria-label={`Isi langkah ${i + 1}`} value={s.text} onChange={(e) => setForm({ ...form, steps: form.steps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} rows={2} placeholder="Penjelasan singkat langkah ini" className="mt-2" />
                </div>
              ))}
            </div>
            {form.steps.length < 6 && (
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => setForm({ ...form, steps: [...form.steps, { title: '', text: '' }] })}>
                <Plus size={13} /> Tambah langkah
              </Button>
            )}
          </div>
        )}

        {form.showCategories && (
          <div>
            <Textarea label="Catatan di bawah kartu Kategori" value={form.categoryNote} onChange={(e) => setForm({ ...form, categoryNote: e.target.value })} rows={3} />
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">Catatan tampil persis seperti ditulis, di bawah kartu kategori (Baby, Kids, Open).</p>
          </div>
        )}

        {form.showContact && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Judul kartu kontak" value={form.contactTitle} onChange={(e) => setForm({ ...form, contactTitle: e.target.value })} />
            <Input label="Teks kartu kontak" value={form.contactText} onChange={(e) => setForm({ ...form, contactText: e.target.value })} />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
          <Button disabled={saving} onClick={() => void save()}>{saving ? 'Menyimpan…' : 'Simpan Tampilan Beranda'}</Button>
          <Button variant="ghost" onClick={() => setResetOpen(true)}><RotateCcw size={14} /> Kembalikan ke tampilan baku</Button>
          {isCustom
            ? <span className="text-[11px] text-slate-400">Event ini memakai pengaturan Beranda kustom.</span>
            : <span className="text-[11px] text-slate-400">Event ini masih memakai tampilan baku — formulir di atas menampilkan nilai bakunya.</span>}
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Kembalikan Beranda ke tampilan baku?"
        message={`Semua pengaturan tampilan Beranda Event Ke-${event.eventNumber} (judul, teks, saklar bagian, langkah Cara Ikut, catatan, dan teks kontak) akan dihapus dan Beranda kembali seperti tampilan baku. Isi event, paket, dan hadiah tidak berubah.`}
        confirmLabel="Ya, kembalikan"
        danger
        onConfirm={() => {
          setResetOpen(false)
          // ADAPTASI KOLISI: reset live = saveHomeConfig(event.id, null);
          // padanan lt2 adalah restoreHomeConfig(eventId) (sinkron) yang
          // menulis ulang config baku event itu.
          restoreHomeConfig(event.id)
          toast('Tampilan Beranda dipulihkan ke default.')
        }}
      />
    </Card>
  )
}

export function Konten() {
  const {
    state, addHomeSlide, deleteHomeSlide, moveHomeSlide, setHomeSlideActive,
    saveFaqItem, deleteFaqItem, moveFaqItem, setTestimonialStatus, deleteTestimonial,
  } = useStore()
  const toast = useToast()
  const location = useLocation()
  const deep = parseDeepLink(location.search)
  const [tab, setTab] = useTabDariUrl(['beranda', 'carousel', 'faq', 'testimoni'] as const, 'beranda')
  useFokusSorot(deep.fokus)
  const deepDone = useRef(false)
  useEffect(() => { if (!deepDone.current && deep.aksi === 'tambah-faq') { deepDone.current = true; openFaqForm() } })
  const fileRef = useRef<HTMLInputElement>(null)
  const [alt, setAlt] = useState('')
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteSlide, setDeleteSlide] = useState<HomeSlide | null>(null)
  const [faqFormOpen, setFaqFormOpen] = useState(false)
  const [editingFaq, setEditingFaq] = useState<FaqItem | null>(null)
  const [faqQuestion, setFaqQuestion] = useState('')
  const [faqAnswer, setFaqAnswer] = useState('')
  const [deleteFaq, setDeleteFaq] = useState<FaqItem | null>(null)
  const [deleteTesti, setDeleteTesti] = useState<TestimonialItem | null>(null)
  // ADAPTASI: pratinjau slide unggahan (imageKey IndexedDB) diselesaikan
  // lewat resolveArtwork; slide builtin memakai imageUrl langsung.
  const [slidePreviews, setSlidePreviews] = useState<Record<string, string>>({})
  const slideSrc = (s: HomeSlide) =>
    s.imageUrl ?? s.url ?? (s.builtin ? BUILTIN_SRC[s.builtin] : undefined) ?? slidePreviews[s.id] ?? ''

  // ADAPTASI: live memakai api.listAllTestimonials via react-query; di lt2
  // testimoni dibaca dari store yang sudah terhidrasi.
  const testimonials: TestimonialItem[] = [...(state.testimonials ?? [])]
  const pendingCount = testimonials.filter((t) => t.status === 'PENDING').length

  // ADAPTASI: sebagian aksi lt2 sinkron void (setTestimonialStatus) dan
  // sebagian async ActionResult (move/set slide & FAQ) — run() menormalkan
  // keduanya; tidak ada invalidateQueries karena state store reaktif.
  // Pesan fallback hanya terpakai untuk aksi sinkron (status testimoni).
  const run = async (id: string, fn: () => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string } | void) => {
    setBusyId(id)
    const res = (await fn()) ?? { ok: true, message: 'Status testimoni diperbarui.' }
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const onUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast('Format gambar harus JPG, PNG, atau WEBP.', 'error'); return }
    if (file.size > 10 * 1024 * 1024) { toast('Ukuran gambar maksimal 10 MB.', 'error'); return }
    setUploading(true)
    try {
      const dataUrl = await readFileAsDataURL(file)
      const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl)
      if (!match) throw new Error('Format gambar tidak dikenal.')
      const res = await addHomeSlide(
        { dataBase64: match[2] ?? '', mimeType: match[1] ?? 'image/png' },
        alt.trim() || 'Gambar carousel Beranda',
      )
      toast(res.message, res.ok ? 'success' : 'error')
      if (res.ok) setAlt('')
    } catch {
      toast('Gagal membaca berkas gambar.', 'error')
    } finally {
      setUploading(false)
    }
  }

  const openFaqForm = (f?: FaqItem) => {
    setEditingFaq(f ?? null)
    setFaqQuestion(f?.question ?? '')
    setFaqAnswer(f?.answer ?? '')
    setFaqFormOpen(true)
  }

  // Review 2026-12-10 (akar triplikasi, sama seperti Beranda): FAQ
  // disimpan PER EVENT — daftar ini dulu menampilkan FAQ SEMUA event
  // sehingga tiap pertanyaan berulang sekali per event. Konten mengelola
  // FAQ event aktif saja (event TEST tetap terlihat di sini karena ini
  // halaman staf, bukan publik).
  const faqEventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const faqEventNumber = state.events.find((e) => e.id === faqEventId)?.eventNumber
  const faqs = dedupeFaqItems(
    [...(state.faqItems ?? state.faqs ?? [])].filter((f) => f.eventId == null || f.eventId === faqEventId),
  ).sort((a, b) => a.sortOrder - b.sortOrder)

  const submitFaq = async () => {
    if (!faqQuestion.trim() || !faqAnswer.trim()) { toast('Pertanyaan dan jawaban wajib diisi.', 'error'); return }
    // ADAPTASI KOLISI: saveFaqItem live ({id?, question, answer,
    // isActive}) => Promise<ActionResult>; lt2 (item: FaqItem) => void —
    // FaqItem lengkap dibangun di sini (id, sortOrder, eventId). Event
    // pemilik = event aktif (FAQ lt2 per-event, bukan global seperti live).
    const res = await saveFaqItem({
      id: editingFaq?.id ?? uid('faq'),
      eventId: editingFaq?.eventId ?? faqEventId,
      question: faqQuestion.trim(),
      answer: faqAnswer.trim(),
      sortOrder: editingFaq?.sortOrder ?? (faqs.reduce((m, f) => Math.max(m, f.sortOrder), 0) + 1),
      isActive: editingFaq?.isActive ?? true,
    })
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) setFaqFormOpen(false)
  }

  const slides = [...(state.homeSlides ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)

  useEffect(() => {
    let alive = true
    const load = async () => {
      const next: Record<string, string> = {}
      for (const s of slides) {
        if (s.imageUrl || s.url || s.builtin) continue
        const url = await resolveArtwork(s.imageKey)
        if (url) next[s.id] = url
      }
      if (alive) setSlidePreviews(next)
    }
    void load()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.homeSlides])

  return (
    <div className="space-y-3">
      <p className="px-1 text-xs font-medium text-slate-500">
        Banner pengumuman di Beranda diatur di{' '}
        <Link to="/owner/pengumuman" className="font-bold text-brand-700 underline">Pengumuman</Link>.
      </p>
      <PanelTabs ariaLabel="Bagian konten" active={tab} onChange={(id) => setTab(id as typeof tab)} tabs={[
        { id: 'beranda', label: 'Beranda', icon: Home, hint: 'Judul & bagian tampil' },
        { id: 'carousel', label: 'Carousel', icon: Images, badge: slides.length ? String(slides.length) : undefined, hint: 'Gambar berputar' },
        { id: 'faq', label: 'FAQ', icon: HelpCircle, badge: faqs.length ? String(faqs.length) : undefined, hint: 'Sering ditanyakan' },
        { id: 'testimoni', label: 'Testimoni', icon: MessagesSquare, badge: pendingCount > 0 ? String(pendingCount) : undefined, hint: 'Moderasi kiriman' },
      ]} />
      <div className={tab === 'beranda' ? '' : 'hidden'}>
      <HomeSettingsCard />
      </div>
      <div className={tab === 'carousel' ? '' : 'hidden'}>
      <Card dense>
        <SectionTitle dense title="Gambar Carousel Beranda" subtitle="Tampil penuh 3:2 dengan putar otomatis 4 detik — tambah, susun ulang, sembunyikan, atau hapus" />
        <div className="space-y-1.5">
          {slides.map((s, i) => (
            <div key={s.id} className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-2 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <img src={slideSrc(s)} alt={s.alt} className={`aspect-[3/2] w-16 shrink-0 rounded-lg object-cover sm:w-20 ${slideVisible(s) ? '' : 'opacity-40 grayscale'}`} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-xs font-semibold leading-snug text-slate-800">{s.alt}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                    Urutan {i + 1} dari {slides.length} · {s.builtin ? 'Ilustrasi bawaan' : 'Unggahan Owner'} · {slideVisible(s) ? 'Tampil' : 'Disembunyikan'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
                <button onClick={() => void run(s.id, () => moveHomeSlide(s.id, 'UP'))} disabled={i === 0 || busyId === s.id} aria-label={`Naikkan gambar ${i + 1}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
                  <ArrowUp size={14} />
                </button>
                <button onClick={() => void run(s.id, () => moveHomeSlide(s.id, 'DOWN'))} disabled={i === slides.length - 1 || busyId === s.id} aria-label={`Turunkan gambar ${i + 1}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
                  <ArrowDown size={14} />
                </button>
                <button onClick={() => void run(s.id, () => setHomeSlideActive(s.id, !slideVisible(s)))} disabled={busyId === s.id} aria-label={`${slideVisible(s) ? 'Sembunyikan' : 'Tampilkan'} gambar ${i + 1}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700">
                  {slideVisible(s) ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button onClick={() => setDeleteSlide(s)} aria-label={`Hapus gambar ${i + 1}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-400 transition hover:border-rose-200 hover:text-rose-600">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
          {slides.length === 0 && <EmptyState icon={<Images size={26} />} title="Belum ada gambar carousel" description="Unggah gambar pertama lewat formulir di bawah — gambar tampil berputar di hero Beranda." />}
        </div>
        <div className="mt-2.5 flex flex-col gap-2 rounded-xl bg-[var(--canvas)] p-2.5 sm:flex-row sm:items-end">
          <Input label="Keterangan gambar baru (alt)" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Contoh: Anak-anak memotret di studio" className="flex-1" />
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void onUpload(e)} aria-label="Pilih gambar carousel baru" />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading}>
            <ImagePlus size={15} /> {uploading ? 'Mengunggah…' : 'Unggah gambar baru'}
          </Button>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Gunakan gambar lanskap 3:2 agar tampil utuh tanpa terpotong, sama seperti tiga gambar bawaan.</p>
      </Card>
      </div>
      <div className={tab === 'faq' ? '' : 'hidden'}>
      <Card dense>
        <SectionTitle
          dense
          title="Sering Ditanyakan (FAQ)"
          subtitle={`FAQ Event Ke-${faqEventNumber ?? '-'} — tampil di tab Info Beranda`}
          action={<span data-fokus="tambah-faq"><Button size="sm" onClick={() => openFaqForm()}><Plus size={14} /> Tambah FAQ</Button></span>}
        />
        <div className="space-y-1.5">
          {faqs.map((f, i) => (
            <div key={f.id} className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-2.5 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-bold text-slate-900">{f.question}</p>
                <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">{f.answer}</p>
                {!f.isActive && <Badge tone="slate">Disembunyikan</Badge>}
              </div>
              <div className="flex items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2 sm:shrink-0 sm:border-t-0 sm:pt-0">
                <button onClick={() => void run(f.id, () => moveFaqItem(f.id, 'UP'))} disabled={i === 0 || busyId === f.id} aria-label={`Naikkan FAQ ${f.question}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40"><ArrowUp size={14} /></button>
                <button onClick={() => void run(f.id, () => moveFaqItem(f.id, 'DOWN'))} disabled={i === faqs.length - 1 || busyId === f.id} aria-label={`Turunkan FAQ ${f.question}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40"><ArrowDown size={14} /></button>
                <Button size="sm" variant="ghost" onClick={() => openFaqForm(f)}>Edit</Button>
                <button onClick={() => setDeleteFaq(f)} aria-label={`Hapus FAQ ${f.question}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-400 transition hover:border-rose-200 hover:text-rose-600"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
          {faqs.length === 0 && <EmptyState icon={<HelpCircle size={26} />} title="Belum ada FAQ untuk event ini" description="Tambah pertanyaan pertama lewat tombol Tambah FAQ — tampil di tab Info Beranda." />}
        </div>
      </Card>
      </div>
      <div className={tab === 'testimoni' ? '' : 'hidden'}>
      <Card dense>
        <SectionTitle
          dense
          title="Moderasi Testimoni"
          subtitle="Testimoni kiriman publik mulai sebagai menunggu persetujuan — hanya yang disetujui yang tampil"
          action={pendingCount > 0 ? <Badge tone="amber">{pendingCount} menunggu</Badge> : undefined}
        />
        {testimonials.length === 0 ? (
          <EmptyState icon={<MessagesSquare size={26} />} title="Belum ada testimoni masuk" description="Testimoni yang dikirim peserta dari halaman Testimoni akan muncul di sini untuk disetujui, disembunyikan, atau dihapus." />
        ) : (
          <div className="space-y-1.5">
            {testimonials.map((t) => (
              <div key={t.id} className="rounded-xl border border-[var(--line)] p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-sm font-bold text-slate-900"><Star size={13} className="text-gold-500" /> {t.name}</span>
                  <span className="text-[11px] text-slate-400">{t.role} · {t.eventLabel} · {formatDate(t.createdAt)}</span>
                  <Badge tone={t.status === 'APPROVED' ? 'green' : t.status === 'PENDING' ? 'amber' : 'slate'}>
                    {t.status === 'APPROVED' ? 'Tampil' : t.status === 'PENDING' ? 'Menunggu persetujuan' : 'Disembunyikan'}
                  </Badge>
                </div>
                {t.quote?.trim() || t.mediaType ? <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">“{t.quote}”</p> : <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">Testimoni kosong (tanpa isi) — disembunyikan dari publik sampai dilengkapi/dihapus.</p>}
                {t.mediaType && (
                  <TestimonialMedia testimonialId={t.id} mediaType={t.mediaType} alt={`Media testimoni ${t.name}`} withSession className="mt-2 h-48 w-full max-w-sm overflow-hidden rounded-xl bg-slate-100" />
                )}
                {t.postUrl && (
                  <a href={t.postUrl} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-brand-700 underline">
                    <ExternalLink size={12} /> Lihat postingan di akun pemenang
                  </a>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.status !== 'APPROVED' && (
                    <span className="flex flex-col items-start gap-0.5">
                      <Button size="sm" onClick={() => void run(t.id, () => setTestimonialStatus(t.id, 'APPROVED'))} disabled={busyId === t.id || !t.name?.trim() || !(t.quote?.trim() || t.mediaType)}><Check size={13} /> Setujui & tampilkan</Button>
                      {(!t.name?.trim() || !(t.quote?.trim() || t.mediaType)) && <span className="text-[10px] text-slate-400">Lengkapi nama + isi/media dulu untuk menyetujui</span>}
                    </span>
                  )}
                  {t.status !== 'HIDDEN' && (
                    <Button size="sm" variant="ghost" onClick={() => void run(t.id, () => setTestimonialStatus(t.id, 'HIDDEN'))} disabled={busyId === t.id}><EyeOff size={13} /> Sembunyikan</Button>
                  )}
                  {t.status === 'HIDDEN' && (
                    <Button size="sm" variant="ghost" onClick={() => void run(t.id, () => setTestimonialStatus(t.id, 'PENDING'))} disabled={busyId === t.id}>Kembalikan ke menunggu</Button>
                  )}
                  <Button size="sm" variant="danger" onClick={() => setDeleteTesti(t)}><Trash2 size={13} /> Hapus</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      </div>
      <Modal open={faqFormOpen} onClose={() => setFaqFormOpen(false)} title={editingFaq ? 'Edit FAQ' : 'Tambah FAQ'}>
        <div className="space-y-3">
          <Input label="Pertanyaan" value={faqQuestion} onChange={(e) => setFaqQuestion(e.target.value)} placeholder="Contoh: Apakah foto lama boleh dipakai?" />
          <Textarea label="Jawaban" value={faqAnswer} onChange={(e) => setFaqAnswer(e.target.value)} placeholder="Tulis jawaban yang jelas untuk peserta…" rows={4} />
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setFaqFormOpen(false)}>Batal</Button>
            <Button className="flex-1" onClick={() => void submitFaq()}>{editingFaq ? 'Simpan perubahan' : 'Tambah FAQ'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteSlide}
        onClose={() => setDeleteSlide(null)}
        title="Hapus gambar carousel ini?"
        message="Gambar akan hilang dari carousel Beranda."
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteSlide) return
          const res = await deleteHomeSlide(deleteSlide.id)
          toast(res.message, res.ok ? 'success' : 'error')
          if (res.ok) setDeleteSlide(null)
        }}
      />
      <ConfirmDialog
        open={!!deleteFaq}
        onClose={() => setDeleteFaq(null)}
        title="Hapus item FAQ ini?"
        message={deleteFaq ? `"${deleteFaq.question}" akan hilang dari Beranda.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteFaq) return
          const res = await deleteFaqItem(deleteFaq.id)
          toast(res.message, res.ok ? 'success' : 'error')
          if (res.ok) setDeleteFaq(null)
        }}
      />
      <ConfirmDialog
        open={!!deleteTesti}
        onClose={() => setDeleteTesti(null)}
        title="Hapus testimoni ini?"
        message={deleteTesti ? `Testimoni dari ${deleteTesti.name} akan dihapus permanen${deleteTesti.mediaType ? ' beserta foto/videonya di Telegram' : ''}.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteTesti) return
          const res = await deleteTestimonial(deleteTesti.id)
          toast(res.message, res.ok ? 'success' : 'error')
          setDeleteTesti(null)
        }}
      />
    </div>
  )
}
