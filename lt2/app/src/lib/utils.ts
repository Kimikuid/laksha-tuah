import type { Category, ContestEvent, Coupon, EventPackage, EventTemplate, Registration, TemplateType, Winner } from '../types'

export const uid = (prefix = 'id') => `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`

export const rupiah = (value: number) =>
  'Rp ' + Math.round(value).toLocaleString('id-ID')

export const formatDate = (value: string, withTime = false) => {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

export const ageInMonths = (birthDate: string, reference = new Date()) => {
  const birth = new Date(birthDate)
  if (Number.isNaN(birth.getTime())) return 0
  let months = (reference.getFullYear() - birth.getFullYear()) * 12 + (reference.getMonth() - birth.getMonth())
  if (reference.getDate() < birth.getDate()) months -= 1
  return Math.max(0, months)
}

export const classifyAge = (birthDate: string, reference = new Date()): { category: Category; ageDisplay: string; eligible: boolean } => {
  const months = ageInMonths(birthDate, reference)
  const years = Math.floor(months / 12)
  const rest = months % 12
  const ageDisplay = years > 0 ? `${years} tahun${rest ? ` ${rest} bulan` : ''}` : `${rest} bulan`
  return { category: months <= 30 ? 'BABY' : 'KIDS', ageDisplay, eligible: months <= 156 }
}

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
  if (coupon.couponType === 'FREE_3_PHOTO') return pkg.packageCode === 'REG_3' ? pkg.price : 0
  return Math.min(coupon.discountValue, pkg.price)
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
  'Anak berusia 0–13 tahun dan diperbolehkan menggunakan koleksi foto lama.',
  'Wajib menyelesaikan pembayaran biaya pendaftaran sesuai paket yang dipilih.',
  'Foto yang dikirimkan merupakan milik sendiri atau keluarga kandung.',
  'Tidak mendaftarkan foto yang sudah pernah memenangkan gelar pada event Laksha Tuah sebelumnya.',
  'Peserta bersikap sportif dan memahami bahwa dalam setiap perlombaan terdapat pihak yang menang dan kalah.',
  'Wajib mematuhi seluruh aturan yang telah ditetapkan oleh panitia penyelenggara.',
  'Pemenang gelar Best of the Best diperbolehkan mendaftar kembali minimal setelah jeda 3x event sejak meraih Juara 1.',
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
