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
  originalAmount: number
  discountAmount: number
  finalAmount: number
  paymentMethod?: string
  paymentProofUrl?: string
  intakeSource: 'SELF_SERVICE' | 'ADMIN_MANUAL'
  status: RegistrationStatus
  rejectionReason?: string
  isPostedToIg: boolean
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
  selectedPhotoId: string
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
  shippingAddress: string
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
  createdAt: string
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
}
