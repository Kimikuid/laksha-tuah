import type { ReactNode } from 'react'
import { BadgeCheck, Check, Sparkles, Trophy } from 'lucide-react'
import { Button, Modal } from './ui'
import { certificateLabel, OFFICIAL_IG, prizeDetailLine, prizeGiftLabel, rupiah } from '../lib/utils'
import { packageIconFor } from '../lib/packageIcons'
import type { EventPackage, Prize } from '../types'

export const packageTrophyLabel = (t?: string) =>
  t ? `Piala ${t.replace('_LEGS', ' Kaki').replace('1_LEG', '1 Kaki')}` : ''

/** Label piala paket: teks bebas Owner bila ada, selain itu dari trophyType warisan. */
export const packageTrophyText = (p: EventPackage) =>
  p.trophyText?.trim() ? p.trophyText.trim() : packageTrophyLabel(p.trophyType)

/** Paket Anti Zonk = paket berpiala dalam kelompok "Promo Anti Zonk" (diatur Owner). */
export const isAntiZonkPackage = (p: EventPackage) =>
  p.includesTrophy && p.groupLabel === 'Promo Anti Zonk'

/** Harga efektif per foto, dibulatkan ke rupiah terdekat.
 *  `effectivePrice` = harga yang benar-benar dibayar (harga promo bila
 *  promo aktif untuk paket itu) — per foto tidak boleh memakai harga
 *  normal saat kartu/modal menampilkan harga promo. */
export const pricePerPhoto = (p: EventPackage, effectivePrice: number = p.price) =>
  p.photoQuota > 0 ? Math.round(effectivePrice / p.photoQuota) : effectivePrice

/** Keuntungan paket: baris benefit yang ditulis Owner untuk paket ini,
 *  lalu keuntungan baku yang berlaku umum untuk semua paket. */
export function packageBenefits(p: EventPackage, giveawayActive = false): string[] {
  const list = [...(p.benefits ?? [])]
  list.push(
    `Maksimal ${p.photoQuota} foto untuk 1 nomor peserta — semua foto yang diunggah dinilai juri`,
    'Sepasang anak kembar boleh didaftar sebagai satu entri dengan paket ini — satu nomor peserta untuk berdua, harga tetap satu paket (bukan per anak)',
    `Semua foto diposting di Instagram ${OFFICIAL_IG} dengan frame peserta resmi`,
    'E-sertifikat peserta dapat diunduh dari halaman Cek Status setelah foto peserta diposting panitia',
    'Berkesempatan memenangkan semua gelar juara utama dan hadiah uang tunai',
    'Kupon apresiasi (Golden Ticket / Voucher) dari event sebelumnya bisa dipakai untuk paket ini bila kuponnya mencakup paket ini — nilai potongannya mengikuti ketentuan kupon',
  )
  if (giveawayActive) list.push('Ikut undian Giveaway untuk peserta yang sudah terverifikasi')
  const trophy = packageTrophyText(p)
  if (p.includesTrophy && trophy) {
    list.push(isAntiZonkPackage(p)
      ? `${trophy} sudah termasuk dalam paket (Promo Anti Zonk) — piala tetap didapat walau belum menjadi juara utama`
      : `${trophy} sudah termasuk dalam paket — piala tetap didapat walau belum menjadi juara utama`)
  }
  if (/free ongkir/i.test(p.packageName) && !list.some((b) => /free ongkir/i.test(b))) {
    list.push('Gratis ongkos kirim piala untuk wilayah Pulau Jawa')
  }
  return list
}

export interface PackageGroup { label: string; items: EventPackage[]; gold: boolean; hint: string }

const GROUP_HINTS: Record<string, string> = {
  'Paket Reguler': 'Fleksibel untuk mulai ikut lomba',
  'Promo Anti Zonk': 'Piala sudah pasti didapat, apa pun hasil penilaian juri',
}

/** Kelompokkan paket mengikuti label kelompok dari Manajer Paket Owner:
 *  "Paket Reguler" lebih dulu, "Promo Anti Zonk" berikutnya (aksen emas),
 *  lalu kelompok kustom sesuai urutan kemunculannya. */
export function groupPackages(pkgs: EventPackage[]): PackageGroup[] {
  const order = ['Paket Reguler', 'Promo Anti Zonk']
  const map = new Map<string, EventPackage[]>()
  for (const p of pkgs) {
    const arr = map.get(p.groupLabel) ?? []
    arr.push(p)
    map.set(p.groupLabel, arr)
  }
  const labels = [...map.keys()].sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
  return labels.map((label) => ({
    label,
    items: map.get(label) ?? [],
    gold: label === 'Promo Anti Zonk',
    hint: GROUP_HINTS[label] ?? '',
  }))
}

/** Id paket aktif dengan harga per foto termurah — lencana "Paling hemat per foto". */
export function cheapestPackageId(pkgs: EventPackage[]): number | null {
  if (pkgs.length === 0) return null
  return pkgs.reduce((best, p) => (pricePerPhoto(p) < pricePerPhoto(best) ? p : best), pkgs[0] as EventPackage).id
}

/**
 * Popup detail lengkap satu paket pendaftaran: nama utuh (tidak terpotong),
 * harga total & per foto, kuota foto, piala, dan daftar keuntungan.
 * Dipakai di Beranda dan di langkah Pilih Paket pada wizard Daftar.
 */
export function PackageDetailModal({
  pkg,
  open,
  onClose,
  giveawayActive = false,
  prizes,
  paymentSummary,
  selected = false,
  onSelect,
  promoPrice,
  promoTitle,
}: {
  pkg: EventPackage | null
  open: boolean
  onClose: () => void
  giveawayActive?: boolean
  /** Hadiah utama event (dari Daftar Hadiah Owner) — tampil di popup ini. */
  prizes?: Prize[]
  /** Metode pembayaran aktif milik Owner (label digabung); kosong = belum diatur Owner. */
  paymentSummary?: string
  selected?: boolean
  onSelect?: (p: EventPackage) => void
  /** Harga promo aktif untuk paket ini (Special Offer) — bila lebih
   *  murah dari harga normal, inilah harga yang ditampilkan & dibagi
   *  per foto, sama seperti kartu Beranda/Daftar. */
  promoPrice?: number
  promoTitle?: string
}) {
  if (!pkg) return null
  const Icon = packageIconFor(pkg)
  const hasPromo = promoPrice != null && promoPrice < pkg.price
  const effectivePrice = hasPromo ? promoPrice : pkg.price
  const facts: { label: string; value: ReactNode }[] = [
    { label: 'Kelompok', value: pkg.groupLabel },
    { label: 'Jumlah foto', value: `Maksimal ${pkg.photoQuota} foto` },
    { label: 'Nomor peserta', value: '1 nomor untuk semua foto' },
    {
      label: 'Piala',
      value: pkg.includesTrophy
        ? <span className="inline-flex items-center gap-1.5"><Trophy size={14} className="shrink-0 text-gold-500" />{packageTrophyText(pkg) || 'Sudah termasuk'}</span>
        : 'Belum termasuk',
    },
    {
      label: 'Cara bayar',
      value: paymentSummary
        ? <span className="break-words">{paymentSummary}</span>
        : 'Belum diatur Owner — hubungi panitia',
    },
  ]
  return (
    <Modal open={open} onClose={onClose} title="Detail Paket Pendaftaran">
      <div className="space-y-4">
        {/* Kepala paket: ikon + nama utuh + label, lalu harga besar
            dengan harga per foto di barisnya sendiri — tidak bertumpuk. */}
        <div className={`rounded-2xl border p-4 ${pkg.includesTrophy ? 'border-gold-300 bg-gold-50/70' : 'border-[var(--line)] bg-brand-50/60'}`}>
          <div className="flex items-start gap-3">
            <span className={`icon-tile shrink-0 ${pkg.includesTrophy ? 'bg-gold-500 text-white' : 'bg-brand-500 text-white'}`}>
              <Icon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-bold leading-snug text-slate-900">{pkg.packageName}</p>
              <p className="mt-1 break-words text-xs leading-relaxed text-slate-500">
                Berlaku untuk kategori peserta event ini · 1 pendaftar = 1 nomor peserta · sepasang anak kembar dihitung satu entri
              </p>
            </div>
          </div>
          {isAntiZonkPackage(pkg) && (
            <span className="chip mt-3 bg-gold-500 text-white">
              <Sparkles size={11} /> Promo Anti Zonk — piala pasti didapat
            </span>
          )}
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-dashed border-slate-900/10 pt-3">
            <p className="font-display text-[28px] font-extrabold leading-none text-brand-700">{rupiah(effectivePrice)}</p>
            {hasPromo && <p className="text-sm font-medium text-slate-400 line-through">{rupiah(pkg.price)}</p>}
            {hasPromo && <span className="rounded-full bg-gold-400 px-2 py-0.5 text-[10px] font-extrabold text-brand-900">Promo{promoTitle ? ` ${promoTitle}` : ''}</span>}
            <p className="text-xs font-medium text-slate-500">setara {rupiah(pricePerPhoto(pkg, effectivePrice))} per foto</p>
          </div>
        </div>

        {/* Fakta paket: satu baris penuh per fakta, label kiri nilai kanan,
            dipisah garis tipis agar mudah dipindai di HP. */}
        <dl className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] px-4">
          {facts.map((f) => (
            <div key={f.label} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
              <dt className="shrink-0 text-slate-500">{f.label}</dt>
              <dd className="text-right font-bold text-slate-900">{f.value}</dd>
            </div>
          ))}
        </dl>

        <div>
          <p className="mb-2 text-sm font-bold text-slate-900">Yang didapat dari paket ini</p>
          <ul className="space-y-2">
            {packageBenefits(pkg, giveawayActive).map((b) => (
              <li key={b} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-slate-600">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <Check size={12} />
                </span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        {prizes && prizes.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-bold text-slate-900">Hadiah yang diperebutkan</p>
            <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)]">
              {prizes.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 bg-white px-3 py-2 text-[13px]">
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-slate-900">{p.title}</span>
                    <span className="block truncate text-[11px] text-slate-500">{[p.trophyText?.trim(), prizeDetailLine(p)].filter((x, i, arr) => !!x && arr.indexOf(x) === i && !(x && prizeDetailLine(p).includes(x) && x !== prizeDetailLine(p))).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 font-display text-sm font-extrabold text-brand-700">{p.cashAmount > 0 ? rupiah(p.cashAmount) : (prizeGiftLabel(p) || certificateLabel(p.certificate))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="flex items-start gap-2.5 rounded-xl bg-brand-50 p-3 text-xs leading-relaxed text-brand-900">
          <BadgeCheck size={15} className="mt-px shrink-0" />
          <span>
            Punya kupon? Nilai potongan dan paket yang berlaku mengikuti ketentuan kupon yang kamu terima —
            tidak ada nominal tetap. Masukkan kodenya pada langkah Pembayaran saat mendaftar dan potongannya
            dihitung otomatis.
          </span>
        </p>

        {onSelect && (
          selected ? (
            <p className="flex items-center justify-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm font-bold text-brand-700">
              <Check size={15} /> Paket ini sudah dipilih
            </p>
          ) : (
            <Button className="w-full py-3 text-sm sm:text-base" onClick={() => onSelect(pkg)}>
              Pilih Paket Ini
            </Button>
          )
        )}
      </div>
    </Modal>
  )
}
