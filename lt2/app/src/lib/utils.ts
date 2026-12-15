import type { Category, ContestEvent, Coupon, EventPackage, EventTemplate, HomeConfig, Prize, Registration, TemplateType, TrophyType, Winner } from '../types'

export const uid = (prefix = 'id') => `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`

export const rupiah = (value: number) =>
  'Rp ' + Math.round(value).toLocaleString('id-ID')

/** Biaya pendaftaran seperti tertulis di master PSD ("20rbu", "185rbu"):
 *  harga paket dibulatkan ke ribuan ditulis singkat; bila bukan kelipatan
 *  seribu, pakai format rupiah penuh. Kosong bila tidak ada harga. */
export const formatBiayaRibu = (value: number): string => {
  const amount = Math.round(value)
  if (!amount || amount <= 0) return ''
  if (amount % 1000 === 0) return `${amount / 1000}rbu`
  return rupiah(amount)
}

export const formatDate = (value: string, withTime = false) => {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  // m5: zona waktu eksplisit Asia/Jakarta — tanggal tutup event tidak boleh
  // tampil beda hari hanya karena zona waktu perangkat (mis. closeDate
  // 2027-01-01T17:00:00Z tampil "2 Jan 2027" di WIB tapi "1 Jan 2027" di UTC).
  return d.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

/** Tanggal + jam WIB persis, mis. "15 Des 2026 23.59 WIB" — label akhir
 *  promo wajib menyebut jamnya agar hitung mundur (berakhir tengah malam)
 *  tidak terlihat bertentangan dengan "s/d 15 Des". */
export const formatDateTimeWib = (value: string): string => {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d)
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? ''
  return `${get('day')} ${get('month')} ${get('year')} ${get('hour')}.${get('minute')} WIB`
}

/** Tanggal kalender WIB (YYYY-MM-DD) dari timestamp tersimpan —
 *  form Edit Event wajib memakai ini, bukan slice(0,10) UTC yang
 *  selisih sehari (2026-12-02T17:00Z = 3 Des di WIB). */
export const wibDateInputValue = (value: string): string => {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value.slice(0, 10)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const get = (type: string) => parts.find((x) => x.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Tanggal kalender pilihan Owner -> timestamp awal hari WIB.
 *  Tanggal tutup memakai akhir hari WIB agar pendaftaran tutup
 *  23.59 pada tanggal yang tampil, bukan awal harinya. */
export const wibDateToIso = (date: string, endOfDay = false): string =>
  new Date(`${date}T${endOfDay ? '23:59:59' : '00:00:00'}+07:00`).toISOString()

export const ageInMonths = (birthDate: string, reference = new Date()) => {
  const birth = new Date(birthDate)
  if (Number.isNaN(birth.getTime())) return 0
  let months = (reference.getFullYear() - birth.getFullYear()) * 12 + (reference.getMonth() - birth.getMonth())
  if (reference.getDate() < birth.getDate()) months -= 1
  return Math.max(0, months)
}

/** Semua kategori lomba, urutan tampil baku. */
export const ALL_CATEGORIES: Category[] = ['BABY', 'KIDS', 'OPEN']

/** Saklar kategori per event (2026-12-14): parse nilai tersimpan
 *  ("BABY,KIDS,OPEN" dari Sheet atau array lokal). Kosong/tidak dikenal
 *  (event lama sebelum kolom ini ada) = Baby + Kids, perilaku lama utuh.
 *  Hasil selalu urutan baku tanpa duplikat, minimal satu kategori. */
export const parseEnabledCategories = (value: unknown): Category[] => {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(',')
  const picked = new Set(raw.map((v) => String(v).trim().toUpperCase()))
  const out = ALL_CATEGORIES.filter((c) => picked.has(c))
  return out.length > 0 ? out : ['BABY', 'KIDS']
}

/** Kategori yang dibuka satu event untuk pendaftaran baru. */
export const enabledCategoriesOf = (
  event?: Pick<ContestEvent, 'enabledCategories'> | null,
): Category[] => parseEnabledCategories(event?.enabledCategories)

/** Rentang usia gabungan kategori aktif, mis. Baby+Kids+Open =
 *  "0 tahun ke atas", Open saja = "14 tahun ke atas". */
export const enabledAgeRangeLabel = (event?: Pick<ContestEvent, 'enabledCategories' | 'babyMaxMonths' | 'kidsMaxMonths'> | null): string => {
  const cats = enabledCategoriesOf(event)
  const min = cats.includes('BABY') ? '0 tahun' : cats.includes('KIDS') ? '2,6 tahun' : '14 tahun'
  if (cats.includes('OPEN')) return `${min} ke atas`
  const max = cats.includes('KIDS') ? 'sebelum 14 tahun' : '2,5 tahun'
  return `${min} – ${max}`
}

/** Sesuaikan frasa usia lama ("usia 0–13 tahun", "berusia 0–13 tahun")
 *  di teks tersimpan (deskripsi/syarat event) dengan saklar kategori
 *  aktif, supaya hero tidak menyebut 0–13 saat Open 14+ dibuka. */
export const adjustAgeText = (text: string, event?: Pick<ContestEvent, 'enabledCategories' | 'babyMaxMonths' | 'kidsMaxMonths'> | null): string => {
  const cats = enabledCategoriesOf(event)
  if (cats.length === 3) {
    // Baby+Kids+Open = semua usia; "0 tahun ke atas" terdengar janggal.
    return text
      .replace(/, usia semua usia/gi, ', untuk semua usia')
      .replace(/\busia semua usia\b/gi, 'untuk semua usia')
      .replace(/, usia [0-9][0-9.,]*\s*[–-]\s*[0-9][0-9.,]* tahun/gi, ', untuk semua usia')
      .replace(/anak berusia [0-9][0-9.,]*\s*[–-]\s*[0-9][0-9.,]* tahun/gi, 'Peserta dari semua usia')
      .replace(/^peserta dari semua usia/, 'Peserta dari semua usia')
      .replace(/(berusia|usia) [0-9][0-9.,]*\s*[–-]\s*[0-9][0-9.,]* tahun/gi, 'semua usia')
  }
  return text.replace(/(berusia|usia) [0-9][0-9.,]*\s*[–-]\s*[0-9][0-9.,]* tahun/gi, `$1 ${enabledAgeRangeLabel(event)}`)
}

/** Klasifikasi kategori dari tanggal lahir. Baby ≤ babyMax, Kids sampai
 *  kidsMax, Open ≥14 tahun (168 bulan) tanpa batas atas. `eligible`
 *  hanya bila usia masuk rentang DAN kategorinya dinyalakan Owner di
 *  event itu (enabledCategories; tanpa nilai = Baby+Kids, perilaku
 *  lama). Kids sampai sebelum 14 tahun (167 bulan), Open 14+ — tidak ada celah usia.
 *  Cermin server classifyAge_. */
export const classifyAge = (
  birthDate: string,
  reference = new Date(),
  limits?: { babyMaxMonths?: number; kidsMaxMonths?: number; enabledCategories?: readonly Category[] },
): { category: Category; ageDisplay: string; eligible: boolean } => {
  const months = ageInMonths(birthDate, reference)
  const years = Math.floor(months / 12)
  const rest = months % 12
  const ageDisplay = years > 0 ? `${years} tahun${rest ? ` ${rest} bulan` : ''}` : `${rest} bulan`
  const babyMax = limits?.babyMaxMonths ?? 30
  const kidsMax = Math.max(limits?.kidsMaxMonths ?? 167, 167)
  const enabled = limits?.enabledCategories ? parseEnabledCategories([...limits.enabledCategories]) : ['BABY', 'KIDS'] as Category[]
  const category: Category = months <= babyMax ? 'BABY' : months >= 168 ? 'OPEN' : 'KIDS'
  const inRange = category === 'BABY' || category === 'OPEN' || months <= kidsMax
  return { category, ageDisplay, eligible: inRange && enabled.includes(category) }
}

/** Pesan penolakan usia/kategori untuk formulir pendaftaran — null bila
 *  eligible. Kategori mati disebut namanya supaya pendaftar paham ini
 *  saklar event, bukan kesalahan isian. Cermin pesan server. */
export const registrationAgeError = (
  age: { category: Category; eligible: boolean },
  enabledCategories?: readonly Category[],
): string | null => {
  if (age.eligible) return null
  const enabled = enabledCategories ? parseEnabledCategories([...enabledCategories]) : ['BABY', 'KIDS'] as Category[]
  if (!enabled.includes(age.category)) {
    return age.category === 'OPEN'
      ? 'Kategori Open (14+) belum dibuka untuk event ini. Pantau pengumuman panitia untuk pembukaannya.'
      : `Kategori ${categoryLabel(age.category)} tidak dibuka untuk event ini. Kategori yang dibuka: ${enabled.map(categoryLabel).join(', ')}.`
  }
  return 'Usia di luar rentang lomba untuk kategori yang dibuka di event ini.'
}

/** Nama tampilan kategori: Baby / Kids / Open. */
export const categoryLabel = (category: Category | 'ALL' | string | undefined): string =>
  category === 'BABY' ? 'Baby' : category === 'KIDS' ? 'Kids' : category === 'OPEN' ? 'Open' : 'Semua kategori'

/** Nama tampilan grup pemenang (enum AwardGroup → Bahasa Indonesia). */
export const awardGroupLabel = (group: string | undefined): string =>
  group === 'MAIN_CATEGORY' ? 'Juara Utama'
    : group === 'GOLDEN_TICKET' ? 'Golden Ticket'
      : group === 'VOUCHER_EXTRA' ? 'Voucher Tambahan'
        : group === 'GIVEAWAY_LUCKY' ? 'Giveaway'
          : (group ?? '').replace(/_/g, ' ')

/** Nama tampilan status event (enum EventStatus → Bahasa Indonesia). */
export const eventStatusLabel = (status: string | undefined): string =>
  status === 'OPEN' ? 'Pendaftaran Dibuka'
    : status === 'CLOSED_JUDGING' ? 'Penjurian Berlangsung'
      : status === 'ANNOUNCED' ? 'Pemenang Diumumkan'
        : status === 'ARCHIVED' ? 'Event Berakhir'
          : status === 'DRAFT' ? 'Segera Dibuka'
            : (status ?? '').replace(/_/g, ' ')

export const normalizeHandle = (handle: string) =>
  handle.trim().replace(/^@/, '').toLowerCase()

export const getEvent = (events: ContestEvent[], id: number) => events.find((e) => e.id === id)

export const getTemplate = (event: ContestEvent | undefined, type: TemplateType): EventTemplate | undefined =>
  event?.templates.find((t) => t.templateType === type)

export const nextParticipantNumber = (registrations: Registration[], eventId: number) =>
  registrations
    .filter((r) => r.eventId === eventId && typeof r.participantNumber === 'number')
    .reduce((max, r) => Math.max(max, r.participantNumber as number), 0) + 1

export const couponDiscount = (coupon: Coupon | null | undefined, pkg: EventPackage | undefined): number => {
  if (!coupon || !pkg) return 0
  if (coupon.couponType === 'FREE_3_PHOTO') {
    // Bila kupon membawa appliesToPackageIds, berlaku untuk paket-paket itu
    // (cocokkan kode paket ATAU id). Tanpa daftar itu → perilaku legacy: hanya REG_3.
    if (coupon.appliesToPackageIds && coupon.appliesToPackageIds.length > 0) {
      return coupon.appliesToPackageIds.includes(pkg.packageCode)
        || coupon.appliesToPackageIds.includes(String(pkg.id))
        ? pkg.price : 0
    }
    return pkg.packageCode === 'REG_3' ? pkg.price : 0
  }
  return Math.min(coupon.discountValue, pkg.price)
}

/**
 * Diskon kupon umum (EventCoupon) untuk paket APAPUN — tidak ada paket yang
 * di-hardcode. `appliesToPackageIds` kosong = berlaku untuk semua paket.
 * `pkg` boleh paket katalog (id string) atau paket legacy (id number).
 */
export const eventCouponDiscount = (
  coupon: { discountType: 'fixed' | 'percent' | 'full'; discountValue: number; appliesToPackageIds: string[] } | null | undefined,
  pkg: { id: number | string; price: number } | undefined,
): number => {
  if (!coupon || !pkg) return 0
  if (coupon.appliesToPackageIds.length > 0 && !coupon.appliesToPackageIds.includes(String(pkg.id))) return 0
  // C5/OC-7: 'full' (Golden Ticket) menutup harga paket penuh — sama
  // seperti server couponDiscount_ (Code.gs) yang mengembalikan pkg.price.
  if (coupon.discountType === 'full') return pkg.price
  if (coupon.discountType === 'percent') {
    const pct = Math.max(0, Math.min(100, coupon.discountValue))
    return Math.min(pkg.price, Math.round((pkg.price * pct) / 100))
  }
  return Math.max(0, Math.min(coupon.discountValue, pkg.price))
}

export interface CooldownResult {
  blocked: boolean
  winEvent?: number
  nextEvent?: number
  message?: string
}

export const checkCooldown = (
  childName: string,
  instagram: string,
  currentEventNumber: number,
  winners: Winner[],
  events: ContestEvent[],
  registrations: Registration[],
): CooldownResult => {
  const handle = normalizeHandle(instagram)
  const bestWinners = winners.filter(
    (w) => w.awardTitle.toLowerCase().includes('best of the best'),
  )
  const match = bestWinners.find((w) => {
    const reg = registrations.find((r) => r.id === w.registrationId)
    if (!reg) return false
    return (
      reg.childFullName.trim().toLowerCase() === childName.trim().toLowerCase() ||
      normalizeHandle(reg.instagramHandle) === handle
    )
  })
  if (!match) return { blocked: false }
  const winEvent = events.find((e) => e.id === match.eventId)?.eventNumber ?? match.eventId
  if (currentEventNumber - winEvent < 3) {
    const nextEvent = winEvent + 3
    return {
      blocked: true,
      winEvent,
      nextEvent,
      message: `Pemenang Best of the Best Event Ke-${winEvent} wajib menjalani jeda 3x event. Pendaftaran kembali minimal pada Event Ke-${nextEvent}.`,
    }
  }
  return { blocked: false }
}

export const readFileAsDataURL = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export const bytesToDataUrl = (bytes: ArrayBuffer, mime: string): string => {
  const view = new Uint8Array(bytes)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < view.length; i += chunk) {
    binary += String.fromCharCode(...view.subarray(i, i + chunk))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

export const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export const padNumber = (value: number, length = 3) => String(value).padStart(length, '0')

export const MAIN_AWARDS = [
  { title: 'Best of the Best', cash: 200000, trophy: '4_LEGS' as const, scope: 'ALL' as const },
  { title: 'Juara Umum', cash: 100000, trophy: '2_LEGS' as const, scope: 'ALL' as const },
  { title: 'Juara Harapan', cash: 75000, trophy: undefined, scope: 'ALL' as const },
  { title: 'Juara Favorite', cash: 50000, trophy: undefined, scope: 'ALL' as const },
  { title: 'Best Popular', cash: 0, trophy: '1_LEG' as const, scope: 'ALL' as const },
]

/** Kontak resmi Laksha Tuah Photo Contest (SOP Bagian I). */
export const OFFICIAL_WA = '085113742889'
export const OFFICIAL_IG = '@lakshaphotocontest'
export const OFFICIAL_WA_LINK = 'https://wa.me/6285113742889'

/** 7 syarat mengikuti lomba — VERBATIM dari SOP Bagian I butir 3. */
export const REQUIREMENTS = [
  'Peserta dari semua usia sesuai kategori yang dibuka (Baby, Kids, dan Open 14+) boleh mengikuti lomba dan diperbolehkan menggunakan koleksi foto lama.',
  'Wajib menyelesaikan pembayaran biaya pendaftaran sesuai paket yang dipilih.',
  'Foto yang dikirimkan merupakan milik sendiri atau keluarga kandung.',
  'Tidak mendaftarkan foto yang sudah pernah memenangkan gelar pada event Laksha Tuah sebelumnya.',
  'Peserta bersikap sportif dan memahami bahwa dalam setiap perlombaan terdapat pihak yang menang dan kalah.',
  'Wajib mematuhi seluruh aturan yang telah ditetapkan oleh panitia penyelenggara.',
  'Pemenang gelar Best of the Best diperbolehkan mendaftar kembali minimal setelah jeda 3x event sejak meraih gelar tersebut.',
]

/** 12 kriteria penilaian & standar teknis foto — VERBATIM dari SOP Bagian I butir 4. */
export const CRITERIA = [
  'Foto menampilkan anak berpose secara bebas (peserta anak kembar diperbolehkan berfoto berdua dalam satu frame).',
  'Kesesuaian dengan tema perlombaan (ekspresi, kostum/pakaian, dan konsep bebas; diperbolehkan foto bersama keluarga maupun saudara).',
  'Komposisi pengambilan gambar diperbolehkan setengah badan maupun seluruh badan (full body).',
  'Bagian kepala objek anak tidak boleh terpotong (cropped).',
  'Foto dilarang keras diedit dengan tambahan kolase, stiker, tulisan, maupun bingkai tambahan.',
  'Diperbolehkan melakukan penyuntingan ringan (crop, rotasi, dan penyesuaian pencahayaan) agar proporsional dan dipastikan foto tidak buram.',
  'Sudut (angle) pengambilan foto tepat, tidak terlalu dekat ataupun terlalu jauh, serta wajah anak tidak membelakangi kamera.',
  'Latar belakang (background) tidak harus mewah, namun diutamakan rapi dan nyaman dilihat (tidak berantakan).',
  'Foto diperbolehkan berasal dari kamera ponsel (HP) maupun kamera profesional jenis apapun.',
  'Peserta diperbolehkan berkreativitas pada konsep foto untuk menambah daya tarik visual.',
  'Dilarang keras menggunakan foto hasil rekayasa atau generasi kecerdasan buatan (AI).',
  'Foto hasil pemotretan studio sangat diperbolehkan.',
]

/** 5 tahap status peserta SOP (Bagian II butir 2) + REJECTED sebagai cabang terminal. */
export const REGISTRATION_STAGES = [
  { id: 'PENDING_VERIFY', label: 'Menunggu Verifikasi' },
  { id: 'REGISTERED', label: 'Terdaftar' },
  { id: 'PUBLISHED', label: 'Sudah Diposting' },
  { id: 'JUDGED', label: 'Dinilai' },
  { id: 'FULFILLED', label: 'Selesai / Hadiah Terkirim' },
] as const

export const SOP_STATUS_LABELS: Record<string, string> = {
  PENDING_VERIFY: 'Menunggu Verifikasi',
  REGISTERED: 'Terdaftar',
  PUBLISHED: 'Sudah Diposting',
  JUDGED: 'Dinilai',
  FULFILLED: 'Selesai / Hadiah Terkirim',
  REJECTED: 'Ditolak',
}

/** Peserta yang sudah disetujui (dulu 'APPROVED'): semua tahap dari REGISTERED ke atas. */
export const isApprovedStatus = (status: string): boolean =>
  status === 'REGISTERED' || status === 'PUBLISHED' || status === 'JUDGED' || status === 'FULFILLED'

/** Label Indonesia status pendaftaran (enum mentah tidak pernah tampil). */
export const registrationStatusLabel = (status: string | undefined): string =>
  SOP_STATUS_LABELS[String(status ?? '')] ?? 'Status tidak dikenal'

/** Kategori filter audit dari kode aksi server/lokal (sisir-3): hadiah,
 *  keuangan (buku modal/pembayaran/kupon), login, event, generate. */
export type AuditCategory = 'LOGIN' | 'EVENT' | 'HADIAH' | 'KEUANGAN' | 'GENERATE' | 'LAINNYA'
export const auditCategoryOf = (action: string | undefined): AuditCategory => {
  const a = String(action ?? '').toUpperCase()
  if (/LOGIN|LOGOUT|PASSWORD|RECOVERY|SESSION|STAFF|GOOGLE|SETUP_OWNER/.test(a)) return 'LOGIN'
  if (/PRIZE|HADIAH|WINNER|PEMENANG/.test(a)) return 'HADIAH'
  if (/COST|FINANCE|KEUANGAN|PAYMENT|PEMBAYARAN|COUPON|KUPON|PACKAGE|PAKET|EXPORT|BACKUP|CADANGAN/.test(a)) return 'KEUANGAN'
  if (/GENERATE|ASET|MASTER|FONT|TEMPLATE/.test(a)) return 'GENERATE'
  if (/EVENT/.test(a)) return 'EVENT'
  return 'LAINNYA'
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Login berhasil', LOGIN_FAILED: 'Login gagal',
  LOGIN_GOOGLE: 'Login dengan Google berhasil', LOGIN_GOOGLE_FAILED: 'Login dengan Google gagal',
  SETUP_OWNER: 'Akun Owner pertama dibuat', SETUP_OWNER_REJECTED: 'Pembuatan Owner ditolak',
  CHANGE_PASSWORD: 'Kata sandi diubah', CHANGE_PASSWORD_FAILED: 'Ganti kata sandi gagal',
  CREATE_RECOVERY_CODE: 'Kode pemulihan dibuat', RECOVERY_USED: 'Kode pemulihan dipakai',
  RECOVERY_FAILED: 'Kode pemulihan salah', CREATE_STAFF_USER: 'Akun staf dibuat',
  UPDATE_STAFF_USER: 'Akun staf diperbarui', DELETE_STAFF_USER: 'Akun staf dihapus',
  SET_STAFF_PASSWORD: 'Kata sandi staf diatur', ACTIVATE_STAFF: 'Akun staf diaktifkan',
  DEACTIVATE_STAFF: 'Akun staf dinonaktifkan', REVOKE_SESSION: 'Sesi dicabut',
  SET_GOOGLE_CLIENT_ID: 'Pengaturan login Google diubah',
  SUBMIT_REGISTRATION: 'Pendaftaran masuk', APPROVE: 'Pendaftar disetujui', REJECT: 'Pendaftar ditolak',
  SET_REGISTRATION_STATUS: 'Status peserta diubah', PUBLISH: 'Foto diposting',
  UNPUBLISH: 'Posting dibatalkan', DELETE_REGISTRATION: 'Pendaftaran dihapus',
  UPDATE_ENGAGEMENT: 'Interaksi Instagram diperbarui',
  SET_WINNER: 'Pemenang ditetapkan', DELETE_WINNER: 'Pemenang dihapus',
  UPDATE_WINNER: 'Pemenang diperbarui', PUBLISH_WINNERS: 'Pemenang diterbitkan',
  UPDATE_FULFILLMENT: 'Pengiriman hadiah diperbarui', SUBMIT_WINNER_ADDRESS: 'Alamat pemenang diisi',
  SET_EVENT_STATUS: 'Status event diubah', DELETE_EVENT: 'Event dihapus',
  DELETE_EVENT_START: 'Penghapusan event dimulai', DUPLICATE_EVENT: 'Event diduplikasi',
  CREATE_TEST_EVENT: 'Event uji dibuat', SEED_TEST_EVENT: 'Data uji dibuat', DELETE_TEST_EVENT: 'Event uji dihapus',
  SAVE_SPECIAL_OFFER: 'Promo disimpan', DELETE_SPECIAL_OFFER: 'Promo dihapus',
  SUBMIT_PACKAGE_UPGRADE: 'Upgrade paket diajukan', APPROVE_PACKAGE_UPGRADE: 'Upgrade paket disetujui',
  REJECT_PACKAGE_UPGRADE: 'Upgrade paket ditolak', ADD_UPGRADE_PHOTOS: 'Foto tambahan upgrade masuk',
  UPGRADE_IDENTITY_FAILED: 'Verifikasi identitas upgrade gagal',
  RELEASE_COUPON: 'Kupon dilepas', EXPORT_DATA: 'Cadangan diunduh', RECORD_EXPORT: 'Ekspor dicatat',
  BACKUP_TELEGRAM: 'Cadangan ke Telegram', BACKUP_TELEGRAM_MANUAL: 'Cadangan ke Telegram',
  BACKUP_TELEGRAM_GAGAL: 'Cadangan ke Telegram gagal', SET_SETUP_PROGRESS: 'Progres wizard disimpan',
  MASTER_UPLOAD: 'Master template diunggah', FONT_UPLOAD: 'Font diunggah', FONT_DELETE: 'Font dihapus',
  DELETE_TESTIMONIAL: 'Testimoni dihapus', REGENERATE_TESTIMONIAL_TOKEN: 'Tautan testimoni dibuat ulang',
  JUDGING_MARK: 'Tanda penjurian diubah', PHOTO_SHORTLIST: 'Foto kandidat diubah',
  CLEANUP_ORPHAN_PHOTOS: 'Foto yatim dibersihkan',
}

const AUDIT_TABLE_LABELS: Record<string, string> = {
  EVENTS: 'event', PACKAGES: 'paket', PRIZES: 'hadiah', COSTITEMS: 'buku modal',
  PAYMENTMETHODS: 'metode pembayaran', COUPONS: 'kupon', FAQITEMS: 'FAQ',
  ANNOUNCEMENTS: 'pengumuman', TEMPLATES: 'template', HOMESLIDES: 'slide Beranda',
  SPECIALOFFERS: 'promo', TESTIMONIALS: 'testimoni', WINNERS: 'pemenang',
  REGISTRATIONS: 'pendaftaran',
}

/** Label Indonesia satu aksi audit — kode mentah server (UPDATE_PRIZES
 *  dst.) tidak pernah tampil apa adanya. Aksi lokal yang sudah Indonesia
 *  diteruskan utuh. */
export const auditActionLabel = (action: string | undefined): string => {
  const raw = String(action ?? '').trim()
  if (!raw) return 'Aktivitas'
  if (AUDIT_ACTION_LABELS[raw]) return AUDIT_ACTION_LABELS[raw]
  const generic = raw.match(/^(CREATE|UPDATE|DELETE)_([A-Z]+)$/)
  if (generic) {
    const what = AUDIT_TABLE_LABELS[generic[2]] ?? 'data'
    return generic[1] === 'CREATE' ? `${what[0].toUpperCase()}${what.slice(1)} dibuat`
      : generic[1] === 'UPDATE' ? `${what[0].toUpperCase()}${what.slice(1)} diperbarui`
        : `${what[0].toUpperCase()}${what.slice(1)} dihapus`
  }
  if (/^(UPSERT|DELETE)_.*REJECTED$/.test(raw)) return 'Perubahan ditolak server'
  if (/^[A-Z][A-Z0-9_]+$/.test(raw)) return 'Aktivitas tercatat'
  return raw
}

export const stageIndex = (status: string): number => {
  const i = REGISTRATION_STAGES.findIndex((s) => s.id === status)
  return i < 0 ? 0 : i
}

/**
 * Migrasi aman status lama ke state machine SOP 5 tahap.
 * 'APPROVED' lama → REGISTERED; isPostedToIg=true → PUBLISHED;
 * sudah ada pemenang → JUDGED; pemenang dengan fulfillment COMPLETED → FULFILLED.
 */
export const migrateRegistrationStatus = (
  reg: { id: string; status: string; isPostedToIg: boolean },
  winners: Winner[],
): Registration['status'] => {
  if (reg.status === 'REJECTED') return 'REJECTED'
  if (reg.status === 'PENDING_VERIFY') return 'PENDING_VERIFY'
  const win = winners.find((w) => w.registrationId === reg.id)
  if (win?.fulfillmentStatus === 'COMPLETED') return 'FULFILLED'
  if (win) return 'JUDGED'
  if (reg.isPostedToIg) return 'PUBLISHED'
  return 'REGISTERED'
}

/** Akumulasi interaksi untuk Best Popular (SOP: like + komentar terbanyak). */
export const totalEngagement = (reg: Pick<Registration, 'likes' | 'comments'>): number =>
  (reg.likes ?? 0) + (reg.comments ?? 0)

/** Urutan peserta dari yang terpopuler (like + komentar terbanyak). */
export const sortByPopularity = <T extends Pick<Registration, 'likes' | 'comments'>>(regs: T[]): T[] =>
  [...regs].sort((a, b) => totalEngagement(b) - totalEngagement(a))

/* ============================================================================
 * ATURAN FONDASI BARU (2026-12-03)
 * ========================================================================== */

/** Normalisasi nomor WA Indonesia ke bentuk `62...` (08 → 62, +62 → 62, hapus spasi/strip). */
export const normalizeWa = (wa: string): string => {
  const digits = wa.trim().replace(/[^0-9+]/g, '')
  if (digits.startsWith('+62')) return digits.slice(1)
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('08')) return `62${digits.slice(1)}`
  return digits
}

export interface WaValidation { ok: boolean; message?: string }

/**
 * Validasi nomor WA Indonesia — SATU regex + SATU pesan dengan server
 * (M21; Code.gs validateWa_): setelah normalisasi 08/+62 → 62, nomor
 * harus `62[89]` diikuti 7–12 digit. Pesan error identik dengan server.
 */
export const validateWaNumber = (wa: string): WaValidation => {
  const normalized = normalizeWa(wa)
  if (!normalized || !/^62[89]\d{7,12}$/.test(normalized)) {
    return { ok: false, message: 'Nomor WhatsApp tidak valid. Gunakan nomor Indonesia yang diawali 08 atau +62.' }
  }
  return { ok: true }
}

/**
 * Klasifikasi query Cek Status: nomor peserta ("#001", "001", "1") atau
 * nomor WhatsApp. Nomor peserta 1–4 digit; nomor WA Indonesia minimal
 * 10 digit, jadi keduanya tidak bentrok. Server (Code.gs
 * parseParticipantNumber_) memakai aturan yang sama.
 */
export const parseStatusQuery = (query: string): { participantNumber?: number; whatsappNumber?: string } => {
  const q = query.trim()
  const digits = q.replace(/^[#\s]+/, '').replace(/\s+/g, '')
  if (/^\d{1,4}$/.test(digits)) return { participantNumber: Number(digits) }
  return { whatsappNumber: q }
}

/** Validasi tanggal lahir (M14 — sama seperti server classifyAge_):
 *  tanggal harus valid dan tidak di masa depan. ageInMonths sendiri tetap
 *  meng-clamp ke 0 (dipakai test utilitas) — penolakan dilakukan di sini,
 *  di titik validasi formulir, sebelum submit. */
export const validateBirthDate = (birthDate: string): { ok: boolean; message?: string } => {
  const d = new Date(birthDate)
  if (!birthDate || Number.isNaN(d.getTime())) {
    return { ok: false, message: 'Tanggal lahir tidak valid.' }
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (d.getTime() > today.getTime()) {
    return { ok: false, message: 'Tanggal lahir tidak valid atau masih di masa depan.' }
  }
  return { ok: true }
}

/**
 * Pencarian peserta berdasarkan WA — EXACT MATCH saja (setelah normalisasi
 * 08/+62/62). TIDAK PERNAH substring, TIDAK PERNAH berdasarkan nama.
 * Dipakai untuk Cek Status pemenang & submitWinnerAddress.
 */
export const findRegistrationByWa = (
  registrations: Registration[],
  wa: string,
): Registration | undefined => {
  const target = normalizeWa(wa)
  if (!target) return undefined
  return registrations.find((r) => normalizeWa(r.whatsappNumber) === target)
}

/**
 * Duplikat pendaftaran: nama anak + akun IG yang SAMA pada event yang SAMA.
 * Perbandingan case-insensitive, spasi dirapikan, '@' di depan IG diabaikan.
 * Pendaftaran REJECTED dikecualikan (boleh daftar ulang setelah ditolak).
 */
export const isDuplicateRegistration = (
  registrations: Registration[],
  eventId: number,
  childFullName: string,
  instagramHandle: string,
  excludeId?: string,
): boolean => {
  const name = childFullName.trim().toLowerCase()
  const handle = normalizeHandle(instagramHandle)
  return registrations.some((r) =>
    r.eventId === eventId
    && r.id !== excludeId
    && r.status !== 'REJECTED'
    && r.childFullName.trim().toLowerCase() === name
    && normalizeHandle(r.instagramHandle) === handle,
  )
}

/** Kuota foto paket adalah MAKSIMAL (2026-12-15): di bawah kuota boleh,
 *  minimal 1 foto, yang ditolak hanya melebihi kuota. */
export const checkPhotoQuota = (photoCount: number, quota: number): { ok: boolean; message?: string } => {
  if (photoCount < 1) {
    return { ok: false, message: `Unggah minimal 1 foto (paket ini maksimal ${quota} foto).` }
  }
  if (photoCount > quota) {
    return { ok: false, message: `Paket ini maksimal ${quota} foto (saat ini ${photoCount} foto). Kurangi fotonya.` }
  }
  return { ok: true }
}

/** Pesan konfirmasi saat submit dengan foto di bawah maksimal kuota —
 *  null bila sudah penuh (atau belum ada foto). */
export const belowPhotoQuotaMessage = (photoCount: number, quota: number): string | null =>
  photoCount > 0 && photoCount < quota
    ? `Kamu upload ${photoCount} dari maksimal ${quota} foto. Foto yang dinilai hanya yang kamu upload ini — kamu masih bisa menambahnya sekarang, atau lanjut kirim dengan ${photoCount} foto.`
    : null

/**
 * Validasi usia 0–13 tahun dihitung dari tanggal BUKA event (bukan hari ini).
 * Usia > 13 tahun (lebih dari 156 bulan) ditolak.
 */
export const validateAgeAtEvent = (birthDate: string, openDate: string): { ok: boolean; months: number; message?: string } => {
  const months = ageInMonths(birthDate, new Date(openDate))
  if (months > 156) {
    return { ok: false, months, message: 'Usia anak melebihi 13 tahun pada tanggal buka event. Pendaftaran ditolak.' }
  }
  return { ok: true, months }
}

/** Kata bermakna = mengandung minimal 2 huruf. */
const meaningfulWords = (body: string): string[] =>
  body.split(/\s+/).filter((w) => /[a-zA-Z]{2,}/.test(w))

/**
 * Penjaga kualitas testimoni: tolak gibberish — kurang dari 4 kata bermakna,
 * atau tidak ada spasi/kata bermakna sama sekali.
 */
export const validateTestimonial = (body: string): { ok: boolean; message?: string } => {
  const text = body.trim()
  if (!text) return { ok: false, message: 'Testimoni tidak boleh kosong.' }
  if (!text.includes(' ')) {
    return { ok: false, message: 'Testimoni terlalu pendek atau tidak jelas. Tulis minimal 4 kata yang bermakna tentang pengalaman Anda.' }
  }
  if (meaningfulWords(text).length < 4) {
    return { ok: false, message: 'Testimoni terlalu pendek atau tidak jelas. Tulis minimal 4 kata yang bermakna tentang pengalaman Anda.' }
  }
  return { ok: true }
}

/** Label CTA Beranda mengikuti status event (SOP alur publik). */
export const ctaForStatus = (status: ContestEvent['status']): string => {
  switch (status) {
    case 'OPEN': return 'Daftar'
    case 'ANNOUNCED': return 'Lihat Pemenang'
    case 'CLOSED_JUDGING': return 'Lihat Galeri Peserta'
    case 'ARCHIVED': return 'Lihat Pemenang'
    case 'DRAFT': default: return 'Segera Hadir'
  }
}

/**
 * Larangan membuka kembali (re-OPEN) event yang sudah memiliki pemenang.
 * Kembalikan pemenang dulu (deleteWinner) sebelum event boleh OPEN lagi.
 */
export const canReopenEvent = (
  eventId: number,
  winners: Winner[],
): { ok: boolean; message?: string } => {
  if (winners.some((w) => w.eventId === eventId)) {
    return { ok: false, message: 'Event ini sudah memiliki pemenang. Cabut pemenang terlebih dahulu sebelum membuka kembali pendaftaran.' }
  }
  return { ok: true }
}

/**
 * Foto pemenang: pakai foto yang dipilih BILA foto itu milik peserta tersebut;
 * bila tidak diset / tidak valid → foto pertama peserta; bila peserta tidak
 * punya foto → string kosong.
 */
export const resolveWinnerPhoto = (
  registrations: Registration[],
  registrationId: string,
  photoId?: string | null,
): string => {
  const reg = registrations.find((r) => r.id === registrationId)
  if (!reg || reg.photos.length === 0) return ''
  if (photoId && reg.photos.some((p) => p.id === photoId)) return photoId
  return reg.photos[0].id
}

export interface WinnerAddressInput {
  recipientName: string
  addressLine: string
  districtCity: string
  postalCode: string
  recipientPhone: string
}

/** Validasi alamat pengiriman pemenang: semua field wajib, kode pos 5 digit, HP format Indonesia. */
export const validateWinnerAddress = (input: WinnerAddressInput): { ok: boolean; errors: Partial<Record<keyof WinnerAddressInput, string>> } => {
  const errors: Partial<Record<keyof WinnerAddressInput, string>> = {}
  if (!input.recipientName.trim()) errors.recipientName = 'Nama penerima wajib diisi.'
  if (input.addressLine.trim().length < 10) errors.addressLine = 'Alamat lengkap wajib diisi (minimal 10 karakter).'
  if (!input.districtCity.trim()) errors.districtCity = 'Kecamatan/kota wajib diisi.'
  if (!/^\d{5}$/.test(input.postalCode.trim())) errors.postalCode = 'Kode pos harus 5 digit angka.'
  const phone = validateWaNumber(input.recipientPhone)
  if (!phone.ok) errors.recipientPhone = phone.message ?? 'Nomor HP tidak valid.'
  return { ok: Object.keys(errors).length === 0, errors }
}

/** Alamat terkomposisi berlabel — disimpan ke `Winner.shippingAddress`. */
export const formatWinnerAddress = (input: WinnerAddressInput): string =>
  [
    `Penerima: ${input.recipientName.trim()}`,
    `Alamat: ${input.addressLine.trim()}`,
    `Kecamatan/Kota: ${input.districtCity.trim()}`,
    `Kode Pos: ${input.postalCode.trim()}`,
    `No. HP: ${input.recipientPhone.trim()}`,
  ].join('\n')

/** Judul event TEST: mengandung kata utuh TEST (case-insensitive, batas kata). */
export const isTestEventTitle = (title: string): boolean => /\bTEST\b/i.test(title)

/** Batas klaim basi: 48 jam. */
export const STALE_CLAIM_MS = 48 * 60 * 60 * 1000

/** Id kupon yang klaimnya basi (LOCKED lebih dari 48 jam) — untuk dilepas otomatis. */
export const staleLockedCouponIds = (
  coupons: { id: string; status: string; lockedAt?: string | null }[],
  nowMs = Date.now(),
): string[] =>
  coupons
    .filter((c) => c.status === 'LOCKED' && c.lockedAt && nowMs - new Date(c.lockedAt).getTime() > STALE_CLAIM_MS)
    .map((c) => c.id)

/** HomeConfig default untuk satu event (semua 8 seksi aktif). */
export const defaultHomeConfig = (eventId: number): HomeConfig => ({
  eventId,
  heroTitle: 'Laksha Tuah Photo Contest',
  heroText: 'Lomba foto untuk semua usia (Baby, Kids, dan Open 14+) dengan hadiah piala, piagam, dan uang tunai.',
  // m9: selaraskan dengan resolveHomeConfig yang membaca `ctaPrimaryLabel`
  // — `ctaLabel` saja tidak pernah terpakai. Keduanya diisi agar config
  // lama (yang hanya punya ctaLabel) tetap konsisten.
  ctaLabel: 'Daftar Sekarang',
  ctaPrimaryLabel: 'Daftar Sekarang',
  sections: {
    hero: true, howTo: true, packages: true, requirements: true,
    criteria: true, prizes: true, gallery: true, testimonials: true,
  },
  howToSteps: [
    'Pilih paket pendaftaran',
    'Isi data anak',
    'Unggah foto',
    'Lakukan pembayaran',
  ],
})

/** Cek apakah kupon event bisa diklaim untuk paket tertentu; kembalikan pesan bila tidak. */
export const eventCouponClaimError = (
  coupon: { status: string; limit: number; usedCount: number; expiresAt?: string; appliesToPackageIds: string[] } | undefined,
  packageId: number | string,
  nowMs = Date.now(),
): string | null => {
  if (!coupon) return 'Kupon tidak ditemukan.'
  if (coupon.status !== 'ACTIVE') return 'Kupon tidak aktif atau sudah terpakai.'
  if (coupon.limit > 0 && coupon.usedCount >= coupon.limit) return 'Kuota klaim kupon ini sudah habis.'
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < nowMs) return 'Kupon sudah kedaluwarsa.'
  if (coupon.appliesToPackageIds.length > 0 && !coupon.appliesToPackageIds.includes(String(packageId))) {
    return 'Kupon ini tidak berlaku untuk paket yang dipilih.'
  }
  return null
}

/* ============================================================================
 * PORT LITERAL DARI LIVE (2026-12-03)
 * Fungsi-fungsi di bawah ini disalin VERBATIM dari
 * ~/workspace/laksha-live-source/client/src/lib/utils.ts — tidak ada yang
 * diubah kecuali: helper pendukung live `waLink`/`igLink`/`legacyTrophyLabel`
 * (bukan bagian dari 21 ekspor yang diminta, dan tidak diimpor file lain)
 * disimpan TANPA `export` di sini; konstanta `REQUIREMENTS`/`CRITERIA`/
 * `OFFICIAL_WA`/`OFFICIAL_IG`/`OFFICIAL_WA_LINK` TIDAK disalin ulang karena
 * sudah ada di file ini dengan isi yang identik (verbatim) dengan live.
 * ========================================================================== */

/** Pilihan jenis hadiah untuk formulir Owner. */
export const PRIZE_TYPES: { id: Prize['prizeType']; label: string }[] = [
  { id: 'PIALA', label: 'Piala' },
  { id: 'MEDALI', label: 'Medali' },
  { id: 'EMAS', label: 'Emas' },
  { id: 'UANG_TUNAI', label: 'Uang Tunai' },
  { id: 'PIAGAM', label: 'Piagam / Sertifikat' },
  { id: 'GOLDEN_TICKET', label: 'Golden Ticket' },
  { id: 'VOUCHER', label: 'Voucher' },
  { id: 'LAINNYA', label: 'Lainnya (teks bebas)' },
]

export const prizeTypeLabel = (t?: string | null): string =>
  PRIZE_TYPES.find((x) => x.id === t)?.label ?? 'Piala'

/** Format berat emas: 1 → "1", 0.5 → "0,5" (koma desimal Indonesia). */
export const formatGrams = (g: number): string => g.toLocaleString('id-ID', { maximumFractionDigits: 3 })

/**
 * Label bentuk hadiah sesuai jenisnya — satu-satunya cara menampilkan
 * "hadiah fisik" hadiah, agar tidak ada asumsi semua hadiah adalah piala:
 * PIALA → teks pialanya; MEDALI → bahan/finishing ("Medali emas");
 * EMAS → "Emas 1 gram"; PIAGAM → jenis sertifikat; LAINNYA → teks bebas;
 * UANG_TUNAI → kosong (nilainya tampil sebagai uang tunai).
 */
export const prizeGiftLabel = (
  p: Pick<Prize, 'prizeType' | 'trophyText' | 'typeDetail' | 'goldGrams' | 'certificate'>,
): string => {
  switch (p.prizeType) {
    case 'MEDALI':
      return p.typeDetail?.trim() ? p.typeDetail.trim() : 'Medali'
    case 'EMAS':
      return p.goldGrams != null && p.goldGrams > 0 ? `Emas ${formatGrams(p.goldGrams)} gram` : 'Emas'
    case 'UANG_TUNAI':
      return ''
    case 'GOLDEN_TICKET':
      return 'Golden Ticket'
    case 'VOUCHER':
      return 'Voucher'
    case 'PIAGAM':
      return certificateLabel(p.certificate) === 'Tanpa sertifikat' ? '' : certificateLabel(p.certificate)
    case 'LAINNYA':
      return p.typeDetail?.trim() ? p.typeDetail.trim() : 'Hadiah'
    case 'PIALA':
    default:
      return p.trophyText?.trim() ? p.trophyText.trim() : ''
  }
}

/** Baris detail hadiah untuk tabel publik: bentuk hadiah + sertifikat, tanpa duplikat. */
export const prizeDetailLine = (p: Prize): string => {
  // Hadiah bisa-ditukar (Harapan/Favorite): pemenang memilih uang ATAU
  // piala tukar — teks piala lama di data hadiah TIDAK boleh tampil
  // seolah piala itu termasuk (live: "Piala 4 Kaki · E-Piagam /
  // Rp75.000 atau Piala 1 Kaki" terbaca dapat keduanya).
  const gift = p.swapTrophyText?.trim() ? '' : prizeGiftLabel(p)
  const parts = [gift]
  if (p.prizeType !== 'PIAGAM') parts.push(certificateLabel(p.certificate))
  return parts.filter((x, i, arr) => !!x && arr.indexOf(x) === i).join(' · ')
}

/** Hadiah satu event, terurut; kosong bila belum termuat (pemanggil memakai fallback baku). */
export const eventPrizes = (eventId: number, prizes: Prize[]): Prize[] =>
  prizes.filter((p) => p.eventId === eventId).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)

/**
 * Hadiah utama (di luar giveaway) satu event — HANYA dari daftar hadiah
 * server milik Owner. TIDAK ada fallback daftar baku: bila Owner menghapus
 * semua hadiah, hasilnya memang kosong dan permukaan publik menampilkan
 * keadaan kosong yang jujur (bukan hadiah hardcode + total tetap).
 */
export const mainPrizes = (eventId: number, prizes: Prize[]): Prize[] =>
  eventPrizes(eventId, prizes).filter((p) => p.awardGroup === 'MAIN_CATEGORY')

/**
 * Jumlah slot pemenang satu hadiah (OC-5 — sama seperti server
 * prizeSlotCount_): scope kategori tertentu = 1 slot bila kategori itu
 * aktif (0 bila mati); ALL/kosong = satu slot per kategori AKTIF event
 * (Baby+Kids = 2, +Open = 3, hanya Open = 1). Tanpa enabledCategories
 * = Baby+Kids, perilaku lama.
 */
export const prizeCategories = (
  prize: Pick<Prize, 'categoryScope' | 'categories'>,
  enabledCategories?: readonly Category[],
): Category[] => {
  const enabled = enabledCategories ? parseEnabledCategories([...enabledCategories]) : ['BABY', 'KIDS'] as Category[]
  const chosen = String(prize.categories ?? '').split(',').map((s) => s.trim().toUpperCase())
    .filter((s): s is Category => s === 'BABY' || s === 'KIDS' || s === 'OPEN')
  if (chosen.length) return chosen.filter((c) => enabled.includes(c))
  if (prize.categoryScope === 'BABY' || prize.categoryScope === 'KIDS' || prize.categoryScope === 'OPEN') {
    return enabled.includes(prize.categoryScope) ? [prize.categoryScope] : []
  }
  return enabled
}

export const prizeSlotCount = (
  prize: Pick<Prize, 'categoryScope' | 'categories' | 'slotCount'>,
  enabledCategories?: readonly Category[],
): number => {
  const custom = Math.floor(Number(prize.slotCount) || 0)
  if (custom > 0) return custom
  return prizeCategories(prize, enabledCategories).length
}

/** Judul tampil hadiah: bila ada hadiah lain di event yang sama dengan
 *  nama persis sama (dua "Juara Umum" pengaturan Owner), tambahkan
 *  pembeda kategori/slotnya — nama tersimpan tidak diubah. */
export const prizeDisplayTitle = (
  prize: Prize,
  siblings: Prize[],
  enabledCategories?: readonly Category[],
): string => {
  const same = siblings.filter((x) => x.eventId === prize.eventId
    && x.title.trim().toLowerCase() === prize.title.trim().toLowerCase())
  if (same.length < 2) return prize.title
  const cats = prizeCategories(prize, enabledCategories).map(categoryLabel).join('+')
  const slots = prizeSlotCount(prize, enabledCategories)
  const label = `${prize.title} — ${cats || 'Semua kategori'} · ${slots} slot`
  const dupes = same.filter((x) => {
    const c = prizeCategories(x, enabledCategories).map(categoryLabel).join('+')
    return c === cats && prizeSlotCount(x, enabledCategories) === slots
  })
  if (dupes.length < 2) return label
  return `${label} (${dupes.findIndex((x) => x.id === prize.id) + 1})`
}

/** Label publik satu hadiah: "Rp 75.000 atau Piala 1 Kaki" bila bisa
 *  ditukar; Golden Ticket/Voucher menyebut jumlah slotnya. */
export const prizePublicLabel = (p: Prize, enabledCategories?: readonly Category[]): string => {
  if (p.prizeType === 'GOLDEN_TICKET' || p.prizeType === 'VOUCHER') {
    const slots = prizeSlotCount(p, enabledCategories)
    return `${p.title} × ${slots} slot`
  }
  if (p.cashAmount > 0 && p.swapTrophyText?.trim()) {
    return `${rupiah(p.cashAmount)} atau ${p.swapTrophyText.trim()}`
  }
  return p.cashAmount > 0 ? rupiah(p.cashAmount) : (prizeGiftLabel(p) || certificateLabel(p.certificate))
}

/** Rincian total tunai per predikat (OC-5 — cermin server prizeCashBreakdown_). */
export const prizeCashBreakdown = (prizes: Prize[], enabledCategories?: readonly Category[]): { prizeId: Prize['id']; name: string; cashPerSlot: number; slots: number; totalCash: number }[] =>
  prizes
    .filter((p) => p.awardGroup === 'MAIN_CATEGORY' && p.prizeType !== 'GOLDEN_TICKET' && p.prizeType !== 'VOUCHER')
    .map((p) => {
      const slots = prizeSlotCount(p, enabledCategories)
      return { prizeId: p.id, name: p.title, cashPerSlot: p.cashAmount, slots, totalCash: p.cashAmount * slots }
    })

/** Total uang tunai hadiah utama — per SLOT pemenang (OC-5), bukan sekali
 *  per hadiah: 4 hadiah tunai SOP × 2 slot = Rp 850.000. */
export const totalPrizeCash = (prizes: Prize[], enabledCategories?: readonly Category[]): number =>
  prizes.filter((p) => p.awardGroup === 'MAIN_CATEGORY').reduce((s, p) => s + p.cashAmount * prizeSlotCount(p, enabledCategories), 0)

export const certificateLabel = (c?: string | null): string =>
  c === 'PIAGAM' ? 'Piagam' : c === 'NONE' ? 'Tanpa sertifikat' : 'E-Piagam'

/** Label piala dari kode lama (1_LEG/2_LEGS/4_LEGS/MARBLE) — dipakai tampilan pemenang lama. */
const legacyTrophyLabel = (code?: string | null): string => {
  if (!code) return ''
  if (code === 'MARBLE') return 'Piala Marmer'
  return `Piala ${code.replace('_LEGS', ' Kaki').replace('1_LEG', '1 Kaki')}`
}

/** Teks piala bebas ("Piala 4 Kaki", "Piala Marmer") → kode lama pemenang (cerminan server). */
export const trophyTextToCode = (trophyText?: string | null): TrophyType | undefined => {
  if (!trophyText) return undefined
  const t = trophyText.toLowerCase()
  if (/marmer/.test(t)) return 'MARBLE'
  if (/4\s*kaki/.test(t)) return '4_LEGS'
  if (/2\s*kaki/.test(t)) return '2_LEGS'
  if (/1\s*kaki/.test(t)) return '1_LEG'
  return undefined
}

/** Teks hadiah pemenang: utamakan label bentuk hadiah sesuai jenisnya
 *  (medali/emas/piala), lalu teks piala hadiah, lalu kode lama. */
export const winnerTrophyLabel = (w: Pick<Winner, 'prizeGiftLabel' | 'prizeTrophyText' | 'trophyType'>): string =>
  w.prizeGiftLabel ?? w.prizeTrophyText ?? legacyTrophyLabel(w.trophyType)

/** Normalisasi nomor WA Indonesia ke bentuk tampil "08…" (data Sheets bisa
 *  datang sebagai angka tanpa 0 di depan, mis. 85113742889). */
/** Nomor WA bentuk tampil Indonesia "08…" dari bentuk simpan 62…/8…/08…. */
export const formatWaDisplay = (wa: string): string => {
  const digits = wa.replace(/\D/g, '')
  if (digits.startsWith('62')) return `0${digits.slice(2)}`
  if (digits.startsWith('8')) return `0${digits}`
  return digits
}

/** Nomor WA event (atau baku), dan tautan wa.me-nya. */
export const eventWa = (event?: ContestEvent | null): string => formatWaDisplay(event?.waNumber?.trim() || OFFICIAL_WA)
export const eventIg = (event?: ContestEvent | null): string =>
  event?.igHandle?.trim() ? `@${event.igHandle.trim().replace(/^@+/, '')}` : OFFICIAL_IG
const waLink = (wa: string): string => {
  const digits = wa.replace(/\D/g, '')
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('8') ? `62${digits}` : digits
  return `https://wa.me/${normalized}`
}
export const eventWaLink = (event?: ContestEvent | null): string => waLink(eventWa(event))
const igLink = (handle: string): string => `https://www.instagram.com/${handle.replace(/^@+/, '')}`
export const eventIgLink = (event?: ContestEvent | null): string => igLink(eventIg(event))

/** "30 bulan" → "2,5 tahun"; "156 bulan" → "13 tahun". */
export const monthsToYearsLabel = (months: number): string => {
  if (months % 12 === 0) return `${months / 12} tahun`
  return `${(months / 12).toFixed(1).replace('.', ',')} tahun`
}

/** Label rentang kategori dari pengaturan event, mis. "Usia 0 – 2,5 tahun (0–30 bulan)". */
export const categoryRangeLabel = (event: ContestEvent, category: Category): string => {
  if (category === 'BABY') return `Usia 0 – ${monthsToYearsLabel(event.babyMaxMonths)} (0–${event.babyMaxMonths} bulan)`
  if (category === 'OPEN') return 'Usia 14 tahun ke atas (14+)'
  const kidsMax = Math.max(event.kidsMaxMonths, 167)
  return `Usia ${monthsToYearsLabel(event.babyMaxMonths + 1)} – sebelum 14 tahun (${event.babyMaxMonths + 1}–${kidsMax} bulan)`
}

/** Syarat event (per baris) — pakai pengaturan event bila ada, kalau tidak teks baku SOP. */
export const eventTerms = (event?: ContestEvent | null): string[] => event?.termsText?.length ? event.termsText : REQUIREMENTS
/** Kriteria event (per baris) — pakai pengaturan event bila ada, kalau tidak teks baku SOP. */
export const eventCriteria = (event?: ContestEvent | null): string[] => event?.criteriaText?.length ? event.criteriaText : CRITERIA

/** Label nilai kupon untuk tampilan — diturunkan dari data kupon itu
 *  sendiri, tidak pernah menyebut nominal/cakupan tetap. */
export const couponValueLabel = (coupon: Coupon): string => {
  if (coupon.kind === 'GOLDEN_TICKET') {
    if (coupon.discountKind === 'PERCENT') return `Golden Ticket — potongan ${coupon.discountValue}% untuk paket yang berlaku`
    if (coupon.discountValue > 0) return `Golden Ticket — potongan ${rupiah(coupon.discountValue)} untuk paket yang berlaku`
    return 'Golden Ticket — gratis paket yang berlaku untuk kupon ini'
  }
  if (coupon.kind === 'LEGACY' && coupon.couponType === 'FREE_3_PHOTO') {
    return 'Gratis paket Reguler 3 Foto (Rp 0)'
  }
  if (coupon.kind === 'VOUCHER' && coupon.discountKind === 'PERCENT') return `Potongan ${coupon.discountValue}%`
  return `Potongan ${rupiah(coupon.discountValue)}`
}

/** Normalisasi nomor WA Indonesia ke format internasional 62…:
 *  08… → 628…, 8… → 628…, +62…/62… tetap. */
export const normalizeWaNumber = (whatsappNumber: string): string => {
  const digits = whatsappNumber.replace(/\D/g, '')
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('8')) return `62${digits}`
  return digits
}

/** Nomor WA peserta → tautan wa.me (format internasional 62…). */
export const participantWaLink = (whatsappNumber: string, text: string): string =>
  `https://wa.me/${normalizeWaNumber(whatsappNumber)}?text=${encodeURIComponent(text)}`

/** Batas tanggal lahir formulir mengikuti kategori AKTIF event (usia
 *  dihitung pada tanggal buka, sama seperti classifyAge): hanya Open
 *  aktif → tanggal lahir paling muda 14 tahun sebelum buka; Baby mati
 *  → bayi tidak bisa dipilih; Open mati → batas tertua Kids/Baby.
 *  Celah 13–14 tahun tetap lolos batas kasar ini dan ditolak pesan
 *  registrationAgeError yang jelas. */
export const birthDateBoundsForEvent = (
  event: Pick<ContestEvent, 'openDate' | 'babyMaxMonths' | 'kidsMaxMonths' | 'enabledCategories'>,
  today = new Date(),
): { min: string; max: string } => {
  const enabled = enabledCategoriesOf(event)
  const parsedOpen = new Date(event.openDate)
  const open = Number.isNaN(parsedOpen.getTime()) ? today : parsedOpen
  const babyMax = event.babyMaxMonths || 30
  const kidsMax = Math.max(event.kidsMaxMonths || 167, 167)
  const shiftMonths = (base: Date, months: number) => {
    const d = new Date(base)
    d.setMonth(d.getMonth() - months)
    return d.toISOString().slice(0, 10)
  }
  const max = enabled.includes('BABY')
    ? today.toISOString().slice(0, 10)
    : enabled.includes('KIDS')
      ? shiftMonths(open, babyMax + 1)
      : shiftMonths(open, 168)
  const min = enabled.includes('OPEN')
    ? shiftMonths(today, 1200)
    : enabled.includes('KIDS')
      ? shiftMonths(open, kidsMax)
      : shiftMonths(open, babyMax)
  return { min, max }
}
