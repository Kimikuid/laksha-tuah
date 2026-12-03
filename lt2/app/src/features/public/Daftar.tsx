import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, CheckCircle2, ChevronLeft, ChevronRight, Crown, Gift, ImagePlus, Landmark, Loader2, QrCode, ShieldCheck, Sparkles, Ticket, UploadCloud, Wallet, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Modal, SectionTitle, useToast } from '../../components/ui'
import { Lightbox } from '../../components/Lightbox'
import { resolveArtwork } from '../../lib/assetStore'
import { catalogPackageCode } from '../../lib/gasMap'
import { checkCooldown, checkPhotoQuota, classifyAge, couponDiscount, eventCouponDiscount, eventCouponClaimError, isDuplicateRegistration, normalizeHandle, readFileAsDataURL, rupiah, uid, validateAgeAtEvent, validateWaNumber } from '../../lib/utils'
import type { CatalogPackage, ContestEvent, Coupon, EventCoupon, RegistrationPhoto } from '../../types'

interface PickedPhoto { id: string; name: string; size: number; dataUrl: string }

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp']

export const STEPS = ['Paket', 'Data Anak', 'Foto', 'Pembayaran'] as const

export const PAYMENT_METHODS = [
  { id: 'QRIS', label: 'QRIS', desc: 'Scan pakai aplikasi pembayaran', icon: QrCode },
  { id: 'TRANSFER', label: 'Transfer', desc: 'BCA, BNI, Mandiri, dll.', icon: Landmark },
  { id: 'EWALLET', label: 'E-Wallet', desc: 'GoPay, OVO, DANA, ShopeePay', icon: Wallet },
] as const

type PaymentMethod = typeof PAYMENT_METHODS[number]['id']

const PACKAGE_STYLE: Record<string, { icon: typeof Camera; color: string; badge?: string }> = {
  REG_1: { icon: Camera, color: 'bg-slate-100 text-slate-600' },
  REG_3: { icon: Sparkles, color: 'bg-brand-100 text-brand-700', badge: 'Paling dipilih' },
  REG_6: { icon: ImagePlus, color: 'bg-violet-100 text-violet-600' },
  ANTI_ZONK_1LEG: { icon: Gift, color: 'bg-emerald-100 text-emerald-600', badge: 'Dapat piala' },
  ANTI_ZONK_2LEGS: { icon: Crown, color: 'bg-amber-100 text-amber-600', badge: 'Dapat piala' },
}

/**
 * Paket legacy yang ditampilkan di wizard = cermin paket katalog aktif.
 * Pencocokan memakai KODE paket (`catalogPackageCode`), bukan id katalog
 * mentah — id dari GAS (`pkg-reg_1`) dan dari seed lokal (`cat-3-REG_1`)
 * berbeda bentuknya tapi kodenya sama (`REG_1`). Pencocokan id mentah
 * (`c.id === 'cat-<eventId>-<kode>'`) membuat wizard kosong di mode GAS
 * padahal paket yang sama tampil di Beranda dan Owner > Paket.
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

export function Daftar() {
  const { state, gasEnabled, gasStatus, gasError, gasRefresh, addRegistration, claimCoupon, claimEventCoupon, releaseEventCoupon } = useStore()
  const toast = useToast()
  const event = state.events.find((e) => e.status === 'OPEN')
  const photoInput = useRef<HTMLInputElement>(null)
  const proofInput = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState(0)
  const [childName, setChildName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [domicile, setDomicile] = useState('')
  const [handle, setHandle] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [isTwin, setIsTwin] = useState(false)
  const [twinName, setTwinName] = useState('')
  const [packageId, setPackageId] = useState<number>(event?.packages[1]?.id ?? 0)
  const [detailPkg, setDetailPkg] = useState<CatalogPackage | null>(null)
  const [couponQuery, setCouponQuery] = useState('')
  const [coupon, setCoupon] = useState<Coupon | null>(null)
  const [eventCouponCode, setEventCouponCode] = useState('')
  const [eventCoupon, setEventCoupon] = useState<EventCoupon | null>(null)
  const [eventCouponError, setEventCouponError] = useState('')
  const [selectedMethodId, setSelectedMethodId] = useState<string>('')
  const [qrisUrl, setQrisUrl] = useState('')
  const [qrisOpen, setQrisOpen] = useState(false)
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [proofUrl, setProofUrl] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const pkg = event?.packages.find((p) => p.id === packageId)
  const catalogPackages = useMemo(() => event
    ? state.eventPackages.filter((p) => p.eventId === event.id && p.active).sort((a, b) => a.sortOrder - b.sortOrder)
    : [], [event, state.eventPackages])
  const catalogForLegacy = (legacyCode: string) => catalogPackages.find((c) => catalogPackageCode(c.id) === legacyCode || c.name === event?.packages.find((p) => p.packageCode === legacyCode)?.packageName)
  const catalogPkg = pkg ? catalogForLegacy(pkg.packageCode) : undefined
  const catalogPkgId = catalogPkg?.id ?? (pkg ? String(pkg.id) : '')
  const groupedPackages = useMemo(() => {
    const order = ['Reguler', 'Promo Anti Zonk']
    const map = new Map<string, CatalogPackage[]>()
    for (const c of catalogPackages) {
      const list = map.get(c.group) ?? []
      list.push(c)
      map.set(c.group, list)
    }
    return [...map.entries()].sort((a, b) => {
      const ai = order.indexOf(a[0]); const bi = order.indexOf(b[0])
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    })
  }, [catalogPackages])
  // Paket legacy yang ditampilkan di wizard = cermin paket katalog aktif
  // (pencocokan lewat kode paket — lihat wizardPackagesFor).
  const wizardPackages = useMemo(
    () => wizardPackagesFor(event, catalogPackages),
    [event, catalogPackages],
  )

  const paymentMethods = useMemo(() => event
    ? state.paymentMethods.filter((m) => m.eventId === event.id && m.active)
    : [], [event, state.paymentMethods])
  const selectedMethod = paymentMethods.find((m) => m.id === selectedMethodId)
  const legacyMethodId: PaymentMethod = selectedMethod
    ? (selectedMethod.kind === 'QRIS' ? 'QRIS' : selectedMethod.kind === 'Bank' ? 'TRANSFER' : 'EWALLET')
    : (PAYMENT_METHODS.some((m) => m.id === selectedMethodId) ? selectedMethodId as PaymentMethod : 'QRIS')
  const paymentLabel = selectedMethod?.label
    ?? (paymentMethods.length === 0
      ? (PAYMENT_METHODS.find((m) => m.id === selectedMethodId)?.label ?? 'QRIS')
      : 'Lainnya')

  const today = new Date()
  const maxBirth = today.toISOString().slice(0, 10)
  const minBirth = new Date(today.getFullYear() - 14, today.getMonth(), today.getDate()).toISOString().slice(0, 10)
  const age = birthDate ? classifyAge(birthDate) : null
  const cooldown = useMemo(
    () => checkCooldown(childName, handle, event?.eventNumber ?? 0, state.winners, state.events, state.registrations),
    [childName, handle, event, state.winners, state.events, state.registrations],
  )
  const legacyDiscount = useMemo(() => couponDiscount(coupon, pkg), [coupon, pkg])
  const eventDiscount = useMemo(
    () => eventCouponDiscount(eventCoupon, pkg ? { id: catalogPkgId, price: pkg.price } : undefined),
    [eventCoupon, pkg, catalogPkgId],
  )
  const couponNotice = coupon?.couponType === 'FREE_3_PHOTO' && pkg?.packageCode !== 'REG_3'
    ? 'Golden Ticket hanya berlaku untuk paket Reguler 3 Foto.' : ''
  const discount = Math.min(pkg?.price ?? 0, legacyDiscount + eventDiscount)
  const finalAmount = Math.max(0, (pkg?.price ?? 0) - discount)
  const needProof = finalAmount > 0

  useEffect(() => {
    let alive = true
    const key = selectedMethod?.kind === 'QRIS' ? selectedMethod.qrisImageKey : undefined
    void resolveArtwork(key ?? event?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [event?.qrisImageKey, selectedMethod])

  // Bila event berganti (mis. hidrasi GAS mengganti seed Event Ke-3 dengan
  // Event Ke-1 dari server), paket terpilih lama tidak lagi berlaku —
  // pilih default event baru supaya `pkg` tidak hilang dan wizard tidak
  // jatuh ke layar "Pendaftaran sedang ditutup" yang palsu.
  useEffect(() => {
    if (event && !event.packages.some((p) => p.id === packageId)) {
      setPackageId(event.packages[1]?.id ?? event.packages[0]?.id ?? 0)
    }
  }, [event, packageId])

  // --- Mode GAS: seed lokal TIDAK BOLEH tampil. Selama hidrasi berjalan
  // tampilkan layar loading; bila hidrasi gagal tampilkan layar error
  // dengan tombol coba lagi — jangan pernah menampilkan Event Ke-3 demo
  // atau pesan "ditutup" dari data seed yang belum terganti.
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

  // Paket terpilih belum sinkron dengan event yang baru dihidrasi — efek di
  // atas akan memperbaikinya pada render berikut; jangan tampilkan pesan
  // "ditutup" untuk kondisi sementara ini.
  if (!pkg) return (
    <div className="mx-auto max-w-xl p-4 pt-6">
      <Card className="text-center">
        <Loader2 size={28} className="mx-auto animate-spin text-brand-600" />
        <p className="mt-3 font-display text-lg font-bold text-slate-900">Memuat pilihan paket…</p>
      </Card>
    </div>
  )

  const validate = (target: number) => {
    const errs: Record<string, string> = {}
    // Langkah 1 lolos hanya bila paket yang dipilih benar-benar ada di
    // daftar yang ditampilkan wizard (bukan sekadar packageId terisi).
    if (target === 0 && !hasValidPackageSelection(packageId, wizardPackages)) errs.package = 'Pilih paket terlebih dahulu.'
    if (target === 1) {
      if (!childName.trim()) errs.childName = 'Nama anak wajib diisi.'
      if (!birthDate) errs.birthDate = 'Tanggal lahir wajib diisi.'
      else {
        const ageCheck = validateAgeAtEvent(birthDate, event.openDate)
        if (!ageCheck.ok) errs.birthDate = ageCheck.message ?? 'Usia di luar rentang lomba (0–13 tahun).'
      }
      if (!domicile.trim()) errs.domicile = 'Domisili wajib diisi.'
      if (!normalizeHandle(handle)) errs.handle = 'Akun Instagram wajib diisi.'
      if (!whatsapp.trim()) errs.whatsapp = 'Nomor WhatsApp wajib diisi.'
      else {
        const waCheck = validateWaNumber(whatsapp)
        if (!waCheck.ok) errs.whatsapp = waCheck.message ?? 'Nomor WhatsApp tidak valid.'
      }
      if (isTwin && !twinName.trim()) errs.twinName = 'Nama anak kembar kedua wajib diisi.'
      if (isTwin && twinName.trim() && twinName.trim().toLowerCase() === childName.trim().toLowerCase()) {
        errs.twinName = 'Nama anak kembar kedua harus berbeda dari nama anak pertama.'
      }
      if (childName.trim() && handle.trim() && isDuplicateRegistration(state.registrations, event.id, childName, handle)) {
        errs.duplicate = 'Nama anak dan akun Instagram ini sudah terdaftar di event ini.'
      }
      if (age && !age.eligible) errs.birthDate = 'Usia di luar rentang lomba (0–13 tahun).'
      if (cooldown.blocked) errs.cooldown = cooldown.message ?? 'Pendaftaran diblokir.'
    }
    if (target === 2) {
      const quota = checkPhotoQuota(photos.length, pkg.photoQuota)
      if (!quota.ok) errs.photos = quota.message ?? `Unggah tepat ${pkg.photoQuota} foto.`
    }
    if (target === 3) {
      if (needProof && !proofUrl) errs.proof = 'Bukti pembayaran wajib diunggah.'
      if (couponNotice) errs.coupon = couponNotice
      if (eventCouponError) errs.eventCoupon = eventCouponError
      if (!agreed) errs.agreed = 'Centang pernyataan untuk mengirim.'
    }
    setErrors(errs)
    if (Object.keys(errs).length) toast(Object.values(errs)[0], 'error')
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
      if (!ACCEPTED.includes(file.type)) { error = 'Format harus JPG, PNG, atau WEBP.'; continue }
      if (file.size > 10 * 1024 * 1024) { error = `Ukuran ${file.name} melebihi 10 MB.`; continue }
      accepted.push({ id: uid('pick'), name: file.name, size: file.size, dataUrl: await readFileAsDataURL(file) })
    }
    if (error) toast(error, 'error')
    const merged = [...photos, ...accepted].slice(0, pkg.photoQuota)
    if (photos.length + accepted.length > pkg.photoQuota) toast(`Kuota paket ${pkg.photoQuota} foto, foto tambahan diabaikan.`, 'info')
    setPhotos(merged)
    e.target.value = ''
  }

  const movePhoto = (index: number, dir: -1 | 1) => {
    setPhotos((prev) => {
      const nextPhotos = [...prev]
      const target = index + dir
      if (target < 0 || target >= nextPhotos.length) return prev
      const [moved] = nextPhotos.splice(index, 1)
      nextPhotos.splice(target, 0, moved)
      return nextPhotos
    })
  }

  const onProof = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!ACCEPTED.includes(file.type)) { toast('Format bukti harus JPG, PNG, atau WEBP.', 'error'); return }
    if (file.size > 10 * 1024 * 1024) { toast('Ukuran bukti maksimal 10 MB.', 'error'); return }
    setProofUrl(await readFileAsDataURL(file))
  }

  const onClaim = () => {
    setClaiming(true)
    try {
      const result = claimCoupon(couponQuery)
      if (result.ok && result.coupon) { setCoupon(result.coupon); toast(result.message) }
      else { setCoupon(null); toast(result.message, 'error') }
    } finally { setClaiming(false) }
  }

  /** Validasi kupon event (tanpa mengunci dulu); klaim dilakukan saat submit. */
  const onCheckEventCoupon = () => {
    const code = eventCouponCode.trim()
    if (!code) { setEventCoupon(null); setEventCouponError('Masukkan kode kupon event.'); return }
    const found = state.eventCoupons.find((c) => c.code.trim().toLowerCase() === code.toLowerCase())
    const err = eventCouponClaimError(found, catalogPkgId)
    if (err) { setEventCoupon(null); setEventCouponError(err); return }
    setEventCoupon(found ?? null)
    setEventCouponError('')
    toast('Kupon event valid — diskon akan diterapkan saat pendaftaran dikirim.')
  }

  const submit = () => {
    for (let s = 0; s < STEPS.length; s++) if (!validate(s)) { setStep(s); return }
    // Klaim kupon event saat submit (bila ada yang sudah divalidasi).
    let claimedEventCouponId: string | undefined
    if (eventCoupon) {
      const claimed = claimEventCoupon(eventCoupon.code, catalogPkgId)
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
    setSubmitting(true)
    const ok = addRegistration({
      id: uid('reg'), eventId: event.id,
      childFullName: childName.trim(), birthDate,
      ageDisplay: age?.ageDisplay ?? '', category: age?.category ?? 'BABY',
      domicile: domicile.trim(), instagramHandle: `@${normalizeHandle(handle)}`,
      whatsappNumber: whatsapp.trim(), packageId, couponId: legacyDiscount > 0 ? coupon?.id : undefined,
      eventCouponId: claimedEventCouponId ?? null,
      originalAmount: pkg.price, discountAmount: discount, finalAmount,
      paymentMethod: paymentMethods.length > 0 ? (selectedMethod ? legacyMethodId : 'Lainnya') : legacyMethodId,
      paymentMethodId: selectedMethod?.id ?? null,
      paymentMethodLabel: paymentLabel,
      paymentProofUrl: proofUrl || undefined,
      intakeSource: 'SELF_SERVICE', status: 'PENDING_VERIFY', isPostedToIg: false,
      isTwin: isTwin || undefined,
      twinName: isTwin ? twinName.trim() : undefined,
      createdAt: new Date().toISOString(), photos: regPhotos,
    })
    setSubmitting(false)
    if (!ok) {
      if (claimedEventCouponId) releaseEventCoupon(claimedEventCouponId)
      setCoupon(null)
      toast('Kupon sudah tidak aktif. Hapus kupon lalu kirim ulang pendaftaran.', 'error')
      return
    }
    setSubmitted(true)
    toast('Pendaftaran terkirim! Status dapat dicek lewat tautan di bawah.')
  }

  const resetForm = () => {
    setSubmitted(false); setStep(0); setChildName(''); setBirthDate(''); setDomicile(''); setHandle('')
    setWhatsapp(''); setIsTwin(false); setTwinName(''); setPhotos([]); setProofUrl(''); setCoupon(null); setCouponQuery('')
    setEventCoupon(null); setEventCouponCode(''); setEventCouponError(''); setSelectedMethodId(''); setAgreed(false)
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-xl p-4 pt-6">
        <Card className="relative overflow-hidden text-center !p-8">
          <div className="pointer-events-none absolute inset-0">
            {['bg-brand-400', 'bg-emerald-400', 'bg-violet-400', 'bg-amber-400', 'bg-rose-400', 'bg-sky-400'].map((color, i) => (
              <span key={color} className={`animate-pop absolute h-2.5 w-2.5 rounded-full ${color}`} style={{ left: `${8 + i * 15}%`, top: `${12 + (i % 3) * 9}%`, animationDelay: `${i * 90}ms` }} />
            ))}
          </div>
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><CheckCircle2 size={36} /></div>
          <h2 className="mt-5 font-display text-2xl font-bold text-slate-900">Pendaftaran Berhasil Dikirim</h2>
          <p className="mt-2 text-sm text-slate-500">Terima kasih, {childName}. Tunggu verifikasi admin; nomor peserta akan diterbitkan setelah disetujui. E-Sertifikat tersedia setelah pemenang diumumkan dan bisa diunduh sendiri di halaman Cek Status.</p>
          <div className="mt-6 space-y-2 rounded-2xl bg-slate-50 p-4 text-left text-sm">
            <p className="flex justify-between"><span className="text-slate-500">Event</span><span className="font-semibold">Event Ke-{event.eventNumber}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Paket</span><span className="font-semibold">{pkg.packageName}</span></p>
            {isTwin && <p className="flex justify-between"><span className="text-slate-500">Anak kembar</span><span className="font-semibold">{twinName}</span></p>}
            <p className="flex justify-between"><span className="text-slate-500">Pembayaran</span><span className="font-semibold">{paymentLabel}</span></p>
            <p className="flex justify-between"><span className="text-slate-500">Total</span><span className="font-semibold text-brand-600">{rupiah(finalAmount)}</span></p>
          </div>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link to="/public/status" className="btn-primary text-center">Cek Status Pendaftaran</Link>
            <Button variant="ghost" onClick={resetForm}>Daftar Lagi</Button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100dvh-7rem)] flex-col lg:h-[calc(100dvh-4rem)]">
      <div className="shrink-0 border-b border-[var(--line)] bg-white px-4 pb-3 pt-3.5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Sparkles size={15} /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-600">{`Event Ke-${event.eventNumber} · ${event.theme}`}</p>
              <h1 className="font-display text-lg font-bold leading-tight text-slate-900">Daftar Photo Contest</h1>
            </div>
          </div>
          <Badge tone={event.status === 'OPEN' ? 'green' : 'amber'}>{event.status === 'OPEN' ? 'Dibuka' : event.status.replace(/_/g, ' ')}</Badge>
        </div>
        <div className="mt-3 flex items-center">
          {STEPS.map((label, i) => (
            <div key={label} className="flex flex-1 items-center last:flex-none">
              <button onClick={() => { if (i < step) { setErrors({}); setStep(i) } }} aria-current={i === step ? 'step' : undefined} className="flex flex-col items-center gap-1" disabled={i > step}>
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition ${i === step ? 'bg-brand-500 text-white ring-4 ring-brand-100' : i < step ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'}`}>
                  {i < step ? <Check size={14} /> : i + 1}
                </span>
                <span className={`whitespace-nowrap text-[10px] font-semibold ${i === step ? 'text-brand-700' : 'text-slate-400'}`}>{label}</span>
              </button>
              {i < STEPS.length - 1 && <div className={`mx-1 mb-2 h-0.5 flex-1 ${i < step ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain px-3 py-2.5 sm:px-6">
        <div key={step} className="animate-in h-full space-y-2.5">
          {step === 0 && (
            <Card className="!p-3.5 [&_.mb-5]:!mb-2.5">
              <SectionTitle title="Pilih Paket" subtitle="1 pendaftar = 1 nomor peserta untuk semua foto" />
              {groupedPackages.length > 0 ? groupedPackages.map(([group, pkgs]) => (
                <div key={group} className="mb-3 last:mb-0">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{group}</p>
                  <div className="space-y-2">
                    {pkgs.map((c) => {
                      const legacy = wizardPackages.find((p) => p.packageCode === catalogPackageCode(c.id))
                      if (!legacy) return null
                      const style = PACKAGE_STYLE[legacy.packageCode] ?? { icon: Camera, color: 'bg-slate-100 text-slate-600' }
                      const Icon = style.icon
                      const active = packageId === legacy.id
                      return (
                        <div key={c.id} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${active ? 'border-brand-500 bg-brand-50/60' : 'border-[var(--line)] bg-white'}`}>
                          <button onClick={() => setPackageId(legacy.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${style.color}`}><Icon size={17} /></span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="line-clamp-2 text-xs font-bold leading-snug text-slate-800">{c.name}</span>
                                {style.badge && <span className="shrink-0 rounded bg-brand-100 px-1.5 py-0.5 text-[8px] font-bold uppercase text-brand-700">{style.badge}</span>}
                              </span>
                              <span className="mt-0.5 block text-[10px] text-slate-500">{c.photoQuota} foto{c.trophyText ? ` · ${c.trophyText}` : ''}</span>
                            </span>
                            <span className="shrink-0 text-right">
                              <span className="block font-display text-sm font-bold text-brand-600">{rupiah(c.price)}</span>
                              {active && <span className="mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-white"><Check size={11} /></span>}
                            </span>
                          </button>
                          <button onClick={() => setDetailPkg(c)} className="shrink-0 rounded-lg border border-[var(--line)] px-2 py-1 text-[10px] font-semibold text-brand-700">Detail</button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )) : (
                <div className="space-y-2">
                  {wizardPackages.map((p) => {
                    const style = PACKAGE_STYLE[p.packageCode] ?? { icon: Camera, color: 'bg-slate-100 text-slate-600' }
                    const Icon = style.icon
                    const active = packageId === p.id
                    return (
                      <button key={p.id} onClick={() => setPackageId(p.id)} className={`app-press flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${active ? 'border-brand-500 bg-brand-50/60' : 'border-[var(--line)] bg-white hover:border-brand-300'}`}>
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${style.color}`}><Icon size={17} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-xs font-bold leading-snug text-slate-800">{p.packageName}</span>
                          <span className="mt-0.5 block text-[10px] text-slate-500">{p.photoQuota} foto{p.includesTrophy ? ` · piala ${p.trophyType?.replace(/_/g, ' ')}` : ''}</span>
                        </span>
                        <span className="shrink-0 font-display text-sm font-bold text-brand-600">{rupiah(p.price)}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {wizardPackages.length === 0 && (
                <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-medium text-amber-800" role="alert">
                  Belum ada paket yang bisa dipilih untuk event ini. Coba lagi nanti atau hubungi panitia.
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] font-medium text-slate-600">
                <span className="flex items-center gap-1"><Check size={11} className="text-emerald-500" /> Frame otomatis</span>
                <span className="flex items-center gap-1"><Check size={11} className="text-emerald-500" /> 1 nomor untuk semua foto</span>
                <span className="flex items-center gap-1"><Check size={11} className="text-emerald-500" /> E-sertifikat setelah pengumuman</span>
                <span className="flex items-center gap-1"><Gift size={11} className="text-brand-500" /> Kupon bisa dipakai nanti</span>
              </div>
              <p className="mt-2 rounded-lg bg-brand-50 px-2.5 py-2 text-[10px] leading-relaxed text-brand-900">
                <strong>Anak kembar — daftarkan sebagai satu.</strong> Satu paket, satu nomor peserta, satu kuota foto, dan satu harga untuk anak kembar.
              </p>
              {errors.package && <p className="mt-2 text-[11px] font-medium text-rose-600" role="alert">{errors.package}</p>}
            </Card>
          )}

          {step === 1 && (
            <Card className="!p-3.5 [&_.mb-5]:!mb-2.5">
              <SectionTitle title="Data Anak" subtitle="Kategori dihitung otomatis dari tanggal lahir" />
              <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2">
                <ShieldCheck size={16} className="text-brand-600" />
                <p className="text-[10px] text-slate-600">Pastikan nama dan IG sesuai identitas anak.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input className="col-span-2" label="Nama Lengkap Anak *" value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="Contoh: Cinta Aulia" error={errors.childName} />
                <Input label="Tanggal Lahir *" type="date" min={minBirth} max={maxBirth} value={birthDate} onChange={(e) => setBirthDate(e.target.value)} error={errors.birthDate} />
                <Input label="Domisili *" value={domicile} onChange={(e) => setDomicile(e.target.value)} placeholder="Contoh: Surabaya" error={errors.domicile} />
                <Input label="Instagram *" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@username" error={errors.handle} />
                <Input label="WhatsApp *" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="08xxxxxxxxxx" inputMode="numeric" error={errors.whatsapp} />
              </div>
              <label className="mt-2.5 flex items-start gap-2 rounded-lg border border-[var(--line)] px-2.5 py-2 text-[11px] leading-relaxed text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={isTwin} onChange={(e) => setIsTwin(e.target.checked)} />
                <span><strong>Anak kembar — daftarkan sebagai satu.</strong> Satu pendaftaran, satu paket, satu nomor peserta, satu kuota foto, dan satu harga untuk kedua anak kembar.</span>
              </label>
              {isTwin && (
                <div className="mt-2">
                  <Input label="Nama Anak Kembar Kedua *" value={twinName} onChange={(e) => setTwinName(e.target.value)} placeholder="Contoh: Cinta Aulia Kembar" error={errors.twinName} />
                </div>
              )}
              {errors.duplicate && <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-rose-600" role="alert"><AlertTriangle size={13} /> {errors.duplicate}</p>}
              {age && (
                <div className={`mt-2.5 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] ${age.eligible ? 'bg-brand-50 text-brand-900' : 'bg-rose-50 text-rose-800'}`}>
                  <Badge tone={age.eligible ? 'purple' : 'red'}>{age.category}</Badge>
                  <span>Usia: <strong>{age.ageDisplay}</strong></span>
                </div>
              )}
              {cooldown.blocked && (
                <div className="mt-2 flex gap-2 rounded-lg bg-rose-50 p-2.5 text-[11px] text-rose-800">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{cooldown.message}</span>
                </div>
              )}
            </Card>
          )}

          {step === 2 && (
            <Card className="!p-3.5 [&_.mb-5]:!mb-2.5">
              <SectionTitle title="Unggah Foto" subtitle={`${pkg.photoQuota} foto · JPG/PNG/WEBP · maks 10 MB`} />
              <div className="mb-2.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.min(100, (photos.length / pkg.photoQuota) * 100)}%` }} />
                </div>
                <span className="text-[11px] font-bold text-brand-600">{photos.length}/{pkg.photoQuota}</span>
              </div>
              <p className="mb-2 text-[10px] text-slate-500">Ketuk foto untuk melihat penuh. Gunakan tombol panah untuk mengubah urutan foto.</p>
              <div className="flex flex-wrap gap-2">
                {photos.map((p, i) => (
                  <div key={p.id} className="relative h-20 w-16 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    <button onClick={() => setLightboxIndex(i)} className="absolute inset-0" aria-label={`Lihat foto ${i + 1}`}>
                      <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
                    </button>
                    <span className="absolute left-1 top-1 rounded bg-slate-900/70 px-1 text-[9px] font-bold text-white">{i + 1}</span>
                    <button onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))} aria-label="Hapus foto" className="absolute right-1 top-1 rounded bg-rose-600/80 p-0.5 text-white"><X size={11} /></button>
                    <span className="absolute bottom-1 left-1 flex gap-0.5">
                      <button onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Geser foto ke kiri" className="rounded bg-slate-900/70 p-0.5 text-white disabled:opacity-30"><ChevronLeft size={11} /></button>
                      <button onClick={() => movePhoto(i, 1)} disabled={i === photos.length - 1} aria-label="Geser foto ke kanan" className="rounded bg-slate-900/70 p-0.5 text-white disabled:opacity-30"><ChevronRight size={11} /></button>
                    </span>
                  </div>
                ))}
                {photos.length < pkg.photoQuota && (
                  <button onClick={() => photoInput.current?.click()} className="flex h-20 w-16 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed border-brand-300 bg-brand-50/40 text-brand-500">
                    <ImagePlus size={18} /><span className="text-[9px] font-bold">Tambah</span>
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
              <Card className="!p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-slate-900">Konfirmasi & Pembayaran</p>
                    <p className="text-[10px] text-slate-500">Periksa detail sebelum mengirim</p>
                  </div>
                  <Badge tone="amber">Langkah terakhir</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2.5 text-[10px]">
                  <p className="flex justify-between"><span className="text-slate-500">Nama</span><strong className="truncate pl-1">{childName}</strong></p>
                  <p className="flex justify-between"><span className="text-slate-500">Kategori</span><strong>{age?.category ?? '-'}</strong></p>
                  <p className="flex justify-between"><span className="text-slate-500">Paket</span><strong className="truncate pl-1">{pkg.photoQuota} foto</strong></p>
                  <p className="flex justify-between"><span className="text-slate-500">Total</span><strong className="text-brand-600">{rupiah(finalAmount)}</strong></p>
                </div>
                {discount > 0 && (
                  <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-700">
                    Diskon {rupiah(discount)} diterapkan · Harga paket {rupiah(pkg.price)} · Total bayar {rupiah(finalAmount)}
                  </p>
                )}
              </Card>

              <Card className="!p-3.5">
                <p className="label mb-1.5">Metode Pembayaran</p>
                {paymentMethods.length > 0 ? (
                  <div className="space-y-2">
                    {paymentMethods.map((m) => {
                      const active = selectedMethodId === m.id
                      const Icon = m.kind === 'QRIS' ? QrCode : m.kind === 'Bank' ? Landmark : Wallet
                      return (
                        <button key={m.id} onClick={() => setSelectedMethodId(m.id)} className={`app-press flex w-full items-center gap-2.5 rounded-lg border-2 px-2.5 py-2 text-left ${active ? 'border-brand-500 bg-brand-50' : 'border-slate-200'}`}>
                          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600"><Icon size={14} /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[11px] font-bold text-slate-700">{m.label}</span>
                            {m.accountNumber && <span className="block text-[10px] text-slate-500">{m.accountNumber}{m.accountName ? ` · ${m.accountName}` : ''}</span>}
                            {m.kind === 'QRIS' && <span className="block text-[10px] text-slate-500">Scan kode QRIS panitia</span>}
                          </span>
                          {active && <Check size={15} className="text-brand-600" />}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {PAYMENT_METHODS.map((m) => {
                      const color = m.id === 'QRIS' ? 'bg-emerald-50 text-emerald-600' : m.id === 'TRANSFER' ? 'bg-blue-50 text-blue-600' : 'bg-violet-50 text-violet-600'
                      const active = selectedMethodId === m.id || (selectedMethodId === '' && m.id === 'QRIS')
                      return (
                        <button key={m.id} onClick={() => setSelectedMethodId(m.id)} className={`app-press flex items-center gap-1.5 rounded-lg border-2 px-2 py-2 ${active ? 'border-brand-500 bg-brand-50' : 'border-slate-200'}`}>
                          <span className={`flex h-6 w-6 items-center justify-center rounded-md ${color}`}><m.icon size={13} /></span>
                          <span className="text-[11px] font-bold text-slate-700">{m.label}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
                {(selectedMethod?.kind === 'QRIS' || (paymentMethods.length === 0 && legacyMethodId === 'QRIS')) && (
                  <div className="mt-2 flex items-center gap-2.5 rounded-lg bg-slate-50 p-2">
                    {qrisUrl ? <img src={qrisUrl} alt="QRIS" className="h-14 w-14 rounded-lg border border-slate-200 bg-white object-contain" />
                      : <span className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-dashed border-brand-300 text-brand-400"><QrCode size={22} /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-slate-800">{qrisUrl ? 'QRIS siap dipakai' : 'QRIS belum diunggah'}</p>
                      <p className="truncate text-[10px] text-slate-500">{qrisUrl ? 'Scan lalu simpan bukti transaksi' : 'Pilih transfer/e-wallet jika perlu'}</p>
                    </div>
                    {qrisUrl && <Button size="sm" variant="ghost" onClick={() => setQrisOpen(true)}>Lihat</Button>}
                  </div>
                )}
                {paymentMethods.length === 0 && event.paymentInfo && <p className="mt-2 line-clamp-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[10px] leading-relaxed text-amber-800">{event.paymentInfo}</p>}
                {paymentMethods.length === 0 && <p className="mt-2 text-[10px] text-slate-500">Bila tidak memilih metode di atas, pembayaran dicatat sebagai “Lainnya”.</p>}
              </Card>

              <Card className="!p-3.5">
                <p className="label mb-1.5">Kupon dari event sebelumnya</p>
                <div className="flex gap-2">
                  <Input className="flex-1" value={couponQuery} onChange={(e) => setCouponQuery(e.target.value)} placeholder="Kode kupon / @IG (opsional)" />
                  <Button size="sm" onClick={onClaim} disabled={claiming}><Ticket size={14} /> {claiming ? 'Cek...' : 'Pakai'}</Button>
                </div>
                {coupon && (
                  <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-700">
                    <CheckCircle2 size={13} /> <strong>{coupon.couponCode}</strong> aktif
                    <button onClick={() => setCoupon(null)} className="ml-auto text-emerald-500"><X size={12} /></button>
                  </p>
                )}
                {couponNotice && <p className="mt-1.5 flex items-center gap-1.5 text-[10px] font-medium text-amber-700" role="alert"><AlertTriangle size={12} /> {couponNotice}</p>}
                <p className="label mb-1.5 mt-3">Kupon event (Golden Ticket / Voucher)</p>
                <div className="flex gap-2">
                  <Input className="flex-1" value={eventCouponCode} onChange={(e) => { setEventCouponCode(e.target.value); setEventCouponError('') }} placeholder="Kode kupon event (opsional)" />
                  <Button size="sm" variant="ghost" onClick={onCheckEventCoupon}><Ticket size={14} /> Cek kupon</Button>
                </div>
                {eventCoupon && (
                  <p className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] text-emerald-700">
                    <CheckCircle2 size={13} /> <strong>{eventCoupon.code}</strong> · {eventCoupon.kind} · diskon {eventCoupon.discountType === 'percent' ? `${eventCoupon.discountValue}%` : rupiah(eventCoupon.discountValue)}
                    <button onClick={() => { setEventCoupon(null); setEventCouponCode('') }} className="ml-auto text-emerald-500"><X size={12} /></button>
                  </p>
                )}
                {eventCouponError && <p className="mt-1.5 text-[10px] font-medium text-rose-600" role="alert">{eventCouponError}</p>}
                {errors.eventCoupon && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.eventCoupon}</p>}
                <div className="mt-2 flex items-center gap-2">
                  {needProof ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => proofInput.current?.click()}><UploadCloud size={14} /> {proofUrl ? 'Ganti Bukti' : 'Unggah Bukti Bayar'}</Button>
                      {proofUrl && <img src={proofUrl} alt="Bukti" className="h-10 w-10 rounded-lg border border-slate-200 object-cover" />}
                    </>
                  ) : <p className="text-[10px] font-medium text-emerald-600">Tagihan tertutup kupon, bukti tidak diperlukan.</p>}
                </div>
                <input ref={proofInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onProof} aria-label="Unggah bukti pembayaran" />
                {errors.proof && <p className="mt-1.5 text-[11px] font-medium text-rose-600" role="alert">{errors.proof}</p>}
              </Card>

              <label className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-600">
                <input type="checkbox" className="mt-0.5" checked={agreed} aria-invalid={!!errors.agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span>Saya memastikan data dan foto sudah benar serta merupakan karya sendiri/original.</span>
              </label>
              {errors.agreed && <p className="px-1 text-[11px] font-medium text-rose-600" role="alert">{errors.agreed}</p>}
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 shrink-0 px-3 pt-2" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="mx-auto max-w-3xl rounded-2xl border border-[var(--line)] bg-white/95 p-2 shadow-[0_12px_30px_-20px_rgba(15,23,42,0.45)] backdrop-blur">
          {cooldown.blocked && step === STEPS.length - 1 && <p className="mb-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700" role="alert">{cooldown.message}</p>}
          <div className="flex items-center gap-2">
            <button onClick={back} disabled={step === 0} aria-label="Kembali" className="app-press flex h-12 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--line)] bg-white text-slate-600 disabled:opacity-40">
              <ArrowLeft size={16} /><span className="text-[9px] font-semibold">Kembali</span>
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="truncate text-xs font-bold text-slate-800">{STEPS[step]}</p>
              <div className="mt-1.5 flex items-center justify-center gap-1">
                {STEPS.map((label, i) => <span key={label} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-brand-500' : i < step ? 'w-3 bg-emerald-400' : 'w-3 bg-slate-200'}`} />)}
              </div>
            </div>
            {step < STEPS.length - 1 ? (
              <button onClick={next} disabled={step === 0 && !hasValidPackageSelection(packageId, wizardPackages)} className="app-press flex h-12 min-w-[132px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(238,125,12,0.9)] disabled:opacity-50">
                Lanjut <ArrowRight size={16} />
              </button>
            ) : (
              <button onClick={submit} disabled={cooldown.blocked || submitting} className="app-press flex h-12 min-w-[140px] shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(238,125,12,0.9)] disabled:opacity-50">
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} {submitting ? 'Mengirim...' : 'Kirim'}
              </button>
            )}
          </div>
        </div>
      </div>

      <Modal open={qrisOpen} onClose={() => setQrisOpen(false)} title="QRIS Panitia">
        <div className="text-center">
          {qrisUrl && <img src={qrisUrl} alt="QRIS panitia" className="mx-auto max-h-80 rounded-xl border border-slate-200" />}
          <p className="mt-3 whitespace-pre-line text-xs text-slate-600">{event.paymentInfo}</p>
          <Button className="mt-4 w-full" onClick={() => setQrisOpen(false)}>Tutup</Button>
        </div>
      </Modal>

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
              <Button className="flex-1" onClick={() => {
                const legacy = wizardPackages.find((p) => p.packageCode === catalogPackageCode(detailPkg.id))
                if (legacy) setPackageId(legacy.id)
                setDetailPkg(null)
              }}>Pilih paket ini</Button>
              <Button variant="ghost" onClick={() => setDetailPkg(null)}>Tutup</Button>
            </div>
          </div>
        )}
      </Modal>

      {lightboxIndex !== null && (
        <Lightbox
          photos={photos.map((p, i) => ({ src: p.dataUrl, alt: `${childName || 'Foto peserta'} — foto ${i + 1}`, caption: p.name }))}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
    </div>
  )
}
