import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Award, CalendarDays, ChevronLeft, ChevronRight, Copy, Check, Gift, Info, ListChecks, Megaphone, Sparkles, Ticket, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Modal, SectionTitle, useToast } from '../../components/ui'
import { resolveArtwork } from '../../lib/assetStore'
import { CRITERIA, ctaForStatus, formatDate, OFFICIAL_IG, OFFICIAL_WA, OFFICIAL_WA_LINK, REQUIREMENTS, rupiah } from '../../lib/utils'
import type { CatalogPackage } from '../../types'

const EVENT_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Segera hadir',
  OPEN: 'Pendaftaran dibuka',
  CLOSED_JUDGING: 'Penjurian berlangsung',
  ANNOUNCED: 'Pemenang diumumkan',
  ARCHIVED: 'Event selesai',
}

const ctaTarget = (status: string) => {
  if (status === 'OPEN') return '/public/daftar'
  if (status === 'ANNOUNCED' || status === 'ARCHIVED') return '/public/pemenang'
  if (status === 'CLOSED_JUDGING') return '/public/galeri'
  return '/public/daftar'
}

/** Angka statistik yang menghitung naik (0 → target) saat halaman dibuka. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target)
      return
    }
    let raf = 0
    const start = performance.now()
    const duration = 900
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration)
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    setValue(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return value
}

function useCountdown(target: string) {
  const calc = () => Math.max(0, new Date(target).getTime() - Date.now())
  const [remaining, setRemaining] = useState(calc)
  useEffect(() => {
    const id = window.setInterval(() => setRemaining(calc()), 1000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])
  const totalSeconds = Math.floor(remaining / 1000)
  return {
    closed: remaining <= 0,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}

export function Beranda() {
  const { state } = useStore()
  const toast = useToast()
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const homeConfig = event ? state.homeConfigs.find((c) => c.eventId === event.id) ?? null : null
  const sec = (id: string) => homeConfig?.sections[id] !== false

  const [slideIndex, setSlideIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [slideUrls, setSlideUrls] = useState<Record<string, string>>({})
  const [detailPkg, setDetailPkg] = useState<CatalogPackage | null>(null)
  const [faqOpen, setFaqOpen] = useState<string | null>(null)
  const touchX = useRef<number | null>(null)

  const regs = useMemo(() => event ? state.registrations.filter((r) => r.eventId === event.id) : [], [event, state.registrations])
  const approvedRegs = useMemo(() => regs.filter((r) => r.status !== 'PENDING_VERIFY' && r.status !== 'REJECTED'), [regs])
  const winnersCount = event ? state.winners.filter((w) => w.eventId === event.id).length : 0
  const totalPhotos = approvedRegs.reduce((sum, r) => sum + r.photos.length, 0)
  const totalRegs = useCountUp(regs.length)
  const totalWinners = useCountUp(winnersCount)
  const totalPhotosCount = useCountUp(totalPhotos)
  const countdown = useCountdown(event?.closeDate ?? '')

  const now = Date.now()
  const announcements = useMemo(() => event
    ? state.announcements.filter((a) => a.eventId === event.id
      && (!a.startAt || new Date(a.startAt).getTime() <= now)
      && (!a.endAt || new Date(a.endAt).getTime() >= now))
    : [], [event, state.announcements, now])

  const slides = useMemo(() => event
    ? state.homeSlides.filter((s) => s.eventId === event.id && s.visible).sort((a, b) => a.sortOrder - b.sortOrder)
    : [], [event, state.homeSlides])

  // Foto fallback carousel: foto peserta terverifikasi (maks 3) bila belum ada slide.
  const fallbackPhotos = useMemo(() => approvedRegs.flatMap((r) => r.photos.map((p) => ({ src: p.rawPhotoUrl, alt: r.childFullName }))).slice(0, 3), [approvedRegs])
  const carouselImages = useMemo(() => {
    // Slide builtin memakai imageUrl relatif (public/slides/*.webp) —
    // langsung dipakai; slide unggahan Owner memakai imageKey (assetStore).
    if (slides.length > 0) return slides.map((s) => ({ src: s.imageUrl || slideUrls[s.imageKey] || '', alt: s.alt || 'Slide beranda' }))
    return fallbackPhotos
  }, [slides, slideUrls, fallbackPhotos])

  useEffect(() => {
    let alive = true
    void (async () => {
      const entries: Record<string, string> = {}
      for (const s of slides) {
        if (s.imageUrl) continue
        const url = await resolveArtwork(s.imageKey)
        if (url) entries[s.imageKey] = url
      }
      if (alive) setSlideUrls(entries)
    })()
    return () => { alive = false }
  }, [slides])

  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    if (reducedMotion || paused || carouselImages.length <= 1) return
    const id = window.setInterval(() => {
      if (!document.hidden) setSlideIndex((i) => (i + 1) % carouselImages.length)
    }, 4000)
    return () => window.clearInterval(id)
  }, [reducedMotion, paused, carouselImages.length])

  if (!event) return null
  const catalogPackages = state.eventPackages
    .filter((p) => p.eventId === event.id && p.active)
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const groups = useMemo(() => {
    const order = ['Reguler', 'Promo Anti Zonk']
    const map = new Map<string, CatalogPackage[]>()
    for (const p of catalogPackages) {
      const list = map.get(p.group) ?? []
      list.push(p)
      map.set(p.group, list)
    }
    return [...map.entries()].sort((a, b) => {
      const ai = order.indexOf(a[0]); const bi = order.indexOf(b[0])
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    })
  }, [catalogPackages])
  const prizes = state.prizes.filter((p) => p.eventId === event.id).sort((a, b) => a.sortOrder - b.sortOrder)
  const faqItems = state.faqItems.filter((f) => f.eventId === event.id).sort((a, b) => a.sortOrder - b.sortOrder)
  const ctaLabel = homeConfig?.ctaLabel || ctaForStatus(event.status)
  const heroTitle = homeConfig?.heroTitle || event.title
  const heroText = homeConfig?.heroText || event.description
  const howToSteps = homeConfig?.howToSteps?.length ? homeConfig.howToSteps : ['Pilih paket pendaftaran', 'Isi data anak', 'Unggah foto', 'Lakukan pembayaran']
  const galleryPhotos = approvedRegs.flatMap((r) => r.photos.map((p) => ({ src: p.rawPhotoUrl, alt: r.childFullName }))).slice(0, 6)
  const approvedTestimonials = state.testimonials.filter((t) => t.eventId === event.id && t.status === 'APPROVED')

  const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX; setPaused(true) }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current !== null && carouselImages.length > 1) {
      const dx = e.changedTouches[0].clientX - touchX.current
      if (Math.abs(dx) > 40) setSlideIndex((i) => (i + (dx < 0 ? 1 : -1) + carouselImages.length) % carouselImages.length)
    }
    touchX.current = null
    setPaused(false)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {announcements.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          {announcements.map((a) => (
            <p key={a.id} className="flex items-start gap-2 text-sm text-amber-900">
              <Megaphone size={16} className="mt-0.5 shrink-0" />
              <span><strong>{a.title}:</strong> {a.body}</span>
            </p>
          ))}
        </div>
      )}

      {sec('hero') && (
        <Card className="!p-0 overflow-hidden">
          {carouselImages.length > 0 && (
            <div
              className="relative aspect-[3/2] w-full overflow-hidden bg-slate-100"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              {carouselImages.map((img, i) => (
                <img
                  key={img.src + i}
                  src={img.src}
                  alt={img.alt}
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${i === slideIndex ? 'opacity-100' : 'opacity-0'}`}
                />
              ))}
              {carouselImages.length > 1 && (
                <>
                  <button
                    onClick={() => setSlideIndex((i) => (i - 1 + carouselImages.length) % carouselImages.length)}
                    aria-label="Slide sebelumnya"
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-900/50 p-2 text-white hover:bg-slate-900/75"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    onClick={() => setSlideIndex((i) => (i + 1) % carouselImages.length)}
                    aria-label="Slide berikutnya"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-slate-900/50 p-2 text-white hover:bg-slate-900/75"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5">
                    {carouselImages.map((img, i) => (
                      <button
                        key={img.src + i}
                        onClick={() => setSlideIndex(i)}
                        aria-label={`Ke slide ${i + 1}`}
                        className={`h-1.5 rounded-full transition-all ${i === slideIndex ? 'w-6 bg-white' : 'w-2.5 bg-white/60'}`}
                      />
                    ))}
                  </div>
                  <span className="absolute bottom-2 right-2 rounded-full bg-slate-900/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                    {`${slideIndex + 1} / ${carouselImages.length}`}
                  </span>
                </>
              )}
            </div>
          )}
          <div className="border-b border-[var(--line)] px-6 py-8 md:px-9 md:py-10">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-brand-700">Event Ke-{event.eventNumber}</span>
              <Badge tone={event.status === 'OPEN' ? 'green' : 'slate'}>{EVENT_STATUS_LABEL[event.status] ?? event.status.replace(/_/g, ' ')}</Badge>
            </div>
            <h1 className="mt-3 max-w-3xl font-display text-3xl font-bold leading-[1.08] tracking-tight text-slate-900 md:text-5xl">{heroTitle}</h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 md:text-base">{heroText}</p>
            <div className="mt-6 flex flex-wrap items-center gap-5">
              {event.status === 'DRAFT' ? (
                <span className="btn-primary opacity-60">{ctaLabel}</span>
              ) : (
                <Link to={ctaTarget(event.status)} className="btn-primary">{ctaLabel} <ArrowRight size={16} /></Link>
              )}
              <Link to="/public/status" className="text-sm font-semibold text-slate-700 transition hover:text-brand-600">Cek Status →</Link>
            </div>
            {event.status === 'OPEN' && (
              <div className="mt-6 rounded-xl bg-brand-50 px-4 py-3">
                <p className="text-xs font-semibold text-brand-700">Pendaftaran ditutup dalam</p>
                {countdown.closed ? (
                  <p className="mt-1 text-sm font-bold text-slate-900">Pendaftaran sudah ditutup</p>
                ) : (
                  <p className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900">
                    {countdown.days} hari · {countdown.hours} jam · {countdown.minutes} mnt · {countdown.seconds} dtk
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">Tutup {formatDate(event.closeDate)} · Pengumuman {formatDate(event.announcementDate)}</p>
              </div>
            )}
          </div>
          <div className="grid divide-y divide-[var(--line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-6 py-4 md:px-9">
              <p className="text-[11px] font-semibold text-slate-500">Tema</p>
              <p className="mt-1 font-display text-lg font-bold text-slate-900">{event.theme}</p>
            </div>
            <div className="px-6 py-4 md:px-9">
              <p className="text-[11px] font-semibold text-slate-500">Tutup pendaftaran</p>
              <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarDays size={15} className="text-brand-500" />{formatDate(event.closeDate)}</p>
            </div>
            <div className="px-6 py-4 md:px-9">
              <p className="text-[11px] font-semibold text-slate-500">Pengumuman</p>
              <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900"><Sparkles size={15} className="text-brand-500" />{formatDate(event.announcementDate)}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Pendaftar', value: totalRegs, icon: Users },
          { label: 'Foto peserta', value: totalPhotosCount, icon: Gift },
          { label: 'Pemenang', value: totalWinners, icon: Award },
        ].map((s) => (
          <Card key={s.label} className="!p-4 text-center">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><s.icon size={17} /></span>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900">{s.value}</p>
            <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
          </Card>
        ))}
      </div>

      <div className="sticky top-14 z-20 -mx-1 overflow-x-auto rounded-xl border border-[var(--line)] bg-white/95 px-1 py-1 shadow-sm backdrop-blur">
        <div className="flex gap-1">
          {[
            { id: 'info', label: 'Info' },
            { id: 'paket', label: 'Paket' },
            { id: 'hadiah', label: 'Hadiah' },
            { id: 'syarat', label: 'Syarat' },
          ].map((t) => (
            <a key={t.id} href={`#${t.id}`} className="flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-center text-sm font-semibold text-slate-600 hover:bg-brand-50 hover:text-brand-700">{t.label}</a>
          ))}
        </div>
      </div>

      {sec('howTo') && (
        <Card>
          <SectionTitle title="Cara ikut" subtitle="Empat langkah mudah" />
          <ol className="space-y-2.5">
            {howToSteps.map((step, i) => (
              <li key={`${i}-${step}`} className="flex items-center gap-3 text-sm text-slate-700">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          {homeConfig?.categoryNote && <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">{homeConfig.categoryNote}</p>}
        </Card>
      )}

      {sec('packages') && (
        <Card>
          <div id="paket" className="scroll-mt-28" />
          <SectionTitle title="Paket pendaftaran" subtitle="1 pendaftar = 1 nomor peserta, berlaku untuk semua foto dalam paket" />
          {groups.map(([group, pkgs]) => (
            <div key={group} className="mb-4 last:mb-0">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{group}</p>
              <div className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)]">
                {pkgs.map((p) => {
                  return (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3.5">
                      <button onClick={() => setDetailPkg(p)} className="min-w-0 flex-1 text-left">
                        <span className="block text-sm font-semibold text-slate-800">{p.name}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{p.photoQuota} foto{p.trophyText ? ` · ${p.trophyText}` : ''}{p.featured ? ' · Paling dipilih' : ''}</span>
                        <span className="mt-0.5 block text-xs font-medium text-brand-600">Lihat detail paket →</span>
                      </button>
                      <span className="font-display text-lg font-bold text-brand-600">{rupiah(p.price)}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span><strong>Anak kembar — daftarkan sebagai satu.</strong> Anak kembar cukup satu pendaftaran: satu paket, satu nomor peserta, satu kuota foto, dan satu harga. Isi nama anak kedua di kolom kembar pada formulir pendaftaran.</span>
          </p>
          <p className="mt-3 text-xs text-slate-500">{totalRegs} pendaftar tercatat pada event ini. Utamakan foto original tanpa AI, stiker, atau kolase.</p>
        </Card>
      )}

      {sec('prizes') && prizes.length > 0 && (
        <Card>
          <div id="hadiah" className="scroll-mt-28" />
          <SectionTitle title="Hadiah" subtitle="Hadiah per predikat" />
          <div className="space-y-2">
            {prizes.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{p.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[p.trophyText, p.certificate, p.scope !== 'Semua' ? `Kategori ${p.scope}` : null].filter(Boolean).join(' · ')}
                    {p.kind === 'Medali' && p.medalMaterial ? ` · ${p.medalMaterial}${p.medalFinish ? ` ${p.medalFinish}` : ''}` : ''}
                    {p.kind === 'Emas' && p.goldGrams ? ` · ${p.goldGrams} gram` : ''}
                  </p>
                </div>
                {p.cash > 0 && <span className="font-display text-base font-bold text-brand-600">{rupiah(p.cash)}</span>}
              </div>
            ))}
          </div>
          {event.isGiveawayActive && <p className="mt-3 text-xs text-slate-500">Juga ada {event.giveawayTitle} untuk peserta yang beruntung.</p>}
        </Card>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        {sec('requirements') && (
          <Card>
            <div id="syarat" className="scroll-mt-28" />
            <SectionTitle title="Syarat Lomba" subtitle="Pastikan foto memenuhi ketentuan berikut" />
            <ul className="space-y-3">
              {REQUIREMENTS.map((r, i) => (
                <li key={i} className="flex gap-3 text-sm text-slate-600">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">{i + 1}</span>
                  {r}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {sec('criteria') && (
          <Card>
            <SectionTitle title="Kriteria Penilaian" subtitle="12 poin yang menjadi acuan juri" />
            <ol className="space-y-3">
              {CRITERIA.map((c, i) => (
                <li key={i} className="flex gap-3 text-sm text-slate-600">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">{i + 1}</span>
                  {c}
                </li>
              ))}
            </ol>
            <div className="mt-6 rounded-xl bg-brand-50 p-4 text-sm text-brand-900">
              <p className="flex items-center gap-2 font-semibold"><Ticket size={16} /> Punya kupon dari event sebelumnya?</p>
              <p className="mt-1 text-xs leading-relaxed text-brand-800">Golden Ticket dan Voucher dari event sebelumnya bisa dipakai saat pendaftaran. Masukkan kodenya di langkah pembayaran — diskon dihitung otomatis sesuai ketentuan kupon.</p>
            </div>
          </Card>
        )}
      </div>

      {announcements.length > 0 && (
        <Card>
          <SectionTitle title="Pengumuman" subtitle="Info terbaru dari panitia" />
          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={a.id} className="rounded-xl border border-[var(--line)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <Badge tone={a.kind === 'urgent' ? 'red' : a.kind === 'pemenang' ? 'amber' : 'blue'}>{a.kind}</Badge>
                  <p className="text-sm font-semibold text-slate-800">{a.title}</p>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{a.body}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div id="info" className="scroll-mt-28" />
        <SectionTitle title="Pertanyaan umum" subtitle="Jawaban atas pertanyaan yang sering ditanyakan" />
        {faqItems.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada pertanyaan umum untuk event ini.</p>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {faqItems.map((f) => (
              <div key={f.id}>
                <button onClick={() => setFaqOpen(faqOpen === f.id ? null : f.id)} aria-expanded={faqOpen === f.id} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span className="text-sm font-semibold text-slate-800">{f.question}</span>
                  <ChevronRight size={16} className={`shrink-0 text-slate-400 transition-transform ${faqOpen === f.id ? 'rotate-90' : ''}`} />
                </button>
                {faqOpen === f.id && <p className="pb-3 text-sm leading-relaxed text-slate-600">{f.answer}</p>}
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900">
          <strong>Anak kembar — daftarkan sebagai satu.</strong> Satu pendaftaran untuk anak kembar: satu paket, satu nomor peserta, satu kuota foto, dan satu harga. Nama anak kedua ditulis di kolom kembar saat mengisi data anak.
        </p>
      </Card>

      {sec('gallery') && galleryPhotos.length > 0 && (
        <Card>
          <SectionTitle title="Galeri peserta" subtitle="Sebagian foto peserta terverifikasi" action={<Link to="/public/galeri" className="text-sm font-semibold text-brand-600">Lihat semua →</Link>} />
          <div className="grid grid-cols-3 gap-2">
            {galleryPhotos.map((p, i) => (
              <img key={p.src + i} src={p.src} alt={p.alt} className="aspect-square w-full rounded-xl object-cover" />
            ))}
          </div>
        </Card>
      )}

      {sec('testimonials') && approvedTestimonials.length > 0 && (
        <Card>
          <SectionTitle title="Testimoni peserta" subtitle="Pengalaman keluarga peserta" action={<Link to="/public/testimoni" className="text-sm font-semibold text-brand-600">Lihat semua →</Link>} />
          <div className="space-y-3">
            {approvedTestimonials.slice(0, 2).map((t) => (
              <blockquote key={t.id} className="rounded-xl border border-[var(--line)] px-4 py-3">
                <p className="text-sm leading-relaxed text-slate-600">“{t.body}”</p>
                <p className="mt-2 text-xs font-semibold text-slate-700">{t.name} <span className="font-normal text-slate-400">· {t.role} · {t.eventLabel}</span></p>
              </blockquote>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle title={homeConfig?.contactTitle || 'Hubungi panitia'} subtitle={homeConfig?.contactText || 'Pendaftaran & bantuan'} />
        <div className="flex flex-wrap gap-2">
          <a href={OFFICIAL_WA_LINK} target="_blank" rel="noreferrer" className="btn-primary">WhatsApp {OFFICIAL_WA}</a>
          <a href={`https://instagram.com/${OFFICIAL_IG.replace('@', '')}`} target="_blank" rel="noreferrer" className="btn-ghost">Instagram {OFFICIAL_IG}</a>
          <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(OFFICIAL_WA).then(() => toast('Nomor WhatsApp disalin.')).catch(() => toast('Gagal menyalin nomor.', 'error')) }}>
            <Copy size={14} /> Salin nomor WA
          </Button>
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><ListChecks size={14} /> Ikuti alur: daftar → verifikasi → generate aset → pengumuman.</p>
      </Card>

      <Modal open={!!detailPkg} onClose={() => setDetailPkg(null)} title="Detail paket">
        {detailPkg && (
          <div>
            <p className="font-display text-lg font-bold text-slate-900">{detailPkg.name}</p>
            <p className="mt-1 text-sm text-slate-500">{detailPkg.group} · {detailPkg.photoQuota} foto</p>
            <p className="mt-3 font-display text-2xl font-bold text-brand-600">{rupiah(detailPkg.price)}</p>
            {detailPkg.trophyText && <p className="mt-2 text-sm text-slate-700">Termasuk {detailPkg.trophyText}.</p>}
            {detailPkg.benefits.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {detailPkg.benefits.map((b) => (
                  <li key={b} className="flex items-center gap-2 text-sm text-slate-600"><Check size={14} className="text-emerald-500" /> {b}</li>
                ))}
              </ul>
            )}
            <p className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900">
              <strong>Anak kembar — daftarkan sebagai satu.</strong> Satu paket ini berlaku untuk satu pendaftaran kembar (satu nomor peserta, satu kuota foto, satu harga).
            </p>
            <div className="mt-4 flex gap-2">
              <Link to="/public/daftar" className="btn-primary flex-1 text-center">Daftar dengan paket ini</Link>
              <Button variant="ghost" onClick={() => setDetailPkg(null)}>Tutup</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
