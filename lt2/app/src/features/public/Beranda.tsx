import { useCallback, useEffect, useRef, useState } from 'react'
import { Award, Baby, Banknote, CalendarDays, Camera, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Gem, Gift, Info, Instagram, Medal, Megaphone, MessageCircle, ShieldCheck, Sparkles, Star, Ticket, Timer, Trophy, Users } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../../store/store'
import { Accordion, Badge, Card, SectionTitle } from '../../components/ui'
import { PackageDetailModal, cheapestPackageId, groupPackages, isAntiZonkPackage, packageTrophyText, pricePerPhoto } from '../../components/PackageDetail'
import { ALL_CATEGORIES, categoryLabel, categoryRangeLabel, enabledCategoriesOf, adjustAgeText, ctaForStatus, eventStatusLabel, eventCriteria, eventIg, eventIgLink, eventPrizes, eventTerms, eventWa, eventWaLink, formatDate, formatDateTimeWib, isTestEventTitle, mainPrizes, prizeCategories, prizeDetailLine, prizeDisplayTitle, prizeGiftLabel, prizePublicLabel, prizeSlotCount, rupiah, totalPrizeCash } from '../../lib/utils'
import { homeHeroParagraph, resolveHomeConfig } from '../../lib/homeConfig'
import { publicFaqItemsForEvent } from '../../lib/gasMap'
import { handleImgError } from './imgFallback'
import { OfflineBanner } from './OfflineBanner'
import { SpecialOfferCard } from '../../components/SpecialOfferCard'
import { activeSpecialOfferFor, isSpecialOfferLive, offerHasDisplayType } from '../../lib/specialOffer'
import { packageIconFor } from '../../lib/packageIcons'
import type { Prize } from '../../types'
import type { EventPackage } from '../../types'
/**
 * ADAPTASI PORT (W3): lt2 tidak punya src/assets — 3 ilustrasi live disalin
 * apa adanya ke public/slides/*.webp (ccab4ea), jadi dipakai sebagai URL
 * relatif (base './'), sama seperti imageUrl slide builtin di seed/gasMap.
 */
const heroImg = 'slides/hero-lomba.webp'
const carouselFotoImg = 'slides/carousel-foto.webp'
const carouselPialaImg = 'slides/carousel-piala.webp'

/** Ikon baris hadiah mengikuti jenisnya — medali/emas bukan ikon piala.
 *  Hadiah UANG_TUNAI yang membawa teks piala dari data ("Piala 4 Kaki")
 *  memakai ikon piala, bukan uang (m1). */
const prizeRowIcon = (p: Prize) =>
  p.swapTrophyText?.trim() ? Banknote : p.prizeType === 'MEDALI' ? Medal : p.prizeType === 'EMAS' ? Gem : p.prizeType === 'UANG_TUNAI' ? (p.trophyText?.trim() ? Trophy : Banknote) : p.prizeType === 'PIAGAM' ? Award : p.prizeType === 'LAINNYA' ? Gift : Trophy

/** Baris detail hadiah (m1): teks piala dari data hadiah ("Piala 4 Kaki")
 *  harus tampil juga untuk hadiah UANG_TUNAI — prizeGiftLabel mengembalikan
 *  '' untuk jenis itu, jadi gabungkan trophyText bila belum tercakup. */
const prizeDetail = (p: Prize) => {
  const line = prizeDetailLine(p)
  // Hadiah bisa-ditukar (Harapan/Favorite): piala BUKAN termasuk —
  // pemenang memilih uang ATAU piala tukar, jangan tampilkan teks
  // piala lama seolah dapat keduanya.
  const trophy = p.swapTrophyText?.trim() ? '' : (p.trophyText?.trim() ?? '')
  if (trophy && !line.includes(trophy)) return line ? `${trophy} · ${line}` : trophy
  return line || 'Hadiah juara'
}

/** Ikon langkah Cara Ikut mengikuti urutan langkah (langkah dari Owner
 *  memakai ikon yang sama secara berurutan). */
const STEP_ICONS = [ClipboardList, Camera, ShieldCheck, Trophy, Ticket, Star]

const TABS = [
  { id: 'info', label: 'Info', icon: Info },
  { id: 'paket', label: 'Paket', icon: Ticket },
  { id: 'hadiah', label: 'Hadiah', icon: Trophy },
  { id: 'syarat', label: 'Syarat', icon: ClipboardList },
] as const

type TabId = typeof TABS[number]['id']

/** Batas hitung mundur pendaftaran: akhir hari tanggal tutup menurut
 *  WIB (23:59:59 Asia/Jakarta pada tanggal tutupnya). closeDate live
 *  tersimpan sebagai tengah malam WIB ("2027-01-01T17:00:00.000Z" =
 *  2 Jan 00.00 WIB) — memakai instant itu apa adanya membuat hitung
 *  mundur kurang sehari (tutup terbaca 2 Jan 00.00, bukan 2 Jan
 *  23.59). Tanggal kalender WIB dari closeDate diambil, lalu target =
 *  23:59:59 WIB tanggal itu (= 16:59:59 UTC). Bentuk tanggal polos
 *  "YYYY-MM-DD" diperlakukan sebagai tanggal WIB itu sendiri. */
export const closeCountdownTargetMs = (closeDate: string): number => {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec((closeDate ?? '').trim())
  if (plain) return Date.UTC(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]), 16, 59, 59)
  const instant = new Date(closeDate).getTime()
  if (Number.isNaN(instant)) return Number.NaN
  const wib = new Date(instant + 7 * 3_600_000)
  return Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), 16, 59, 59)
}

/** Sisa waktu pendaftaran menuju tanggal tutup event — diperbarui tiap detik. */
function useCountdown(closeDate: string) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const target = closeCountdownTargetMs(closeDate)
  // m4: closeDate kosong/rusak → target NaN; sembunyikan countdown
  // (expired: true) daripada menampilkan "NaN:NaN:NaN".
  if (Number.isNaN(target)) return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 }
  const diff = Math.max(0, target - now)
  return {
    expired: diff <= 0,
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    seconds: Math.floor((diff % 60_000) / 1000),
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0')

const HERO_SLIDES = [
  { src: heroImg, alt: 'Ilustrasi anak-anak ceria dengan kamera dan piala lomba foto' },
  { src: carouselFotoImg, alt: 'Ilustrasi anak memotret dengan kamera mainan di depan deretan foto peserta yang digantung' },
  { src: carouselPialaImg, alt: 'Ilustrasi anak perempuan mengangkat piala emas di samping kamera' },
]

/** Peta kunci ilustrasi bawaan → berkas gambar (slide unggahan memakai url blob-nya sendiri). */
const BUILTIN_SLIDE_SRC: Record<string, string> = {
  hero: heroImg,
  foto: carouselFotoImg,
  piala: carouselPialaImg,
}

/**
 * Carousel gambar hero: ketiga ilustrasi berasio 3:2 yang sama dengan
 * bingkainya, jadi setiap gambar tampil UTUH tanpa terpotong. Berputar
 * sendiri (autoplay) tiap 4 detik, bisa digeser (swipe), diketuk
 * panahnya, atau dipilih lewat titik penanda di bawah. Autoplay berhenti
 * sebentar saat disentuh/digeser/diarahkan kursor atau fokus, dan saat
 * tab tidak terlihat, lalu lanjut lagi. Titik penanda & penghitung
 * "n / 3" selalu mengikuti slide aktif, termasuk saat autoplay.
 */
function HeroCarousel({ slides }: { slides: { src: string; alt: string }[] }) {
  const [idx, setIdx] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const touchX = useRef<number | null>(null)
  const pauseUntilRef = useRef(0)
  const count = slides.length
  const pauseAutoplay = useCallback((ms = 6000) => {
    pauseUntilRef.current = Date.now() + ms
  }, [])
  const go = useCallback((dir: number) => {
    pauseAutoplay()
    setIdx((i) => (i + dir + count) % count)
  }, [count, pauseAutoplay])
  const goTo = useCallback((i: number) => {
    pauseAutoplay()
    setIdx(i)
  }, [pauseAutoplay])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => {
      if (document.hidden) return
      if (isPaused) return
      if (Date.now() < pauseUntilRef.current) return
      setIdx((i) => (i + 1) % count)
    }, 4000)
    return () => clearInterval(t)
  }, [count, isPaused])

  // Jumlah slide bisa berubah dari menu Konten Beranda Owner — jaga indeks.
  useEffect(() => {
    if (idx >= count) setIdx(0)
  }, [count, idx])

  return (
    <div
      className="photo-frame relative aspect-[3/2] w-full overflow-hidden bg-brand-50"
      role="group"
      aria-roledescription="carousel"
      aria-label="Galeri gambar lomba foto"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1)
        if (e.key === 'ArrowRight') go(1)
      }}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => { setIsPaused(false); pauseAutoplay(1500) }}
      onFocus={() => setIsPaused(true)}
      onBlur={() => { setIsPaused(false); pauseAutoplay(1500) }}
      onTouchStart={(e) => { setIsPaused(true); touchX.current = e.touches[0]?.clientX ?? null }}
      onTouchEnd={(e) => {
        setIsPaused(false)
        pauseAutoplay()
        if (touchX.current === null) return
        const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
      }}
    >
      {slides.map((s, i) => (
        <img
          key={s.src}
          src={s.src}
          alt={s.alt}
          aria-hidden={i !== idx}
          draggable={false}
          onError={handleImgError}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${i === idx ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        />
      ))}
      <span className="chip absolute right-2.5 top-2.5 bg-brand-900/70 tabular-nums text-white backdrop-blur-sm" aria-live="polite">
        {idx + 1} / {count}
      </span>
      <button
        type="button"
        onClick={() => go(-1)}
        aria-label="Gambar sebelumnya"
        className="app-press absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-800 shadow-md ring-1 ring-brand-900/10 transition hover:bg-white"
      >
        <ChevronLeft size={18} />
      </button>
      <button
        type="button"
        onClick={() => go(1)}
        aria-label="Gambar berikutnya"
        className="app-press absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brand-800 shadow-md ring-1 ring-brand-900/10 transition hover:bg-white"
      >
        <ChevronRight size={18} />
      </button>
      <div className="absolute inset-x-0 bottom-1.5 flex items-center justify-center">
        {slides.map((s, i) => (
          <button
            key={s.src}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Tampilkan gambar ${i + 1} dari ${count}`}
            aria-current={i === idx}
            className="flex items-center justify-center px-1 py-1.5"
          >
            <span className={`block h-2 rounded-full shadow-sm transition-all duration-300 ${i === idx ? 'w-6 bg-brand-700 ring-1 ring-white/70' : 'w-2 bg-white/85 ring-1 ring-brand-900/25'}`} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function Beranda() {
  const { state } = useStore()
  const navigate = useNavigate()
  const [detailPkg, setDetailPkg] = useState<EventPackage | null>(null)
  const [tab, setTab] = useState<TabId>('info')
  const [syaratMode, setSyaratMode] = useState<'syarat' | 'kriteria'>('syarat')
  const touchX = useRef<number | null>(null)
  const event = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const countdown = useCountdown(event?.closeDate ?? '1970-01-01')
  if (!event) return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-10 text-center">
      <h1 className="font-display text-2xl font-extrabold text-slate-900">Lomba Foto Laksha Tuah</h1>
      <p className="text-sm leading-relaxed text-slate-600">Belum ada event yang dibuat. Semua sudah disiapkan — paket, hadiah, pembayaran, FAQ, dan template tinggal menunggu event pertama dibuka panitia.</p>
      <p className="text-sm text-slate-500">Pantau Instagram @lakshaphotocontest untuk pengumuman pembukaannya.</p>
    </div>
  )
  // Tampilan Beranda yang diatur Owner (menu Konten Beranda); tanpa
  // pengaturan, nilai bakunya persis tampilan yang selama ini tampil.
  const home = resolveHomeConfig(event.homeConfig, enabledCategoriesOf(event))
  // Hitungan pendaftar dari ringkasan event di server (tersedia untuk
  // tamu) — daftar pendaftaran lengkap tidak lagi dimuat untuk publik.
  const totalRegs = event.totalRegistrations ?? 0
  const approvedRegs = event.approvedCount ?? 0
  const isOpen = event.status === 'OPEN'
  // Label status yang ramah dibaca + CTA utama yang mengikuti status
  // event: tombol "Daftar" hanya muncul saat pendaftaran benar-benar
  // terbuka. Di luar itu CTA mengarah ke halaman yang relevan (pemenang
  // / galeri / cek status), bukan ke wizard yang tertutup.
  const statusLabel = isOpen
    ? 'Pendaftaran Dibuka'
    : event.status === 'ANNOUNCED'
      ? 'Pemenang Diumumkan'
      : event.status === 'CLOSED_JUDGING'
        ? 'Penjurian Berlangsung'
        : event.status === 'DRAFT'
          ? 'Segera Dibuka'
          : 'Event Berakhir'
  // Label CTA selalu mengikuti helper ctaForStatus (m6) — DRAFT menampilkan
  // "Segera Hadir", bukan "Cek Status" seperti pemetaan inline sebelumnya.
  const primaryCta = isOpen
    ? { to: '/public/daftar', label: home.ctaPrimaryLabel }
    : event.status === 'ANNOUNCED' || event.status === 'ARCHIVED'
      ? { to: '/public/pemenang', label: ctaForStatus(event.status) }
      : event.status === 'CLOSED_JUDGING'
        ? { to: '/public/galeri', label: ctaForStatus(event.status) }
        : { to: '/public/status', label: ctaForStatus(event.status) }
  const prizes = mainPrizes(event.id, state.prizes)
  // Total tunai publik = hadiah per kategori × kategori aktif. Baris
  // predikat menampilkan nilai PER KATEGORI (mis. Rp 425.000), jadi
  // total Rp 1.275.000 wajib dijelaskan sebagai × 3 kategori
  // (Baby + Kids + Open) agar tidak terlihat selisih.
  const activeCategories = enabledCategoriesOf(event)
  const activeCategoryNames = activeCategories.map(categoryLabel).join(' + ')
  const totalCash = totalPrizeCash(prizes, activeCategories)
  const perCategoryCash = prizes
    .filter((x) => x.categoryScope === 'ALL')
    .reduce((sum, x) => sum + x.cashAmount, 0)
  const cashIsPerCategory = prizes.every((x) => x.cashAmount === 0 || x.categoryScope === 'ALL')
    && perCategoryCash * activeCategories.length === totalCash
  // Subtitle total tunai jujur per slot: nilai per slot tiap predikat
  // berbeda, jadi yang dijelaskan adalah jumlah slotnya — bukan
  // seolah total itu hadiah satu pemenang.
  const totalCashSlots = prizes
    .filter((x) => x.cashAmount > 0)
    .reduce((sum, x) => sum + prizeSlotCount(x, activeCategories), 0)
  const cashExplanation = totalCash > 0
    ? `dari ${totalCashSlots} slot pemenang (${activeCategoryNames}); nilai per slot tertulis di tab Hadiah`
    : ''
  const giveawayPrize = eventPrizes(event.id, state.prizes).find((p) => p.awardGroup === 'GIVEAWAY_LUCKY')
  const terms = eventTerms(event).map((t) => adjustAgeText(t, event))
  const criteria = eventCriteria(event)
  // Carousel dikelola Owner (menu Konten Beranda): slide aktif dari server;
  // selama data belum tiba / kosong, tampilkan set bawaan yang sama.
  // ADAPTASI PORT (W3): HomeSlide lt2 memakai `visible` + `imageUrl`
  // (seed/gasMap), bukan `isActive` + `url` live — keduanya diterima
  // (bentuk live didahulukan, bentuk lt2 sebagai fallback). Tanpa ini
  // slide Owner dari GAS/seed (tanpa isActive/url) terbuang semua dan
  // carousel selalu jatuh ke 3 slide bawaan.
  const ownerSlides = state.homeSlides
    .filter((s) => (s.isActive ?? s.visible ?? true))
    .map((s) => ({ src: s.url ?? s.imageUrl ?? (s.builtin ? BUILTIN_SLIDE_SRC[s.builtin] : undefined) ?? '', alt: s.alt }))
    .filter((s) => s.src)
  const heroSlides = ownerSlides.length > 0 ? ownerSlides : HERO_SLIDES
  // OM-34/OC-12: pengumuman publik hanya yang aktif, dalam jendela
  // tanggal, milik event ini (atau tanpa event = global), dan BUKAN dari
  // event TEST (data dummy tidak boleh bocor ke Beranda).
  const todayStr = new Date().toISOString().slice(0, 10)
  const testEventIds = new Set(state.events.filter((e) => isTestEventTitle(e.title)).map((e) => e.id))
  const announcements = state.announcements.filter((a) =>
    a.isActive !== false
    && !testEventIds.has(a.eventId ?? -1)
    && (a.eventId == null || a.eventId === event.id)
    && (a.startsAt ?? '').slice(0, 10) <= todayStr
    && (!a.endsAt || a.endsAt.slice(0, 10) >= todayStr),
  )
  const bannerAnnouncement = announcements.find((a) => a.kind === 'URGENT') ?? announcements[0]
  // Defense-in-depth (hotfix Beranda blank): cache lama tanpa kunci `faqs`
  // membuat `state.faqs` undefined; fallback ke `faqItems` (alias lt2).
  // Review 2026-12-10 (akar triplikasi): FAQ disimpan PER EVENT dan
  // hidrasi menggabungkan semua event ke satu larik — dulu ditampilkan
  // apa adanya sehingga tiap pertanyaan muncul sekali per event, plus
  // FAQ uji dari event TEST bocor ke publik. publicFaqItemsForEvent
  // hanya memakai FAQ aktif milik event ini, bukan dari event TEST, dan
  // tiap pertanyaan sekali (pengumuman di atas memakai pola yang sama:
  // filter event + TEST).
  const faqItems = publicFaqItemsForEvent(state.faqs ?? state.faqItems ?? [], state.events, event.id)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {/* M9: spanduk mode offline bila hidrasi GAS gagal — Beranda tidak
          boleh diam-diam menampilkan data seed/cache tanpa peringatan. */}
      <OfflineBanner />
      {/* ===== BANNER PENGUMUMAN — pengumuman aktif dari Owner (urgent
          didahulukan); hilang otomatis saat dihapus/kedaluwarsa ===== */}
      {bannerAnnouncement && (
        <section
          aria-label="Pengumuman"
          className={`animate-in mb-2.5 shrink-0 rounded-2xl border px-3.5 py-2.5 md:px-5 md:py-3.5 ${
            bannerAnnouncement.kind === 'URGENT'
              ? 'border-brand-800 bg-brand-800 text-white'
              : 'border-gold-300 bg-gold-50 text-gold-900'
          }`}
        >
          <p className={`flex items-center gap-1.5 text-[10px] font-bold md:text-[11px] ${bannerAnnouncement.kind === 'URGENT' ? 'text-gold-300' : 'text-gold-700'}`}>
            <Megaphone size={13} /> Pengumuman{bannerAnnouncement.kind === 'URGENT' ? ' penting' : ''}
          </p>
          <h2 className="mt-0.5 break-words font-display text-sm font-bold leading-snug md:text-lg">{bannerAnnouncement.title}</h2>
          <p className={`mt-0.5 break-words text-[11px] leading-relaxed md:text-sm ${bannerAnnouncement.kind === 'URGENT' ? 'text-brand-100' : 'text-gold-800'}`}>{bannerAnnouncement.body}</p>
        </section>
      )}
      {/* ===== PROMO — promo terbatas Owner, tampil langsung di
          Beranda di atas hero; hilang otomatis saat berakhir/habis/
          nonaktif. Hanya event yang sedang dibuka & bukan event TEST. ===== */}
      {isOpen && !isTestEventTitle(event.title) && (state.specialOffers ?? [])
        .filter((o) => o.eventId === event.id && isSpecialOfferLive(o) && offerHasDisplayType(o, 'card'))
        .map((o) => {
          const pkg = event.packages.find((x) => x.id === o.packageId && x.isActive)
          if (!pkg) return null
          return (
            <SpecialOfferCard
              key={o.id}
              offer={o}
              packageName={pkg.packageName}
              normalPrice={pkg.price}
            />
          )
        })}
      {/* ===== HERO RINGKAS — bagian atas halaman; ikut tergeser saat
          halaman di-scroll agar konten tab di bawahnya selalu terjangkau.
          scroll-mt 4.5rem (sama seperti :focus di index.css): lompatan
          scroll/fokus ke hero tidak boleh mendarat tepat di bawah header
          (h-14) + bilah tab sticky — review 2026-12-10: hero sempat
          terpotong di bawah header saat scroll. ===== */}
      <section id="beranda-hero" className="shrink-0 scroll-mt-[4.5rem] overflow-hidden rounded-[1.75rem] border border-[var(--line)] bg-white shadow-[var(--shadow-soft)]">
        <div className="grid md:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col justify-center px-3.5 py-3 md:px-9 md:py-10">
            <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
              <span className="chip bg-brand-700 text-white">Event Ke-{event.eventNumber}</span>
              <Badge tone={isOpen ? 'green' : 'slate'}>{statusLabel}</Badge>
              <span className="chip bg-gold-100 text-gold-800 ring-1 ring-gold-200">Tema: {event.theme}</span>
            </div>
            <h1 className="mt-2 break-words font-display text-[22px] font-extrabold leading-[1.08] text-slate-900 md:mt-4 md:text-[2.6rem] md:leading-[1.05]">
              {home.heroTitle}
            </h1>
            <p className="mt-1.5 max-w-xl break-words text-xs leading-relaxed text-slate-600 md:mt-3 md:text-base md:leading-relaxed">
              {homeHeroParagraph(event, home.heroText)}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2 md:mt-6 md:gap-3">
              <Link to={primaryCta.to} className="btn btn-primary px-3.5 py-2 text-[13px] md:px-5 md:py-3 md:text-base">
                {primaryCta.label}
              </Link>
              {primaryCta.to !== '/public/status' && (
                <Link to="/public/status" className="btn btn-ghost px-3.5 py-2 text-[13px] md:px-5 md:py-3 md:text-base">{home.ctaSecondaryLabel}</Link>
              )}
            </div>
            {home.showCountdown && isOpen && !countdown.expired && (
              <div className="mt-2.5 inline-flex max-w-full flex-wrap items-center gap-2 rounded-2xl bg-brand-800 py-1.5 pl-2.5 pr-3 text-white shadow-[0_8px_20px_-10px_rgba(101,45,63,0.7)] md:mt-5 md:rounded-full" role="timer" aria-label="Sisa waktu pendaftaran">
                <span className="pulse-dot h-2 w-2 rounded-full bg-gold-400" aria-hidden="true" />
                <Timer size={14} className="text-gold-300" />
                <span className="text-[11px] font-semibold text-brand-100 md:text-xs">Pendaftaran ditutup dalam</span>
                <span className="font-display text-[12px] font-extrabold tabular-nums tracking-wide md:text-sm">
                  {countdown.days > 0 ? `${countdown.days} hari ` : ''}{pad2(countdown.hours)}:{pad2(countdown.minutes)}:{pad2(countdown.seconds)}
                </span>
              </div>
            )}
            {home.showStats && (
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--line)] pt-2.5 md:mt-7 md:gap-3 md:pt-5">
              <div>
                <p className="font-display text-base font-extrabold leading-none text-slate-900 md:text-xl">{totalRegs}</p>
                <p className="mt-0.5 text-[9px] font-medium leading-tight text-slate-500 md:mt-1 md:text-[11px]">Pendaftar event ini</p>
              </div>
              <div>
                <p className="font-display text-base font-extrabold leading-none text-slate-900 md:text-xl">{approvedRegs}</p>
                <p className="mt-0.5 text-[9px] font-medium leading-tight text-slate-500 md:mt-1 md:text-[11px]">Sudah terverifikasi</p>
              </div>
              <div>
                <p className="font-display text-base font-extrabold leading-none text-brand-700 md:text-xl">{rupiah(totalCash)}</p>
                <p className="mt-0.5 text-[9px] font-medium leading-tight text-slate-500 md:mt-1 md:text-[11px]">Total hadiah uang tunai{cashExplanation ? <> — {cashExplanation}</> : ''}</p>
              </div>
            </div>
            )}
          </div>
          {/* Carousel foto resmi Laksha di hero: kotak sudut membulat
              dengan rim marun dan pita emas tipis (kelas .photo-frame),
              berasio 3:2 sama dengan gambarnya agar tampil utuh. */}
          <div className="order-first px-3.5 pt-3 md:order-none md:flex md:items-center md:py-7 md:pl-0 md:pr-8">
            <HeroCarousel slides={heroSlides} />
          </div>
        </div>
        {home.showSchedule && (
        <div className="grid grid-cols-3 divide-x divide-[var(--line)] border-t border-[var(--line)] bg-brand-50/60">
          {[
            { icon: CalendarDays, label: 'Dibuka', value: formatDate(event.openDate), gold: false },
            { icon: CalendarDays, label: 'Tutup', value: formatDate(event.closeDate), gold: false },
            { icon: Sparkles, label: 'Pengumuman', value: formatDate(event.announcementDate), gold: true },
          ].map((d) => (
            <div key={d.label} className="flex items-center gap-1.5 px-2.5 py-2 md:gap-3 md:px-6 md:py-3.5">
              <d.icon size={14} className={`shrink-0 md:size-[18px] ${d.gold ? 'text-gold-600' : 'text-brand-600'}`} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-[9px] font-semibold leading-tight text-slate-500 md:text-[11px]">{d.label}</p>
                <p className="break-words text-[11px] font-bold leading-tight text-slate-900 md:text-sm">{d.value}</p>
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      {/* ===== TAB DETAIL — sticky di atas area scroll agar tetap bisa
          diketuk saat konten tab sedang dibaca ===== */}
      <div className="sticky top-0 z-20 mt-2.5 grid grid-cols-4 gap-1 rounded-2xl border border-[var(--line)] bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04)]" role="tablist" aria-label="Detail lomba">
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`app-press flex flex-col items-center gap-0.5 rounded-xl py-1 text-[10px] font-bold transition-colors duration-200 sm:flex-row sm:justify-center sm:gap-1.5 sm:py-2 sm:text-xs ${active ? 'bg-brand-700 text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.6)]' : 'text-slate-500 hover:bg-brand-50 hover:text-brand-700'}`}
            >
              <t.icon size={14} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* ===== PANEL TAB — mengalir mengikuti scroll halaman (bukan area
          scroll terpisah) agar seluruh isinya selalu terlihat;
          geser kiri/kanan di HP berpindah tab ===== */}
      <div
        key={tab}
        className="animate-in mt-2.5 scroll-mt-[4.5rem] pb-2"
        onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return
          const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
          touchX.current = null
          if (Math.abs(dx) < 56) return
          const idx = TABS.findIndex((t) => t.id === tab)
          const next = TABS[idx + (dx < 0 ? 1 : -1)]
          if (next) setTab(next.id)
        }}
      >
        {tab === 'info' && (
          <div className="space-y-2.5">
            {home.showSteps && (
            <Card dense>
              <SectionTitle dense title={home.stepsTitle} subtitle={home.stepsSubtitle} />
              <ol className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
                {home.steps.map((s, i) => {
                  const StepIcon = STEP_ICONS[i % STEP_ICONS.length] ?? ClipboardList
                  return (
                  <li key={`${s.title}-${i}`} className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-2 md:p-4">
                    <span className="flex items-center gap-1.5">
                      <span className="icon-tile h-7 w-7 rounded-lg bg-brand-700 text-white md:h-10 md:w-10 md:rounded-xl"><StepIcon size={17} /></span>
                      <span className="text-[10px] font-bold text-[var(--dim)] md:text-xs">Langkah {i + 1}</span>
                    </span>
                    <p className="mt-1.5 break-words text-[11px] font-bold leading-snug text-slate-900 md:mt-3 md:text-sm">{s.title}</p>
                    <p className="mt-0.5 break-words text-[10px] leading-relaxed text-slate-500 md:text-xs md:leading-relaxed">{s.text}</p>
                  </li>
                  )
                })}
              </ol>
            </Card>
            )}

            {home.showCategories && (
            <Card dense>
              <SectionTitle dense title="Kategori Peserta" subtitle="Ditentukan otomatis dari tanggal lahir peserta" />
              <div className="grid gap-1.5 sm:grid-cols-2">
                {ALL_CATEGORIES.map((cat) => {
                  const active = enabledCategoriesOf(event).includes(cat)
                  const Icon = cat === 'BABY' ? Baby : cat === 'KIDS' ? Users : Star
                  const tone = cat === 'BABY'
                    ? 'border-brand-100 bg-brand-50'
                    : cat === 'KIDS' ? 'border-gold-200 bg-gold-50' : 'border-brand-200 bg-brand-50/70'
                  const iconTone = cat === 'BABY'
                    ? 'text-brand-600 ring-brand-100'
                    : cat === 'KIDS' ? 'text-gold-600 ring-gold-200' : 'text-brand-700 ring-brand-200'
                  return (
                    <div
                      key={cat}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 ${active ? tone : 'border-dashed border-slate-300 bg-slate-50 opacity-75'} ${cat === 'OPEN' ? 'sm:col-span-2' : ''}`}
                      aria-label={active ? `Kategori ${categoryLabel(cat)}` : `Kategori ${categoryLabel(cat)}, segera hadir`}
                    >
                      <span className={`icon-tile h-8 w-8 bg-white ring-1 ${active ? iconTone : 'text-slate-400 ring-slate-200'}`}><Icon size={16} /></span>
                      <div className="min-w-0 flex-1">
                        <p className={`font-display text-[13px] font-bold ${active ? 'text-slate-900' : 'text-slate-500'}`}>{active ? categoryLabel(cat) : <s>{categoryLabel(cat)}</s>}</p>
                        <p className={`text-[11px] ${active ? 'text-slate-600' : 'text-slate-500'}`}>{active ? categoryRangeLabel(event, cat) : <s>{categoryRangeLabel(event, cat)}</s>}</p>
                      </div>
                      {!active && <span className="chip shrink-0 bg-slate-200 text-slate-600">Segera Hadir</span>}
                    </div>
                  )
                })}
              </div>
              <p className="mt-2 flex items-start gap-1.5 break-words text-[10px] leading-relaxed text-slate-500 md:text-xs md:leading-relaxed">
                <CheckCircle2 size={12} className="mt-px shrink-0 text-brand-500" />
                <span className="min-w-0 flex-1">{home.categoryNote}</span>
              </p>
            </Card>
            )}

            {(home.showContact || home.showSeries) && (
            <div className={`grid gap-2.5 ${home.showContact && home.showSeries ? 'lg:grid-cols-2' : ''}`}>
              {home.showContact && (
              <Card dense className="border-brand-800 bg-brand-800 text-white">
                <h2 className="break-words font-display text-[15px] font-bold md:text-xl">{home.contactTitle}</h2>
                <p className="mt-0.5 break-words text-[11px] leading-relaxed text-brand-100 md:text-sm md:leading-relaxed">{home.contactText}</p>
                <div className="mt-2.5 flex flex-wrap gap-2 md:mt-5 md:gap-3">
                  <a href={eventWaLink(event)} target="_blank" rel="noreferrer" className="btn bg-white px-3.5 py-2 text-xs font-bold text-brand-800 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.45)] transition hover:bg-brand-50 active:translate-y-0 md:px-4 md:py-2.5 md:text-sm">
                    <MessageCircle size={15} /> WhatsApp {eventWa(event)}
                  </a>
                  <a href={eventIgLink(event)} target="_blank" rel="noreferrer" className="btn border border-white/40 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/10 active:translate-y-0 md:px-4 md:py-2.5 md:text-sm">
                    <Instagram size={15} /> {eventIg(event)}
                  </a>
                </div>
              </Card>
              )}
              {home.showSeries && (
              <Card dense>
                <SectionTitle dense title="Seri Event Laksha Tuah" subtitle="Arsip dan siklus event" />
                {(() => {
                  // Seri aktif (yang dipakai Beranda & wizard Daftar) selalu
                  // paling atas; seri OPEN lain di bawahnya, lalu seri yang
                  // sudah lewat dari terbaru. Sebelumnya urutan dibalik
                  // (terbaru dulu) dan semua baris tampak sama — dua seri
                  // OPEN dengan tanggal tutup yang sama tidak bisa dibedakan.
                  const series = [...state.events].filter((e) => !isTestEventTitle(e.title))
                  const openCount = series.filter((e) => e.status === 'OPEN').length
                  const ordered = [...series].sort((a, b) => {
                    const aActive = a.id === event.id ? 0 : 1
                    const bActive = b.id === event.id ? 0 : 1
                    if (aActive !== bActive) return aActive - bActive
                    const aOpen = a.status === 'OPEN' ? 0 : 1
                    const bOpen = b.status === 'OPEN' ? 0 : 1
                    if (aOpen !== bOpen) return aOpen - bOpen
                    return aOpen === 0 ? a.eventNumber - b.eventNumber : b.eventNumber - a.eventNumber
                  })
                  return (
                    <>
                      <div className="space-y-1.5">
                        {ordered.map((e) => {
                          const isActive = e.id === event.id
                          const isOpen = e.status === 'OPEN'
                          return (
                            <div key={e.id} className={`rounded-lg border px-3 py-2 ${isActive ? 'border-brand-200 bg-brand-50/60' : 'border-[var(--line)]'}`}>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">Event Ke-{e.eventNumber}</span>
                                <span className="flex flex-wrap items-center gap-1.5">
                                  {isActive && <span className="rounded-full bg-brand-700 px-2 py-0.5 text-[10px] font-bold text-white">Seri aktif</span>}
                                  {isOpen && !isActive && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Juga dibuka</span>}
                                  <Badge tone={e.status === 'OPEN' ? 'green' : e.status === 'ANNOUNCED' ? 'blue' : 'slate'}>{eventStatusLabel(e.status)}</Badge>
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-600">Tema {e.theme} · Buka {formatDate(e.openDate)} · Tutup {formatDate(e.closeDate)}</p>
                              {isActive && <p className="mt-0.5 text-[11px] font-medium leading-snug text-brand-700">Pendaftaran baru masuk ke seri ini.</p>}
                            </div>
                          )
                        })}
                      </div>
                      {openCount > 1 && (
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-600">Dua seri sedang dibuka bersamaan — pendaftaran baru masuk ke seri aktif di atas.</p>
                      )}
                    </>
                  )
                })()}
              </Card>
              )}
            </div>
            )}

            {announcements.filter((a) => a.id !== bannerAnnouncement?.id).length > 0 && (
              <div>
                <SectionTitle dense title="Pengumuman" subtitle="Kabar terbaru langsung dari panitia" />
                <div className="space-y-1.5">
                  {announcements.filter((a) => a.id !== bannerAnnouncement?.id).map((a) => (
                    <div key={a.id} className={`rounded-xl border p-2.5 md:p-3.5 ${a.kind === 'URGENT' ? 'border-brand-200 bg-brand-50' : 'border-[var(--line)] bg-white'}`}>
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className={`chip ${a.kind === 'URGENT' ? 'bg-brand-700 text-white' : a.kind === 'WINNER' ? 'bg-gold-500 text-white' : 'bg-brand-50 text-brand-700'}`}>
                          {a.kind === 'URGENT' ? 'Penting' : a.kind === 'WINNER' ? 'Pemenang' : a.kind === 'CLOSING' ? 'Penutupan' : 'Info'}
                        </span>
                        <span className="text-[10px] text-slate-400 md:text-[11px]">Mulai {formatDate(a.startsAt)}{a.endsAt ? ` · sampai ${formatDate(a.endsAt)}` : ''}</span>
                      </p>
                      <p className="mt-1 break-words text-xs font-bold leading-snug text-slate-900 md:text-sm">{a.title}</p>
                      <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-600 md:text-xs">{a.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {home.showFaq && (
            <div>
              <SectionTitle dense title="Sering Ditanyakan" subtitle="Ketuk pertanyaan untuk membuka jawabannya" />
              {faqItems.length > 0 ? (
                <Accordion items={faqItems.map((f) => ({ title: f.question, content: f.answer }))} />
              ) : (
              <Accordion items={[
                {
                  title: 'Bagaimana cara mendaftar?',
                  content: <>Pilih paket di tab <button type="button" onClick={() => setTab('paket')} className="font-bold text-brand-700 underline">Paket</button>, lalu buka halaman Daftar: isi data anak, unggah foto sesuai kuota paket, pilih metode pembayaran (QRIS, transfer, atau e-wallet), dan unggah bukti bayar. Setelah admin memverifikasi, anak mendapat 1 nomor peserta resmi.</>,
                },
                {
                  title: 'Satu pendaftaran bisa untuk berapa anak?',
                  content: 'Satu pendaftaran berlaku untuk satu anak dan menghasilkan satu nomor peserta, yang dipakai untuk semua foto di dalam paketnya. Pengecualian untuk anak kembar: sepasang kembar boleh jadi satu — satu paket, satu nomor peserta untuk berdua, harga tetap dihitung satu paket (bukan per anak), dan keduanya boleh berfoto berdua dalam satu frame. Tandai opsi anak kembar pada langkah Data Anak saat mendaftar. Untuk anak lain yang bukan kembar, buat pendaftaran terpisah.',
                },
                {
                  title: 'Apa itu Golden Ticket dan Voucher?',
                  content: 'Kupon apresiasi dari event sebelumnya. Nilai potongan dan paket yang berlaku mengikuti ketentuan kupon yang kamu terima — tidak ada nominal tetap. Masukkan kodenya pada langkah Pembayaran saat mendaftar; potongannya dihitung otomatis.',
                },
                {
                  title: 'Apa bedanya paket Anti Zonk?',
                  content: 'Paket Promo Anti Zonk sudah termasuk piala sesuai paketnya, jadi peserta pasti membawa pulang piala apa pun hasil penilaian juri. Semua paket Anti Zonk (1 Kaki maupun 2 Kaki) termasuk gratis ongkos kirim untuk wilayah Pulau Jawa.',
                },
                {
                  title: 'Kapan e-sertifikat bisa diunduh?',
                  content: 'E-sertifikat peserta tersedia di halaman Cek Status setelah foto peserta diposting panitia. Cari pendaftaran memakai nomor WhatsApp atau nomor peserta (harus sama persis dengan data pendaftaran).',
                },
              ]} />
              )}
            </div>
            )}
          </div>
        )}

        {tab === 'paket' && (
          <Card dense>
            <SectionTitle dense title="Paket Pendaftaran" subtitle="1 pendaftar = 1 nomor peserta untuk semua foto · sepasang anak kembar dihitung satu entri" action={
              isOpen
                ? <Link to="/public/daftar" className="btn btn-primary px-3.5 py-2 text-xs md:text-sm">Daftar</Link>
                : <span className="chip bg-slate-100 text-slate-500">Pendaftaran ditutup</span>
            } />
            {(() => {
              const visiblePkgs = event.packages.filter((p) => p.isActive)
              const cheapestId = cheapestPackageId(visiblePkgs)
              // Badge "Paling dipilih" hanya dari penjualan NYATA:
              // paket dengan pendaftar belum ditolak terbanyak dan
              // jumlahnya > 0. isFeatured (tanda manual) tidak cukup —
              // saat 0 terjual badge itu klaim palsu. Data publik tamu
              // tanpa daftar pendaftaran = tidak ada badge.
              const salesByPackage = new Map<number, number>()
              for (const r of state.registrations) {
                if (r.eventId === event.id && r.status !== 'REJECTED') {
                  salesByPackage.set(r.packageId, (salesByPackage.get(r.packageId) ?? 0) + 1)
                }
              }
              const salesRanked = [...salesByPackage.entries()]
                .filter(([id, count]) => count > 0 && visiblePkgs.some((p) => p.id === id))
                .sort((a, b) => b[1] - a[1])
              // Seri di puncak = tidak ada satu yang paling dipilih.
              const bestSellerId = salesRanked.length && salesRanked[0][1] > (salesRanked[1]?.[1] ?? 0)
                ? salesRanked[0][0] : undefined
              return (
                <div className="space-y-3">
                  {groupPackages(visiblePkgs).map((g) => (
                    <section key={g.label} aria-label={g.label}>
                      <div className="mb-1.5 flex items-baseline gap-2.5">
                        <h3 className={`font-display text-xs font-extrabold md:text-sm ${g.gold ? 'text-gold-700' : 'text-slate-900'}`}>{g.label}</h3>
                        <span className={`h-px flex-1 ${g.gold ? 'bg-gold-200' : 'bg-[var(--line)]'}`} aria-hidden="true" />
                      </div>
                      {g.hint && <p className="-mt-0.5 mb-2 text-[10px] leading-snug text-slate-500 md:text-xs">{g.hint}</p>}
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {g.items.map((p) => (
                          <div key={p.id} className={`flex flex-col rounded-2xl border p-2.5 transition-colors duration-300 md:p-4 ${p.includesTrophy ? 'border-gold-300 bg-gold-50/60 hover:border-gold-400' : 'border-[var(--line)] bg-white hover:border-brand-200'}`}>
                            <div className="flex items-start justify-between gap-2">
                              <span className="flex min-w-0 items-start gap-2">
                                {(() => { const PkgIcon = packageIconFor(p); return (
                                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${p.includesTrophy ? 'bg-gold-500 text-white' : 'bg-brand-50 text-brand-600 ring-1 ring-brand-100'}`}>
                                    <PkgIcon size={15} />
                                  </span>
                                ) })()}
                                <p className="break-words text-xs font-bold leading-snug text-slate-900 md:text-sm">{p.packageName}</p>
                              </span>
                              {isAntiZonkPackage(p) && <span className="chip shrink-0 bg-gold-500 text-white">Anti Zonk</span>}
                            </div>
                            {(p.id === bestSellerId || p.id === cheapestId) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {p.id === bestSellerId && <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[9px] font-bold text-white md:text-[10px]">Paling dipilih</span>}
                                {p.id === cheapestId && <span className="rounded-full bg-gold-100 px-2 py-0.5 text-[9px] font-bold text-gold-800 ring-1 ring-gold-200 md:text-[10px]">Paling hemat per foto</span>}
                              </div>
                            )}
                            <p className="mt-0.5 break-words text-[10px] leading-relaxed text-slate-500 md:text-xs">{p.photoQuota} foto{packageTrophyText(p) ? ` · termasuk ${packageTrophyText(p).toLowerCase()}` : ''}</p>
                            {p.benefits.length > 0 && <p className="mt-0.5 break-words text-[10px] leading-relaxed text-slate-500 md:text-xs">{p.benefits.join(' · ')}</p>}
                            {(() => {
                              const cardOffer = isOpen ? activeSpecialOfferFor(state.specialOffers, event.id, p.id) : undefined
                              return cardOffer && cardOffer.promoPrice < p.price ? (
                                <>
                                  <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 md:mt-3">
                                    <span className="font-display text-lg font-extrabold leading-none text-brand-700 md:text-2xl">{rupiah(cardOffer.promoPrice)}</span>
                                    <span className="text-[11px] font-medium text-slate-400 line-through md:text-xs">{rupiah(p.price)}</span>
                                    <span className="rounded-full bg-gold-400 px-2 py-0.5 text-[9px] font-extrabold text-brand-900 md:text-[10px]">Promo {cardOffer.title}</span>
                                  </p>
                                  <p className="mt-0.5 text-[10px] text-slate-500 md:text-xs">≈ {rupiah(Math.round(cardOffer.promoPrice / Math.max(1, p.photoQuota)))} per foto · promo berakhir {formatDateTimeWib(cardOffer.endsAt)}</p>
                                </>
                              ) : (
                                <>
                                  <p className="mt-1.5 font-display text-lg font-extrabold leading-none text-brand-700 md:mt-3 md:text-2xl">{rupiah(p.price)}</p>
                                  <p className="mt-0.5 text-[10px] text-slate-500 md:text-xs">≈ {rupiah(pricePerPhoto(p))} per foto</p>
                                </>
                              )
                            })()}
                            <div className="mt-auto pt-2 md:pt-4">
                              <button
                                onClick={() => setDetailPkg(p)}
                                aria-label={`Lihat detail ${p.packageName}`}
                                className="btn btn-ghost w-full px-3 py-1.5 text-[11px] md:py-2 md:text-sm"
                              >
                                <Info size={13} /> Lihat Detail Paket
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                  {visiblePkgs.length === 0 && (
                    <p className="rounded-xl bg-brand-50 p-3 text-center text-xs leading-relaxed text-brand-900">Paket pendaftaran sedang disiapkan panitia — silakan cek lagi nanti atau hubungi panitia lewat WhatsApp.</p>
                  )}
                </div>
              )
            })()}
            <p className="mt-2.5 flex items-start gap-2 rounded-xl bg-brand-50 p-2.5 text-[10px] leading-relaxed text-brand-900 md:text-xs md:leading-relaxed">
              <Ticket size={14} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 break-words"><strong>Punya kupon dari event sebelumnya?</strong> Nilai potongan dan paket yang berlaku mengikuti ketentuan kupon yang kamu terima — masukkan kodenya saat pendaftaran dan potongannya dihitung otomatis.</span>
            </p>
          </Card>
        )}

        {tab === 'hadiah' && (
          <Card dense>
            <SectionTitle dense title="Hadiah Pemenang" subtitle="Juara utama per event, di luar undian & giveaway" />
            {prizes.length === 0 ? (
              <p className="rounded-xl bg-brand-50 p-3 text-center text-xs leading-relaxed text-brand-900">Daftar hadiah untuk event ini sedang disiapkan panitia — silakan cek lagi nanti atau hubungi panitia lewat WhatsApp.</p>
            ) : (
            <div className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] border-t-[3px] border-t-gold-400">
              {prizes.map((a, i) => (
                <div key={a.id} className={`flex items-center justify-between gap-2.5 px-2.5 py-1.5 md:px-4 md:py-3 ${i === 0 ? 'bg-gold-50' : 'bg-white'}`}>
                  <div className="flex min-w-0 items-center gap-2 md:gap-3">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full md:h-8 md:w-8 ${i === 0 ? 'bg-gold-500 text-white' : 'bg-brand-50 text-brand-600'}`}>
                      {(() => { const RowIcon = prizeRowIcon(a); return <RowIcon size={13} /> })()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-xs font-bold leading-snug text-slate-900 md:text-sm">{prizeDisplayTitle(a, prizes, activeCategories)}</p>
                      <p className="break-words text-[10px] leading-relaxed text-slate-500 md:text-xs">
                        {prizeDetail(a)} · {prizeCategories(a, activeCategories).map(categoryLabel).join(' + ') || 'Semua kategori'} · {prizeSlotCount(a, activeCategories)} slot
                        {(a.prizeType === 'GOLDEN_TICKET' || a.prizeType === 'VOUCHER') && (() => {
                          const row = state.costItems.find((c) => c.eventId === event.id && c.category === a.prizeType)
                          return row && row.unitCost > 0
                            ? <> · nilai {rupiah(row.unitCost)} per {a.prizeType === 'VOUCHER' ? 'potongan pendaftaran event berikutnya' : 'tiket pendaftaran gratis event berikutnya'}</>
                            : <> · ketentuan mengikuti kupon yang diterima pemenang</>
                        })()}
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-[13px] font-extrabold text-brand-700 md:text-base">{prizePublicLabel(a, activeCategories)}</span>
                </div>
              ))}
            </div>
            )}
            {totalCash > 0 && (
              <p className="mt-2.5 rounded-xl bg-gold-50 px-3 py-2 text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200 md:text-xs">
                Nilai tunai di atas adalah <strong>per slot pemenang</strong> — jumlah slot dan kategori tiap
                predikat tertulis di barisnya. Total hadiah uang tunai event ini{' '}
                <strong>{rupiah(totalCash)}</strong>{cashIsPerCategory ? <> = {rupiah(perCategoryCash)} per kategori × {activeCategories.length} kategori</> : ''}.
              </p>
            )}
            <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
              {event.isGiveawayActive && (
                <div className="rounded-xl bg-brand-50 p-2.5 text-brand-900">
                  <p className="flex items-center gap-1.5 break-words text-xs font-bold md:text-sm"><Gift size={13} /> {giveawayPrize?.title ?? event.giveawayTitle ?? 'Undian Piala Marmer'}</p>
                  <p className="mt-0.5 break-words text-[10px] leading-relaxed text-brand-800 md:text-xs md:leading-relaxed">Diundi untuk peserta beruntung di luar juara utama — semua peserta terverifikasi berkesempatan ikut.{giveawayPrize && prizeGiftLabel(giveawayPrize) ? ` Hadiah: ${prizeGiftLabel(giveawayPrize)}.` : ''}</p>
                </div>
              )}
              {event.isAntiZonkActive && (
                <div className="rounded-xl bg-gold-50 p-2.5 text-gold-900">
                  <p className="flex items-center gap-1.5 break-words text-xs font-bold md:text-sm"><ShieldCheck size={13} /> Promo Anti Zonk</p>
                  <p className="mt-0.5 break-words text-[10px] leading-relaxed text-gold-800 md:text-xs md:leading-relaxed">Paket Anti Zonk sudah termasuk piala — ikut lomba tanpa pulang dengan tangan kosong.</p>
                </div>
              )}
            </div>
          </Card>
        )}

        {tab === 'syarat' && (
          <Card dense>
            <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Syarat dan kriteria">
              <button role="tab" aria-selected={syaratMode === 'syarat'} onClick={() => setSyaratMode('syarat')} className={`app-press rounded-lg py-1.5 text-[11px] font-bold transition-all duration-200 sm:text-xs ${syaratMode === 'syarat' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Syarat Lomba · {terms.length}</button>
              <button role="tab" aria-selected={syaratMode === 'kriteria'} onClick={() => setSyaratMode('kriteria')} className={`app-press rounded-lg py-1.5 text-[11px] font-bold transition-all duration-200 sm:text-xs ${syaratMode === 'kriteria' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Kriteria Nilai · {criteria.length}</button>
            </div>
            {syaratMode === 'syarat' ? (
              <>
                <p className="mb-2 text-[10px] text-slate-500 md:text-sm">{terms.length} ketentuan yang wajib dipenuhi peserta</p>
                <ul className="space-y-1.5 md:space-y-3">
                  {terms.map((r, i) => (
                    <li key={i} className="flex gap-2 text-[11px] leading-relaxed text-slate-600 md:gap-2.5 md:text-sm md:leading-relaxed">
                      <span className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-brand-700 text-[9px] font-bold text-white md:h-5 md:w-5 md:text-[11px]">{i + 1}</span>
                      <span className="min-w-0 flex-1 break-words">{r}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p className="mb-2 text-[10px] text-slate-500 md:text-sm">{criteria.length} poin acuan juri menilai setiap foto</p>
                <ol className="grid gap-x-5 gap-y-1.5 md:gap-y-3 lg:grid-cols-2">
                  {criteria.map((c, i) => (
                    <li key={i} className="flex gap-2 text-[11px] leading-relaxed text-slate-600 md:gap-2.5 md:text-sm md:leading-relaxed">
                      <span className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-gold-500 text-[9px] font-bold text-white md:h-5 md:w-5 md:text-[11px]">{i + 1}</span>
                      <span className="min-w-0 flex-1 break-words">{c}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </Card>
        )}
      </div>

      <p className="pb-2 pt-1 text-center text-[11px] leading-relaxed text-slate-400">
        Laksha Tuah Photo Contest ·{' '}
        <Link to="/public/privasi" className="font-semibold text-brand-600 underline">Kebijakan Privasi</Link>
        {' '}·{' '}
        <Link to="/public/syarat" className="font-semibold text-brand-600 underline">Syarat &amp; Ketentuan</Link>
      </p>

      <PackageDetailModal
        pkg={detailPkg}
        promoPrice={isOpen && detailPkg ? activeSpecialOfferFor(state.specialOffers, event.id, detailPkg.id)?.promoPrice : undefined}
        promoTitle={isOpen && detailPkg ? activeSpecialOfferFor(state.specialOffers, event.id, detailPkg.id)?.title : undefined}
        open={!!detailPkg}
        onClose={() => setDetailPkg(null)}
        onSelect={isOpen ? (p) => { setDetailPkg(null); navigate(`/public/daftar?paket=${p.id}`) } : undefined}
        giveawayActive={event.isGiveawayActive}
        prizes={prizes}
        paymentSummary={
          state.paymentMethods.some((m) => m.eventId === event.id && m.isActive)
            ? state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive).map((m) => m.label).join(' · ')
            : undefined
        }
      />
    </div>
  )
}
