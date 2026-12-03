/**
 * Pemetaan data antara backend Google Apps Script (baris Google Sheets)
 * dan tipe lokal lt2 (`src/types.ts`), plus pemuatan awal (hydration)
 * state dari GAS.
 *
 * Catatan pemetaan (jujur — lihat juga PORTING_NOTES.md §7):
 * - GAS tidak punya tabel Template / HomeConfig / notifikasi / laporan uji /
 *   kupon legacy — bagian itu tetap lokal (template dari seed, HomeConfig
 *   default, sisanya dikosongkan saat hydrate agar tidak menunjuk ke id GAS).
 * - GAS tidak menyimpan `paymentMethodId` di Registrations (hanya kind +
 *   label) — setelah hydrate nilainya null.
 * - Kupon GAS `discountType: 'full'` (warisan Golden Ticket) tidak punya
 *   padanan di `EventCoupon` lokal — dipetakan ke `fixed` dengan nilai 0;
 *   validasi diskon yang benar tetap di GAS (`validateCoupon`).
 * - Foto Galeri publik tidak membawa status — dipetakan sebagai PUBLISHED.
 * - Pemenang dari `listWinners` (publik) tidak membawa registrationId —
 *   dicocokkan ke pendaftaran Galeri lewat nomor peserta.
 */
import type {
  Announcement, AppState, CatalogPackage, ContestEvent, CostItem, EventCoupon,
  EventPackage, FaqItem, HomeSlide, PaymentMethod, Prize,
  Registration, RegistrationPhoto, StaffUser, Testimonial, TrophyType, Winner,
} from '../types'
import { makeHomeSlides, makeTemplates } from '../data/seed'
import {
  CRITERIA, OFFICIAL_IG, OFFICIAL_WA, REQUIREMENTS, defaultHomeConfig,
} from './utils'
import { gas, getGasSession, isGasEnabled, resizeImageToJpeg, uploadPhotoToGas } from './gas'

/** Satu baris Sheet apa adanya (nilai sel sudah di-JSON-kan Apps Script). */
export type GasRow = Record<string, unknown>

const toNum = (v: unknown, fallback = 0): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const toStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v))
const toBool = (v: unknown, fallback = false): boolean => {
  if (v === '' || v === null || v === undefined) return fallback
  return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'
}
const splitList = (v: unknown): string[] =>
  toStr(v).split(/[|,]/).map((s) => s.trim()).filter(Boolean)
const optStr = (v: unknown): string | undefined => {
  const s = toStr(v).trim()
  return s ? s : undefined
}
const castOr = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => {
  const s = toStr(v)
  return (allowed as readonly string[]).includes(s) ? (s as T) : fallback
}

export const trophyTypeFromText = (text: string): TrophyType | undefined => {
  if (text.includes('4 Kaki')) return '4_LEGS'
  if (text.includes('2 Kaki')) return '2_LEGS'
  if (text.includes('1 Kaki')) return '1_LEG'
  return undefined
}

// --- GAS → lokal -----------------------------------------------------------

export const mapGasPackageToCatalog = (row: GasRow): CatalogPackage => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  name: toStr(row.packageName),
  price: toNum(row.price),
  photoQuota: toNum(row.photoQuota),
  group: toStr(row.groupName) || 'Reguler',
  trophyText: optStr(row.trophyText),
  benefits: splitList(row.benefits),
  sortOrder: toNum(row.sortOrder, 1),
  featured: toBool(row.featured),
  active: toBool(row.active, true),
  icon: optStr(row.icon) ?? null,
})

export const mapGasPackageToLegacy = (row: GasRow, numericId: number): EventPackage => {
  const trophyText = toStr(row.trophyText)
  return {
    id: numericId,
    eventId: toNum(row.eventId),
    packageCode: toStr(row.packageCode),
    packageName: toStr(row.packageName),
    photoQuota: toNum(row.photoQuota),
    price: toNum(row.price),
    includesTrophy: trophyText.length > 0 || toStr(row.groupName).includes('Anti Zonk'),
    trophyType: trophyTypeFromText(trophyText),
  }
}

export const mapGasEventToLocal = (row: GasRow): ContestEvent => ({
  id: toNum(row.id),
  eventNumber: toNum(row.eventNumber),
  title: toStr(row.title),
  theme: toStr(row.theme),
  description: toStr(row.description),
  openDate: toStr(row.openDate),
  closeDate: toStr(row.closeDate),
  announcementDate: toStr(row.announcementDate),
  status: castOr(row.status, ['DRAFT', 'OPEN', 'CLOSED_JUDGING', 'ANNOUNCED', 'ARCHIVED'] as const, 'DRAFT'),
  isAntiZonkActive: toBool(row.isAntiZonkActive, true),
  isGiveawayActive: toBool(row.isGiveawayActive, true),
  giveawayTitle: toStr(row.giveawayTitle) || 'Giveaway',
  paymentInfo: optStr(row.paymentInfo),
  packages: [],
  templates: [],
  createdAt: toStr(row.createdAt),
})

export const mapGasPrizeToLocal = (row: GasRow): Prize => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  name: toStr(row.name),
  kind: castOr(row.kind, ['Piala', 'Medali', 'Emas', 'Uang Tunai', 'Piagam/Sertifikat', 'Lainnya'] as const, 'Lainnya'),
  cash: toNum(row.cash),
  trophyText: toStr(row.trophyText),
  certificate: row.certificate === 'Piagam' ? 'Piagam' : row.certificate === 'E-Piagam' ? 'E-Piagam' : null,
  scope: castOr(row.scope, ['Baby', 'Kids', 'Semua'] as const, 'Semua'),
  group: castOr(row.groupName, ['Utama', 'Giveaway'] as const, 'Utama'),
  sortOrder: toNum(row.sortOrder, 1),
  medalMaterial: optStr(row.medalMaterial),
  medalFinish: optStr(row.medalFinish),
  goldGrams: row.goldGrams === '' || row.goldGrams === null || row.goldGrams === undefined
    ? undefined
    : toNum(row.goldGrams),
  linkedCostId: optStr(row.linkedCostId) ?? null,
})

export const mapGasPaymentMethodToLocal = (row: GasRow): PaymentMethod => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  kind: castOr(row.kind, ['QRIS', 'Bank', 'E-Wallet'] as const, 'QRIS'),
  label: toStr(row.label),
  accountNumber: optStr(row.accountNumber),
  accountName: optStr(row.accountName),
  qrisImageKey: optStr(row.qrisImageKey),
  active: toBool(row.active, true),
})

export const mapGasCostItemToLocal = (row: GasRow): CostItem => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  name: toStr(row.name),
  category: castOr(
    row.category,
    ['Piala', 'Sertifikat', 'Piala Anti Zonk', 'Voucher', 'Golden Ticket', 'Operasional', 'Lainnya'] as const,
    'Lainnya',
  ),
  quantity: toNum(row.quantity, 1),
  unitCost: toNum(row.unitCost),
  status: castOr(row.status, ['Rencana', 'Sudah dibeli', 'Sudah dibayar'] as const, 'Rencana'),
  purchaseLink: optStr(row.purchaseLink),
  notes: optStr(row.notes),
  prizeId: optStr(row.prizeId) ?? null,
})

export const mapGasCouponToLocal = (row: GasRow): EventCoupon => {
  const discountType = toStr(row.discountType)
  return {
    id: toStr(row.id),
    eventId: toNum(row.eventId),
    kind: castOr(row.kind, ['Golden Ticket', 'Voucher'] as const, 'Voucher'),
    code: toStr(row.code),
    // 'full' (warisan Golden Ticket) tidak ada padanannya di tipe lokal —
    // dipetakan ke fixed 0; diskon yang benar tetap dihitung GAS.
    discountType: discountType === 'percent' ? 'percent' : 'fixed',
    discountValue: discountType === 'full' ? 0 : toNum(row.discountValue),
    appliesToPackageIds: splitList(row.appliesToPackageIds),
    limit: toNum(row.limit),
    usedCount: toNum(row.usedCount),
    expiresAt: optStr(row.expiresAt),
    status: castOr(row.status, ['ACTIVE', 'LOCKED', 'REDEEMED', 'EXPIRED'] as const, 'ACTIVE'),
    lockedByRegistrationId: optStr(row.lockedByRegistrationId) ?? null,
    lockedAt: optStr(row.lockedAt) ?? null,
  }
}

export const mapGasAnnouncementToLocal = (row: GasRow): Announcement => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  title: toStr(row.title),
  body: toStr(row.body),
  kind: castOr(row.kind, ['info', 'penutupan', 'pemenang', 'urgent'] as const, 'info'),
  startAt: optStr(row.startAt),
  endAt: optStr(row.endAt),
})

export const mapGasFaqItemToLocal = (row: GasRow): FaqItem => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  question: toStr(row.question),
  answer: toStr(row.answer),
  sortOrder: toNum(row.sortOrder, 1),
})

export const mapGasTestimonialToLocal = (row: GasRow): Testimonial => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  name: toStr(row.name),
  role: toStr(row.role) || 'Orang tua peserta',
  eventLabel: toStr(row.eventLabel),
  body: toStr(row.body),
  status: castOr(row.status, ['PENDING', 'APPROVED', 'HIDDEN'] as const, 'PENDING'),
})

export const mapGasHomeSlideToLocal = (row: GasRow): HomeSlide => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  imageKey: toStr(row.imageKey),
  imageUrl: optStr(row.imageUrl),
  alt: toStr(row.alt),
  sortOrder: toNum(row.sortOrder, 1),
  visible: toBool(row.visible, true),
})

export const mapGasStaffUserToLocal = (row: GasRow): StaffUser => ({
  id: toStr(row.id),
  name: toStr(row.name),
  email: toStr(row.email),
  role: castOr(row.role, ['OWNER', 'ADMIN'] as const, 'ADMIN'),
  // GAS tidak pernah mengirim hash kata sandi (publicUser_) — login staf
  // selalu lewat aksi staffLogin di server, bukan verifikasi lokal.
  passwordHash: null,
  active: toBool(row.active, true),
  isPrimaryOwner: toBool(row.isPrimaryOwner),
  recoveryCodeHash: null,
  recoverySalt: null,
  recoveryAttempts: 0,
  recoveryLockedUntil: null,
})

/** Satu foto dari baris RegistrationPhotos / Galeri (mendukung `url` dan `telegramFileUrl`). */
export const mapGasPhotoToLocal = (row: GasRow): RegistrationPhoto => ({
  id: toStr(row.id),
  photoIndex: toNum(row.photoIndex, 1),
  rawPhotoUrl: toStr(row.telegramFileUrl ?? row.url),
  isShortlisted: toBool(row.isShortlisted),
})

export const mapGasRegistrationToLocal = (
  row: GasRow,
  photos: GasRow[],
  pkgIdMap: Map<string, number>,
): Registration => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  participantNumber: row.participantNumber === '' || row.participantNumber === null || row.participantNumber === undefined
    ? undefined
    : toNum(row.participantNumber),
  childFullName: toStr(row.childFullName),
  birthDate: toStr(row.birthDate),
  ageDisplay: toStr(row.ageDisplay),
  category: castOr(row.category, ['BABY', 'KIDS'] as const, 'KIDS'),
  domicile: toStr(row.domicile),
  instagramHandle: toStr(row.instagramHandle),
  whatsappNumber: toStr(row.whatsappNumber),
  packageId: pkgIdMap.get(toStr(row.packageId)) ?? 0,
  couponId: undefined,
  eventCouponId: optStr(row.couponId) ?? null,
  originalAmount: toNum(row.originalAmount),
  discountAmount: toNum(row.discountAmount),
  finalAmount: toNum(row.finalAmount),
  paymentMethod: optStr(row.paymentMethod),
  paymentMethodId: null,
  paymentMethodLabel: optStr(row.paymentMethodLabel) ?? 'Lainnya',
  paymentProofUrl: optStr(row.paymentProofUrl),
  intakeSource: row.intakeSource === 'ADMIN_MANUAL' ? 'ADMIN_MANUAL' : 'SELF_SERVICE',
  status: castOr(
    row.status,
    ['PENDING_VERIFY', 'REGISTERED', 'PUBLISHED', 'JUDGED', 'FULFILLED', 'REJECTED'] as const,
    'PENDING_VERIFY',
  ),
  rejectionReason: optStr(row.rejectionReason),
  isPostedToIg: toBool(row.isPostedToIg),
  isTwin: toBool(row.isTwin),
  twinName: optStr(row.twinName),
  likes: toNum(row.likes),
  comments: toNum(row.comments),
  approvedBy: optStr(row.approvedBy),
  approvedAt: optStr(row.approvedAt),
  createdAt: toStr(row.createdAt),
  photos: [...photos]
    .sort((a, b) => toNum(a.photoIndex) - toNum(b.photoIndex))
    .map(mapGasPhotoToLocal),
})

/** Item Galeri publik → Registration tampilan (tanpa data privat). */
export const mapGasGalleryItemToLocal = (
  item: GasRow,
  pkgIdMap: Map<string, number>,
  eventId: number,
): Registration => ({
  id: toStr(item.id),
  eventId,
  participantNumber: toNum(item.participantNumber) || undefined,
  childFullName: toStr(item.childFullName),
  birthDate: '',
  ageDisplay: toStr(item.ageDisplay),
  category: castOr(item.category, ['BABY', 'KIDS'] as const, 'KIDS'),
  domicile: '',
  instagramHandle: '',
  whatsappNumber: '',
  packageId: pkgIdMap.get(toStr((item as { packageId?: unknown }).packageId)) ?? 0,
  originalAmount: 0,
  discountAmount: 0,
  finalAmount: 0,
  intakeSource: 'SELF_SERVICE',
  status: 'PUBLISHED',
  isPostedToIg: true,
  likes: 0,
  comments: 0,
  createdAt: '',
  photos: ((item.photos as GasRow[] | undefined) ?? []).map(mapGasPhotoToLocal),
})

export const mapGasWinnerToLocal = (row: GasRow): Winner => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  registrationId: toStr(row.registrationId),
  selectedPhotoId: optStr(row.selectedPhotoId) ?? null,
  prizeId: optStr(row.prizeId) ?? null,
  awardGroup: castOr(
    row.awardGroup,
    ['MAIN_CATEGORY', 'GIVEAWAY_LUCKY', 'GOLDEN_TICKET', 'VOUCHER_EXTRA'] as const,
    'MAIN_CATEGORY',
  ),
  categoryScope: castOr(row.categoryScope, ['BABY', 'KIDS', 'ALL'] as const, 'ALL'),
  awardTitle: toStr(row.awardTitle),
  cashPrize: toNum(row.cashPrize),
  trophyType: row.trophyType ? (toStr(row.trophyType) as TrophyType) : undefined,
  fulfillmentStatus: castOr(
    row.fulfillmentStatus,
    ['PENDING', 'TRANSFERRED', 'SHIPPED', 'COMPLETED'] as const,
    'PENDING',
  ),
  trackingNumber: toStr(row.trackingNumber),
  shippingAddress: toStr(row.shippingAddress),
  recipientName: optStr(row.recipientName),
  addressLine: optStr(row.addressLine),
  districtCity: optStr(row.districtCity),
  postalCode: optStr(row.postalCode),
  recipientPhone: optStr(row.recipientPhone),
  shippingSubmittedBy: row.shippingSubmittedBy === 'WINNER' || row.shippingSubmittedBy === 'ADMIN'
    ? row.shippingSubmittedBy
    : null,
  shippingSubmittedAt: optStr(row.shippingSubmittedAt) ?? null,
  paymentAccount: toStr(row.paymentAccount),
  createdAt: toStr(row.createdAt),
})

/** Item `listWinners` publik → Winner (registrationId dicocokkan via nomor peserta). */
export const mapGasWinnerListItemToLocal = (
  item: GasRow,
  eventId: number,
  galleryRegs: Registration[],
): Winner => {
  const reg = galleryRegs.find(
    (r) => typeof r.participantNumber === 'number' && r.participantNumber === toNum(item.participantNumber),
  )
  return {
    id: toStr(item.id),
    eventId,
    registrationId: reg?.id ?? '',
    selectedPhotoId: null,
    prizeId: null,
    awardGroup: castOr(
      item.awardGroup,
      ['MAIN_CATEGORY', 'GIVEAWAY_LUCKY', 'GOLDEN_TICKET', 'VOUCHER_EXTRA'] as const,
      'MAIN_CATEGORY',
    ),
    categoryScope: castOr(item.categoryScope, ['BABY', 'KIDS', 'ALL'] as const, 'ALL'),
    awardTitle: toStr(item.awardTitle),
    cashPrize: toNum(item.cashPrize),
    trophyType: item.trophyType ? (toStr(item.trophyType) as TrophyType) : undefined,
    // URL foto pemenang disimpan di posterUrl (dipakai halaman Pemenang
    // sebagai fallback bila foto peserta tidak ditemukan).
    posterUrl: optStr(item.photoUrl),
    fulfillmentStatus: 'PENDING',
    trackingNumber: '',
    shippingAddress: '',
    paymentAccount: '',
    createdAt: '',
  }
}

// --- Lokal → GAS (untuk upsertRow / aksi tulis) ----------------------------

export const eventToGasRow = (e: ContestEvent): GasRow => ({
  id: e.id,
  eventNumber: e.eventNumber,
  title: e.title,
  theme: e.theme,
  description: e.description,
  openDate: e.openDate,
  closeDate: e.closeDate,
  announcementDate: e.announcementDate,
  status: e.status,
  isAntiZonkActive: e.isAntiZonkActive,
  isGiveawayActive: e.isGiveawayActive,
  giveawayTitle: e.giveawayTitle,
  paymentInfo: e.paymentInfo ?? '',
  waNumber: OFFICIAL_WA,
  igHandle: OFFICIAL_IG,
  termsText: REQUIREMENTS.join('\n'),
  criteriaText: CRITERIA.join('\n'),
  createdAt: e.createdAt,
})

/** Kode paket dari id katalog (`cat-<eventId>-REG_3` / `pkg-reg_3` → `REG_3`). */
export const catalogPackageCode = (id: string): string => {
  const parts = id.split('-')
  return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : id.toUpperCase()
}

export const catalogPackageToGasRow = (p: CatalogPackage): GasRow => ({
  id: p.id,
  eventId: p.eventId,
  packageCode: catalogPackageCode(p.id),
  packageName: p.name,
  photoQuota: p.photoQuota,
  price: p.price,
  groupName: p.group,
  trophyText: p.trophyText ?? '',
  benefits: p.benefits.join('|'),
  sortOrder: p.sortOrder,
  featured: !!p.featured,
  active: p.active,
  icon: p.icon ?? '',
})

export const prizeToGasRow = (p: Prize): GasRow => ({
  id: p.id,
  eventId: p.eventId,
  name: p.name,
  kind: p.kind,
  cash: p.cash,
  trophyText: p.trophyText,
  certificate: p.certificate ?? '',
  scope: p.scope,
  groupName: p.group,
  sortOrder: p.sortOrder,
  medalMaterial: p.medalMaterial ?? '',
  medalFinish: p.medalFinish ?? '',
  goldGrams: p.goldGrams ?? '',
  linkedCostId: p.linkedCostId ?? '',
})

export const paymentMethodToGasRow = (m: PaymentMethod): GasRow => ({
  id: m.id,
  eventId: m.eventId,
  kind: m.kind,
  label: m.label,
  accountNumber: m.accountNumber ?? '',
  accountName: m.accountName ?? '',
  qrisImageKey: m.qrisImageKey ?? '',
  active: m.active,
})

export const costItemToGasRow = (c: CostItem): GasRow => ({
  id: c.id,
  eventId: c.eventId,
  name: c.name,
  category: c.category,
  quantity: c.quantity,
  unitCost: c.unitCost,
  status: c.status,
  purchaseLink: c.purchaseLink ?? '',
  notes: c.notes ?? '',
  prizeId: c.prizeId ?? '',
})

export const eventCouponToGasRow = (c: EventCoupon): GasRow => ({
  id: c.id,
  eventId: c.eventId,
  kind: c.kind,
  code: c.code,
  discountType: c.discountType,
  discountValue: c.discountValue,
  appliesToPackageIds: c.appliesToPackageIds.join(','),
  limit: c.limit,
  usedCount: c.usedCount,
  expiresAt: c.expiresAt ?? '',
  status: c.status,
  lockedByRegistrationId: c.lockedByRegistrationId ?? '',
  lockedAt: c.lockedAt ?? '',
})

export const announcementToGasRow = (a: Announcement): GasRow => ({
  id: a.id,
  eventId: a.eventId,
  title: a.title,
  body: a.body,
  kind: a.kind,
  startAt: a.startAt ?? '',
  endAt: a.endAt ?? '',
})

export const faqItemToGasRow = (f: FaqItem): GasRow => ({
  id: f.id,
  eventId: f.eventId,
  question: f.question,
  answer: f.answer,
  sortOrder: f.sortOrder,
})

export const testimonialToGasRow = (t: Testimonial): GasRow => ({
  id: t.id,
  eventId: t.eventId,
  name: t.name,
  role: t.role,
  eventLabel: t.eventLabel,
  body: t.body,
  status: t.status,
})

export const homeSlideToGasRow = (s: HomeSlide): GasRow => ({
  id: s.id,
  eventId: s.eventId,
  imageKey: s.imageKey,
  imageUrl: s.imageUrl ?? '',
  alt: s.alt,
  sortOrder: s.sortOrder,
  visible: s.visible,
})

// --- Peta id paket ----------------------------------------------------------

/**
 * Petakan id paket GAS (string, mis. `pkg-reg_3`) ke id paket legacy lokal
 * (number) lewat kecocokan kode paket. Dipakai saat hydrate + lookup.
 */
export const buildPackageIdMap = (
  events: ContestEvent[],
  catalogPackages: CatalogPackage[],
): Map<string, number> => {
  const map = new Map<string, number>()
  for (const cat of catalogPackages) {
    const code = catalogPackageCode(cat.id)
    const legacy = events
      .find((e) => e.id === cat.eventId)
      ?.packages.find((p) => p.packageCode.toUpperCase() === code)
    if (legacy) map.set(cat.id, legacy.id)
  }
  return map
}

/** Kebalikan `buildPackageIdMap`: id legacy (number) → id GAS (string). */
export const buildReversePackageIdMap = (
  events: ContestEvent[],
  catalogPackages: CatalogPackage[],
): Map<number, string> => {
  const map = new Map<number, string>()
  for (const [gasId, legacyId] of buildPackageIdMap(events, catalogPackages)) {
    map.set(legacyId, gasId)
  }
  return map
}

// --- Hydration: muat seluruh state dari GAS ---------------------------------

export interface GasHydration {
  patch: Partial<AppState>
  packageIdMap: Map<string, number>
}

interface GasEventDetail {
  event: GasRow
  packages: GasRow[]
  prizes: GasRow[]
  paymentMethods: GasRow[]
  faqItems: GasRow[]
  homeSlides: GasRow[]
}

export async function loadGasState(): Promise<GasHydration> {
  const hasSession = !!getGasSession()
  // Staf: semua event lewat listTable; publik: hanya event OPEN (getEvent).
  const eventRows: GasRow[] = hasSession
    ? (await gas<{ items: GasRow[] }>('listTable', { table: 'Events' }, { withSession: true })).items ?? []
    : []
  const detailRows: GasEventDetail[] = []
  if (eventRows.length > 0) {
    for (const evRow of eventRows) {
      detailRows.push(await gas<GasEventDetail>('getEvent', { eventId: toNum(evRow.id) }))
    }
  } else {
    detailRows.push(await gas<GasEventDetail>('getEvent', {}))
  }

  const events: ContestEvent[] = []
  const catalogPackages: CatalogPackage[] = []
  const prizes: Prize[] = []
  const paymentMethods: PaymentMethod[] = []
  const faqItems: FaqItem[] = []
  const homeSlides: HomeSlide[] = []
  const packageIdMap = new Map<string, number>()
  for (const detail of detailRows) {
    const evId = toNum(detail.event.id)
    const legacyPackages = (detail.packages ?? []).map((p, i) => {
      const numericId = evId * 100 + i + 1
      packageIdMap.set(toStr(p.id), numericId)
      return mapGasPackageToLegacy(p, numericId)
    })
    events.push({ ...mapGasEventToLocal(detail.event), packages: legacyPackages, templates: [] })
    catalogPackages.push(...(detail.packages ?? []).map(mapGasPackageToCatalog))
    prizes.push(...(detail.prizes ?? []).map(mapGasPrizeToLocal))
    paymentMethods.push(...(detail.paymentMethods ?? []).map(mapGasPaymentMethodToLocal))
    faqItems.push(...(detail.faqItems ?? []).map(mapGasFaqItemToLocal))
    homeSlides.push(...(detail.homeSlides ?? []).map(mapGasHomeSlideToLocal))
  }

  const openEvent = events.find((e) => e.status === 'OPEN') ?? events[0]
  const eventId = openEvent?.id ?? 0

  // Fallback builtin live: sheet HomeSlides GAS masih kosong
  // (crosscheck-live.json gasHomeSlides: []) — live selalu menampilkan
  // 3 slide builtin (public/slides/*.webp), jadi hydrate pun demikian.
  // Bila GAS sudah berisi slide, yang dipakai tetap data GAS.
  if (homeSlides.length === 0 && eventId > 0) homeSlides.push(...makeHomeSlides(eventId))

  const [gallery, testimonials, winnersRes, announcements] = await Promise.all([
    gas<{ items: GasRow[] }>('listGallery', { eventId }),
    gas<{ items: GasRow[] }>('listTestimonials', { eventId }),
    gas<{ winners: GasRow[]; announced: boolean }>('listWinners', { eventId }),
    gas<{ items: GasRow[] }>('listAnnouncements', { eventId }),
  ])

  let registrations: Registration[] = (gallery.items ?? []).map((g) =>
    mapGasGalleryItemToLocal(g, packageIdMap, eventId),
  )
  let winners: Winner[] = (winnersRes.winners ?? []).map((w) =>
    mapGasWinnerListItemToLocal(w, eventId, registrations),
  )
  let staffUsers: StaffUser[] = []
  let costItems: CostItem[] = []
  let eventCoupons: EventCoupon[] = []

  if (hasSession) {
    // Pendaftaran lengkap per event (listRegistrations menyaring per event).
    const allRegs: Registration[] = []
    for (const ev of events) {
      const regs = await gas<{ items: GasRow[] }>(
        'listRegistrations',
        { eventId: ev.id },
        { withSession: true },
      )
      for (const r of regs.items ?? []) {
        allRegs.push(mapGasRegistrationToLocal(r, (r.photos as GasRow[] | undefined) ?? [], packageIdMap))
      }
    }
    registrations = allRegs
    const [winRows, userRows, costRows, couponRows] = await Promise.all([
      gas<{ items: GasRow[] }>('listTable', { table: 'Winners' }, { withSession: true }),
      gas<{ items: GasRow[] }>('listTable', { table: 'Users' }, { withSession: true }),
      gas<{ items: GasRow[] }>('listTable', { table: 'CostItems' }, { withSession: true }),
      gas<{ items: GasRow[] }>('listTable', { table: 'Coupons' }, { withSession: true }),
    ])
    winners = (winRows.items ?? []).map(mapGasWinnerToLocal)
    staffUsers = (userRows.items ?? []).map(mapGasStaffUserToLocal)
    costItems = (costRows.items ?? []).map(mapGasCostItemToLocal)
    eventCoupons = (couponRows.items ?? []).map(mapGasCouponToLocal)
  }

  return {
    packageIdMap,
    patch: {
      events,
      registrations,
      winners,
      prizes,
      eventPackages: catalogPackages,
      paymentMethods,
      costItems,
      eventCoupons,
      announcements: (announcements.items ?? []).map(mapGasAnnouncementToLocal),
      faqItems,
      testimonials: (testimonials.items ?? []).map(mapGasTestimonialToLocal),
      homeSlides,
      staffUsers,
      users: staffUsers.map((u) => ({
        id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.active,
      })),
      coupons: [],
      activeEventId: eventId,
    },
  }
}

/**
 * Terapkan hasil hydrate ke state lokal. Slice yang hanya ada di GAS
 * diganti; Template & HomeConfig tidak ada di GAS (dipertahankan dari
 * state lokal, atau dibuat default); notifikasi / laporan uji / desain
 * yang digenerate dikosongkan karena menunjuk ke id lokal yang tidak
 * lagi berlaku setelah hydrate.
 */
export const applyGasHydration = (current: AppState, hydrated: GasHydration): AppState => {
  const events = (hydrated.patch.events ?? current.events).map((e) => ({
    ...e,
    templates: current.events.find((x) => x.id === e.id)?.templates ?? makeTemplates(e.id),
  }))
  return {
    ...current,
    ...hydrated.patch,
    events,
    homeConfigs: events.map(
      (e) => current.homeConfigs?.find((c) => c.eventId === e.id) ?? defaultHomeConfig(e.id),
    ),
    notifications: [],
    testReports: [],
    generatedDesigns: [],
    sessions: current.sessions ?? [],
    appMeta: current.appMeta ?? { lastExportAt: null },
  }
}

// --- Mirror: kirim pendaftaran lokal ke GAS (async, best-effort) -------------

export interface MirrorRegistrationOptions {
  /** Id paket GAS (string) untuk tiap id paket legacy (number). */
  reversePkgMap: Map<number, string>
  /** Kode kupon event yang diklaim (bila ada). */
  couponCode?: string
  onError: (message: string) => void
}

/**
 * Unggah foto-foto pendaftaran lokal (data URL) ke Telegram via GAS, lalu
 * kirim `submitRegistration`. Tidak melakukan apa-apa bila mode GAS mati.
 * Kegagalan dilaporkan lewat `onError` — pendaftaran lokal tetap tersimpan.
 */
export const mirrorRegistrationToGas = async (
  reg: Registration,
  opts: MirrorRegistrationOptions,
): Promise<void> => {
  if (!isGasEnabled()) return
  try {
    const photoIds: string[] = []
    for (const photo of reg.photos) {
      if (typeof photo.rawPhotoUrl === 'string' && photo.rawPhotoUrl.indexOf('data:') === 0) {
        const resized = await resizeImageToJpeg(photo.rawPhotoUrl)
        const uploaded = await uploadPhotoToGas(resized, {
          caption: `Foto peserta ${reg.childFullName}`,
          photoIndex: photo.photoIndex,
        })
        photoIds.push(uploaded.photoId)
      }
    }
    let paymentProofPhotoId: string | undefined
    if (typeof reg.paymentProofUrl === 'string' && reg.paymentProofUrl.indexOf('data:') === 0) {
      const resized = await resizeImageToJpeg(reg.paymentProofUrl)
      const uploaded = await uploadPhotoToGas(resized, { caption: `Bukti bayar ${reg.childFullName}` })
      paymentProofPhotoId = uploaded.photoId
    }
    await gas('submitRegistration', {
      eventId: reg.eventId,
      packageId: opts.reversePkgMap.get(reg.packageId) ?? reg.packageId,
      childFullName: reg.childFullName,
      twinName: reg.twinName ?? '',
      isTwin: !!reg.isTwin,
      birthDate: reg.birthDate,
      domicile: reg.domicile,
      instagramHandle: reg.instagramHandle,
      whatsappNumber: reg.whatsappNumber,
      photoIds,
      couponCode: opts.couponCode ?? '',
      paymentMethodId: reg.paymentMethodId ?? '',
      paymentProofPhotoId: paymentProofPhotoId ?? '',
    })
  } catch (e) {
    opts.onError(e instanceof Error ? e.message : 'Gagal menyinkronkan pendaftaran ke Google Sheets.')
  }
}
