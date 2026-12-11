import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, Ticket, Timer } from 'lucide-react'
import type { SpecialOffer } from '../types'
import { rupiah } from '../lib/utils'
import { isSpecialOfferLive, specialOfferCountdown } from '../lib/specialOffer'

const pad2 = (n: number) => String(n).padStart(2, '0')

/**
 * Kartu Special Offer Beranda — promo terbatas satu paket: harga coret
 * vs harga promo, hemat, hitung mundur per detik, sisa klaim (bila
 * dibatasi jumlah), tombol Ambil Promo ke wizard Daftar dengan paket +
 * promo terpilih. Hilang sendiri saat promo berakhir/habis/nonaktif
 * (hitung mundur mencapai nol → kartu tidak dirender). Animasi halus:
 * masuk fade + titik berdenyut; menghormati prefers-reduced-motion
 * lewat aturan global index.css.
 */
export function SpecialOfferCard({ offer, packageName, normalPrice }: {
  offer: SpecialOffer
  packageName: string
  normalPrice: number
}) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!isSpecialOfferLive(offer, now) || offer.promoPrice >= normalPrice) return null
  const cd = specialOfferCountdown(offer.endsAt, now)
  if (cd.expired) return null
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
    <section
      aria-label={`Special offer: ${offer.title}`}
      className="animate-in mb-2.5 shrink-0 overflow-hidden rounded-[1.75rem] border border-gold-300 bg-brand-800 text-white shadow-[0_16px_36px_-18px_rgba(94,20,46,0.75)]"
    >
      <div className="px-3.5 py-3.5 md:px-7 md:py-6">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-gold-400 px-2.5 py-1 text-[10px] font-extrabold text-brand-900 md:text-[11px]">
            <Sparkles size={12} /> Special Offer
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/30 px-2.5 py-1 text-[10px] font-bold text-brand-100 md:text-[11px]">
            <Ticket size={12} className="text-gold-300" /> {packageName}
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-bold text-gold-300 md:text-[11px]">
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
          to={`/public/daftar?paket=${offer.packageId}&promo=${encodeURIComponent(offer.id)}`}
          className="btn mt-3.5 w-full bg-gold-400 px-5 py-3 text-sm font-extrabold text-brand-900 shadow-[0_10px_24px_-10px_rgba(189,138,36,0.9)] transition hover:bg-gold-300 active:translate-y-0 md:mt-5 md:w-auto md:px-7 md:text-base"
        >
          Ambil Promo
        </Link>
        <p className="mt-2 text-[10px] leading-relaxed text-brand-100 md:text-[11px]">
          Harga promo berlaku untuk paket ini selama promo berjalan. Promo tidak dapat digabung dengan kupon — potongan terbesar yang dipakai.
        </p>
      </div>
    </section>
  )
}
