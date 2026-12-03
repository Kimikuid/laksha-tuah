export type Role = 'PUBLIC' | 'ADMIN' | 'OWNER'

export type EventStatus = 'DRAFT' | 'OPEN' | 'CLOSED_JUDGING' | 'ANNOUNCED' | 'ARCHIVED'

export type TrophyType = '1_LEG' | '2_LEGS' | '4_LEGS'

export type Category = 'BABY' | 'KIDS'

export type TemplateType =
  | 'PARTICIPANT_FRAME'
  | 'WINNER_SINGLE_FRAME'
  | 'GRID_20_GOLDEN_TICKET'
  | 'GRID_20_VOUCHER'
  | 'E_CERTIFICATE'
  | 'TROPHY_STICKER_1_LEG'
  | 'TROPHY_STICKER_2_LEGS'
  | 'TROPHY_STICKER_4_LEGS'
  | 'TEASER_OPENING'
  | 'MAIN_BANNER'
  | 'TERMS_SLIDE'
  | 'CRITERIA_SLIDE'
  | 'ANTI_ZONK_POSTER'
  | 'GIVEAWAY_POSTER'
  | 'CLOSE_BANNER'

export type TextKey = 'nama_anak' | 'nomor_peserta' | 'kategori' | 'predikat_juara' | 'tema_event'

export interface BoxConfig {
  x: number
  y: number
  width: number
  height: number
  shape: 'RECT' | 'ARCH'
}

export interface TextConfig {
  id: string
  key: TextKey
  x: number
  y: number
  width: number
  fontSize: number
  fontFamily: string
  color: string
  align: 'left' | 'center' | 'right'
  strokeColor: string
  strokeWidth: number
  bold: boolean
}

export interface LayoutConfig {
  photoBox: BoxConfig
  texts: TextConfig[]
  gridArea?: BoxConfig
}

export interface PhotopeaTemplate {
  assetKey: string
  fontKeys?: string[]
  layers: Record<string, string>
  photoBounds?: { x: number; y: number; width: number; height: number }
  fileName?: string
}

export interface EventTemplate {
  id: string
  eventId: number
  templateType: TemplateType
  canvasWidth: number
  canvasHeight: number
  overlayImageUrl?: string
  artworkKey?: string
  customBackground?: boolean
  photopea?: PhotopeaTemplate
  layoutConfig: LayoutConfig
  updatedAt: string
}

export interface GeneratedDesign {
  id: string
  eventId: number
  registrationId?: string
  templateType: TemplateType
  variant?: string
  title: string
  pngKey: string
  psdKey?: string
  createdAt: string
}

export interface EventPackage {
  id: number
  eventId: number
  packageCode: string
  packageName: string
  photoQuota: number
  price: number
  includesTrophy: boolean
  trophyType?: TrophyType
}

export interface ContestEvent {
  id: number
  eventNumber: number
  title: string
  theme: string
  description: string
  openDate: string
  closeDate: string
  announcementDate: string
  status: EventStatus
  isAntiZonkActive: boolean
  isGiveawayActive: boolean
  giveawayTitle: string
  qrisImageKey?: string
  paymentInfo?: string
  packages: EventPackage[]
  templates: EventTemplate[]
  createdAt: string
}

export interface RegistrationPhoto {
  id: string
  photoIndex: number
  rawPhotoUrl: string
  framedPhotoUrl?: string
  isShortlisted: boolean
}

export type RegistrationStatus =
  | 'PENDING_VERIFY'
  | 'REGISTERED'
  | 'PUBLISHED'
  | 'JUDGED'
  | 'FULFILLED'
  | 'REJECTED'

export interface Registration {
  id: string
  eventId: number
  participantNumber?: number
  childFullName: string
  birthDate: string
  ageDisplay: string
  category: Category
  domicile: string
  instagramHandle: string
  whatsappNumber: string
  packageId: number
  couponId?: string
  /** Kupon event (Golden Ticket / Voucher) yang diklaim saat daftar; ditebus saat approve, dilepas saat reject/hapus. */
  eventCouponId?: string | null
  originalAmount: number
  discountAmount: number
  finalAmount: number
  paymentMethod?: string
  /** Metode bayar dari katalog PaymentMethod (bila dipilih dari daftar Owner). */
  paymentMethodId?: string | null
  /** Label metode bayar yang tampil; 'Lainnya' bila tidak ada metode yang dipilih. */
  paymentMethodLabel?: string
  paymentProofUrl?: string
  intakeSource: 'SELF_SERVICE' | 'ADMIN_MANUAL'
  status: RegistrationStatus
  rejectionReason?: string
  isPostedToIg: boolean
  /** Anak kembar didaftarkan sebagai SATU entri (SOP: satu paket, satu nomor, satu kuota foto). */
  isTwin?: boolean
  /** Nama anak kembar kedua (hanya bila isTwin). */
  twinName?: string
  /** Akumulasi interaksi Instagram untuk kategori Best Popular (SOP: like + komentar terbanyak). */
  likes?: number
  comments?: number
  engagementUpdatedAt?: string
  approvedBy?: string
  approvedAt?: string
  createdAt: string
  photos: RegistrationPhoto[]
}

export type AwardGroup = 'MAIN_CATEGORY' | 'GIVEAWAY_LUCKY' | 'GOLDEN_TICKET' | 'VOUCHER_EXTRA'

export type FulfillmentStatus = 'PENDING' | 'TRANSFERRED' | 'SHIPPED' | 'COMPLETED'

export interface Winner {
  id: string
  eventId: number
  registrationId: string
  /** Foto yang dipilih untuk pemenang; null/kosong → foto pertama peserta. */
  selectedPhotoId?: string | null
  /** Hadiah (Prize) yang dimenangkan; null bila pemenang lama tanpa kaitan Prize. */
  prizeId?: string | null
  awardGroup: AwardGroup
  categoryScope: Category | 'ALL'
  awardTitle: string
  cashPrize: number
  trophyType?: TrophyType
  posterUrl?: string
  certificateUrl?: string
  stickerUrl?: string
  fulfillmentStatus: FulfillmentStatus
  trackingNumber: string
  /** Alamat pengiriman terkomposisi (string berlabel) — ditulis submitWinnerAddress. */
  shippingAddress: string
  /** Field alamat terstruktur (diisi pemenang lewat Cek Status / Admin). */
  recipientName?: string
  addressLine?: string
  districtCity?: string
  postalCode?: string
  recipientPhone?: string
  shippingSubmittedBy?: 'WINNER' | 'ADMIN' | null
  shippingSubmittedAt?: string | null
  paymentAccount: string
  createdAt: string
}

export type CouponType = 'FREE_3_PHOTO' | 'VOUCHER_10K'
export type CouponStatus = 'ACTIVE' | 'LOCKED' | 'REDEEMED' | 'EXPIRED'

export interface Coupon {
  id: string
  couponCode: string
  couponType: CouponType
  discountValue: number
  issuedFromEventId: number
  ownerInstagram: string
  ownerChildName: string
  status: CouponStatus
  redeemedInRegistrationId?: string
  /** Bila diisi, Golden Ticket hanya berlaku untuk paket-paket ini (kode paket atau id string). Kosong = perilaku legacy (hanya REG_3). */
  appliesToPackageIds?: string[]
  /** Waktu klaim dikunci (ISO) — klaim basi >48 jam dilepas oleh releaseStaleCouponClaims. */
  lockedAt?: string | null
  createdAt: string
}

/* ============================================================================
 * TIPE FONDASI BARU (2026-12-03) — data model untuk Owner/Admin/publik.
 *
 * Catatan penamaan: `EventPackage` dan `Coupon` di atas adalah tipe legacy yang
 * dipakai wizard daftar, keuangan, dan alur GT/VO lama — TIDAK diubah
 * bentuknya. Tipe baru di bawah memakai nama berbeda agar tidak bertabrakan:
 * `CatalogPackage` = spesifikasi paket kaya (nama, grup, benefit, ikon),
 * `EventCoupon` = kupon umum per event (fixed/percent + appliesToPackageIds).
 * Lihat ~/workspace/lt2/STORE_API.md untuk kontrak lengkap.
 * ========================================================================== */

export type PrizeKind = 'Piala' | 'Medali' | 'Emas' | 'Uang Tunai' | 'Piagam/Sertifikat' | 'Lainnya'

export interface Prize {
  id: string
  eventId: number
  name: string
  kind: PrizeKind
  /** Hadiah tunai (Rp). Dihitung sebagai biaya di P&L HANYA bila sudah ada pemenang. */
  cash: number
  /** Teks piala, mis. 'Piala 4 Kaki' / 'Piala Marmer'; null = hadiah tanpa piala (live: Juara Harapan & Juara Favorite null). */
  trophyText: string | null
  certificate: 'Piagam' | 'E-Piagam' | null
  scope: 'Baby' | 'Kids' | 'Semua'
  group: 'Utama' | 'Giveaway'
  sortOrder: number
  /** Khusus kind 'Medali'. */
  medalMaterial?: string
  medalFinish?: string
  /** Khusus kind 'Emas': berat dalam gram. Biaya terkait = jumlah × gram × harga/gram. */
  goldGrams?: number
  /** Baris buku biaya yang terkait (satu hadiah ↔ satu baris biaya). */
  linkedCostId?: string | null
}

/** Paket katalog kaya (tampilan publik/Admin) — bedakan dari `EventPackage` legacy (event.packages). */
export interface CatalogPackage {
  id: string
  eventId: number
  name: string
  price: number
  photoQuota: number
  /** 'Reguler' | 'Promo Anti Zonk' | grup lain (string bebas). */
  group: string
  trophyText?: string
  benefits: string[]
  sortOrder: number
  featured?: boolean
  active: boolean
  /** Nama ikon (12 ikon Owner + 'Otomatis'); null = otomatis dari grup. */
  icon: string | null
}

export interface PaymentMethod {
  id: string
  eventId: number
  kind: 'QRIS' | 'Bank' | 'E-Wallet'
  label: string
  accountNumber?: string
  accountName?: string
  qrisImageKey?: string
  active: boolean
}

export type CostCategory =
  | 'Piala'
  | 'Sertifikat'
  | 'Piala Anti Zonk'
  | 'Voucher'
  | 'Golden Ticket'
  | 'Operasional'
  | 'Lainnya'

export type CostStatus = 'Rencana' | 'Sudah dibeli' | 'Sudah dibayar'

export interface CostItem {
  id: string
  eventId: number
  name: string
  category: CostCategory
  quantity: number
  /** Harga satuan (Rp). Total baris = quantity × unitCost. */
  unitCost: number
  status: CostStatus
  purchaseLink?: string
  notes?: string
  /** Hadiah yang terkait (bila ada) — satu baris biaya ↔ satu hadiah. */
  prizeId?: string | null
}

export type EventCouponKind = 'Golden Ticket' | 'Voucher'
export type EventCouponStatus = 'ACTIVE' | 'LOCKED' | 'REDEEMED' | 'EXPIRED'

/** Kupon umum per event — bedakan dari `Coupon` legacy (GT/VO terbitan pemenang). */
export interface EventCoupon {
  id: string
  eventId: number
  kind: EventCouponKind
  code: string
  discountType: 'fixed' | 'percent'
  discountValue: number
  /** Id paket katalog (string) yang berlaku; kosong = semua paket. */
  appliesToPackageIds: string[]
  /** Batas klaim total; 0 = tanpa batas. */
  limit: number
  usedCount: number
  expiresAt?: string
  status: EventCouponStatus
  lockedByRegistrationId?: string | null
  /** Waktu klaim dikunci (ISO) — klaim basi >48 jam dilepas otomatis. */
  lockedAt?: string | null
}

export interface Announcement {
  id: string
  eventId: number
  title: string
  body: string
  kind: 'info' | 'penutupan' | 'pemenang' | 'urgent'
  startAt?: string
  endAt?: string
}

export interface ParticipantNotification {
  id: string
  registrationId: string
  message: string
  createdAt: string
  read?: boolean
}

export interface HomeSlide {
  id: string
  eventId: number
  imageKey: string
  /** URL relatif publik (mis. 'slides/hero-lomba.webp') — dipakai langsung
   *  tanpa assetStore; diisi untuk 3 slide builtin live. Slide unggahan
   *  Owner tetap memakai imageKey (blob IndexedDB). */
  imageUrl?: string
  alt: string
  sortOrder: number
  visible: boolean
}

export interface FaqItem {
  id: string
  eventId: number
  question: string
  answer: string
  sortOrder: number
}

export type TestimonialStatus = 'PENDING' | 'APPROVED' | 'HIDDEN'

export interface Testimonial {
  id: string
  eventId: number
  name: string
  role: string
  eventLabel: string
  body: string
  status: TestimonialStatus
}

/** 8 seksi Beranda yang bisa dihidupkan/dimatikan Owner per event. */
export const HOME_SECTION_IDS = [
  'hero',
  'howTo',
  'packages',
  'requirements',
  'criteria',
  'prizes',
  'gallery',
  'testimonials',
] as const

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number]

export interface HomeConfig {
  eventId: number
  heroTitle?: string
  heroText?: string
  ctaLabel?: string
  sections: Record<string, boolean>
  howToSteps: string[]
  categoryNote?: string
  contactTitle?: string
  contactText?: string
}

/** Akun staf dengan kredensial (Owner/Admin). Beda dari `AppUser` legacy (tanpa kata sandi). */
export interface StaffUser {
  id: string
  name: string
  email: string
  role: 'OWNER' | 'ADMIN'
  /** Hash kata sandi format `salt$hex` (SHA-256 bersalt); null = belum diatur (first-run setup). */
  passwordHash: string | null
  active: boolean
  isPrimaryOwner?: boolean
  /** Hash bersalt kode pemulihan — kode plaintext TIDAK PERNAH disimpan. */
  recoveryCodeHash?: string | null
  recoverySalt?: string | null
  recoveryAttempts?: number
  /** Epoch ms sampai kapan verifikasi kode pemulihan terkunci (null = tidak terkunci). */
  recoveryLockedUntil?: number | null
}

export interface StaffSession {
  id: string
  userId: string
  createdAt: string
  lastActiveAt: string
}

export interface TestReport {
  id: string
  eventId: number
  title: string
  body: string
  createdAt: string
}

export interface AppMeta {
  /** Waktu ekspor terakhir (ISO) — CSV per seksi / backup JSON. */
  lastExportAt?: string | null
}

export interface AppUser {
  id: string
  name: string
  email: string
  role: Exclude<Role, 'PUBLIC'>
  isActive: boolean
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  detail: string
}

export interface AppState {
  currentRole: Role
  currentUser: AppUser | null
  activeEventId?: number
  events: ContestEvent[]
  registrations: Registration[]
  winners: Winner[]
  coupons: Coupon[]
  users: AppUser[]
  auditLog: AuditEntry[]
  generatedDesigns?: GeneratedDesign[]
  schemaVersion?: number
  /** Slice fondasi baru (skema v4). Semua default [] di seed/migrasi. */
  prizes: Prize[]
  /** Paket katalog kaya (tipe CatalogPackage) — bedakan dari EventPackage legacy di event.packages. */
  eventPackages: CatalogPackage[]
  paymentMethods: PaymentMethod[]
  costItems: CostItem[]
  eventCoupons: EventCoupon[]
  announcements: Announcement[]
  notifications: ParticipantNotification[]
  homeSlides: HomeSlide[]
  faqItems: FaqItem[]
  testimonials: Testimonial[]
  homeConfigs: HomeConfig[]
  staffUsers: StaffUser[]
  sessions: StaffSession[]
  testReports: TestReport[]
  appMeta?: AppMeta
}
