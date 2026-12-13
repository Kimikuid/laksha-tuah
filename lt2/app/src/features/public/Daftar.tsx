import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, ChevronLeft, ChevronRight, Crown, Gift, ImagePlus, Landmark, Loader2, QrCode, ShieldCheck, Sparkles, Ticket, Trophy, UploadCloud, Wallet, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Lightbox, Modal, SectionTitle, useToast } from '../../components/ui'
import { PackageDetailModal, cheapestPackageId, groupPackages, packageTrophyText, pricePerPhoto } from '../../components/PackageDetail'
import { qrisImageSrc } from '../../lib/assetStore'
import { handleImgError } from './imgFallback'
import { catalogPackageCode } from '../../lib/gasMap'
import { packageIconFor } from '../../lib/packageIcons'
import { birthDateBoundsForEvent, categoryLabel, checkCooldown, classifyAge, couponDiscount, enabledCategoriesOf, eventCouponClaimError, eventCouponDiscount, eventStatusLabel, mainPrizes, normalizeHandle, readFileAsDataURL, registrationAgeError, rupiah, uid, validateWaNumber } from '../../lib/utils'
import type { CatalogPackage, ContestEvent, Coupon, EventCoupon, EventPackage, RegistrationPhoto } from '../../types'
import { activeSpecialOfferFor, resolvePromoCoupon, specialOfferDiscount } from '../../lib/specialOffer'

interface PickedPhoto { id: string; name: string; size: number; dataUrl: string }

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export const STEPS = ['Paket', 'Data Anak', 'Foto', 'Pembayaran'] as const

export const PAYMENT_METHODS = [
  { id: 'QRIS', label: 'QRIS', desc: 'Scan pakai aplikasi pembayaran', icon: QrCode },
  { id: 'TRANSFER', label: 'Transfer', desc: 'BCA, BNI, Mandiri, dll.', icon: Landmark },
  { id: 'EWALLET', label: 'E-Wallet', desc: 'GoPay, OVO, DANA, ShopeePay', icon: Wallet },
] as const

/* ADAPTASI PORT (W3): alias `PaymentMethod` live dihapus — di live pun
   hanya deklarasi tanpa pemakaian, dan tsconfig lt2 (noUnusedLocals)
   menolaknya (TS6196). Tidak ada perilaku yang berubah. */

const PACKAGE_STYLE: Record<string, { icon: typeof Camera; color: string }> = {
  REG_1: { icon: Camera, color: 'bg-brand-50 text-brand-600 ring-1 ring-brand-100' },
  REG_3: { icon: Sparkles, color: 'bg-brand-500 text-white' },
  REG_6: { icon: ImagePlus, color: 'bg-brand-100 text-brand-700 ring-1 ring-brand-200' },
  ANTI_ZONK_1LEG: { icon: Gift, color: 'bg-gold-100 text-gold-700 ring-1 ring-gold-200' },
  ANTI_ZONK_2LEGS: { icon: Crown, color: 'bg-gold-500 text-white' },
}

/**
 * ADAPTASI PORT (W3) — dipertahankan dari Daftar lt2 (ccab4ea):
 * Paket legacy yang ditampilkan di wizard = cermin paket katalog aktif.
 * Pencocokan memakai KODE paket (`catalogPackageCode`), bukan id katalog
 * mentah — id dari GAS (`pkg-reg_1`) dan dari seed lokal (`cat-3-REG_1`)
 * berbeda bentuknya tapi kodenya sama (`REG_1`). Pencocokan id mentah
 * (`c.id === 'cat-<eventId>-<kode>'`) membuat wizard kosong di mode GAS
 * padahal paket yang sama tampil di Beranda dan Owner > Paket.
 * Tanpa katalog (fallback), paket legacy tampil apa adanya.
 */
export const wizardPackagesFor = (
  event: ContestEvent | undefined,
  catalogPackages: CatalogPackage[],
): ContestEvent['packages'] => {
  if (!event) return []
  if (catalogPackages.length === 0) return event.packages.filter((p) => !p.includesTrophy || event.isAntiZonkActive)
  return event.packages.filter((p) => catalogPackages.some((c) => catalogPackageCode(c.id) === p.packageCode))
    .filter((p) => !p.includesTrophy || event.isAntiZonkActive)
}

/** True bila paket yang dipilih benar-benar ada di daftar yang ditampilkan wizard. */
export const hasValidPackageSelection = (
  packageId: number,
  wizardPackages: ContestEvent['packages'],
): boolean => packageId !== 0 && wizardPackages.some((p) => p.id === packageId)

/** ISO yyyy-mm-dd → tampilan dd/mm/yyyy. */
export const isoToDdMmYyyy = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[2]}/${m[3]}/${m[1]}` : ''
}

/** dd/mm/yyyy lengkap → ISO yyyy-mm-dd; null bila tanggalnya tidak ada
 *  di kalender (mis. 31/02/2021) atau formatnya belum lengkap. */
export const ddMmYyyyToIso = (text: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
  if (!m) return null
  const d = Number(m[1])
  const mo = Number(m[2])
  const y = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1) return null
  if (d > new Date(y, mo, 0).getDate()) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Input tanggal lahir format Indonesia dd/mm/yyyy.
 *  <input type="date"> menampilkan mm/dd/yyyy bila locale browser
 *  en-US — pengguna Indonesia membaca dd/mm/yyyy. Komponen ini memakai
 *  text input + mask angka, dan menyimpan nilai ISO yyyy-mm-dd ke
 *  parent, jadi classifyAge / validateBirthDate / server tidak berubah.
 *  Kursor melompat ke akhir saat mengetik di tengah (mask dihitung ulang
 *  dari digit) — perilaku wajar untuk kolom tanggal bermask. */
export function BirthDateInput({ label, value, min, max, minError, maxError, onChange, error }: {
  label: string
  /** Nilai ISO yyyy-mm-dd ('' = kosong). */
  value: string
  /** Batas ISO (inklusif) — di luar itu tampil pesan, bukan ISO lama. */
  min?: string
  max?: string
  minError?: string
  maxError?: string
  onChange: (iso: string) => void
  error?: string
}) {
  const [text, setText] = useState(() => isoToDdMmYyyy(value))
  const [localError, setLocalError] = useState('')
  // Nilai dari luar (pulih draft / reset) menimpa tampilan; ketikan
  // sendiri tidak boleh menghapus isian — bedakan lewat ref ISO terakhir
  // yang dikirim, bukan lewat `value` mentah (ketikan parsial mengirim
  // '' sehingga effect naif akan mengosongkan kolom saat mengedit).
  const lastIsoRef = useRef(value)
  useEffect(() => {
    if (value !== lastIsoRef.current) {
      lastIsoRef.current = value
      setText(isoToDdMmYyyy(value))
    }
  }, [value])

  const emit = (iso: string) => {
    lastIsoRef.current = iso
    onChange(iso)
  }

  const apply = (next: string) => {
    setText(next)
    if (next.length === 10) {
      const iso = ddMmYyyyToIso(next)
      if (!iso) {
        setLocalError('Tanggal tidak valid — periksa tanggal, bulan, dan tahunnya.')
        emit('')
        return
      }
      if (min && iso < min) {
        setLocalError(minError ?? 'Tanggal lahir terlalu lama untuk lomba ini.')
        emit('')
        return
      }
      if (max && iso > max) {
        setLocalError(maxError ?? 'Tanggal lahir tidak boleh di masa depan.')
        emit('')
        return
      }
      setLocalError('')
      emit(iso)
      return
    }
    setLocalError('')
    emit('')
  }

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value
    // Tempel nilai ISO utuh (mis. dari autofill) dipakai apa adanya.
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      apply(isoToDdMmYyyy(raw))
      return
    }
    const digits = raw.replace(/\D/g, '').slice(0, 8)
    let next = digits
    if (digits.length > 4) next = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
    else if (digits.length > 2) next = `${digits.slice(0, 2)}/${digits.slice(2)}`
    apply(next)
  }

  return (
    <Input
      label={label}
      value={text}
      onChange={onInput}
      onBlur={() => {
        if (text && text.length < 10) setLocalError('Lengkapi tanggal lahir dengan format dd/mm/yyyy.')
      }}
      placeholder="dd/mm/yyyy"
      inputMode="numeric"
      autoComplete="bday"
      error={error || localError || undefined}
    />
  )
}

/** Event yang dipakai wizard: event aktif staf bila OPEN, jika tidak event
 *  OPEN pertama. BUG-2 (uji live 2026-12-05): wizard memakai event OPEN
 *  pertama sehingga pendaftaran masuk Event Ke-1 padahal Event Ke-2 yang
 *  aktif — Beranda/Status sudah mengikuti activeEventId, wizard adalah
 *  satu-satunya halaman publik yang tidak. Bila tidak ada event aktif
 *  (pengunjung biasa), perilaku sama seperti sebelumnya: event OPEN
 *  pertama. */
export const wizardEventFor = (
  events: ContestEvent[],
  activeEventId?: number,
): ContestEvent | undefined =>
  events.find((e) => e.id === activeEventId && e.status === 'OPEN')
  ?? events.find((e) => e.status === 'OPEN')

/* ===== Draft wizard (M18) =====
   Isian form tersimpan ke localStorage (tanpa foto mentah; foto hanya
   dicatat namanya) dan dipulihkan saat pendaftar kembali — refresh atau
   pindah halaman tidak lagi menghapus semua isian. SATU kunci saja (bukan
   per event): draft selalu milik wizard yang terakhir diisi, dan
   `eventId` di dalam payload tetap mencegah draft event lain ikut pulih.
   Satu kunci juga membuat penghapusan draft bisa dilakukan dengan satu
   `removeItem` — tanpa enumerasi kunci (yang tidak tersedia di semua
   lingkungan, mis. stub localStorage test). */
const DRAFT_KEY = 'laksha-daftar-draft-v1'

interface WizardDraft {
  v: 1
  eventId: number
  step: number
  childName: string
  isTwin: boolean
  twinName: string
  birthDate: string
  domicile: string
  handle: string
  whatsapp: string
  packageId: number
  couponQuery: string
  eventCouponCode: string
  paymentMethodId: number
  photoNames: string[]
}

const readDraft = (eventId: number): WizardDraft | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WizardDraft
    if (!parsed || parsed.v !== 1 || parsed.eventId !== eventId) return null
    return parsed
  } catch {
    return null
  }
}

/** Hapus draft wizard (dipakai tombol "Hapus draft", setelah sukses
 *  terkirim, dan isolasi test — localStorage stub test dipakai bersama
 *  semua test). */
export const clearWizardDraft = () => {
  try { localStorage.removeItem(DRAFT_KEY) } catch { /* abaikan */ }
}

/** Placeholder pembayaran yang TIDAK BOLEH tampil ke pendaftar (M4):
 *  "Transfer BCA 1234567890…" adalah nomor contoh seed, bukan rekening
 *  panitia. Instruksi pembayaran hanya ditampilkan bila bukan placeholder. */
const PAYMENT_INFO_PLACEHOLDER = /1234567890/

export function Daftar() {
  // ADAPTASI PORT (W3): claimEventCoupon/releaseEventCoupon + gasEnabled/
  // gasStatus/gasError/gasRefresh dipertahankan dari Daftar lt2 (ccab4ea)
  // — kupon event (Golden Ticket/Voucher kelolaan Owner) hanya ada di
  // state.eventCoupons (GAS Coupons tidak mengisi state.coupons), dan
  // guard hidrasi GAS mencegah seed lokal tampil saat memuat.
  const { state, gasEnabled, gasStatus, gasError, gasRefresh, submitRegistrationAsync, gasValidateCoupon, claimCoupon, claimEventCoupon } = useStore()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const event = wizardEventFor(state.events, state.activeEventId)
  const photoInput = useRef<HTMLInputElement>(null)
  const proofInput = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState(0)
  const [childName, setChildName] = useState('')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [domicile, setDomicile] = useState('')
  const [handle, setHandle] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  // ADAPTASI PORT (W3): initializer default paket live disalin VERBATIM —
  // `(ps.find(p => p.isFeatured) ?? ps[1] ?? ps[0])?.id ?? 0` — hanya saja
  // `ps` di sini adalah wizardPackages (cermin katalog lewat kode, §3),
  // bukan `event.packages` aktif: paket legacy GAS/seed saat ini belum
  // membawa isActive/isFeatured (celah data seed/gasMap — lihat laporan),
  // sehingga filter isActive di sini akan mengosongkan wizard. Pencarian
  // isFeatured tetap jalan bila data sudah terisi; hari ini hasilnya
  // jatuh ke ps[1] = Reguler 3 Foto, sama seperti live dan seperti lt2.
  const [packageId, setPackageId] = useState<number>(() => {
    const ps = wizardPackagesFor(event, state.eventPackages ?? [])
    // Tombol "Ambil Promo" Beranda: ?paket=<id>&promo=<id promo>.
    const wanted = Number(searchParams.get('paket'))
    if (wanted && ps.some((p) => p.id === wanted)) return wanted
    return (ps.find((p) => p.isFeatured) ?? ps[1] ?? ps[0])?.id ?? 0
  })
  // Special Offer: menyala otomatis untuk paket terpilih yang sedang
  // promo; pendaftar bisa mematikannya. promoGone = pesan server saat
  // promo berakhir/habis di tengah pengisian (minta persetujuan harga
  // normal — tidak pernah naik diam-diam).
  const [promoOn, setPromoOn] = useState(true)
  const [promoGone, setPromoGone] = useState('')
  const [detailPkg, setDetailPkg] = useState<EventPackage | null>(null)
  const [couponQuery, setCouponQuery] = useState('')
  const [coupon, setCoupon] = useState<Coupon | null>(null)
  const [eventCouponCode, setEventCouponCode] = useState('')
  const [eventCoupon, setEventCoupon] = useState<EventCoupon | null>(null)
  const [eventCouponError, setEventCouponError] = useState('')
  const [paymentMethodId, setPaymentMethodId] = useState<number>(0)
  const [qrisUrl, setQrisUrl] = useState('')
  const [qrisOpen, setQrisOpen] = useState(false)
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [photoPreview, setPhotoPreview] = useState<number | null>(null)
  const [proofUrl, setProofUrl] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // M7: guard double-submit yang berlaku seketika (ref, bukan hanya state
  // `submitting` yang baru mematikan tombol setelah re-render).
  const submittingRef = useRef(false)
  // M18: draft wizard — ada tidaknya draft tersimpan + nama-nama foto draft
  // (foto mentah tidak pernah disimpan; foto draft harus dipilih ulang).
  const [hasDraft, setHasDraft] = useState(false)
  const [draftPhotoNames, setDraftPhotoNames] = useState<string[]>([])

  const pkg = event?.packages.find((p) => p.id === packageId)
  // ADAPTASI PORT (W3): paket katalog aktif event ini + paket katalog
  // yang bersesuaian dengan paket legacy terpilih (lewat kode) — dipakai
  // kupon event, yang cakupannya dinyatakan dalam id katalog.
  const catalogPackages = useMemo(() => event
    ? (state.eventPackages ?? []).filter((p) => p.eventId === event.id && p.active).sort((a, b) => a.sortOrder - b.sortOrder)
    : [], [event, state.eventPackages])
  const catalogForLegacy = (legacyCode: string) => catalogPackages.find((c) => catalogPackageCode(c.id) === legacyCode || c.name === event?.packages.find((p) => p.packageCode === legacyCode)?.packageName)
  const catalogPkg = pkg ? catalogForLegacy(pkg.packageCode) : undefined
  const catalogPkgId = catalogPkg?.id ?? (pkg ? String(pkg.id) : '')
  // ADAPTASI PORT (W3): paket yang ditampilkan wizard = cermin katalog
  // lewat kode (wizardPackagesFor), bukan event.packages mentah — §3.
  const wizardPackages = useMemo(
    () => wizardPackagesFor(event, catalogPackages),
    [event, catalogPackages],
  )
  // Saklar kategori per event (2026-12-14): batas tanggal lahir +
  // klasifikasi mengikuti kategori yang dinyalakan Owner. Di luar batas
  // tampil pesan kategori yang jelas, bukan mentok diam-diam.
  const enabledCategories = enabledCategoriesOf(event)
  const openEnabled = enabledCategories.includes('OPEN')
  const birthBounds = event ? birthDateBoundsForEvent(event) : { min: undefined, max: new Date().toISOString().slice(0, 10) }
  const minBirth = birthBounds.min
  const maxBirth = birthBounds.max
  const activeCategoryText = enabledCategories.map(categoryLabel).join(', ')
  // M20: klasifikasi usia memakai tanggal BUKA event (bukan hari ini) —
  // sama seperti server.
  const age = birthDate ? classifyAge(birthDate, event ? new Date(event.openDate) : undefined, {
    babyMaxMonths: event?.babyMaxMonths, kidsMaxMonths: event?.kidsMaxMonths, enabledCategories,
  }) : null
  // Label peserta: Open aktif → "Data Peserta" (peserta bisa dewasa);
  // tanpa Open tetap "Data Anak" seperti biasa.
  const participantWord = openEnabled ? 'Peserta' : 'Anak'
  const stepLabels = STEPS.map((label) => (label === 'Data Anak' && openEnabled ? 'Data Peserta' : label))
  const cooldown = useMemo(
    () => checkCooldown(childName, handle, event?.eventNumber ?? 0, state.winners, state.events, state.registrations),
    [childName, handle, event, state.winners, state.events, state.registrations],
  )
  const twinCooldown = useMemo(
    () => (isTwin && twinName.trim()
      ? checkCooldown(twinName, handle, event?.eventNumber ?? 0, state.winners, state.events, state.registrations)
      : { blocked: false } as ReturnType<typeof checkCooldown>),
    [isTwin, twinName, handle, event, state.winners, state.events, state.registrations],
  )
  const effectiveCooldown = cooldown.blocked ? cooldown : twinCooldown
  // Nama yang tersimpan untuk satu entri: pasangan kembar digabung dalam
  // SATU pendaftaran (satu paket, satu nomor peserta, harga satu paket).
  const displayChildName = isTwin && twinName.trim()
    ? `${childName.trim()} & ${twinName.trim()} (Kembar)`
    : childName.trim()
  // Rapikan audit 3 ruang: kolom kupon legacy hanya mode lokal/demo —
  // di mode GAS state.coupons selalu [] dari hidrasi (gasMap), jadi kolom
  // itu mati dan hanya membingungkan. Satu kolom kupon event (validasi
  // server) yang tampil di GAS; gasEnabled dari store membedakan modenya.
  const legacyCoupon = gasEnabled ? null : coupon
  const legacyDiscount = useMemo(
    () => (gasEnabled ? 0 : couponDiscount(coupon, pkg)),
    [gasEnabled, coupon, pkg],
  )
  // Kupon event kelolaan Owner (state.eventCoupons / validasi server GAS).
  const eventDiscount = useMemo(
    () => eventCouponDiscount(eventCoupon, pkg ? { id: catalogPkgId, price: pkg.price } : undefined),
    [eventCoupon, pkg, catalogPkgId],
  )
  // Satu kupon saja yang dihitung (potongan terbesar bila mode lokal
  // mengisi keduanya); promo vs kupon tetap aturan lama: terbesar menang.
  const couponDiscountTotal = Math.min(pkg?.price ?? 0, Math.max(legacyDiscount, eventDiscount))
  const couponKind = legacyDiscount > 0 && legacyDiscount >= eventDiscount
    ? 'LEGACY' as const
    : eventDiscount > 0 ? 'EVENT' as const : null
  const offer = event && pkg && promoOn
    ? activeSpecialOfferFor(state.specialOffers, event.id, pkg.id)
    : undefined
  const promoDiscount = offer && pkg ? specialOfferDiscount(offer, pkg.price) : 0
  // Aturan tumpuk: promo dan kupon TIDAK dijumlah — potongan lebih
  // besar menang (seri → promo, kupon tetap bisa dipakai lain kali).
  // Server menerapkan aturan yang sama saat submit.
  const resolvedDiscount = resolvePromoCoupon(promoDiscount, couponDiscountTotal)
  const discount = resolvedDiscount.discount
  const discountSource = resolvedDiscount.source
  // Kupon yang diklaim tetapi tidak memberi potongan pada paket terpilih
  // (mis. paket diganti setelah klaim dan paket baru di luar cakupan
  // kupon) — ditandai jelas; server tetap penegak terakhir saat kirim.
  // m16: peringatan ini juga berlaku untuk kupon event, bukan hanya kupon
  // legacy (sebelumnya kupon event yang jadi 0 diam-diam lolos).
  const couponNotice = pkg && couponDiscountTotal === 0 && (legacyCoupon || eventCoupon)
    ? 'Kupon ini tidak memberi potongan untuk paket yang dipilih — paket ini di luar cakupan kupon. Ganti paket atau lepas kuponnya.' : ''
  const finalAmount = Math.max(0, (pkg?.price ?? 0) - discount)
  const needProof = finalAmount > 0
  // Metode pembayaran aktif milik Owner untuk event ini. Bila Owner sudah
  // mengaturnya, daftar inilah yang dipilih peserta (dan ditautkan ke
  // pendaftaran); bila belum ada, pemilih generik lama dipakai sebagai
  // cadangan agar wizard tetap bisa selesai.
  const ownerMethods = event ? state.paymentMethods.filter((m) => m.eventId === event.id && m.isActive) : []
  const selectedMethod = ownerMethods.find((m) => m.id === paymentMethodId) ?? ownerMethods[0]
  const paymentSummary = ownerMethods.length
    ? ownerMethods.map((m) => m.label).join(' · ')
    : undefined
  // M4: instruksi pembayaran dari panitia hanya ditampilkan bila bukan
  // placeholder "Transfer BCA 1234567890…" (nomor contoh seed, bukan
  // rekening panitia).
  const paymentInfoText = event?.paymentInfo?.trim() ?? ''
  const showPaymentInfo = paymentInfoText.length > 0 && !PAYMENT_INFO_PLACEHOLDER.test(paymentInfoText)

  useEffect(() => {
    let alive = true
    void qrisImageSrc(event?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [event?.qrisImageKey])

  // Gambar QRIS tiap metode Owner: qrisImageKey bentuk baru adalah URL
  // Pages (tampil di semua perangkat); kunci artwork lama cadangan lokal.
  const [methodQris, setMethodQris] = useState<Record<number, string>>({})
  const methodQrisKeys = ownerMethods.filter((m) => m.methodType === 'QRIS' && m.qrisImageKey).map((m) => `${m.id}:${m.qrisImageKey}`).join('|')
  useEffect(() => {
    let alive = true
    void Promise.all(ownerMethods.filter((m) => m.methodType === 'QRIS' && m.qrisImageKey).map(async (m) => {
      const url = await qrisImageSrc(m.qrisImageKey)
      return url ? [m.id, url] as const : null
    })).then((pairs) => {
      if (alive) setMethodQris(Object.fromEntries(pairs.filter(Boolean) as [number, string][]))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [methodQrisKeys])
  const selectedQrisUrl = selectedMethod?.methodType === 'QRIS' ? methodQris[selectedMethod.id] : undefined

  useEffect(() => {
    if (selectedMethod && selectedMethod.id !== paymentMethodId) setPaymentMethodId(selectedMethod.id)
  }, [selectedMethod, paymentMethodId])

  // Pilihan paket harus selalu paket yang tampil (cermin katalog lewat
  // kode; paket Anti Zonk hanya saat promo event aktif). Bila paket
  // terpilih tidak lagi tampil, pindah otomatis ke paket unggulan atau
  // paket tampil pertama. ADAPTASI PORT (W3): sumber `visible` adalah
  // wizardPackages (kode), bukan event.packages — §3.
  useEffect(() => {
    if (!event) return
    const visible = wizardPackages
    if (visible.length > 0 && !visible.some((p) => p.id === packageId)) {
      setPackageId((visible.find((p) => p.isFeatured) ?? visible[0] as EventPackage).id)
    }
  }, [event, wizardPackages, packageId])

  // M18: pulihkan draft wizard — sekali saja, setelah event final
  // diketahui. Di mode GAS, pemulihan menunggu hidrasi selesai
  // (gasStatus 'ready'): sebelum itu event yang tampil masih seed, dan
  // draft event lain tidak boleh ikut pulih.
  const restoredRef = useRef(false)
  useEffect(() => {
    if (restoredRef.current || !event) return
    if (gasEnabled && gasStatus !== 'ready') return
    restoredRef.current = true
    const d = readDraft(event.id)
    if (!d) { setHasDraft(false); return }
    // Draft hanya dipulihkan bila paketnya masih tampil di wizard event ini
    // — mencegah draft dari paket/event lain (id paket berbeda) ikut pulih.
    if (d.packageId && !wizardPackages.some((p) => p.id === d.packageId)) { setHasDraft(false); return }
    setHasDraft(true)
    setStep(Math.min(Math.max(0, d.step), STEPS.length - 1))
    setChildName(d.childName ?? '')
    setIsTwin(!!d.isTwin)
    setTwinName(d.twinName ?? '')
    setBirthDate(d.birthDate ?? '')
    setDomicile(d.domicile ?? '')
    setHandle(d.handle ?? '')
    setWhatsapp(d.whatsapp ?? '')
    if (d.packageId && !searchParams.get('paket')) setPackageId(d.packageId)
    setCouponQuery(d.couponQuery ?? '')
    setEventCouponCode(d.eventCouponCode ?? '')
    if (d.paymentMethodId) setPaymentMethodId(d.paymentMethodId)
    setDraftPhotoNames(d.photoNames ?? [])
  }, [event, gasEnabled, gasStatus, wizardPackages])

  // M18: simpan draft setiap isian berubah (kecuali setelah terkirim).
  // Foto mentah TIDAK disimpan — hanya nama file-nya (lihat M19 di
  // FIX-SPEC-PUBLIK.md untuk penyimpanan foto lokal yang benar).
  useEffect(() => {
    if (!event || submitted) return
    // Jangan timpa draft sebelum pemulihan sempat jalan.
    if (!restoredRef.current) return
    const anyFilled = childName.trim() || birthDate || domicile || handle || whatsapp || photos.length > 0 || step > 0
    if (!anyFilled) {
      clearWizardDraft()
      setHasDraft(false)
      return
    }
    const d: WizardDraft = {
      v: 1, eventId: event.id, step, childName, isTwin, twinName, birthDate,
      domicile, handle, whatsapp, packageId, couponQuery, eventCouponCode,
      paymentMethodId, photoNames: photos.map((p) => p.name),
    }
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)) } catch { /* kuota penuh — draft dilepas, pendaftaran tetap jalan */ }
    setHasDraft(true)
  }, [event, submitted, step, childName, isTwin, twinName, birthDate, domicile, handle, whatsapp, packageId, couponQuery, eventCouponCode, paymentMethodId, photos])

  // ADAPTASI PORT (W3): guard hidrasi GAS dari Daftar lt2 (ccab4ea) —
  // live tidak punya ini karena datanya selalu dari server. Selama
  // hidrasi berjalan tampilkan loading; bila gagal tampilkan error +
  // tombol coba lagi — jangan pernah menampilkan Event Ke-3 demo atau
  // pesan "ditutup" dari data seed yang belum terganti.
  if (gasEnabled && gasStatus === 'loading') return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand-600" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">Memuat data pendaftaran…</p>
        <p className="mt-2 text-sm text-slate-500">Mengambil data event terbaru dari server.</p>
      </Card>
    </div>
  )

  if (gasEnabled && gasStatus === 'error') return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <p className="font-display text-lg font-bold text-slate-900">Gagal memuat data pendaftaran</p>
        <p className="mt-2 text-sm text-slate-500">{gasError || 'Tidak bisa mengambil data event dari server. Periksa koneksi lalu coba lagi.'}</p>
        <Button className="mt-4" onClick={() => void gasRefresh()}>Coba lagi</Button>
      </Card>
    </div>
  )

  if (!event || event.packages.length === 0) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <p className="font-display text-lg font-bold text-slate-900">Pendaftaran sedang ditutup</p>
        <p className="mt-2 text-sm text-slate-500">Belum ada seri event yang dibuka. Cek kembali setelah panitia membuka pendaftaran.</p>
        <Link to="/public/beranda" className="btn-primary mt-4 inline-block">Lihat Beranda</Link>
      </Card>
    </div>
  )

  // ADAPTASI PORT (W3): paket terpilih belum sinkron dengan event yang
  // baru dihidrasi — efek di atas akan memperbaikinya pada render
  // berikut; jangan tampilkan pesan "ditutup" untuk kondisi sementara ini.
  if (!pkg) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand-600" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">Memuat pilihan paket…</p>
      </Card>
    </div>
  )

  /** m11: hapus pesan error field begitu pengguna memperbaiki isiannya —
   *  jangan tunggu tombol Lanjut/Kirim ditekan lagi. */
  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  const validate = (target: number) => {
    const errs: Record<string, string> = {}
    // ADAPTASI PORT (W3): langkah 1 lolos hanya bila paket yang dipilih
    // benar-benar ada di daftar yang ditampilkan wizard (bukan sekadar
    // packageId terisi) — dari Daftar lt2.
    if (target === 0 && !hasValidPackageSelection(packageId, wizardPackages)) errs.package = 'Pilih paket terlebih dahulu.'
    if (target === 1) {
      if (!childName.trim()) errs.childName = openEnabled ? 'Nama peserta wajib diisi.' : 'Nama anak wajib diisi.'
      if (!birthDate) errs.birthDate = 'Tanggal lahir wajib diisi.'
      if (!domicile.trim()) errs.domicile = 'Domisili wajib diisi.'
      if (!normalizeHandle(handle)) errs.handle = 'Akun Instagram wajib diisi.'
      if (!whatsapp.trim()) errs.whatsapp = 'Nomor WhatsApp wajib diisi.'
      else {
        // M21: validasi WA disamakan dengan server (satu helper + satu pesan).
        const waCheck = validateWaNumber(whatsapp)
        if (!waCheck.ok) errs.whatsapp = waCheck.message ?? 'Nomor WhatsApp tidak valid.'
      }
      const ageError = age ? registrationAgeError(age, enabledCategories) : null
      if (ageError) errs.birthDate = ageError
      if (isTwin && !twinName.trim()) errs.twinName = 'Nama anak kembar kedua wajib diisi.'
      else if (isTwin && twinName.trim().toLowerCase() === childName.trim().toLowerCase()) errs.twinName = 'Nama anak kembar kedua harus berbeda dari nama pertama.'
      if (effectiveCooldown.blocked) errs.cooldown = effectiveCooldown.message ?? 'Pendaftaran diblokir.'
    }
    if (target === 2 && photos.length !== pkg.photoQuota) errs.photos = `Unggah tepat ${pkg.photoQuota} foto.`
    if (target === 3) {
      if (ownerMethods.length > 0 && !selectedMethod) errs.paymentMethod = 'Pilih metode pembayaran terlebih dahulu.'
      if (needProof && !proofUrl) errs.proof = 'Bukti pembayaran wajib diunggah.'
      if (couponNotice) errs.coupon = couponNotice
      if (eventCouponError) errs.eventCoupon = eventCouponError
      if (!agreed) errs.agreed = 'Centang pernyataan untuk mengirim.'
    }
    setErrors(errs)
    const firstError = Object.values(errs)[0]
    if (firstError) toast(firstError, 'error')
    return Object.keys(errs).length === 0
  }

  const next = () => {
    if (!validate(step)) return
    setStep((s) => Math.min(STEPS.length - 1, s + 1))
  }
  const back = () => { setErrors({}); setStep((s) => Math.max(0, s - 1)) }

  const onPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return
    let error = ''
    const accepted: PickedPhoto[] = []
    for (const file of files) {
      if (!ACCEPTED.includes(file.type)) { error = 'Format harus JPG, PNG, atau WEBP. Foto HEIC dari iPhone belum didukung — ubah ke JPG dulu (di iPhone: Pengaturan › Kamera › Format › Paling Kompatibel) atau konversi lewat aplikasi Foto.'; continue }
      if (file.size > 10 * 1024 * 1024) { error = `Ukuran ${file.name} melebihi 10 MB.`; continue }
      accepted.push({ id: uid('pick'), name: file.name, size: file.size, dataUrl: await readFileAsDataURL(file) })
    }
    if (error) toast(error, 'error')
    const merged = [...photos, ...accepted].slice(0, pkg.photoQuota)
    if (photos.length + accepted.length > pkg.photoQuota) toast(`Kuota paket ${pkg.photoQuota} foto, foto tambahan diabaikan.`, 'info')
    setPhotos(merged)
    setDraftPhotoNames([])
    clearError('photos')
    e.target.value = ''
  }

  const onProof = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!ACCEPTED.includes(file.type)) { toast('Format bukti harus JPG, PNG, atau WEBP. Bukti HEIC dari iPhone belum didukung — ubah ke JPG dulu (Pengaturan › Kamera › Format › Paling Kompatibel).', 'error'); return }
    if (file.size > 10 * 1024 * 1024) { toast('Ukuran bukti maksimal 10 MB.', 'error'); return }
    setProofUrl(await readFileAsDataURL(file))
    clearError('proof')
  }

  // ADAPTASI PORT (W3) — kolisi claimCoupon: live `await
  // claimCoupon(couponQuery, pkg.id)`; lt2 `claimCoupon(query)` sinkron
  // (argumen paket tidak ada — cakupan paket dicek di couponDiscount).
  const onClaim = () => {
    setClaiming(true)
    try {
      const result = claimCoupon(couponQuery)
      if (result.ok && result.coupon) { setCoupon(result.coupon); toast(result.message) }
      else { setCoupon(null); toast(result.message, 'error') }
    } finally { setClaiming(false) }
  }

  /** C4: validasi kupon event (tanpa mengunci dulu); klaim dilakukan saat
   *  submit. Mode GAS memvalidasi ke server (validateCoupon) — kupon event
   *  tidak dihidrasi ke browser publik (tabel Coupons OWNER-only) sehingga
   *  pencarian lokal saja tidak cukup. */
  const onCheckEventCoupon = async () => {
    const code = eventCouponCode.trim()
    if (!code) { setEventCoupon(null); setEventCouponError('Masukkan kode kupon event.'); return }
    if (gasEnabled && event) {
      const res = await gasValidateCoupon(code, catalogPkgId)
      if (!res.ok) { setEventCoupon(null); setEventCouponError(res.message); return }
      // Jenis disimpulkan dari hasil server (server tidak mengembalikan
      // kind): diskon = harga paket penuh → Golden Ticket ('full'),
      // selain itu Voucher ('fixed').
      const isFull = (pkg?.price ?? 0) > 0 && res.discount >= (pkg?.price ?? 0)
      setEventCoupon({
        id: res.couponId ?? `gas-${code.toUpperCase()}`,
        eventId: event.id,
        kind: isFull ? 'Golden Ticket' : 'Voucher',
        code: code.toUpperCase(),
        discountType: isFull ? 'full' : 'fixed',
        discountValue: isFull ? 0 : res.discount,
        appliesToPackageIds: [],
        limit: 0,
        usedCount: 0,
        status: 'ACTIVE',
      })
      setEventCouponError('')
      toast('Kupon event valid — diskon akan diterapkan saat pendaftaran dikirim.')
      return
    }
    const found = (state.eventCoupons ?? []).find((c) => c.code.trim().toLowerCase() === code.toLowerCase())
    const err = eventCouponClaimError(found, catalogPkgId)
    if (err) { setEventCoupon(null); setEventCouponError(err); return }
    setEventCoupon(found ?? null)
    setEventCouponError('')
    toast('Kupon event valid — diskon akan diterapkan saat pendaftaran dikirim.')
  }

  /** M18: hapus draft tersimpan (dipakai setelah sukses terkirim, tombol
   *  "Hapus draft", dan "Daftar Lagi"). */
  const clearDraft = () => {
    clearWizardDraft()
    setHasDraft(false)
    setDraftPhotoNames([])
  }

  const submit = async () => {
    // M7: cegah double-submit — guard `submitted` + ref `submittingRef`
    // yang berlaku seketika. `setSubmitting(true)` saja tidak cukup:
    // React membatch sehingga `disabled={submitting}` baru berlaku setelah
    // re-render, dan dua klik cepat sebelumnya sama-sama lolos.
    if (submitted || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    try {
      for (let s = 0; s < STEPS.length; s++) if (!validate(s)) { setStep(s); return }
      // C6/C7: validasi sudah lolos di atas SEBELUM foto diunggah; klaim
      // kupon event saat submit (bila ada yang sudah divalidasi).
      let claimedEventCouponId: string | undefined
      // Kupon hanya diklaim bila kupon yang menang atas promo — bila
      // promo menang kupon tetap utuh untuk dipakai lain kali.
      if (eventCoupon && discountSource === 'COUPON' && couponKind === 'EVENT') {
        const claimed = await claimEventCoupon(eventCoupon.code, catalogPkgId)
        if (!claimed.ok) {
          setEventCoupon(null)
          setEventCouponError(claimed.message)
          toast(claimed.message, 'error')
          return
        }
        claimedEventCouponId = claimed.coupon?.id ?? eventCoupon.id
      }
      const regPhotos: RegistrationPhoto[] = photos.map((p, i) => ({
        id: uid('photo'), photoIndex: i + 1, rawPhotoUrl: p.dataUrl, isShortlisted: false,
      }))
      // C6: sukses HANYA bila server menjawab ok — submitRegistrationAsync
      // menunggu unggah foto + submitRegistration; pesan server dipakai
      // apa adanya. couponId hanya dikirim bila memberi diskon.
      const res = await submitRegistrationAsync({
        id: uid('reg'), eventId: event.id,
        childFullName: displayChildName, birthDate,
        ageDisplay: age?.ageDisplay ?? '', category: age?.category ?? 'BABY',
        domicile: domicile.trim(), instagramHandle: `@${normalizeHandle(handle)}`,
        whatsappNumber: whatsapp.trim(), packageId,
        couponId: discountSource === 'COUPON' && couponKind === 'LEGACY' ? legacyCoupon?.id : undefined,
        eventCouponId: claimedEventCouponId ?? null,
        specialOfferId: discountSource === 'PROMO' ? offer?.id : undefined,
        specialOfferTitle: discountSource === 'PROMO' ? offer?.title : undefined,
        promoDiscountAmount: discountSource === 'PROMO' ? promoDiscount : 0,
        originalAmount: pkg.price, discountAmount: discount, finalAmount,
        paymentMethod: selectedMethod?.methodType,
        paymentMethodId: selectedMethod?.id,
        paymentMethodLabel: selectedMethod?.label,
        paymentProofUrl: proofUrl || undefined,
        intakeSource: 'SELF_SERVICE', status: 'PENDING_VERIFY', isPostedToIg: false,
        isTwin: isTwin || undefined,
        twinName: isTwin ? twinName.trim() : undefined,
        createdAt: new Date().toISOString(), photos: regPhotos,
      }, discountSource === 'COUPON' && couponKind === 'EVENT' ? eventCoupon?.code : undefined)
      if (!res.ok) {
        if (res.code === 'SPECIAL_OFFER_UNAVAILABLE') {
          // Promo berakhir/habis/berubah harga: jangan diam-diam lanjut
          // harga normal — minta persetujuan pendaftar dulu.
          setPromoGone(res.message)
          return
        }
        // Klaim kupon dilepas store bila submit gagal (M6); di sini
        // cukup tampilkan pesan server dan reset kupon legacy.
        setCoupon(null)
        toast(res.message, 'error')
        return
      }
      clearDraft()
      setSubmitted(true)
      toast('Pendaftaran terkirim! Status dapat dicek lewat tautan di bawah.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const resetForm = () => {
    clearDraft()
    setSubmitted(false); setStep(0); setChildName(''); setIsTwin(false); setTwinName(''); setBirthDate(''); setDomicile(''); setHandle('')
    setWhatsapp(''); setPhotos([]); setProofUrl(''); setCoupon(null); setCouponQuery(''); setEventCoupon(null); setEventCouponCode(''); setEventCouponError(''); setAgreed(false)
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-xl p-3 pt-4">
        <Card className="text-center p-5 sm:p-8">
          <div className="rounded-2xl mx-auto flex h-16 w-13 items-center justify-center bg-brand-700 text-white sm:h-20 sm:w-16"><CheckCircle2 size={30} /></div>
          <h2 className="mt-4 font-display text-xl font-bold text-slate-900 sm:mt-5 sm:text-2xl">Pendaftaran Berhasil Dikirim</h2>
          <p className="mt-1.5 break-words text-[13px] leading-relaxed text-slate-500 sm:text-sm">Terima kasih, {displayChildName}. Tunggu verifikasi admin; nomor peserta akan diterbitkan setelah disetujui{isTwin ? ' — satu nomor peserta untuk pasangan kembar ini' : ''}. E-Sertifikat peserta bisa diunduh di halaman Cek Status setelah foto diposting panitia.</p>
          <div className="mt-4 space-y-1.5 rounded-2xl bg-slate-50 p-3.5 text-left text-[13px] sm:mt-6 sm:space-y-2 sm:p-4 sm:text-sm">
            <p className="flex justify-between gap-3"><span className="shrink-0 text-slate-500">Nama</span><span className="break-words text-right font-semibold">{displayChildName}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Event</span><span className="font-semibold">Event Ke-{event.eventNumber}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Paket</span><span className="font-semibold">{pkg.packageName}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Pembayaran</span><span className="font-semibold">{selectedMethod ? selectedMethod.label : 'Belum diatur — panitia akan menghubungi via WhatsApp'}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Total</span><span className="font-semibold text-brand-600">{rupiah(finalAmount)}</span></p>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:mt-6 sm:flex-row sm:justify-center">
            <Link to="/public/status" className="btn-primary text-center">Cek Status Pendaftaran</Link>
            <Button variant="ghost" onClick={resetForm}>Daftar Lagi</Button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[var(--line)] bg-white px-3.5 pb-2.5 pt-2.5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Sparkles size={14} /></span>
            <div>
              <p className="text-[11px] font-semibold text-brand-600">{`Event Ke-${event.eventNumber} · Tema ${event.theme}`}</p>
              <h1 className="font-display text-base font-bold leading-tight text-slate-900 sm:text-lg">Daftar Photo Contest</h1>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5">
            {hasDraft && (
              <button
                type="button"
                onClick={() => { resetForm(); toast('Draft pendaftaran dihapus.') }}
                className="app-press rounded-lg px-2 py-1 text-[10px] font-bold text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50"
              >
                Hapus draft
              </button>
            )}
            <Badge tone={event.status === 'OPEN' ? 'green' : 'amber'}>{event.status === 'OPEN' ? 'Dibuka' : eventStatusLabel(event.status)}</Badge>
          </span>
        </div>
        <div className="mt-2.5 flex items-center">
          {stepLabels.map((label, i) => (
            <div key={label} className="flex flex-1 items-center last:flex-none">
              <button onClick={() => { if (i < step) { setErrors({}); setStep(i) } }} aria-current={i === step ? 'step' : undefined} className="flex flex-col items-center gap-0.5" disabled={i > step}>
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold transition-all duration-300 ${i === step ? 'scale-110 bg-brand-700 text-white ring-4 ring-brand-100' : i < step ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {i < step ? <Check size={13} /> : i + 1}
                </span>
                <span className={`whitespace-nowrap text-[9px] font-semibold transition-colors duration-300 ${i === step ? 'text-brand-700' : 'text-slate-500'}`}>{label}</span>
              </button>
              {i < STEPS.length - 1 && <div className={`mx-1 mb-2 h-0.5 flex-1 transition-colors duration-500 ${i < step ? 'bg-brand-500' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
      </div>

      {/* Ruang bawah konten (24px): kartu terakhir tidak lagi menempel
          persis di footer aksi — di posisi scroll mentok pun ada jarak
          yang jelas antara isi terakhir dan bar "Paket · % / Lanjut". */}
      <div className="fit-scroll mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto px-2.5 pb-6 pt-2 sm:px-6">
        <div key={step} className="animate-in h-full space-y-2.5">
          {step === 0 && (() => {
            // ADAPTASI PORT (W3): daftar tampil = wizardPackages (cermin
            // katalog lewat kode), bukan event.packages — §3.
            const visible = wizardPackages
            const cheapestId = cheapestPackageId(visible)
            const groups = groupPackages(visible)
            const renderCard = (p: EventPackage, gold?: boolean) => {
              const style = PACKAGE_STYLE[p.packageCode] ?? { icon: p.isFeatured ? Sparkles : p.includesTrophy ? Gift : Camera, color: gold ? 'bg-gold-100 text-gold-700 ring-1 ring-gold-200' : 'bg-brand-50 text-brand-600 ring-1 ring-brand-100' }
              // Ikon pilihan Owner (bila diatur) mengalahkan gaya bawaan per kode paket.
              const Icon = p.icon ? packageIconFor(p) : style.icon
              const active = packageId === p.id
              const cardOffer = event ? activeSpecialOfferFor(state.specialOffers, event.id, p.id) : undefined
              const badge = p.isFeatured ? 'Paling dipilih' : p.id === cheapestId ? 'Paling hemat per foto' : undefined
              return (
                <div
                  key={p.id}
                  className={`group relative overflow-hidden rounded-2xl border-2 bg-white transition-colors duration-300 ${active
                    ? gold ? 'border-gold-400 shadow-[0_14px_34px_-18px_rgba(161,118,31,0.55)]' : 'border-brand-400 shadow-[0_14px_34px_-18px_rgba(94,20,46,0.45)]'
                    : 'border-[var(--line)] hover:border-brand-200'}`}
                >
                  {active && <span className={`animate-fade absolute inset-x-0 top-0 h-1 ${gold ? 'bg-gold-400' : 'bg-brand-700'}`} aria-hidden="true" />}
                  <button onClick={() => setPackageId(p.id)} aria-pressed={active} className="block w-full px-3 pb-2 pt-2.5 text-left sm:px-4 sm:pb-3 sm:pt-4">
                    <span className="flex items-start gap-2.5">
                      <span className={`rounded-xl flex h-11 w-11 shrink-0 items-center justify-center sm:h-12 sm:w-12 ${style.color}`}><Icon size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block line-clamp-2 text-sm font-bold leading-snug text-slate-900 sm:text-[15px]">{p.packageName}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          {badge && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${gold ? 'bg-gold-100 text-gold-800' : 'bg-brand-500 text-white'}`}>{badge}</span>}
                          {p.includesTrophy && packageTrophyText(p) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-bold text-gold-700 ring-1 ring-gold-200">
                              <Trophy size={11} /> {packageTrophyText(p)} termasuk
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300 ${active ? (gold ? 'scale-110 border-gold-500 bg-gold-500 text-white' : 'scale-110 border-brand-500 bg-brand-500 text-white') : 'border-slate-200 bg-white text-transparent'}`}>
                        <Check size={13} strokeWidth={3.5} />
                      </span>
                    </span>
                    <span className="mt-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 sm:mt-3.5">
                      <span>
                        {cardOffer && cardOffer.promoPrice < p.price ? (
                          <>
                            <span className="block text-[11px] font-semibold text-slate-400 line-through decoration-gold-500 decoration-2">{rupiah(p.price)}</span>
                            <span className={`block font-display text-xl font-extrabold leading-none sm:text-[26px] ${gold ? 'text-gold-700' : 'text-brand-700'}`}>{rupiah(cardOffer.promoPrice)}</span>
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand-800 px-2 py-0.5 text-[10px] font-extrabold text-gold-300"><Sparkles size={10} /> {cardOffer.title}</span>
                          </>
                        ) : (
                          <span className={`block font-display text-xl font-extrabold leading-none sm:text-[26px] ${gold ? 'text-gold-700' : 'text-brand-700'}`}>{rupiah(p.price)}</span>
                        )}
                        <span className="mt-0.5 block text-[10px] font-medium text-slate-500 sm:mt-1 sm:text-[11px]">≈ {rupiah(pricePerPhoto(p))} per foto</span>
                      </span>
                      <span className="flex items-center gap-1.5 pb-0.5" aria-label={`${p.photoQuota} foto`}>
                        <span className="flex items-center gap-[3px]">
                          {Array.from({ length: p.photoQuota }).map((_, i) => (
                            <span key={i} className={`h-1.5 w-1.5 rounded-full ${gold ? 'bg-gold-400' : 'bg-brand-300'}`} />
                          ))}
                        </span>
                        <span className="text-xs font-bold text-slate-700">{p.photoQuota} foto</span>
                      </span>
                    </span>
                  </button>
                  <div className={`flex items-center justify-between gap-2 border-t px-3 py-1.5 transition-colors duration-300 sm:px-4 sm:py-2 ${active ? (gold ? 'border-gold-100 bg-gold-50/60' : 'border-brand-100 bg-brand-50/60') : 'border-[var(--line)] bg-[var(--surface-alt)]/60'}`}>
                    <button
                      onClick={() => setDetailPkg(p)}
                      aria-label={`Lihat detail ${p.packageName}`}
                      className={`app-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold ${gold ? 'text-gold-700' : 'text-brand-700'}`}
                    >
                      Lihat detail paket <ChevronRight size={14} />
                    </button>
                    {active
                      ? <span className={`inline-flex items-center gap-1 text-xs font-bold ${gold ? 'text-gold-700' : 'text-brand-700'}`}><Check size={13} strokeWidth={3} /> Terpilih</span>
                      : <span className="whitespace-nowrap text-xs font-medium text-slate-500">Ketuk untuk memilih</span>}
                  </div>
                </div>
              )
            }
            return (
              <Card className="p-3 sm:p-5 [&_.mb-5]:mb-3">
                <SectionTitle title="Pilih Paket Pendaftaran" subtitle="1 pendaftar = 1 nomor peserta untuk semua foto · sepasang anak kembar = 1 entri, harga tetap 1 paket" />
                {offer && pkg && promoDiscount > 0 && (
                  <div className="mb-3 rounded-2xl border border-gold-300 bg-brand-800 px-3.5 py-3 text-white">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#bd8a24]"
                        checked={promoOn}
                        onChange={(e) => setPromoOn(e.target.checked)}
                        aria-label={`Pakai promo ${offer.title}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
                          <Sparkles size={13} className="text-gold-300" /> {offer.title}
                          <span className="rounded-full bg-gold-400 px-2 py-0.5 text-[10px] font-extrabold text-brand-900">Hemat {rupiah(promoDiscount)}</span>
                        </span>
                        <span className="mt-0.5 block break-words text-[11px] leading-relaxed text-brand-100">
                          {pkg.packageName}: <span className="line-through">{rupiah(pkg.price)}</span> → <strong className="text-gold-300">{rupiah(offer.promoPrice)}</strong>
                          {offer.claimLimit > 0 ? ` · sisa ${offer.remainingClaims ?? 0} klaim` : ''}. Promo tidak dapat digabung kupon — potongan terbesar yang dipakai.
                        </span>
                      </span>
                    </label>
                  </div>
                )}
                {!promoOn && event && pkg && activeSpecialOfferFor(state.specialOffers, event.id, pkg.id) && (
                  <button type="button" onClick={() => setPromoOn(true)} className="app-press mb-3 w-full rounded-2xl border border-gold-300 bg-gold-50 px-3.5 py-2.5 text-left text-xs font-bold text-brand-800">
                    Promo {activeSpecialOfferFor(state.specialOffers, event.id, pkg.id)?.title} tersedia untuk paket ini — ketuk untuk memakai harga promo.
                  </button>
                )}
                <div className="space-y-4">
                  {groups.map((g) => (
                    <section key={g.label} aria-label={g.label}>
                      <div className="mb-2 flex items-baseline gap-2.5">
                        <h3 className={`font-display text-[13px] font-extrabold sm:text-sm ${g.gold ? 'text-gold-700' : 'text-slate-900'}`}>{g.label}</h3>
                        <span className={`h-px flex-1 ${g.gold ? 'bg-gold-200' : 'bg-[var(--line)]'}`} aria-hidden="true" />
                      </div>
                      {g.hint && <p className="-mt-1 mb-2.5 text-[11px] leading-snug text-slate-500 sm:text-xs">{g.hint}</p>}
                      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                        {g.items.map((p) => renderCard(p, g.gold))}
                      </div>
                    </section>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-brand-50/70 px-2.5 py-2.5 text-center sm:px-3 sm:py-3">
                  {[
                    { icon: Check, label: 'Frame resmi otomatis' },
                    { icon: Check, label: 'E-sertifikat peserta' },
                    { icon: Gift, label: 'Kupon bisa dipakai' },
                  ].map((f) => (
                    <span key={f.label} className="flex flex-col items-center gap-1 text-[11px] font-semibold leading-tight text-brand-900">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-brand-600 ring-1 ring-brand-100"><f.icon size={12} /></span>
                      {f.label}
                    </span>
                  ))}
                </div>
                <p className="mt-2.5 break-words rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600 sm:text-xs sm:leading-relaxed">
                  Paket terpilih: <strong className="text-slate-900">{pkg.packageName}</strong> — <strong className={pkg.includesTrophy ? 'text-gold-700' : 'text-brand-700'}>{rupiah(pkg.price)}</strong> untuk {pkg.photoQuota} foto.
                </p>
                <p className="mt-2 break-words rounded-xl bg-brand-50 px-3 py-2 text-[11px] leading-relaxed text-brand-900 sm:text-xs">
                  Anak kembar? Sepasang kembar cukup pilih satu paket di sini — nanti tandai opsi <strong>anak kembar</strong> di langkah Data {participantWord}. Tidak perlu daftar dua kali dan tidak dihitung per anak.
                </p>
              </Card>
            )
          })()}

          {step === 1 && (
            <Card className="p-3.5 [&_.mb-5]:mb-2.5">
              <SectionTitle title={`Data ${participantWord}`} subtitle={`Kategori dihitung otomatis dari tanggal lahir · dibuka: ${activeCategoryText}`} />
              <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2">
                <ShieldCheck size={16} className="shrink-0 text-brand-600" />
                <p className="min-w-0 flex-1 break-words text-[10px] leading-relaxed text-slate-600">Pastikan nama dan IG sesuai identitas {openEnabled ? 'peserta' : 'anak'}.</p>
              </div>
              <div className="mb-2.5 rounded-xl border border-gold-200 bg-gold-50/70 p-2.5">
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#7c1d3e]"
                    checked={isTwin}
                    onChange={(e) => { setIsTwin(e.target.checked); clearError('twinName'); clearError('cooldown') }}
                    aria-label="Anak kembar — daftarkan sebagai satu"
                    aria-describedby="twin-help"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-xs font-bold text-slate-900">Anak kembar — daftarkan sebagai satu</span>
                    <span id="twin-help" className="mt-0.5 block break-words text-[11px] leading-relaxed text-slate-600">
                      Sepasang kembar boleh jadi satu entri: satu paket, satu nomor peserta, dan satu kuota foto untuk berdua. Harga tetap dihitung satu paket — bukan per anak. Keduanya boleh berfoto berdua dalam satu frame, dan tanggal lahir diisi sekali (sama untuk keduanya).
                    </span>
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input className="col-span-2" label={isTwin ? `Nama ${participantWord} Kembar Pertama *` : `Nama Lengkap ${participantWord} *`} value={childName} onChange={(e) => { setChildName(e.target.value); clearError('childName') }} placeholder="Contoh: Cinta Aulia" error={errors.childName} />
                {isTwin && (
                  <Input className="col-span-2" label={`Nama ${participantWord} Kembar Kedua *`} value={twinName} onChange={(e) => { setTwinName(e.target.value); clearError('twinName') }} placeholder="Contoh: Cahaya Aulia" error={errors.twinName} />
                )}
                <BirthDateInput label="Tanggal Lahir *" value={birthDate} min={minBirth} max={maxBirth}
                  minError={`Usia terlalu tua untuk kategori yang dibuka di event ini (${activeCategoryText}).`}
                  maxError={enabledCategories.includes('BABY') ? 'Tanggal lahir tidak boleh di masa depan.' : `Usia terlalu muda untuk kategori yang dibuka di event ini (${activeCategoryText}).`}
                  onChange={(iso) => { setBirthDate(iso); clearError('birthDate') }} error={errors.birthDate} />
                <Input label="Domisili *" value={domicile} onChange={(e) => { setDomicile(e.target.value); clearError('domicile') }} placeholder="Contoh: Surabaya" error={errors.domicile} />
                <Input label="Instagram *" value={handle} onChange={(e) => { setHandle(e.target.value); clearError('handle') }} placeholder="@username" error={errors.handle} />
                <Input label="WhatsApp *" value={whatsapp} onChange={(e) => { setWhatsapp(e.target.value); clearError('whatsapp') }} placeholder="08xxxxxxxxxx" inputMode="numeric" error={errors.whatsapp} />
              </div>
              {age && (
                <div className={`mt-2.5 flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] ${age.eligible ? 'bg-brand-50 text-brand-900' : 'bg-rose-50 text-rose-800'}`}>
                  <Badge tone={age.eligible ? 'purple' : 'red'}>{!enabledCategories.includes(age.category) ? <s>{categoryLabel(age.category)}</s> : categoryLabel(age.category)}</Badge>
                  <span>Usia: <strong>{age.ageDisplay}</strong></span>
                  {!age.eligible && <span className="chip bg-slate-200 text-slate-600">{registrationAgeError(age, enabledCategories)}</span>}
                  {isTwin && <span className="break-words">· Kembar — 1 entri, kategori sama untuk keduanya</span>}
                </div>
              )}
              {effectiveCooldown.blocked && (
                <div className="mt-2 flex gap-2 rounded-lg bg-rose-50 p-2.5 text-[11px] text-rose-800">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{effectiveCooldown.message}</span>
                </div>
              )}
            </Card>
          )}

          {step === 2 && (
            <Card className="p-3.5 [&_.mb-5]:mb-2.5">
              <SectionTitle title="Unggah Foto" subtitle={`${pkg.photoQuota} foto · JPG/PNG/WEBP · maks 10 MB`} />
              {isTwin && (
                <p className="mb-2.5 break-words rounded-lg bg-gold-50 px-2.5 py-2 text-[11px] leading-relaxed text-gold-900 ring-1 ring-gold-200">
                  Untuk pasangan kembar, kuota foto tetap {pkg.photoQuota} foto untuk berdua (bukan dobel per anak) — keduanya boleh tampil berdua dalam satu frame di setiap foto.
                </p>
              )}
              <div className="mb-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.min(100, (photos.length / pkg.photoQuota) * 100)}%` }} />
                </div>
                <span className="text-[11px] font-bold text-brand-600">{photos.length}/{pkg.photoQuota}</span>
              </div>
              <p className="mb-1.5 text-[10px] text-slate-500">Ketuk foto untuk pratinjau besar · urutan foto bisa digeser dengan panah</p>
              {draftPhotoNames.length > 0 && photos.length === 0 && (
                <p className="mb-2 break-words rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 ring-1 ring-amber-200">
                  Draft sebelumnya memuat {draftPhotoNames.length} foto ({draftPhotoNames.slice(0, 3).join(', ')}{draftPhotoNames.length > 3 ? '…' : ''}), tapi foto tidak tersimpan di draft — pilih ulang foto di bawah.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {photos.map((p, i) => (
                  <div key={p.id} className="group relative h-16 w-13 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-20 sm:w-16">
                    <button onClick={() => setPhotoPreview(i)} aria-label={`Pratinjau foto ${i + 1}`} className="block h-full w-full">
                      <img src={p.dataUrl} alt={p.name} onError={handleImgError} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    </button>
                    <span className="absolute left-1 top-1 rounded bg-slate-900/70 px-1 text-[9px] font-bold text-white">{i + 1}</span>
                    <button onClick={() => { setPhotos((prev) => prev.filter((x) => x.id !== p.id)); clearError('photos') }} aria-label={`Hapus foto ${i + 1}`} className="app-press absolute right-1 top-1 rounded bg-rose-600/80 p-0.5 text-white transition hover:bg-rose-600"><X size={11} /></button>
                    <span className="absolute inset-x-0 bottom-0 flex justify-between bg-slate-900/55 px-0.5 py-0.5">
                      <button onClick={() => setPhotos((prev) => { const next = [...prev]; const [it] = next.splice(i, 1); if (it) next.splice(i - 1, 0, it); return next })} disabled={i === 0} aria-label={`Geser foto ${i + 1} ke depan`} className="app-press rounded p-0.5 text-white transition hover:bg-white/25 disabled:opacity-30"><ChevronLeft size={11} /></button>
                      <button onClick={() => setPhotos((prev) => { const next = [...prev]; const [it] = next.splice(i, 1); if (it) next.splice(i + 1, 0, it); return next })} disabled={i === photos.length - 1} aria-label={`Geser foto ${i + 1} ke belakang`} className="app-press rounded p-0.5 text-white transition hover:bg-white/25 disabled:opacity-30"><ChevronRight size={11} /></button>
                    </span>
                  </div>
                ))}
                {photos.length < pkg.photoQuota && (
                  <button onClick={() => photoInput.current?.click()} className="app-press flex h-16 w-13 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed border-brand-300 bg-brand-50/40 text-brand-500 transition hover:border-brand-400 hover:bg-brand-50 sm:h-20 sm:w-16">
                    <ImagePlus size={17} /><span className="text-[9px] font-bold">Tambah</span>
                  </button>
                )}
              </div>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onPhotos} aria-label="Unggah foto peserta" />
              {errors.photos && <p className="mt-2 text-[11px] font-medium text-rose-600" role="alert">{errors.photos}</p>}
              <p className="mt-2.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-600">Dilarang foto AI, stiker, kolase, atau filter berlebihan.</p>
            </Card>
          )}

          {step === 3 && (
            <div className="space-y-2.5">
              <Card className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-slate-900">Konfirmasi & Pembayaran</p>
                    <p className="text-[10px] text-slate-500">Periksa detail sebelum mengirim</p>
                  </div>
                  <Badge tone="amber">Langkah terakhir</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px]">
                  <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Nama</span><strong className="break-words text-right leading-snug">{displayChildName}</strong></p>
                  {isTwin && <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Mode</span><strong className="text-right leading-snug">Anak kembar — 1 entri · 1 nomor peserta</strong></p>}
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Kategori</span><strong>{age?.category ?? '-'}</strong></p>
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Harga normal</span><strong>{rupiah(pkg.price)}</strong></p>
                  {discount > 0 && (
                    <p className="col-span-2 flex justify-between gap-2">
                      <span className="shrink-0 text-slate-500">{discountSource === 'PROMO' ? `Promo ${offer?.title ?? ''}` : 'Potongan kupon'}</span>
                      <strong className="text-emerald-600">−{rupiah(discount)}</strong>
                    </p>
                  )}
                  <p className="flex justify-between gap-2"><span className="shrink-0 text-slate-500">Total bayar</span><strong className="text-brand-600">{rupiah(finalAmount)}</strong></p>
                  <p className="col-span-2 flex justify-between gap-2"><span className="shrink-0 text-slate-500">Paket</span><strong className="break-words text-right leading-snug">{pkg.packageName} · {pkg.photoQuota} foto{isTwin ? ' · harga 1 paket untuk berdua' : ''}</strong></p>
                </div>
              </Card>

              <Card className="p-3.5">
                <p className="label mb-1.5">Metode Pembayaran</p>
                {ownerMethods.length > 0 ? (
                  <>
                    <div className="space-y-1.5" role="radiogroup" aria-label="Metode pembayaran panitia">
                      {ownerMethods.map((m) => {
                        const meta = PAYMENT_METHODS.find((x) => x.id === m.methodType)
                        const Icon = meta?.icon ?? Wallet
                        const active = selectedMethod?.id === m.id
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => { setPaymentMethodId(m.id); clearError('paymentMethod') }}
                            className={`app-press flex w-full items-center gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left transition-colors duration-200 ${active ? 'border-brand-700 bg-brand-50 shadow-[0_6px_16px_-10px_rgba(94,20,46,0.5)]' : 'border-[var(--line)] hover:border-brand-200'}`}
                          >
                            {m.methodType === 'QRIS' && methodQris[m.id]
                              ? <img src={methodQris[m.id]} alt={`QRIS ${m.label}`} onError={handleImgError} className="h-9 w-9 shrink-0 rounded-md border border-slate-200 bg-white object-contain" />
                              : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700"><Icon size={15} /></span>}
                            <span className="min-w-0 flex-1">
                              <span className="block break-words text-xs font-bold leading-snug text-slate-800">{m.label}</span>
                              <span className="block break-words text-[11px] leading-snug text-slate-500">
                                {meta?.label ?? m.methodType}{m.detail ? ` · ${m.detail}` : ''}{m.accountName ? ` · a.n. ${m.accountName}` : ''}
                              </span>
                            </span>
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-transparent'}`}>
                              <Check size={11} strokeWidth={3.5} />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {errors.paymentMethod && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.paymentMethod}</p>}
                    {selectedMethod?.methodType === 'QRIS' && (
                      <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-slate-50 p-2">
                        {selectedQrisUrl
                          ? <img src={selectedQrisUrl} alt={`QRIS ${selectedMethod.label}`} onError={handleImgError} className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-contain" />
                          : <span className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-dashed border-brand-300 text-brand-400"><QrCode size={22} /></span>}
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[11px] font-semibold text-slate-800">{selectedQrisUrl ? `${selectedMethod.label} siap dipakai` : selectedMethod.label}</p>
                          <p className="break-words text-[11px] leading-relaxed text-slate-500">
                            {selectedQrisUrl
                              ? 'Scan QRIS ini lalu simpan bukti transaksi untuk diunggah di bawah'
                              : 'Gambar QRIS belum diunggah panitia — bayar sesuai keterangan metode atau hubungi admin'}
                          </p>
                        </div>
                        {selectedQrisUrl && <Button size="sm" variant="ghost" onClick={() => setQrisOpen(true)}>Lihat</Button>}
                      </div>
                    )}
                    {selectedMethod && selectedMethod.methodType !== 'QRIS' && (selectedMethod.detail || selectedMethod.accountName) && (
                      <p className="mt-2 break-words rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                        Bayar ke {selectedMethod.label}{selectedMethod.detail ? ` · ${selectedMethod.detail}` : ''}{selectedMethod.accountName ? ` a.n. ${selectedMethod.accountName}` : ''}, lalu unggah bukti bayar di bawah.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {/* Belum ada metode pembayaran yang diatur Owner: tampilkan
                        keadaan itu apa adanya — BUKAN pemilih bank/e-wallet
                        generik tanpa nomor tujuan yang nyata. */}
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900" role="note">
                      <p className="font-bold">Metode pembayaran belum diatur Owner</p>
                      <p className="mt-0.5">Panitia belum menambahkan metode pembayaran (QRIS / transfer / e-wallet) untuk event ini, jadi belum ada nomor tujuan atau QRIS resmi yang bisa ditampilkan di sini. Pendaftaran tetap bisa dikirim — panitia akan menghubungimu lewat WhatsApp dengan instruksi pembayaran resmi. Jangan transfer ke nomor mana pun yang tidak dikonfirmasi panitia.</p>
                    </div>
                    {/* M4: instruksi placeholder "Transfer BCA 1234567890…"
                        tidak pernah ditampilkan — hanya pesan jujur bahwa
                        metode belum diatur + instruksi asli bila ada. */}
                    {showPaymentInfo && (
                      <div className="mt-2">
                        <p className="label mb-1">Instruksi pembayaran dari panitia</p>
                        <p className="whitespace-pre-line rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-700">{paymentInfoText}</p>
                      </div>
                    )}
                    {qrisUrl && (
                      <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-slate-50 p-2">
                        <img src={qrisUrl} alt="QRIS" onError={handleImgError} className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-contain" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-slate-800">QRIS panitia</p>
                          <p className="text-[11px] leading-relaxed text-slate-500">Scan lalu simpan bukti transaksi untuk diunggah di bawah</p>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => setQrisOpen(true)}>Lihat</Button>
                      </div>
                    )}
                  </>
                )}
              </Card>

              <Card className="p-3.5">
                {/* Kupon legacy hanya mode lokal/demo; di mode GAS kolom
                    ini mati (state.coupons selalu kosong) — satu kolom
                    kupon event di bawah yang dipakai. */}
                {!gasEnabled && (
                  <>
                    <div className="flex gap-2">
                      <Input className="flex-1" value={couponQuery} onChange={(e) => { setCouponQuery(e.target.value); clearError('coupon') }} placeholder="Kode kupon / @IG (opsional)" />
                      <Button size="sm" onClick={onClaim} disabled={claiming}><Ticket size={14} /> {claiming ? 'Cek...' : 'Pakai'}</Button>
                    </div>
                    {coupon && (
                      <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-700">
                        <CheckCircle2 size={13} /> <strong>{coupon.couponCode}</strong> aktif
                        <button onClick={() => setCoupon(null)} className="ml-auto text-emerald-500"><X size={12} /></button>
                      </p>
                    )}
                  </>
                )}
                {couponNotice && <p className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-amber-700" role="alert"><AlertTriangle size={12} /> {couponNotice}</p>}
                <p className={`label mb-1.5 ${gasEnabled ? '' : 'mt-3'}`}>Kupon event (Golden Ticket / Voucher)</p>
                <div className="flex gap-2">
                  <Input className="flex-1" value={eventCouponCode} onChange={(e) => { setEventCouponCode(e.target.value); setEventCouponError(''); clearError('eventCoupon') }} placeholder="Kode kupon event (opsional)" />
                  <Button size="sm" variant="ghost" onClick={onCheckEventCoupon}><Ticket size={14} /> Cek kupon</Button>
                </div>
                {eventCoupon && (
                  <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-700">
                    {/* C5: Golden Ticket ('full') menutup harga paket penuh — tampilkan "Gratis penuh", bukan Rp 0. */}
                    <CheckCircle2 size={13} /> <strong>{eventCoupon.code}</strong> · {eventCoupon.kind} · diskon {eventCoupon.discountType === 'full' ? 'Gratis penuh' : eventCoupon.discountType === 'percent' ? `${eventCoupon.discountValue}%` : rupiah(eventCoupon.discountValue)}
                    <button onClick={() => { setEventCoupon(null); setEventCouponCode('') }} className="ml-auto text-emerald-500"><X size={12} /></button>
                  </p>
                )}
                {eventCouponError && <p className="mt-1.5 text-[10px] font-medium text-rose-600" role="alert">{eventCouponError}</p>}
                {offer && promoDiscount > 0 && (legacyCoupon || eventCoupon) && (
                  <p className="mt-2 rounded-lg bg-gold-50 px-2.5 py-2 text-[11px] leading-relaxed text-gold-900" role="note">
                    {discountSource === 'PROMO'
                      ? <>Promo <strong>{offer.title}</strong> (hemat {rupiah(promoDiscount)}) lebih besar dari kuponmu ({rupiah(couponDiscountTotal)}) — promo yang dipakai, kuponmu tetap bisa dipakai lain kali. Promo dan kupon tidak dapat digabung.</>
                      : <>Kuponmu (hemat {rupiah(couponDiscountTotal)}) lebih besar dari promo <strong>{offer.title}</strong> ({rupiah(promoDiscount)}) — kupon yang dipakai. Promo dan kupon tidak dapat digabung.</>}
                  </p>
                )}
                {errors.eventCoupon && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.eventCoupon}</p>}
                <div className="mt-2 flex items-center gap-2">
                  {needProof ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => proofInput.current?.click()}><UploadCloud size={14} /> {proofUrl ? 'Ganti Bukti' : 'Unggah Bukti Bayar'}</Button>
                      {proofUrl && <img src={proofUrl} alt="Bukti" onError={handleImgError} className="h-10 w-10 rounded-lg border border-slate-200 object-cover" />}
                    </>
                  ) : <p className="text-[10px] font-medium text-emerald-600">Tagihan tertutup kupon, bukti tidak diperlukan.</p>}
                </div>
                <input ref={proofInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onProof} aria-label="Unggah bukti pembayaran" />
                {errors.proof && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.proof}</p>}
              </Card>

              <label className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-600">
                <input type="checkbox" className="mt-0.5" checked={agreed} aria-invalid={!!errors.agreed} onChange={(e) => { setAgreed(e.target.checked); clearError('agreed') }} />
                <span>Saya memastikan data dan foto sudah benar serta merupakan karya sendiri/original, dan saya menyetujui{' '}
                  <a href="#/public/syarat" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Syarat &amp; Ketentuan</a>
                  {' '}serta{' '}
                  <a href="#/public/privasi" target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Kebijakan Privasi</a>
                  {' '}(termasuk foto anak diposting ke Instagram @lakshaphotocontest).</span>
              </label>
              {errors.agreed && <p className="px-1 text-[11px] font-medium text-rose-600" role="alert">{errors.agreed}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 shrink-0 px-2.5 pb-2.5 pt-1.5">
        <div className="mx-auto max-w-3xl rounded-2xl border border-[var(--line)] bg-white/95 p-1.5 shadow-[0_12px_30px_-20px_rgba(15,23,42,0.45)] backdrop-blur">
          {effectiveCooldown.blocked && step === STEPS.length - 1 && <p className="mb-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700" role="alert">{effectiveCooldown.message}</p>}
          <div className="flex items-center gap-2">
            <button onClick={back} disabled={step === 0} aria-label="Kembali" className="app-press flex h-11 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--line)] bg-white text-slate-600 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
              <ArrowLeft size={15} /><span className="text-[9px] font-semibold">Kembali</span>
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-xs font-bold text-slate-800">{stepLabels[step]} <span className="font-semibold text-brand-600">· {Math.round(((step + 1) / STEPS.length) * 100)}%</span></p>
              <div className="mx-auto mt-1 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-700 transition-[width] duration-500 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
              </div>
            </div>
            {step < STEPS.length - 1 ? (
              <button onClick={next} className="app-press flex h-11 min-w-[120px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.5)] transition hover:bg-brand-800">
                Lanjut <ArrowRight size={16} />
              </button>
            ) : (
              <button onClick={submit} disabled={effectiveCooldown.blocked || submitting} className="app-press flex h-11 min-w-[128px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(94,20,46,0.5)] transition hover:bg-brand-800 disabled:opacity-50">
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} {submitting ? 'Mengirim...' : 'Kirim'}
              </button>
            )}
          </div>
        </div>
      </div>

      <Modal open={!!promoGone} onClose={() => setPromoGone('')} title="Promo sudah tidak tersedia">
        <p className="break-words text-sm leading-relaxed text-slate-600">{promoGone}</p>
        <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
          Pendaftaranmu belum terkirim dan harga tidak berubah diam-diam. Kamu bisa lanjut dengan harga normal <strong className="text-slate-900">{pkg ? rupiah(pkg.price) : ''}</strong> (potongan kupon bila ada tetap berlaku), atau periksa lagi pilihan paketmu.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setPromoGone('')}>Periksa lagi</Button>
          <Button onClick={() => { setPromoOn(false); setPromoGone(''); toast('Promo dilepas — periksa total bayar sebelum mengirim lagi.', 'info') }}>
            Lanjut harga normal
          </Button>
        </div>
      </Modal>

      <Lightbox
        images={photos.map((p, i) => ({ src: p.dataUrl, alt: p.name, caption: `Foto ke-${i + 1} dari ${photos.length} · ${p.name}` }))}
        index={photoPreview}
        onClose={() => setPhotoPreview(null)}
        onIndex={setPhotoPreview}
      />

      <PackageDetailModal
        pkg={detailPkg}
        open={!!detailPkg}
        onClose={() => setDetailPkg(null)}
        giveawayActive={event.isGiveawayActive}
        prizes={mainPrizes(event.id, state.prizes)}
        paymentSummary={paymentSummary}
        selected={detailPkg?.id === packageId}
        onSelect={(p) => { setPackageId(p.id); setDetailPkg(null) }}
      />

      <Modal open={qrisOpen} onClose={() => setQrisOpen(false)} title="QRIS Panitia">
        <div className="text-center">
          {selectedMethod?.methodType === 'QRIS' && selectedQrisUrl ? (
            <>
              <img src={selectedQrisUrl} alt={`QRIS ${selectedMethod.label}`} onError={handleImgError} className="mx-auto max-h-80 rounded-xl border border-slate-200" />
              <p className="mt-3 break-words text-xs font-semibold text-slate-800">{selectedMethod.label}</p>
              <p className="mt-0.5 break-words text-xs text-slate-600">
                {selectedMethod.detail ?? 'Scan QRIS ini dengan aplikasi pembayaran apa pun.'}
                {selectedMethod.accountName ? ` · a.n. ${selectedMethod.accountName}` : ''}
              </p>
            </>
          ) : (
            <>
              {qrisUrl && <img src={qrisUrl} alt="QRIS panitia" onError={handleImgError} className="mx-auto max-h-80 rounded-xl border border-slate-200" />}
              {/* M4: jangan tampilkan instruksi placeholder di modal ini. */}
              <p className="mt-3 whitespace-pre-line text-xs text-slate-600">{showPaymentInfo ? paymentInfoText : 'Belum ada instruksi pembayaran dari panitia — hubungi panitia lewat WhatsApp untuk detail pembayaran.'}</p>
            </>
          )}
          <Button className="mt-4 w-full" onClick={() => setQrisOpen(false)}>Tutup</Button>
        </div>
      </Modal>
    </div>
  )
}
