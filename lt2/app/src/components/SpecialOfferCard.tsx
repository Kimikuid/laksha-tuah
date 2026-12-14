import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, Ticket, Timer, X } from 'lucide-react'
import type { SpecialOffer } from '../types'
import { formatDateTimeWib, rupiah } from '../lib/utils'
import { isSpecialOfferLive, offerBarFrequency, offerPopupFrequency, specialOfferCountdown } from '../lib/specialOffer'
import type { SpecialOfferFrequency } from '../types'

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Label tutup menjelaskan berapa lama popup/bar sembunyi setelah
 *  ditutup, mengikuti frekuensi pilihan Owner. */
const closeLabel = (noun: string, frequency: SpecialOfferFrequency): string =>
  frequency === 'hourly' ? `Tutup ${noun} untuk jam ini`
    : frequency === 'daily' ? `Tutup ${noun} untuk hari ini`
      : frequency === 'every_visit' ? `Tutup ${noun} untuk kunjungan ini`
        : `Tutup ${noun}`

const useNowSeconds = () => {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

const offerHref = (offer: SpecialOffer) =>
  `/public/daftar?paket=${offer.packageId}&promo=${encodeURIComponent(offer.id)}`

/**
 * Isi promo bersama untuk kartu Beranda + popup overlay — harga coret
 * vs harga promo, hemat, hitung mundur per detik, sisa klaim (bila
 * dibatasi jumlah), tombol Ambil Promo ke wizard Daftar dengan paket +
 * promo terpilih. Mengembalikan null saat promo berakhir/habis/
 * nonaktif. Animasi halus; menghormati prefers-reduced-motion lewat
 * aturan global index.css.
 */
function SpecialOfferBody({ offer, packageName, normalPrice, now, onCta, padRightForClose = false }: {
  offer: SpecialOffer
  packageName: string
  normalPrice: number
  now: Date
  onCta?: () => void
  padRightForClose?: boolean
}) {
  const cd = specialOfferCountdown(offer.endsAt, now)
  const hemat = normalPrice - offer.promoPrice
  const pct = Math.round((hemat / normalPrice) * 100)
  const limited = offer.claimLimit > 0
  const remaining = offer.remainingClaims ?? 0
  const claimedPct = limited ? Math.min(100, Math.round((offer.claimedCount / offer.claimLimit) * 100)) : 0
  const units = [
    { value: cd.days, label: 'Hari' },
    { value: cd.hours, label: 'Jam' },
    { value: cd.minutes, label: 'Menit' },
    { value: cd.seconds, label: 'Detik' },
  ]
  return (
    <div className="px-3.5 py-3.5 md:px-7 md:py-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-gold-400 px-2.5 py-1 text-[10px] font-extrabold text-brand-900 md:text-[11px]">
          <Sparkles size={12} /> Promo
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-white/30 px-2.5 py-1 text-[10px] font-bold text-brand-100 md:text-[11px]">
          <Ticket size={12} className="text-gold-300" /> {packageName}
        </span>
        <span className={`ml-auto inline-flex items-center gap-1.5 text-[10px] font-bold text-gold-300 md:text-[11px] ${padRightForClose ? 'pr-10' : ''}`}>
          <span className="pulse-dot h-2 w-2 rounded-full bg-gold-400" aria-hidden="true" />
          Promo terbatas
        </span>
      </div>
      <h2 className="mt-2 break-words font-display text-xl font-extrabold leading-tight md:text-3xl">
        {offer.title}
      </h2>
      {offer.blurb && (
        <p className="mt-1 max-w-xl break-words text-xs leading-relaxed text-brand-100 md:text-sm">
          {offer.blurb}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2 md:mt-4">
        <div>
          <p className="text-[11px] font-semibold text-brand-100 line-through decoration-gold-400 decoration-2 md:text-sm">
            {rupiah(normalPrice)}
          </p>
          <p className="font-display text-[28px] font-extrabold leading-none text-gold-300 md:text-4xl">
            {rupiah(offer.promoPrice)}
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-brand-800 md:text-xs">
          Hemat {rupiah(hemat)} ({pct}%)
        </span>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2 md:mt-5" role="timer" aria-label="Sisa waktu promo">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-100 md:text-xs">
          <Timer size={14} className="text-gold-300" /> Berakhir dalam
        </span>
        <div className="flex gap-1.5">
          {units.map((u) => (
            <span key={u.label} className="min-w-[3rem] rounded-xl border border-white/20 bg-brand-900/60 px-2 py-1.5 text-center">
              <span className="block font-display text-base font-extrabold leading-none tabular-nums md:text-lg">
                {pad2(u.value)}
              </span>
              <span className="mt-0.5 block text-[9px] font-bold text-brand-100">{u.label}</span>
            </span>
          ))}
        </div>
        <span className="text-[11px] font-semibold text-brand-100 md:text-xs">
          Berakhir {formatDateTimeWib(offer.endsAt)}
        </span>
        {limited && (
          <span className="text-[11px] font-bold text-gold-300 md:text-xs">
            Sisa {remaining} dari {offer.claimLimit} klaim
          </span>
        )}
      </div>
      {limited && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
          <div
            className="h-full rounded-full bg-gold-400 transition-[width] duration-700"
            style={{ width: `${claimedPct}%` }}
          />
        </div>
      )}

      <Link
        to={offerHref(offer)}
        onClick={onCta}
        className="btn mt-3.5 w-full bg-gold-400 px-5 py-3 text-sm font-extrabold text-brand-900 shadow-[0_10px_24px_-10px_rgba(189,138,36,0.9)] transition hover:bg-gold-300 active:translate-y-0 md:mt-5 md:w-auto md:px-7 md:text-base"
      >
        Ambil Promo
      </Link>
      <p className="mt-2 text-[10px] leading-relaxed text-brand-100 md:text-[11px]">
        Harga promo berlaku untuk paket ini selama promo berjalan. Promo tidak dapat digabung dengan kupon — potongan terbesar yang dipakai.
      </p>
    </div>
  )
}

const isRenderable = (offer: SpecialOffer, normalPrice: number, now: Date) =>
  isSpecialOfferLive(offer, now)
  && offer.promoPrice < normalPrice
  && !specialOfferCountdown(offer.endsAt, now).expired

/**
 * Kartu promo Beranda. Hilang sendiri saat promo berakhir/
 * habis/nonaktif (hitung mundur mencapai nol → kartu tidak dirender).
 */
export function SpecialOfferCard({ offer, packageName, normalPrice }: {
  offer: SpecialOffer
  packageName: string
  normalPrice: number
}) {
  const now = useNowSeconds()
  if (!isRenderable(offer, normalPrice, now)) return null
  return (
    <section
      aria-label={`Promo: ${offer.title}`}
      className="animate-in mb-2.5 shrink-0 overflow-hidden rounded-[1.75rem] border border-gold-300 bg-brand-800 text-white shadow-[0_16px_36px_-18px_rgba(94,20,46,0.75)]"
    >
      <SpecialOfferBody offer={offer} packageName={packageName} normalPrice={normalPrice} now={now} />
    </section>
  )
}

/**
 * Popup overlay promo (tipe tampilan pilihan Owner): kartu
 * promo besar di tengah Beranda publik, tombol tutup jelas, ketuk
 * latar/Esc menutup, fokus pindah ke tombol tutup dan kembali ke
 * elemen sebelumnya saat ditutup. Penolakan menurut frekuensi Owner ditangani
 * pemanggil (lib/specialOffer shouldShow/dismissSpecialOfferPopup).
 */
export function SpecialOfferPopup({ offer, packageName, normalPrice, onClose }: {
  offer: SpecialOffer
  packageName: string
  normalPrice: number
  onClose: () => void
}) {
  const now = useNowSeconds()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [onClose])
  if (!isRenderable(offer, normalPrice, now)) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Promo: ${offer.title}`}
    >
      <button
        type="button"
        aria-label={closeLabel('promo', offerPopupFrequency(offer))}
        onClick={onClose}
        className="animate-fade absolute inset-0 cursor-default bg-brand-900/60"
      />
      <section className="animate-in relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-[1.75rem] border border-gold-300 bg-brand-800 text-white shadow-[0_24px_48px_-16px_rgba(94,20,46,0.8)]">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={closeLabel('promo', offerPopupFrequency(offer))}
          className="app-press absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-300"
        >
          <X size={17} />
        </button>
        <SpecialOfferBody offer={offer} packageName={packageName} normalPrice={normalPrice} now={now} onCta={onClose} padRightForClose />
      </section>
    </div>
  )
}

/**
 * Bar lengket bawah promo (tipe tampilan pilihan Owner):
 * strip ringkas judul + hitung mundur + Ambil, menempel di atas
 * navbar bawah publik sebagai elemen layout (tidak menutupi konten).
 * Ditutup = sembunyi menurut frekuensi Owner (bawaan: hari itu saja,
 * besok muncul lagi; pemanggil menyimpan penolakan).
 */
export function SpecialOfferBar({ offer, packageName, normalPrice, onClose }: {
  offer: SpecialOffer
  packageName: string
  normalPrice: number
  onClose: () => void
}) {
  const now = useNowSeconds()
  if (!isRenderable(offer, normalPrice, now)) return null
  const cd = specialOfferCountdown(offer.endsAt, now)
  const countdown = cd.days > 0
    ? `${cd.days}h ${pad2(cd.hours)}:${pad2(cd.minutes)}`
    : `${pad2(cd.hours)}:${pad2(cd.minutes)}:${pad2(cd.seconds)}`
  return (
    <div
      aria-label={`Promo: ${offer.title}`}
      className="animate-in shrink-0 border-t border-gold-300 bg-brand-800 text-white print:hidden"
    >
      <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 py-2 md:px-6">
        <Sparkles size={15} className="shrink-0 text-gold-300" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-xs font-bold leading-tight md:text-sm">
          <span className="block truncate">{offer.title}</span>
          <span className="block truncate text-[10px] font-semibold text-brand-100">Berakhir {formatDateTimeWib(offer.endsAt)}</span>
        </p>
        <span className="shrink-0 text-[11px] font-semibold text-brand-100 md:text-xs">
          <span className="hidden sm:inline">{packageName} · </span><span className="font-extrabold text-gold-300">{rupiah(offer.promoPrice)}</span>
        </span>
        <span className="shrink-0 text-[11px] font-bold tabular-nums text-gold-300 md:text-xs" role="timer" aria-label="Sisa waktu promo">
          {countdown}
        </span>
        <Link
          to={offerHref(offer)}
          className="btn shrink-0 bg-gold-400 px-3.5 py-1.5 text-xs font-extrabold text-brand-900 transition hover:bg-gold-300 md:text-sm"
        >
          Ambil
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel('bar promo', offerBarFrequency(offer))}
          className="app-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-brand-100 transition hover:bg-white/15 hover:text-white"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  )
}
