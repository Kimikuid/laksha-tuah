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
  Announcement, AppState, CatalogPackage, CertificateKind, ContestEvent, CostCategory, CostItem, CostStatus,
  EventCoupon, EventPackage, FaqItem, HomeSlide, PaymentMethodItem, Prize, PrizeType,
  Registration, RegistrationPhoto, StaffUser, TestimonialItem, TrophyType, Winner,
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

/**
 * Id GAS adalah string ('prz-best', 'cost-1', '123') sedangkan id live
 * adalah number (`Prize.id`, `CostItem.id`, `PaymentMethodItem.id`).
 * Turunkan number secara deterministik dari id string itu supaya rujukan
 * antar-tabel tetap konsisten (CostItem.prizeId, Winner.prizeId memakai
 * hasil yang sama): murni angka → angka itu; angka di akhiran
 * ('cost-1' → 1); sisanya hash FNV-1a ke rentang 100000–999999 agar tidak
 * bentrok dengan id sekuensial kecil.
 *
 * Id live turunan ini TIDAK BOLEH dikirim apa adanya ke GAS: `upsertRow` /
 * `updateRowById_` GAS membandingkan `String(id)` dengan id ASLI di Sheet,
 * jadi mirror untuk baris hasil hydrate harus memakai id Sheet asli lewat
 * peta `gasIdByTable` + `resolveGasId` di bawah (diisi saat hydrate,
 * dipakai `*ToGasRow` + call-site mirror di store).
 */
export const gasIdToNumber = (id: unknown): number => {
  const s = toStr(id).trim()
  if (/^\d+$/.test(s)) return Number(s)
  const tail = s.match(/(\d+)$/)
  if (tail) return Number(tail[1])
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return 100000 + (h % 900000)
}

/**
 * Peta id Sheet asli per tabel (`${table}:${idNumerik}` → id string
 * Sheet), diisi saat hydrate (`mapGas*ToLocal`) dan dibangun ulang dari
 * nol di awal `loadGasState` supaya entri baris yang sudah dihapus di
 * Sheet tidak tertinggal. Kunci menyertakan nama tabel karena angka
 * turunan bisa sama antar-tabel (mis. CostItems `cost-1` → 1 dan
 * PaymentMethods `pm-1` → 1). Dipakai `*ToGasRow` + `resolveGasId` saat
 * mirror supaya `upsertRow`/`deleteRow` GAS menargetkan id Sheet asli.
 * Baris baru (lokal) tidak punya entri di sini — `resolveGasId`
 * mengembalikan id apa adanya (lihat batas di `resolveGasId`). Peta ini
 * modul-level dan hanya hidup selama sesi halaman; hidrasi (gate
 * `GasHydrationGate`) selalu berjalan sebelum mirror bisa terjadi, jadi
 * peta sudah terisi saat aksi staf pertama dikirim.
 */
const gasIdByTable = new Map<string, string>()

const registerGasId = (table: string, sheetId: unknown, numericId: number): void => {
  const s = toStr(sheetId).trim()
  if (s) gasIdByTable.set(`${table}:${numericId}`, s)
}

/**
 * Kembalikan id Sheet asli untuk id live (number turunan `gasIdToNumber`
 * atau string-nya), atau id apa adanya bila tidak ada entri. Input yang
 * bukan angka murni (mis. `'prz-best'`, `'cost-1'`) tidak pernah cocok
 * dengan kunci numerik sehingga dikembalikan apa adanya — itu sudah
 * berupa id Sheet. BATAS (jujur): baris BARU lokal tidak punya entri,
 * jadi mirror-nya tetap mengirim id numerik — dan `actionUpsertRow` GAS
 * mengembalikan error `'Baris tidak ditemukan.'` bila id yang dikirim
 * belum ada di Sheet (upsert GAS hanya membuat baris baru bila `row.id`
 * kosong). Artinya baris baru saat ini tetap lokal saja sampai ada alur
 * pembuatan yang memakai id balikan GAS; mengubah itu butuh keputusan
 * koordinator (risiko duplikat bila id dihilangkan di setiap edit).
 */
export const resolveGasId = (table: string, id: number | string): number | string => {
  const hit = gasIdByTable.get(`${table}:${Number(id)}`)
  return hit ?? id
}

/**
 * Peta id pendaftaran GAS untuk pendaftaran yang dibuat di sesi ini
 * (`localId` → id baris GAS dari balikan `submitRegistration`). Dipakai
 * mirror hapus/verifikasi supaya menargetkan baris Sheet yang benar —
 * pendaftaran baru lokal belum punya entri `gasIdByTable` (baru terisi
 * saat hidrasi ulang). Bila tidak ada entri, id dikembalikan apa adanya:
 * pendaftaran hasil hidrasi sudah memakai id GAS sebagai id lokal.
 */
const gasRegistrationIdByLocalId = new Map<string, string>()

export const registerGasRegistrationId = (localId: string, gasId: string): void => {
  if (localId && gasId) gasRegistrationIdByLocalId.set(localId, gasId)
}

export const resolveGasRegistrationId = (localId: string): string =>
  gasRegistrationIdByLocalId.get(localId) ?? localId

/** 'Piala' | 'Medali' | ... (kolom `kind` Sheet Prizes) → `PrizeType` live. */
const prizeTypeFromGasKind = (kind: string): PrizeType => {
  switch (kind) {
    case 'Piala': return 'PIALA'
    case 'Medali': return 'MEDALI'
    case 'Emas': return 'EMAS'
    case 'Uang Tunai': return 'UANG_TUNAI'
    case 'Piagam/Sertifikat': return 'PIAGAM'
    default: return 'LAINNYA'
  }
}

/** `PrizeType` live → label `kind` Sheet Prizes. */
const gasKindFromPrizeType = (t: PrizeType): string => {
  switch (t) {
    case 'PIALA': return 'Piala'
    case 'MEDALI': return 'Medali'
    case 'EMAS': return 'Emas'
    case 'UANG_TUNAI': return 'Uang Tunai'
    case 'PIAGAM': return 'Piagam/Sertifikat'
    default: return 'Lainnya'
  }
}

const certificateFromGas = (v: unknown): CertificateKind =>
  v === 'Piagam' ? 'PIAGAM' : v === 'E-Piagam' ? 'E_PIAGAM' : 'NONE'

const gasCertificateFromLive = (c: CertificateKind): string =>
  c === 'PIAGAM' ? 'Piagam' : c === 'E_PIAGAM' ? 'E-Piagam' : ''

/** Kategori Sheet CostItems ('Piala Anti Zonk', ...) → `CostCategory` live. */
const costCategoryFromGas = (v: unknown): CostCategory => {
  switch (toStr(v)) {
    case 'Piala': return 'PIALA'
    case 'Piala Anti Zonk': return 'PIALA_ANTI_ZONK'
    case 'Sertifikat': return 'SERTIFIKAT'
    case 'Voucher': return 'VOUCHER'
    case 'Golden Ticket': return 'GOLDEN_TICKET'
    case 'Operasional': return 'OPERASIONAL'
    default: return 'LAINNYA'
  }
}

/** `CostCategory` live → label Sheet CostItems (Sheet tak punya Medali/
 *  Emas: Medali → 'Piala', Emas → 'Lainnya'; `notes` tetap terbawa). */
const gasCategoryFromCostCategory = (c: CostCategory): string => {
  switch (c) {
    case 'PIALA': return 'Piala'
    case 'MEDALI': return 'Piala'
    case 'EMAS': return 'Lainnya'
    case 'PIALA_ANTI_ZONK': return 'Piala Anti Zonk'
    case 'SERTIFIKAT': return 'Sertifikat'
    case 'VOUCHER': return 'Voucher'
    case 'GOLDEN_TICKET': return 'Golden Ticket'
    case 'OPERASIONAL': return 'Operasional'
    default: return 'Lainnya'
  }
}

const costStatusFromGas = (v: unknown): CostStatus => {
  switch (toStr(v)) {
    case 'Sudah dibeli': return 'DIBELI'
    case 'Sudah dibayar': return 'DIBAYAR'
    default: return 'RENCANA'
  }
}

const gasStatusFromCostStatus = (s: CostStatus): string =>
  s === 'DIBELI' ? 'Sudah dibeli' : s === 'DIBAYAR' ? 'Sudah dibayar' : 'Rencana'

const splitLines = (v: unknown): string[] | undefined => {
  const s = toStr(v)
  if (!s.trim()) return undefined
  const lines = s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
  return lines.length > 0 ? lines : undefined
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
    trophyText: optStr(row.trophyText),
    icon: optStr(row.icon) ?? null,
    groupLabel: toStr(row.groupName) || 'Reguler',
    benefits: splitList(row.benefits),
    isActive: toBool(row.active, true),
    sortOrder: toNum(row.sortOrder, 1),
    isFeatured: toBool(row.featured),
    usageCount: toNum(row.usageCount),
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
  waNumber: optStr(row.waNumber),
  igHandle: optStr(row.igHandle),
  babyMaxMonths: toNum(row.babyMaxMonths, 30) || 30,
  kidsMaxMonths: toNum(row.kidsMaxMonths, 156) || 156,
  termsText: splitLines(row.termsText),
  criteriaText: splitLines(row.criteriaText),
  packages: [],
  templates: [],
  createdAt: toStr(row.createdAt),
})

/**
 * Baris Sheet Prizes → `Prize` live. `kind`/`certificate`/`scope`/
 * `groupName` Sheet (label Indonesia) dipetakan ke enum live; `trophyText`
 * kosong → undefined (hadiah tanpa piala); `linkedCostCount`/
 * `linkedCostTotal` 0 di sini — dihitung ulang di loadGasState dari
 * CostItems bila tersedia (jalur staf), meniru server live yang
 * menghitungnya dari baris biaya (actions.ts). Kaitan hadiah↔biaya tidak
 * lagi disimpan sebagai `linkedCostId` di Prize.
 */
export const mapGasPrizeToLocal = (row: GasRow): Prize => {
  const id = gasIdToNumber(row.id)
  registerGasId('Prizes', row.id, id)
  const prizeType = prizeTypeFromGasKind(toStr(row.kind))
  const medalDetail = [toStr(row.medalMaterial), toStr(row.medalFinish)]
    .map((s) => s.trim()).filter(Boolean).join(' ')
  return {
    id,
    eventId: toNum(row.eventId),
    title: toStr(row.name),
    cashAmount: toNum(row.cash),
    trophyText: optStr(row.trophyText),
    prizeType,
    typeDetail: prizeType === 'MEDALI' ? (medalDetail || undefined) : undefined,
    goldGrams: row.goldGrams === '' || row.goldGrams === null || row.goldGrams === undefined
      ? undefined
      : toNum(row.goldGrams),
    certificate: certificateFromGas(row.certificate),
    categoryScope: toStr(row.scope) === 'Baby' ? 'BABY' : toStr(row.scope) === 'Kids' ? 'KIDS' : 'ALL',
    awardGroup: toStr(row.groupName) === 'Giveaway' ? 'GIVEAWAY_LUCKY' : 'MAIN_CATEGORY',
    sortOrder: toNum(row.sortOrder, 1),
    usageCount: toNum(row.usageCount),
    linkedCostCount: 0,
    linkedCostTotal: 0,
  }
}

/** Baris Sheet PaymentMethods → `PaymentMethodItem` live (`kind` Sheet
 *  'Bank'/'E-Wallet' → `methodType` 'TRANSFER'/'EWALLET'; `accountNumber`
 *  → `detail`; `active` → `isActive`). */
export const mapGasPaymentMethodToLocal = (row: GasRow): PaymentMethodItem => {
  const id = gasIdToNumber(row.id)
  registerGasId('PaymentMethods', row.id, id)
  return {
    id,
    eventId: toNum(row.eventId),
    methodType: toStr(row.kind) === 'Bank' ? 'TRANSFER' : toStr(row.kind) === 'E-Wallet' ? 'EWALLET' : 'QRIS',
    label: toStr(row.label),
    detail: optStr(row.accountNumber),
    accountName: optStr(row.accountName),
    qrisImageKey: optStr(row.qrisImageKey),
    isActive: toBool(row.active, true),
    sortOrder: toNum(row.sortOrder, 1),
    usageCount: toNum(row.usageCount),
  }
}

/** Baris Sheet CostItems → `CostItem` live. Sheet tidak punya kolom
 *  `unitBasis`/`totalCost`/`gramsPerUnit`: basis default 'PER_UNIT',
 *  `totalCost` dihitung quantity × unitCost (× gramsPerUnit bila
 *  'PER_GRAM'); `purchaseLink` → `purchaseUrl`; `prizeId` string GAS →
 *  number lewat `gasIdToNumber` yang sama dengan hadiah. */
export const mapGasCostItemToLocal = (row: GasRow): CostItem => {
  const id = gasIdToNumber(row.id)
  registerGasId('CostItems', row.id, id)
  const quantity = toNum(row.quantity, 1)
  const unitCost = toNum(row.unitCost)
  const unitBasis = toStr(row.unitBasis) === 'PER_GRAM' ? 'PER_GRAM' as const : 'PER_UNIT' as const
  const gramsPerUnit = row.gramsPerUnit === '' || row.gramsPerUnit === null || row.gramsPerUnit === undefined
    ? undefined
    : toNum(row.gramsPerUnit)
  return {
    id,
    eventId: toNum(row.eventId),
    name: toStr(row.name),
    category: costCategoryFromGas(row.category),
    quantity,
    unitCost,
    unitBasis,
    gramsPerUnit,
    totalCost: quantity * unitCost * (unitBasis === 'PER_GRAM' ? (gramsPerUnit ?? 1) : 1),
    status: costStatusFromGas(row.status),
    purchaseUrl: optStr(row.purchaseLink),
    notes: optStr(row.notes),
    prizeId: optStr(row.prizeId) ? gasIdToNumber(row.prizeId) : undefined,
  }
}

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

/** Baris Sheet Announcements → `Announcement` live (`kind` Sheet
 *  'info'/'penutupan'/'pemenang'/'urgent' → 'INFO'/'CLOSING'/'WINNER'/
 *  'URGENT'; Sheet tidak punya kolom isActive — default true). */
export const mapGasAnnouncementToLocal = (row: GasRow): Announcement => {
  const kind = toStr(row.kind)
  return {
    id: toStr(row.id),
    eventId: toNum(row.eventId),
    title: toStr(row.title),
    body: toStr(row.body),
    kind: kind === 'penutupan' ? 'CLOSING' : kind === 'pemenang' ? 'WINNER' : kind === 'urgent' ? 'URGENT' : 'INFO',
    startsAt: optStr(row.startAt) ?? '',
    endsAt: optStr(row.endAt),
    isActive: toBool(row.isActive, true),
    createdAt: optStr(row.createdAt) ?? '',
    startAt: optStr(row.startAt),
    endAt: optStr(row.endAt),
  }
}

export const mapGasFaqItemToLocal = (row: GasRow): FaqItem => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  question: toStr(row.question),
  answer: toStr(row.answer),
  sortOrder: toNum(row.sortOrder, 1),
  isActive: toBool(row.isActive, true),
})

/** Baris Sheet Testimonials → `TestimonialItem` live (`body` Sheet →
 *  `quote`; live tidak punya `eventId`). */
export const mapGasTestimonialToLocal = (row: GasRow): TestimonialItem => ({
  id: toStr(row.id),
  name: toStr(row.name),
  role: toStr(row.role) || 'Orang tua peserta',
  eventLabel: toStr(row.eventLabel),
  quote: toStr(row.body),
  status: castOr(row.status, ['PENDING', 'APPROVED', 'HIDDEN'] as const, 'PENDING'),
  createdAt: toStr(row.createdAt),
})

export const mapGasHomeSlideToLocal = (row: GasRow): HomeSlide => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  imageKey: toStr(row.imageKey),
  imageUrl: optStr(row.imageUrl),
  alt: toStr(row.alt),
  sortOrder: toNum(row.sortOrder, 1),
  visible: toBool(row.visible, true),
  isActive: toBool(row.isActive, toBool(row.visible, true)),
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
  prizeId: optStr(row.prizeId) ? gasIdToNumber(row.prizeId) : null,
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

/** `Prize` live → baris Sheet Prizes. `id` dikembalikan ke id Sheet asli
 *  lewat `resolveGasId` (baris hasil hydrate); baris baru lokal tetap
 *  memakai id numeriknya. Enum live dipetakan kembali ke
 *  label Sheet; `typeDetail` medali → `medalMaterial` (finish tidak bisa
 *  dipisah lagi dari satu string — dikirim kosong); `linkedCostId` TIDAK
 *  dikirim: kaitan hadiah↔biaya hidup di `CostItem.prizeId` dan dicerminkan
 *  terpisah oleh linkPrizeCost/unlinkPrizeCost serta costItemToGasRow —
 *  dan updateRowById_ GAS bersifat merge sehingga kolom yang tak dikirim
 *  tetap utuh di Sheet. */
export const prizeToGasRow = (p: Prize): GasRow => ({
  id: resolveGasId('Prizes', p.id),
  eventId: p.eventId,
  name: p.title,
  kind: gasKindFromPrizeType(p.prizeType),
  cash: p.cashAmount,
  trophyText: p.trophyText ?? '',
  certificate: gasCertificateFromLive(p.certificate),
  scope: p.categoryScope === 'BABY' ? 'Baby' : p.categoryScope === 'KIDS' ? 'Kids' : 'Semua',
  groupName: p.awardGroup === 'GIVEAWAY_LUCKY' ? 'Giveaway' : 'Utama',
  sortOrder: p.sortOrder,
  medalMaterial: p.prizeType === 'MEDALI' ? (p.typeDetail ?? '') : '',
  medalFinish: '',
  goldGrams: p.goldGrams ?? '',
})

/** `PaymentMethodItem` live → baris Sheet PaymentMethods (`id` dikembalikan
 *  ke id Sheet asli lewat `resolveGasId`; `methodType`
 *  'TRANSFER'/'EWALLET' → `kind` 'Bank'/'E-Wallet'; `detail` →
 *  `accountNumber`; `isActive` → `active`). */
export const paymentMethodToGasRow = (m: PaymentMethodItem): GasRow => ({
  id: resolveGasId('PaymentMethods', m.id),
  eventId: m.eventId,
  kind: m.methodType === 'TRANSFER' ? 'Bank' : m.methodType === 'EWALLET' ? 'E-Wallet' : 'QRIS',
  label: m.label,
  accountNumber: m.detail ?? '',
  accountName: m.accountName ?? '',
  qrisImageKey: m.qrisImageKey ?? '',
  active: m.isActive,
})

/** `CostItem` live → baris Sheet CostItems (`id` + `prizeId` dikembalikan
 *  ke id Sheet asli lewat `resolveGasId` — `prizeId` menunjuk hadiah
 *  Sheet, bukan hash live; enum → label Sheet,
 *  `purchaseUrl` → `purchaseLink`; `unitBasis`/`gramsPerUnit`/`totalCost`
 *  tidak punya kolom di Sheet — dihitung ulang saat baca). */
export const costItemToGasRow = (c: CostItem): GasRow => ({
  id: resolveGasId('CostItems', c.id),
  eventId: c.eventId,
  name: c.name,
  category: gasCategoryFromCostCategory(c.category),
  quantity: c.quantity,
  unitCost: c.unitCost,
  status: gasStatusFromCostStatus(c.status),
  purchaseLink: c.purchaseUrl ?? '',
  notes: c.notes ?? '',
  prizeId: c.prizeId === undefined ? '' : resolveGasId('Prizes', c.prizeId),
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
  eventId: a.eventId ?? '',
  title: a.title,
  body: a.body,
  kind: a.kind === 'CLOSING' ? 'penutupan' : a.kind === 'WINNER' ? 'pemenang' : a.kind === 'URGENT' ? 'urgent' : 'info',
  startAt: a.startsAt ?? a.startAt ?? '',
  endAt: a.endsAt ?? a.endAt ?? '',
})

export const faqItemToGasRow = (f: FaqItem): GasRow => ({
  id: f.id,
  eventId: f.eventId,
  question: f.question,
  answer: f.answer,
  sortOrder: f.sortOrder,
})

/** `TestimonialItem` live → baris Sheet Testimonials (`quote` → `body`).
 *  Live tidak punya `eventId` — terima sebagai argumen kedua opsional
 *  (pemanggil lama yang masih memegang `Testimonial` lt2 meneruskan
 *  `testimonial.eventId`; tanpa itu kolom eventId Sheet kosong). */
export const testimonialToGasRow = (t: TestimonialItem, eventId?: number): GasRow => ({
  id: t.id,
  eventId: eventId ?? '',
  name: t.name,
  role: t.role,
  eventLabel: t.eventLabel,
  body: t.quote,
  status: t.status,
  createdAt: t.createdAt,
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
  // Peta id Sheet dibangun ulang dari nol setiap hydrate supaya entri
  // baris yang sudah dihapus di Sheet tidak tertinggal dan mirror tidak
  // menargetkan id basi.
  gasIdByTable.clear()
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
  const paymentMethods: PaymentMethodItem[] = []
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
    // Kaitan hadiah↔biaya dihitung dari CostItems (server live menghitung
    // hal yang sama); jalur publik tanpa CostItems membiarkannya 0.
    for (const p of prizes) {
      const linked = costItems.filter((c) => c.prizeId === p.id)
      p.linkedCostCount = linked.length
      p.linkedCostTotal = linked.reduce((sum, c) => sum + c.totalCost, 0)
    }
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
      // Hotfix Beranda blank: Beranda live membaca `state.faqs`, bukan
      // `faqItems` — sinkronkan keduanya supaya FAQ GAS tampil di Beranda.
      faqs: faqItems,
      testimonials: (testimonials.items ?? []).map(mapGasTestimonialToLocal),
      homeSlides,
      staffUsers,
      // GAS tidak pernah mengirim hash kata sandi (publicUser_) sehingga
      // hasPassword tidak bisa diketahui dari hydrate — pakai false
      // (konservatif: Dashboard menandai akun tanpa kata sandi; login staf
      // tetap lewat GAS staffLogin, bukan dari flag ini).
      users: staffUsers.map((u) => ({
        id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.active, hasPassword: false,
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
    // Hotfix Beranda blank: `faqs` selalu ikut `faqItems` hasil hidrasi
    // (patch dari sumber lain mungkin hanya membawa `faqItems`).
    faqs: hydrated.patch.faqs ?? hydrated.patch.faqItems ?? current.faqs ?? current.faqItems ?? [],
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
          // draftId yang sama untuk semua foto satu pendaftaran → GAS
          // membuat/memakai SATU topik Telegram per peserta.
          draftId: reg.id,
          childName: reg.childFullName,
        })
        photoIds.push(uploaded.photoId)
      }
    }
    let paymentProofPhotoId: string | undefined
    if (typeof reg.paymentProofUrl === 'string' && reg.paymentProofUrl.indexOf('data:') === 0) {
      const resized = await resizeImageToJpeg(reg.paymentProofUrl)
      const uploaded = await uploadPhotoToGas(resized, {
        caption: `Bukti bayar ${reg.childFullName}`,
        draftId: reg.id,
        childName: reg.childFullName,
      })
      paymentProofPhotoId = uploaded.photoId
    }
    const submitted = await gas<{ registrationId: string }>('submitRegistration', {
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
      // draftId yang sama dengan unggahan foto → GAS mengaitkan topik
      // Telegram peserta ini ke baris pendaftaran GAS yang baru dibuat.
      draftId: reg.id,
    })
    // Catat pemetaan id lokal → id GAS supaya mirror verifikasi/hapus
    // berikutnya menargetkan baris Sheet yang benar (tanpa menunggu
    // hidrasi ulang).
    if (submitted?.registrationId) registerGasRegistrationId(reg.id, submitted.registrationId)
  } catch (e) {
    opts.onError(e instanceof Error ? e.message : 'Gagal menyinkronkan pendaftaran ke Google Sheets.')
  }
}
