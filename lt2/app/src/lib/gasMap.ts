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
 * - Kupon GAS `discountType: 'full'` (Golden Ticket) dipetakan ke
 *   `EventCoupon.discountType: 'full'` (C5/OC-7) — diskon penuh = harga
 *   paket (lihat eventCouponDiscount di lib/utils.ts).
 * - Foto Galeri publik tidak membawa status — dipetakan sebagai PUBLISHED.
 * - Pemenang dari `listWinners` (publik) tidak membawa registrationId —
 *   dicocokkan ke pendaftaran Galeri lewat nomor peserta.
 */
import type {
  Announcement, AppState, CatalogPackage, CertificateKind, ContestEvent, CostCategory, CostItem, CostStatus,
  EventCoupon, EventPackage, EventTemplate, FaqItem, GeneratedDesign, HomeSlide, LayoutConfig, PaymentMethodItem,
  JudgingMark, PackageUpgrade, Prize, PrizeType, Registration, RegistrationPhoto, SpecialOffer, StaffUser, TemplateType, TestimonialItem, TrophyType, Winner,
} from '../types'
import { makeHomeSlides, makeTemplates } from '../data/seed'
import { defaultHomeConfig, enabledCategoriesOf, formatWaDisplay, isTestEventTitle, normalizeWa, parseEnabledCategories } from './utils'
import { parseHomeConfig } from './homeConfig'
import { deleteArtwork, loadGeneratedDesignMeta, removeGeneratedDesignMeta, type GeneratedDesignMeta } from './assetStore'
import { costItemTotal } from './finance'
import { isCostQtyBasis } from './costBasis'
import { gas, getGasSession, isGasEnabled, resizeImageToJpeg, uploadPhotoToGas } from './gas'
import { parseSpecialOfferDisplayTypes, parseSpecialOfferFrequency } from './specialOffer'
import { normalizePaymentMethodType } from './paymentMethod'
import { canonicalEventTitle } from './eventTitle'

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
 * berupa id Sheet. BATAS (jujur): baris BARU lokal tidak punya entri —
 * untuk CREATE pakai `createGasRow` di bawah (kirim tanpa id, pakai id
 * balikan GAS); `resolveGasId` hanya untuk UPDATE baris hasil hydrate.
 */
export const resolveGasId = (table: string, id: number | string): number | string => {
  const hit = gasIdByTable.get(`${table}:${Number(id)}`)
  return hit ?? id
}

/**
 * Buat baris BARU di Sheet lewat upsertRow CREATE (M16/OC-8): kirim
 * TANPA id — server membuat id (Events: numerik max+1) dan
 * mengembalikannya. Pemanggil WAJIB memakai id balikan untuk state
 * lokal (bukan id lokal sementara), supaya edit/hapus berikutnya
 * menargetkan baris Sheet yang benar.
 */
export const createGasRow = async (
  table: string,
  row: GasRow,
): Promise<{ id: string | number; created: boolean }> => {
  const { id: _ignored, ...rowWithoutId } = row
  return gas<{ id: string | number; created: boolean }>(
    'upsertRow',
    { table, row: rowWithoutId },
    { withSession: true },
  )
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

/**
 * Peta id pemenang GAS (MA-10 — cermin registerGasRegistrationId):
 * `setWinner` mengembalikan winnerId Sheet; pemetaan dipakai
 * `updateWinner`/`deleteWinner`/`updateFulfillment` supaya menargetkan
 * baris Winner Sheet yang benar. Pemenang hasil hidrasi sudah memakai
 * id GAS sebagai id lokal, jadi tanpa entri id dikembalikan apa adanya.
 */
const gasWinnerIdByLocalId = new Map<string, string>()

export const registerGasWinnerId = (localId: string, gasId: string): void => {
  if (localId && gasId) gasWinnerIdByLocalId.set(localId, gasId)
}

export const resolveGasWinnerId = (localId: string): string =>
  gasWinnerIdByLocalId.get(localId) ?? localId

/** 'Piala' | 'Medali' | ... (kolom `kind` Sheet Prizes) → `PrizeType` live. */
const prizeTypeFromGasKind = (kind: string): PrizeType => {
  switch (kind) {
    case 'Piala': return 'PIALA'
    case 'Medali': return 'MEDALI'
    case 'Emas': return 'EMAS'
    case 'Uang Tunai': return 'UANG_TUNAI'
    case 'Piagam/Sertifikat': return 'PIAGAM'
    case 'Golden Ticket': return 'GOLDEN_TICKET'
    case 'Voucher': return 'VOUCHER'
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
    case 'GOLDEN_TICKET': return 'Golden Ticket'
    case 'VOUCHER': return 'Voucher'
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
    case 'Medali': return 'MEDALI'
    case 'Emas': return 'EMAS'
    case 'Piala Anti Zonk': return 'PIALA_ANTI_ZONK'
    case 'Sertifikat': return 'SERTIFIKAT'
    case 'Voucher': return 'VOUCHER'
    case 'Golden Ticket': return 'GOLDEN_TICKET'
    case 'Operasional': return 'OPERASIONAL'
    default: return 'LAINNYA'
  }
}

/** `CostCategory` live → label Sheet CostItems (OM-2: Sheet kini punya
 *  kolom 'Emas'/'Medali'; `notes` tetap terbawa). */
const gasCategoryFromCostCategory = (c: CostCategory): string => {
  switch (c) {
    case 'PIALA': return 'Piala'
    case 'MEDALI': return 'Medali'
    case 'EMAS': return 'Emas'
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
  // Judul disusun dari nomor event (identitas asli), bukan teks bebas di
  // Sheet — judul lama yang beda nomor terkoreksi sendiri saat tampil.
  title: canonicalEventTitle(toNum(row.eventNumber), toStr(row.title)),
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
  kidsMaxMonths: toNum(row.kidsMaxMonths, 167) || 167,
  enabledCategories: parseEnabledCategories(row.enabledCategories),
  homeConfig: parseHomeConfig(typeof row.homeConfigJson === 'string' ? row.homeConfigJson : null),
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
    categoryScope: toStr(row.scope) === 'Baby' ? 'BABY' : toStr(row.scope) === 'Kids' ? 'KIDS' : toStr(row.scope) === 'Open' ? 'OPEN' : 'ALL',
    awardGroup: toStr(row.groupName) === 'Giveaway' ? 'GIVEAWAY_LUCKY' : 'MAIN_CATEGORY',
    sortOrder: toNum(row.sortOrder, 1),
    slotCount: toNum(row.slotCount) || undefined,
    categories: optStr(row.categories),
    swapTrophyText: optStr(row.swapTrophyText),
    usageCount: toNum(row.usageCount),
    linkedCostCount: 0,
    linkedCostTotal: 0,
  }
}

/** Baris Sheet PaymentMethods → `PaymentMethodItem` live (`kind` Sheet
 *  'Bank'/'E-Wallet' → `methodType` 'TRANSFER'/'EWALLET'; `accountNumber`
 *  → `detail`; `active` → `isActive`). */
export const mapGasPaymentMethodToLocal = (row: GasRow): PaymentMethodItem => {
  // Id metode live harus UNIK per metode: gasIdToNumber mengambil digit
  // ekor, sehingga 'pm-qris-1'/'pm-dana-1'/'pm-bni-1' semuanya jadi 1 —
  // ketiganya tampak terpilih dan berbagi gambar QRIS (bug 2026-12-14).
  // Untuk metode pembayaran pakai hash string penuh.
  const rawId = toStr(row.id).trim()
  let id: number
  if (/^\d+$/.test(rawId)) {
    id = Number(rawId)
  } else {
    let h = 0x811c9dc5
    for (let i = 0; i < rawId.length; i++) { h ^= rawId.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    id = 100000 + (h % 900000)
  }
  registerGasId('PaymentMethods', row.id, id)
  return {
    id,
    eventId: toNum(row.eventId),
    methodType: normalizePaymentMethodType(row.kind, row.label),
    label: toStr(row.label),
    detail: optStr(row.accountNumber),
    accountName: optStr(row.accountName),
    qrisImageKey: optStr(row.qrisImageKey),
    isActive: toBool(row.active, true),
    sortOrder: toNum(row.sortOrder, 1),
    usageCount: toNum(row.usageCount),
  }
}

/** Baris Sheet CostItems → `CostItem` live. Sheet kini punya kolom
 *  `unitBasis`/`totalCost`/`gramsPerUnit` (OM-2): PER_GRAM dihitung ulang
 *  quantity × gram × harga/gram (total tersimpan bisa basi), PER_UNIT
 *  memakai `totalCost` tersimpan bila ada. `purchaseLink` → `purchaseUrl`;
 *  `prizeId` string GAS → number lewat `gasIdToNumber`. */
export const mapGasCostItemToLocal = (row: GasRow): CostItem => {
  const id = gasIdToNumber(row.id)
  registerGasId('CostItems', row.id, id)
  const quantity = toNum(row.quantity, 1)
  const unitCost = toNum(row.unitCost)
  const unitBasis = toStr(row.unitBasis) === 'PER_GRAM' ? 'PER_GRAM' as const : 'PER_UNIT' as const
  const gramsPerUnit = row.gramsPerUnit === '' || row.gramsPerUnit === null || row.gramsPerUnit === undefined
    ? undefined
    : toNum(row.gramsPerUnit)
  const storedTotal = row.totalCost === '' || row.totalCost === null || row.totalCost === undefined
    ? undefined
    : toNum(row.totalCost)
  return {
    id,
    eventId: toNum(row.eventId),
    name: toStr(row.name),
    category: costCategoryFromGas(row.category),
    quantity,
    unitCost,
    unitBasis,
    gramsPerUnit,
    totalCost: unitBasis === 'PER_GRAM'
      ? quantity * unitCost * (gramsPerUnit ?? 1)
      : (storedTotal ?? quantity * unitCost),
    status: costStatusFromGas(row.status),
    purchaseUrl: optStr(row.purchaseLink),
    purchaseImageUrl: optStr(row.purchaseImageUrl),
    notes: optStr(row.notes),
    prizeId: optStr(row.prizeId) ? gasIdToNumber(row.prizeId) : undefined,
    qtyBasis: isCostQtyBasis(row.qtyBasis) ? row.qtyBasis : undefined,
    qtyManual: toBool(row.qtyManual, false) || undefined,
  }
}

export const mapGasCouponToLocal = (row: GasRow): EventCoupon => {
  const discountType = toStr(row.discountType)
  return {
    id: toStr(row.id),
    eventId: toNum(row.eventId),
    kind: castOr(row.kind, ['Golden Ticket', 'Voucher'] as const, 'Voucher'),
    code: toStr(row.code),
    // C5/OC-7: 'full' (Golden Ticket) dipetakan apa adanya — discountValue
    // 0 + discountType 'full' berarti menutup harga paket penuh (server
    // couponDiscount_ mengembalikan pkg.price; eventCouponDiscount meniru).
    discountType: discountType === 'percent' ? 'percent' : discountType === 'full' ? 'full' : 'fixed',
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

/**
 * Akar triplikasi FAQ (review 2026-12-10): FAQ disimpan PER EVENT —
 * duplikasi event menyalin seluruh FaqItems ke event baru (Code.gs
 * duplicateEventInternal_ + store buildDuplicatedEvent), jadi Sheet berisi
 * N salinan 5 pertanyaan yang sama untuk N event. Hidrasi menggabungkan
 * semua event ke satu larik datar, dan Beranda dulu menampilkannya tanpa
 * filter event — tiap pertanyaan muncul N kali. Dua lapis perbaikan:
 * (1) dedupe di hidrasi — buang baris yang sama persis (event + pertanyaan
 * + jawaban ternormalisasi) dalam satu event, simpan kemunculan pertama;
 * (2) `publicFaqItemsForEvent` — Beranda hanya memakai FAQ event-nya
 * sendiri, bukan dari event TEST.
 */
const normalizeFaqKey = (f: FaqItem): string =>
  `${f.question.trim().toLowerCase()}|${f.answer.trim().toLowerCase()}`

export const dedupeFaqItems = (items: FaqItem[]): FaqItem[] => {
  const seen = new Set<string>()
  const out: FaqItem[] = []
  for (const f of items) {
    const key = `${f.eventId ?? ''}|${normalizeFaqKey(f)}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(f)
  }
  return out
}

/** FAQ publik untuk satu event: hanya yang aktif, milik event itu (atau
 *  tanpa event = global), BUKAN dari event TEST, tiap pertanyaan sekali
 *  (urut sortOrder). Bila event itu tidak punya FAQ sendiri, kembalikan
 *  larik kosong — Beranda memakai teks FAQ baku sebagai fallback. */
export const publicFaqItemsForEvent = (
  items: FaqItem[],
  events: ContestEvent[],
  eventId: number,
): FaqItem[] => {
  const testIds = new Set(events.filter((e) => isTestEventTitle(e.title)).map((e) => e.id))
  const seen = new Set<string>()
  return items
    .filter((f) => f.isActive && !testIds.has(f.eventId ?? -1) && (f.eventId == null || f.eventId === eventId))
    .filter((f) => {
      const key = normalizeFaqKey(f)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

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
  mediaType: (toStr(row.mediaType) || '') as TestimonialItem['mediaType'],
  mediaFileId: toStr(row.mediaFileId) || undefined,
  postUrl: toStr(row.postUrl) || undefined,
  registrationId: toStr(row.registrationId) || undefined,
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

/** Satu foto dari baris RegistrationPhotos / Galeri (C3): server HANYA
 *  mengembalikan referensi `{id, photoIndex}` — TIDAK ADA LAGI URL
 *  Telegram. `rawPhotoUrl` selalu kosong; konten diambil lewat proksi
 *  getPhoto (lib/gasPhoto.ts) saat foto ditampilkan. */
export const mapGasPhotoToLocal = (row: GasRow): RegistrationPhoto => ({
  id: toStr(row.id),
  photoIndex: toNum(row.photoIndex, 1),
  rawPhotoUrl: '',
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
  category: castOr(row.category, ['BABY', 'KIDS', 'OPEN'] as const, 'KIDS'),
  domicile: toStr(row.domicile),
  instagramHandle: toStr(row.instagramHandle),
  // Simpan server bentuk 62…; tampil/simpan lokal bentuk 08… yang sama di semua layar.
  whatsappNumber: formatWaDisplay(toStr(row.whatsappNumber)),
  packageId: pkgIdMap.get(toStr(row.packageId)) ?? 0,
  /** Nama paket dari server (lookup) / hidrasi; kosong bila tidak dikirim. */
  packageName: optStr(row.packageName),
  couponId: undefined,
  eventCouponId: optStr(row.couponId) ?? null,
  specialOfferId: optStr(row.specialOfferId),
  specialOfferTitle: optStr(row.specialOfferTitle),
  promoDiscountAmount: toNum(row.promoDiscountAmount),
  originalAmount: toNum(row.originalAmount),
  discountAmount: toNum(row.discountAmount),
  // Lookup publik hanya mengirim `amount` (harga yang dibayar) — pakai itu
  // bila finalAmount tidak ada; 0 untuk Golden Ticket tetap 0.
  finalAmount: toNum(row.finalAmount ?? row.amount),
  paymentMethod: optStr(row.paymentMethod),
  paymentMethodId: null,
  // Metode lama tanpa bukti pilihan peserta: jujur 'Tidak tercatat',
  // bukan 'Lainnya' yang terdengar seperti metode sungguhan.
  paymentMethodLabel: optStr(row.paymentMethodLabel) ?? 'Tidak tercatat',
  // Server selalu mengosongkan paymentProofUrl (C3) — konten bukti bayar
  // diambil lewat getPhoto dengan paymentProofPhotoId.
  paymentProofPhotoId: optStr(row.paymentProofPhotoId),
  paymentProofUrl: '',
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

/** Baris/view Special Offer server → tipe lokal. packageId server
 *  (string Sheet) dipetakan ke id paket legacy numerik lewat
 *  packageIdMap; packageCode dari server jadi cadangan pencocokan. */
export const mapGasSpecialOfferToLocal = (
  row: GasRow,
  pkgIdMap: Map<string, number>,
): SpecialOffer => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  title: toStr(row.title),
  packageId: pkgIdMap.get(toStr(row.packageId)) ?? 0,
  gasPackageId: toStr(row.packageId),
  packageCode: optStr(row.packageCode),
  packageName: optStr(row.packageName),
  normalPrice: row.normalPrice === undefined ? undefined : toNum(row.normalPrice),
  promoPrice: toNum(row.promoPrice),
  endsAt: toStr(row.endsAt),
  claimLimit: toNum(row.claimLimit),
  claimedCount: toNum(row.claimedCount),
  remainingClaims: row.remainingClaims === null || row.remainingClaims === undefined
    ? (toNum(row.claimLimit) > 0 ? Math.max(0, toNum(row.claimLimit) - toNum(row.claimedCount)) : null)
    : toNum(row.remainingClaims),
  blurb: toStr(row.blurb),
  displayTypes: parseSpecialOfferDisplayTypes(toStr(row.displayTypes)),
  popupFrequency: parseSpecialOfferFrequency(toStr(row.popupFrequency)),
  barFrequency: parseSpecialOfferFrequency(toStr(row.barFrequency)),
  isActive: toBool(row.isActive),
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
  category: castOr(item.category, ['BABY', 'KIDS', 'OPEN'] as const, 'KIDS'),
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

/**
 * Baris mentah tabel Winners → Winner. Baris Winners TIDAK membawa
 * nama/nomor peserta (kolom itu hanya ada di Registrations — server hanya
 * menggabungnya di `listWinners`); karena itu mapper ini menerima daftar
 * pendaftaran untuk digabung via registrationId. Tanpa `regs`, nama/nomor
 * kosong — persis itulah yang terjadi di live 2026-12-05: jalur staf
 * (listTable) memetakan mentah-mentah dan menimpa baseline publik yang
 * sudah benar, sehingga kartu Pemenang publik kosong namanya bila profil
 * punya sesi staf.
 */
export const mapGasWinnerToLocal = (row: GasRow, regs: Registration[] = []): Winner => {
  const reg = regs.find((r) => r.id === toStr(row.registrationId))
  return {
    id: toStr(row.id),
    eventId: toNum(row.eventId),
    registrationId: toStr(row.registrationId),
    childFullName: reg?.childFullName ?? '',
    participantNumber: reg?.participantNumber,
    category: reg?.category,
    instagramHandle: reg?.instagramHandle ?? '',
    ageDisplay: reg?.ageDisplay ?? '',
    domicile: reg?.domicile ?? '',
    selectedPhotoId: optStr(row.selectedPhotoId) ?? null,
    prizeId: optStr(row.prizeId) ? gasIdToNumber(row.prizeId) : null,
    awardGroup: castOr(
      row.awardGroup,
      ['MAIN_CATEGORY', 'GIVEAWAY_LUCKY', 'GOLDEN_TICKET', 'VOUCHER_EXTRA'] as const,
      'MAIN_CATEGORY',
    ),
    categoryScope: castOr(row.categoryScope, ['BABY', 'KIDS', 'OPEN', 'ALL'] as const, 'ALL'),
    awardTitle: toStr(row.awardTitle),
    cashPrize: toNum(row.cashPrize),
    prizeChoice: row.prizeChoice === 'TROPHY' ? 'TROPHY' : row.prizeChoice === 'CASH' ? 'CASH' : undefined,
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
  }
}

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
    // Uji live 2026-12-05: server listWinners MENGIRIM childFullName /
    // participantNumber / category (actionListWinners menggabung dari
    // Registrations), tapi mapper ini dulu membuang ketiganya — halaman
    // Pemenang publik merender baris nama kosong dan tidak pernah
    // menampilkan nomor peserta, padahal datanya ada. Bawa ketiganya
    // (fallback ke pendaftaran Galeri yang cocok bila item tidak
    // membawanya — mis. pemenang tanpa baris Registrations).
    childFullName: toStr(item.childFullName) || reg?.childFullName || '',
    participantNumber: item.participantNumber === '' || item.participantNumber === null || item.participantNumber === undefined
      ? reg?.participantNumber
      : toNum(item.participantNumber),
    category: castOr(item.category, ['BABY', 'KIDS', 'OPEN'] as const, reg?.category ?? 'KIDS'),
    // C10: id foto pemenang (dipakai PhotoImg via getPhoto; fallback =
    // foto pertama pendaftaran bila selectedPhotoId kosong).
    selectedPhotoId: optStr(item.selectedPhotoId) ?? optStr(item.photoId) ?? null,
    selectedPhotoUrl: '',
    prizeId: null,
    awardGroup: castOr(
      item.awardGroup,
      ['MAIN_CATEGORY', 'GIVEAWAY_LUCKY', 'GOLDEN_TICKET', 'VOUCHER_EXTRA'] as const,
      'MAIN_CATEGORY',
    ),
    categoryScope: castOr(item.categoryScope, ['BABY', 'KIDS', 'OPEN', 'ALL'] as const, 'ALL'),
    awardTitle: toStr(item.awardTitle),
    cashPrize: toNum(item.cashPrize),
    trophyType: item.trophyType ? (toStr(item.trophyType) as TrophyType) : undefined,
    fulfillmentStatus: 'PENDING',
    trackingNumber: '',
    shippingAddress: '',
    paymentAccount: '',
    createdAt: '',
  }
}

// --- Lokal → GAS (untuk upsertRow / aksi tulis) ----------------------------

/** `ContestEvent` live → baris Sheet Events (OM-20: kirim nilai form
 *  apa adanya — waNumber/igHandle/termsText/criteriaText dari event,
 *  BUKAN konstanta OFFICIAL_WA/REQUIREMENTS). */
export const eventToGasRow = (e: ContestEvent): GasRow => ({
  id: e.id,
  eventNumber: e.eventNumber,
  title: canonicalEventTitle(e.eventNumber, e.title),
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
  waNumber: e.waNumber ?? '',
  igHandle: e.igHandle ?? '',
  termsText: (e.termsText ?? []).join('\n'),
  criteriaText: (e.criteriaText ?? []).join('\n'),
  createdAt: e.createdAt,
  enabledCategories: enabledCategoriesOf(e).join(','),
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
  scope: p.categoryScope === 'BABY' ? 'Baby' : p.categoryScope === 'KIDS' ? 'Kids' : p.categoryScope === 'OPEN' ? 'Open' : 'Semua',
  groupName: p.awardGroup === 'GIVEAWAY_LUCKY' ? 'Giveaway' : 'Utama',
  sortOrder: p.sortOrder,
  medalMaterial: p.prizeType === 'MEDALI' ? (p.typeDetail ?? '') : '',
  medalFinish: '',
  goldGrams: p.goldGrams ?? '',
  slotCount: p.slotCount ?? '',
  categories: p.categories ?? '',
  swapTrophyText: p.swapTrophyText ?? '',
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
  sortOrder: m.sortOrder,
})

/** `CostItem` live → baris Sheet CostItems (`id` + `prizeId` dikembalikan
 *  ke id Sheet asli lewat `resolveGasId` — `prizeId` menunjuk hadiah
 *  Sheet, bukan hash live; enum → label Sheet,
 *  `purchaseUrl` → `purchaseLink`; OM-2: kolom `unitBasis`/`gramsPerUnit`
 *  /`totalCost` kini dikirim (server menyimpan ketiganya). */
export const costItemToGasRow = (c: CostItem): GasRow => ({
  id: resolveGasId('CostItems', c.id),
  eventId: c.eventId,
  name: c.name,
  category: gasCategoryFromCostCategory(c.category),
  quantity: c.quantity,
  unitCost: c.unitCost,
  unitBasis: c.unitBasis ?? 'PER_UNIT',
  gramsPerUnit: c.gramsPerUnit ?? '',
  totalCost: costItemTotal(c),
  status: gasStatusFromCostStatus(c.status),
  purchaseLink: c.purchaseUrl ?? '',
  purchaseImageUrl: c.purchaseImageUrl ?? '',
  notes: c.notes ?? '',
  prizeId: c.prizeId === undefined ? '' : resolveGasId('Prizes', c.prizeId),
  qtyBasis: c.qtyBasis ?? '',
  qtyManual: c.qtyManual ? true : '',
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
  // OC-13: status aktif ikut dikirim (server menyimpannya di kolom isActive).
  isActive: a.isActive,
})

export const faqItemToGasRow = (f: FaqItem): GasRow => ({
  id: f.id,
  eventId: f.eventId,
  question: f.question,
  answer: f.answer,
  sortOrder: f.sortOrder,
  // OM-37: status aktif ikut dikirim (server menyimpannya di kolom isActive).
  isActive: f.isActive,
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
  mediaType: t.mediaType ?? '',
  mediaFileId: t.mediaFileId ?? '',
  postUrl: t.postUrl ?? '',
  registrationId: t.registrationId ?? '',
})

export const homeSlideToGasRow = (s: HomeSlide): GasRow => ({
  id: s.id,
  eventId: s.eventId,
  imageKey: s.imageKey,
  imageUrl: s.imageUrl ?? '',
  alt: s.alt,
  sortOrder: s.sortOrder,
  visible: s.visible,
  // OC-9: status aktif ikut dikirim (server menyimpannya di kolom isActive).
  isActive: s.isActive,
})

/**
 * Baris Sheet Templates → `EventTemplate` live (A2): `layoutConfig`
 * disimpan sebagai JSON di kolom layoutConfig (photoBox + texts +
 * gridArea — termasuk layer photopea bila ada). Baris tanpa layoutConfig
 * yang bisa diparse dilewati (null) supaya template rusak tidak merusak
 * seluruh hidrasi.
 */
export const mapGasTemplateToLocal = (row: GasRow): EventTemplate | null => {
  let layoutConfig: LayoutConfig | null = null
  try {
    const parsed: unknown = JSON.parse(toStr(row.layoutConfig))
    if (parsed && typeof parsed === 'object') layoutConfig = parsed as LayoutConfig
  } catch {
    layoutConfig = null
  }
  if (!layoutConfig) return null
  // Kompatibilitas mundur (restruktur varian 2026-12-06): baris lama
  // PARTICIPANT_FRAME_PINK (tipe ke-16, dihapus) dipetakan menjadi
  // PARTICIPANT_FRAME dengan desain aktif 'pink' — event lama yang sudah
  // punya baris pink tersimpan tetap generate pink tanpa perubahan data.
  const rawType = toStr(row.templateType)
  if (rawType === 'PARTICIPANT_FRAME_PINK') {
    layoutConfig = { ...layoutConfig, designId: layoutConfig.designId ?? 'pink' }
  }
  return {
    id: toStr(row.id),
    eventId: toNum(row.eventId),
    templateType: castOr(
      rawType === 'PARTICIPANT_FRAME_PINK' ? 'PARTICIPANT_FRAME' : rawType,
      ['PARTICIPANT_FRAME', 'WINNER_SINGLE_FRAME', 'GRID_20_GOLDEN_TICKET', 'GRID_20_VOUCHER', 'E_CERTIFICATE', 'TROPHY_STICKER_1_LEG', 'TROPHY_STICKER_2_LEGS', 'TROPHY_STICKER_4_LEGS', 'TEASER_OPENING', 'MAIN_BANNER', 'TERMS_SLIDE', 'CRITERIA_SLIDE', 'ANTI_ZONK_POSTER', 'GIVEAWAY_POSTER', 'CLOSE_BANNER'] as const,
      'PARTICIPANT_FRAME',
    ),
    canvasWidth: toNum(row.canvasWidth, 1254) || 1254,
    canvasHeight: toNum(row.canvasHeight, 1254) || 1254,
    layoutConfig,
    updatedAt: '',
  }
}

/** `EventTemplate` live → baris Sheet Templates (A2): layoutConfig
 *  diserialisasi ke JSON (satu-satunya kolom penyimpanan desain). */
export const templateToGasRow = (t: EventTemplate): GasRow => ({
  id: t.id,
  eventId: t.eventId,
  templateType: t.templateType,
  canvasWidth: t.canvasWidth,
  canvasHeight: t.canvasHeight,
  layoutConfig: JSON.stringify(t.layoutConfig),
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
  /** Peran efektif yang dimuat server (bootstrap); penanda cache-first
   *  memakai ini, bukan peran pemanggil yang bisa basi sesudah login. */
  role?: 'OWNER' | 'ADMIN' | 'PUBLIC'
}

interface GasEventDetail {
  event: GasRow
  packages: GasRow[]
  prizes: GasRow[]
  paymentMethods: GasRow[]
  faqItems: GasRow[]
  homeSlides: GasRow[]
  /** M8 — ringkasan server (top-level getEvent, bukan di dalam event). */
  stats?: { totalRegistrations?: unknown; approvedCount?: unknown }
  totalCashPrizes?: unknown
  prizeCashBreakdown?: unknown
  couponCost?: unknown
  totalPrizeValue?: unknown
  /** Special Offer live event ini (backend baru; lama: tidak ada). */
  specialOffers?: GasRow[]
}

/**
 * Sumber data hidrasi yang sudah diambil dari GAS — bentuk yang sama
 * untuk aksi bootstrap satu panggilan maupun jalur lama banyak panggilan,
 * supaya pemetaan ke state lokal hanya ada SATU (tidak bisa beda hasil).
 */
/** Baris JudgingMarks server → tanda funnel lokal (staf saja). */
export const mapGasJudgingMarkToLocal = (row: GasRow): JudgingMark => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  category: castOr(row.category, ['BABY', 'KIDS', 'OPEN'] as const, 'KIDS'),
  registrationId: toStr(row.registrationId),
  photoId: toStr(row.photoId),
  round: Math.max(1, toNum(row.round, 1)),
  eliminated: toBool(row.eliminated, false),
  isCandidate: toBool(row.isCandidate, false),
  ...(row.score === '' || row.score === null || row.score === undefined
    ? {}
    : { score: toNum(row.score) }),
  updatedBy: optStr(row.updatedBy),
  updatedAt: optStr(row.updatedAt),
})

/** Baris PackageUpgrades server → pengajuan upgrade lokal (staf saja).
 *  Id paket server dipetakan ke id lokal numerik lewat packageIdMap. */
export const mapGasPackageUpgradeToLocal = (
  row: GasRow,
  packageIdMap: Map<string, number>,
): PackageUpgrade => ({
  id: toStr(row.id),
  eventId: toNum(row.eventId),
  registrationId: toStr(row.registrationId),
  fromPackageId: packageIdMap.get(toStr(row.fromPackageId)) ?? 0,
  fromPackageName: toStr(row.fromPackageName),
  toPackageId: packageIdMap.get(toStr(row.toPackageId)) ?? 0,
  toPackageName: toStr(row.toPackageName),
  fromAmount: toNum(row.fromAmount),
  toAmount: toNum(row.toAmount),
  amountDue: toNum(row.amountDue),
  paidBefore: toNum(row.paidBefore),
  discountKept: toNum(row.discountKept),
  proofPhotoId: optStr(row.proofPhotoId),
  pendingPhotoIds: toStr(row.photoIds).split(',').filter(Boolean),
  paymentMethodLabel: optStr(row.paymentMethodLabel),
  status: castOr(row.status, ['PENDING', 'APPROVED', 'REJECTED'] as const, 'PENDING'),
  rejectionReason: optStr(row.rejectionReason),
  createdAt: toStr(row.createdAt),
  decidedBy: optStr(row.decidedBy),
  decidedAt: optStr(row.decidedAt),
})

interface HydrationSource {
  hasSession: boolean
  eventDetails: GasEventDetail[]
  gallery: { items?: GasRow[] }
  testimonials: { items?: GasRow[] }
  winners: { winners?: GasRow[]; announced?: boolean }
  announcements: { items?: GasRow[] }
  announcedWinners: { events?: GasRow[]; winners?: GasRow[] } | null
  /** Item pendaftaran lengkap staf; null = bentuk tak terduga (baseline dipertahankan). */
  staffRegistrations: GasRow[] | null
  staffTables: Record<string, GasRow[] | undefined> | null
  ownerTables: Record<string, GasRow[] | undefined> | null
}

function buildHydration(source: HydrationSource, role?: 'OWNER' | 'ADMIN' | null): GasHydration {
  const hasSession = source.hasSession
  const detailRows = source.eventDetails

  const events: ContestEvent[] = []
  const catalogPackages: CatalogPackage[] = []
  const prizes: Prize[] = []
  const paymentMethods: PaymentMethodItem[] = []
  let faqItems: FaqItem[] = []
  const homeSlides: HomeSlide[] = []
  let specialOffers: SpecialOffer[] = []
  let judgingMarks: JudgingMark[] = []
  let packageUpgrades: PackageUpgrade[] = []
  const packageIdMap = new Map<string, number>()
  for (const detail of detailRows) {
    const evId = toNum(detail.event.id)
    const legacyPackages = (detail.packages ?? []).map((p, i) => {
      const numericId = evId * 100 + i + 1
      packageIdMap.set(toStr(p.id), numericId)
      return mapGasPackageToLegacy(p, numericId)
    })
    const mappedEvent = mapGasEventToLocal(detail.event)
    // M8: ringkasan server (stats + total tunai + nilai kupon) menempel ke
    // event — dipakai Beranda + Keuangan tanpa memuat tabel staf.
    const stats = (detail.stats ?? {}) as Record<string, unknown>
    if (stats.totalRegistrations !== undefined) mappedEvent.totalRegistrations = toNum(stats.totalRegistrations)
    if (stats.approvedCount !== undefined) mappedEvent.approvedCount = toNum(stats.approvedCount)
    if (stats.winnerCount !== undefined) mappedEvent.winnerCount = toNum(stats.winnerCount)
    if (detail.totalCashPrizes !== undefined) mappedEvent.totalCashPrizes = toNum(detail.totalCashPrizes)
    if (Array.isArray(detail.prizeCashBreakdown)) {
      mappedEvent.prizeCashBreakdown = (detail.prizeCashBreakdown as GasRow[]).map((b) => ({
        prizeId: b.prizeId as string | number,
        name: toStr(b.name),
        cashPerSlot: toNum(b.cashPerSlot),
        slots: toNum(b.slots),
        totalCash: toNum(b.totalCash),
      }))
    }
    if (detail.couponCost !== undefined) mappedEvent.couponCost = toNum(detail.couponCost)
    if (detail.totalPrizeValue !== undefined) mappedEvent.totalPrizeValue = toNum(detail.totalPrizeValue)
    events.push({ ...mappedEvent, packages: legacyPackages, templates: [] })
    catalogPackages.push(...(detail.packages ?? []).map(mapGasPackageToCatalog))
    prizes.push(...(detail.prizes ?? []).map(mapGasPrizeToLocal))
    paymentMethods.push(...(detail.paymentMethods ?? []).map(mapGasPaymentMethodToLocal))
    faqItems.push(...(detail.faqItems ?? []).map(mapGasFaqItemToLocal))
    homeSlides.push(...(detail.homeSlides ?? []).map(mapGasHomeSlideToLocal))
    // Promo live publik per event (backend lama tidak mengirim → kosong).
    specialOffers.push(...(detail.specialOffers ?? []).map((o) => mapGasSpecialOfferToLocal(o, packageIdMap)))
  }

  const openEvent = events.find((e) => e.status === 'OPEN') ?? events[0]
  const eventId = openEvent?.id ?? 0

  // Fallback builtin live: sheet HomeSlides GAS masih kosong
  // (crosscheck-live.json gasHomeSlides: []) — live selalu menampilkan
  // 3 slide builtin (public/slides/*.webp), jadi hydrate pun demikian.
  // Bila GAS sudah berisi slide, yang dipakai tetap data GAS.
  if (homeSlides.length === 0 && eventId > 0) homeSlides.push(...makeHomeSlides(eventId))

  const gallery = source.gallery
  const listTestimonialsRes = source.testimonials
  const winnersRes = source.winners
  const listAnnouncementsRes = source.announcements
  // Baseline publik (hanya APPROVED / aktif / terlihat). Staf di bawah
  // menimpa ketiganya dengan isi listTable lengkap bila sesi staf ada.
  let testimonials = (listTestimonialsRes.items ?? []).map(mapGasTestimonialToLocal)
  let announcements = (listAnnouncementsRes.items ?? []).map(mapGasAnnouncementToLocal)

  let registrations: Registration[] = (gallery.items ?? []).map((g) =>
    mapGasGalleryItemToLocal(g, packageIdMap, eventId),
  )
  let winners: Winner[] = (winnersRes.winners ?? []).map((w) =>
    mapGasWinnerListItemToLocal(w, eventId, registrations),
  )
  // Uji live 2026-12-05: hidrasi publik hanya memuat SATU event (OPEN)
  // beserta pemenangnya — event ANNOUNCED yang bukan OPEN (mis. Event Ke-2
  // saat Event Ke-1 OPEN) tidak pernah sampai ke state, jadi pengunjung
  // tanpa sesi staf melihat halaman Pemenang kosong. Muat pemenang semua
  // event yang sudah diumumkan lewat aksi publik dan gabung ke state
  // (event + pemenang; dedupe terhadap baseline di atas).
  if (!hasSession && source.announcedWinners) {
    const ann = source.announcedWinners
    {
      // Review 2026-12-10: event TEST yang sudah diumumkan (judul TEST)
      // TIDAK boleh masuk state publik — pemenang/judulnya bukan data
      // publik. Hanya event non-TEST yang digabung ke state.
      const keptAnnouncedIds = new Set<number>()
      for (const evRow of ann.events ?? []) {
        if (isTestEventTitle(toStr(evRow.title))) continue
        keptAnnouncedIds.add(toNum(evRow.id))
        if (!events.some((e) => e.id === toNum(evRow.id))) {
          events.push({ ...mapGasEventToLocal(evRow), packages: [], templates: [] })
        }
      }
      const knownWinnerIds = new Set(winners.map((w) => w.id))
      for (const item of ann.winners ?? []) {
        if (!keptAnnouncedIds.has(toNum(item.eventId))) continue
        const mapped = mapGasWinnerListItemToLocal(item, toNum(item.eventId), registrations)
        if (!knownWinnerIds.has(mapped.id)) {
          winners.push(mapped)
          knownWinnerIds.add(mapped.id)
        }
      }
    }
  }
  let staffUsers: StaffUser[] = []
  let costItems: CostItem[] = []
  let eventCoupons: EventCoupon[] = []
  let auditLog: AppState['auditLog'] | undefined
  let userHasPassword = new Map<string, boolean>()

  if (hasSession) {
    // Pendaftaran lengkap per event (listRegistrations menyaring per event).
    // Bila jawabannya tidak membawa `items` (bentuk tak terduga / mock),
    // baseline galeri publik dipertahankan — jangan timpa dengan kosong.
    if (Array.isArray(source.staffRegistrations)) {
      registrations = source.staffRegistrations.map((r) =>
        mapGasRegistrationToLocal(r, (r.photos as GasRow[] | undefined) ?? [], packageIdMap),
      )
    }
    // Tabel staf lengkap (semua status — termasuk slide tersembunyi,
    // testimoni PENDING, pengumuman/FAQ tidak aktif) — OC-9/OC-10/
    // OC-12/OC-13: lewat listTable, bukan aksi publik yang menyaring.
    // Templates ikut (A2). Kegagalan satu tabel di sini tidak boleh
    // meruntuhkan hidrasi — baseline publik di atas tetap dipakai; begitu
    // pula jawaban tanpa `items` (bentuk tak terduga) tidak menimpa baseline.
    if (source.staffTables) {
      const winRows = { items: source.staffTables.Winners }
      const slideRows = { items: source.staffTables.HomeSlides }
      const testiRows = { items: source.staffTables.Testimonials }
      const annRows = { items: source.staffTables.Announcements }
      const faqRows = { items: source.staffTables.FaqItems }
      const templateRows = { items: source.staffTables.Templates }
      const offerRows = { items: source.staffTables.SpecialOffers }
      const judgingRows = { items: source.staffTables.JudgingMarks }
      const upgradeRows = { items: source.staffTables.PackageUpgrades }
      if (Array.isArray(winRows.items)) {
        // Uji live 2026-12-05: baris Winners mentah tidak membawa nama/
        // nomor — gabung dari pendaftaran lengkap staf (allRegs) supaya
        // kartu Pemenang publik tetap menampilkan nama walau profil punya
        // sesi staf (jalur ini menimpa baseline publik).
        winners = (winRows.items ?? []).map((r) => mapGasWinnerToLocal(r, registrations))
        // OM-3: usageCount hadiah dihitung dari Winners (bukan kolom Sheet
        // yang selalu 0 setelah hydrate) — dipakai guard hapus hadiah.
        for (const p of prizes) {
          p.usageCount = winners.filter((w) => w.prizeId === p.id).length
        }
      }
      const staffSlides = Array.isArray(slideRows.items) ? (slideRows.items ?? []).map(mapGasHomeSlideToLocal) : []
      if (staffSlides.length > 0) {
        homeSlides.length = 0
        homeSlides.push(...staffSlides)
      }
      if (Array.isArray(testiRows.items)) testimonials = (testiRows.items ?? []).map(mapGasTestimonialToLocal)
      if (Array.isArray(annRows.items)) announcements = (annRows.items ?? []).map(mapGasAnnouncementToLocal)
      if (Array.isArray(faqRows.items)) faqItems = (faqRows.items ?? []).map(mapGasFaqItemToLocal)
      // Staf/Owner: semua promo (termasuk nonaktif/kedaluwarsa) untuk
      // pengelolaan di menu Paket; menimpa daftar live publik.
      if (Array.isArray(offerRows.items)) {
        specialOffers = (offerRows.items ?? []).map((o) => mapGasSpecialOfferToLocal(o, packageIdMap))
      }
      // Tanda funnel penjurian (staf saja — publik tidak pernah menerima).
      if (Array.isArray(judgingRows.items)) {
        judgingMarks = (judgingRows.items ?? []).map(mapGasJudgingMarkToLocal)
      }
      // Pengajuan upgrade paket (staf saja — publik tidak pernah menerima).
      if (Array.isArray(upgradeRows.items)) {
        packageUpgrades = (upgradeRows.items ?? []).map((r) => mapGasPackageUpgradeToLocal(r, packageIdMap))
      }
      // A2: template dari GAS (layoutConfig JSON) menempel ke event-nya.
      const gasTemplates = (templateRows.items ?? [])
        .map(mapGasTemplateToLocal)
        .filter((t): t is EventTemplate => t !== null)
      for (const ev of events) {
        const mine = gasTemplates.filter((t) => t.eventId === ev.id)
        if (mine.length > 0) ev.templates = mine
      }
    }
    // MA-1/OM-36 — RBAC hidrasi: tabel OWNER-only (Users, CostItems,
    // Coupons) HANYA dimuat bila peran yang masuk adalah OWNER. Admin
    // yang memanggil listTable OWNER-only ditolak server dan menggagalkan
    // seluruh hidrasi — karena itu jangan pernah dipanggil untuk Admin.
    if (role === 'OWNER' && source.ownerTables) {
      const userRows = { items: source.ownerTables.Users }
      const costRows = { items: source.ownerTables.CostItems }
      const couponRows = { items: source.ownerTables.Coupons }
      staffUsers = (userRows.items ?? []).map(mapGasStaffUserToLocal)
      // Server mengirim hasPassword (bukan hash) — status kata sandi asli,
      // bukan selalu false seperti sebelumnya (semua akun tampak tanpa
      // kata sandi / hanya Google).
      userHasPassword = new Map((userRows.items ?? []).map((r) => [toStr(r.id), toBool(r.hasPassword)]))
      // Audit server (terbaru) — tanpa ini halaman Audit hanya berisi
      // catatan lokal basi perangkat ini. Backend lama tanpa AuditLogs:
      // auditLog tetap undefined -> catatan lokal dipertahankan.
      if (Array.isArray(source.ownerTables.AuditLogs)) {
        const seenAudit = new Set<string>()
        auditLog = source.ownerTables.AuditLogs
          .map((r) => ({
            id: toStr(r.id), at: toStr(r.at), actor: toStr(r.actor),
            action: toStr(r.action), detail: toStr(r.detail),
          }))
          .filter((a) => a.id && !seenAudit.has(a.id) && (seenAudit.add(a.id), true))
          .sort((a, b) => String(a.at).localeCompare(String(b.at)))
          .slice(-200)
      }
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
  }

  // Dedupe FAQ di hidrasi (akar triplikasi — lihat dedupeFaqItems):
  // baris yang sama persis dalam satu event (mis. seed ganda) dibuang
  // sebelum masuk state; salinan antar-event tetap ada (per-event) dan
  // disaring di Beranda via publicFaqItemsForEvent.
  faqItems = dedupeFaqItems(faqItems)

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
      announcements,
      faqItems,
      // Hotfix Beranda blank: Beranda live membaca `state.faqs`, bukan
      // `faqItems` — sinkronkan keduanya supaya FAQ GAS tampil di Beranda.
      faqs: faqItems,
      testimonials,
      homeSlides,
      specialOffers,
      judgingMarks,
      packageUpgrades,
      staffUsers,
      // Hash tidak pernah dikirim; hasPassword dari server (publicUser_).
      users: staffUsers.map((u) => ({
        id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.active,
        hasPassword: userHasPassword.get(u.id) ?? false,
      })),
      ...(auditLog ? { auditLog } : {}),
      coupons: [],
      activeEventId: eventId,
    },
  }
}

/** Jalur hidrasi lama (banyak panggilan) — fallback bila backend belum
 *  punya aksi bootstrap. Loop per-event diparalelkan (percepatan muat
 *  2026-12-11): getEvent dan listRegistrations semua event start
 *  bersamaan, urutan hasil tetap urutan event. */
async function loadGasStateLegacy(
  role: 'OWNER' | 'ADMIN' | null | undefined,
  hasSession: boolean,
): Promise<GasHydration> {
  // Staf: semua event lewat listTable; publik: hanya event OPEN (getEvent).
  // Belum ada event sama sekali (instalasi resmi baru) adalah state
  // kosong yang valid, bukan error: staf melihat tabel Events kosong,
  // publik menerima "Event tidak ditemukan" dari getEvent tanpa id.
  // Keduanya menghasilkan detailRows=[] (events=[], activeEventId=0)
  // dan baseline publik kosong — jangan panggil aksi per-event dengan
  // eventId 0. Tabel staf/Owner di bawah tetap dimuat supaya Owner bisa
  // masuk dan membuat event pertama; pemenang terumumkan (publik) juga
  // tetap dicoba karena event lama bisa sudah diumumkan walau tidak ada
  // event OPEN.
  const eventRows: GasRow[] = hasSession
    ? (await gas<{ items: GasRow[] }>('listTable', { table: 'Events' }, { withSession: true })).items ?? []
    : []
  let detailRows: GasEventDetail[]
  if (eventRows.length > 0) {
    detailRows = await Promise.all(eventRows.map((evRow) => gas<GasEventDetail>('getEvent', { eventId: toNum(evRow.id) })))
  } else {
    // Tabel Events kosong (staf) / publik: pastikan lewat getEvent tanpa
    // id — hanya "Event tidak ditemukan" yang berarti memang belum ada
    // event; error lain tetap dilempar sebagai kegagalan hidrasi.
    try {
      detailRows = [await gas<GasEventDetail>('getEvent', {})]
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (!/event tidak ditemukan/i.test(message)) throw e
      detailRows = []
    }
  }
  const openDetail = detailRows.find((d) => d.event?.status === 'OPEN') ?? detailRows[0]
  const eventId = toNum(openDetail?.event?.id)
  const [gallery, testimonials, winners, announcements] = detailRows.length === 0
    ? [{ items: [] }, { items: [] }, { winners: [], announced: false }, { items: [] }]
    : await Promise.all([
        gas<{ items: GasRow[] }>('listGallery', { eventId }),
        gas<{ items: GasRow[] }>('listTestimonials', { eventId }),
        gas<{ winners: GasRow[]; announced: boolean }>('listWinners', { eventId }),
        gas<{ items: GasRow[] }>('listAnnouncements', { eventId }),
      ])
  let announcedWinners: HydrationSource['announcedWinners'] = null
  if (!hasSession) {
    try {
      announcedWinners = await gas<{ events: GasRow[]; winners: GasRow[] }>('listAnnouncedWinners', {})
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[gas] gagal memuat pemenang yang sudah diumumkan, memakai baseline publik:', e)
    }
  }
  let staffRegistrations: GasRow[] | null = null
  let staffTables: HydrationSource['staffTables'] = null
  let ownerTables: HydrationSource['ownerTables'] = null
  if (hasSession) {
    const perEvent = await Promise.all(detailRows.map((d) =>
      gas<{ items: GasRow[] }>('listRegistrations', { eventId: toNum(d.event.id) }, { withSession: true }),
    ))
    // Bila ada jawaban tanpa `items` (bentuk tak terduga / mock), baseline
    // galeri publik dipertahankan — jangan timpa dengan kosong.
    if (perEvent.every((r) => Array.isArray(r.items))) {
      staffRegistrations = perEvent.flatMap((r) => r.items ?? [])
    }
    try {
      const [winRows, slideRows, testiRows, annRows, faqRows, templateRows, offerRows, judgingRows, upgradeRows] = await Promise.all([
        gas<{ items: GasRow[] }>('listTable', { table: 'Winners' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'HomeSlides' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'Testimonials' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'Announcements' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'FaqItems' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'Templates' }, { withSession: true }),
        // Backend lama menolak tabel ini — jangan gagalkan tabel staf lain.
        gas<{ items: GasRow[] }>('listTable', { table: 'SpecialOffers' }, { withSession: true })
          .catch(() => ({ items: undefined as GasRow[] | undefined })),
        gas<{ items: GasRow[] }>('listTable', { table: 'JudgingMarks' }, { withSession: true })
          .catch(() => ({ items: undefined as GasRow[] | undefined })),
        gas<{ items: GasRow[] }>('listTable', { table: 'PackageUpgrades' }, { withSession: true })
          .catch(() => ({ items: undefined as GasRow[] | undefined })),
      ])
      staffTables = {
        Winners: winRows.items, HomeSlides: slideRows.items, Testimonials: testiRows.items,
        Announcements: annRows.items, FaqItems: faqRows.items, Templates: templateRows.items,
        SpecialOffers: offerRows.items,
        JudgingMarks: judgingRows.items,
        PackageUpgrades: upgradeRows.items,
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[gas] gagal memuat tabel staf lengkap, memakai baseline publik:', e)
    }
    // MA-1/OM-36 — RBAC hidrasi: tabel OWNER-only HANYA dimuat bila peran
    // yang masuk OWNER (Admin ditolak server dan menggagalkan hidrasi).
    if (role === 'OWNER') {
      const [userRows, costRows, couponRows, auditRows] = await Promise.all([
        gas<{ items: GasRow[] }>('listTable', { table: 'Users' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'CostItems' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'Coupons' }, { withSession: true }),
        gas<{ items: GasRow[] }>('listTable', { table: 'AuditLogs' }, { withSession: true })
          .catch(() => ({ items: undefined as GasRow[] | undefined })),
      ])
      ownerTables = { Users: userRows.items, CostItems: costRows.items, Coupons: couponRows.items, AuditLogs: auditRows.items }
    }
  }
  return buildHydration({
    hasSession, eventDetails: detailRows, gallery, testimonials, winners, announcements,
    announcedWinners, staffRegistrations, staffTables, ownerTables,
  }, role)
}

interface GasBootstrapReply {
  bootstrapVersion?: number
  role?: string
  eventDetails?: GasEventDetail[]
  gallery?: { items?: GasRow[] }
  testimonials?: { items?: GasRow[] }
  winners?: { winners?: GasRow[]; announced?: boolean }
  announcements?: { items?: GasRow[] }
  announcedWinners?: { events?: GasRow[]; winners?: GasRow[] }
  staff?: { registrations?: GasRow[]; tables?: Record<string, GasRow[]> }
  ownerTables?: Record<string, GasRow[]>
}

/** Satu panggilan bootstrap (backend baru). Bentuk/peran jawaban divalidasi
 *  ketat: peran harus sama persis dengan sesi yang dikirim — jawaban
 *  publik untuk sesi staf (atau sebaliknya) ditolak, bukan diterima
 *  diam-diam, supaya data staf tidak pernah tampil/sembunyi salah peran. */
async function loadGasStateBootstrap(
  role: 'OWNER' | 'ADMIN' | null | undefined,
  hasSession: boolean,
): Promise<GasHydration> {
  const reply = await gas<GasBootstrapReply>('bootstrap', {}, { withSession: hasSession })
  // Peran pemanggil bisa BASI: signIn memanggil gasRefresh dari closure
  // render sebelum login (currentRole masih PUBLIC → role null) padahal
  // sesi Owner baru terpasang. Menolak bootstrap OWNER karenanya membuat
  // fallback lama melewatkan tabel Owner (Coupons/CostItems/Users) —
  // daftar kupon kosong padahal kupon valid di server (bug 2026-12-12).
  // Peran jawaban diturunkan server DARI SESI, jadi itulah kebenaran;
  // peran pemanggil hanya divalidasi bila memang diberikan.
  const replyRole = reply?.role === 'OWNER' || reply?.role === 'ADMIN' ? reply.role : null
  const effectiveRole = hasSession ? (role ?? replyRole) : null
  if (!reply || reply.bootstrapVersion !== 1 ||
      (hasSession ? !replyRole || (role !== null && role !== undefined && reply.role !== role)
                  : reply.role !== 'PUBLIC')) {
    throw new Error('Bootstrap GAS tidak dikenal / peran tidak cocok.')
  }
  // eventDetails KOSONG adalah state valid: backend resmi yang belum
  // punya event sama sekali (instalasi baru) membalas []. Itu bukan
  // kegagalan bootstrap — menolaknya membuat fallback legacy memanggil
  // getEvent yang error "Event tidak ditemukan", lalu seed/cache lokal
  // tampil sebagai event palsu + banner basi. buildHydration menangani
  // daftar kosong (events=[], activeEventId=0).
  if (!Array.isArray(reply.eventDetails) ||
      reply.eventDetails.some((d) => !d || !d.event || d.event.id === undefined)) {
    throw new Error('Bootstrap GAS tanpa detail event.')
  }
  if (!Array.isArray(reply.gallery?.items) || !Array.isArray(reply.testimonials?.items) ||
      !Array.isArray(reply.winners?.winners) || !Array.isArray(reply.announcements?.items)) {
    throw new Error('Bootstrap GAS tanpa baseline publik.')
  }
  let staffRegistrations: GasRow[] | null = null
  let staffTables: HydrationSource['staffTables'] = null
  let ownerTables: HydrationSource['ownerTables'] = null
  if (hasSession) {
    if (!Array.isArray(reply.staff?.registrations) || !reply.staff?.tables) {
      throw new Error('Bootstrap GAS staf tidak lengkap.')
    }
    staffRegistrations = reply.staff.registrations
    staffTables = reply.staff.tables
    if (effectiveRole === 'OWNER') {
      if (!reply.ownerTables || !Array.isArray(reply.ownerTables.Users)) {
        throw new Error('Bootstrap GAS Owner tidak lengkap.')
      }
      ownerTables = reply.ownerTables
    }
  }
  return {
    ...buildHydration({
      hasSession,
      eventDetails: reply.eventDetails,
      gallery: reply.gallery,
      testimonials: reply.testimonials,
      winners: reply.winners,
      announcements: reply.announcements,
      announcedWinners: hasSession ? null : (reply.announcedWinners ?? null),
      staffRegistrations, staffTables, ownerTables,
    }, effectiveRole),
    role: effectiveRole ?? 'PUBLIC',
  }
}

/**
 * Muat seluruh state dari GAS — bootstrap satu panggilan dulu; bila aksi
 * belum ada / gagal (backend lama), fallback ke jalur hidrasi lama yang
 * sudah diparalelkan, jadi frontend aman di-deploy sebelum backend.
 * Pengecualian: sesi kedaluwarsa/tidak aktif TIDAK fallback (jalur lama
 * akan gagal sama dan hanya memperlambat pesan login ulang).
 * @param role peran staf yang sedang masuk (null/undefined = publik) —
 *   MA-1/OM-36: tabel OWNER-only (Users, CostItems, Coupons) HANYA
 *   dimuat bila role === 'OWNER'.
 */
export async function loadGasState(role?: 'OWNER' | 'ADMIN' | null): Promise<GasHydration> {
  // Peta id Sheet dibangun ulang dari nol setiap hydrate supaya entri
  // baris yang sudah dihapus di Sheet tidak tertinggal dan mirror tidak
  // menargetkan id basi.
  gasIdByTable.clear()
  const hasSession = !!getGasSession()
  try {
    return await loadGasStateBootstrap(role, hasSession)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (/sesi|kedaluwarsa|tidak aktif/i.test(message)) throw e
    // eslint-disable-next-line no-console
    console.warn('[gas] bootstrap gagal, fallback hidrasi lama:', e)
    return loadGasStateLegacy(role, hasSession)
  }
}

/**
 * Pulihkan `GeneratedDesign[]` dari metadata tahan-hidrasi (A3):
 * metadata disimpan per file (png + psd terpisah) di assetStore — di sini
 * digabung kembali per desain (templateType + registrationId + variant).
 * Entri yang event-nya tidak ada lagi dilewati; entri tanpa PNG dilewati.
 * Blob yang hilang dibersihkan malas oleh `cleanupOrphanArtwork` di
 * halaman Aset (pemeriksaan IndexedDB bersifat async, tidak bisa di sini).
 */
const restoreGeneratedDesignsFromMeta = (
  metas: GeneratedDesignMeta[],
  events: ContestEvent[],
  validRegistrationIds?: Set<string>,
): GeneratedDesign[] => {
  const byKey = new Map<string, GeneratedDesign>()
  for (const m of metas) {
    if (!events.some((e) => e.id === m.eventId)) continue
    // Sisa hasil generate peserta yang sudah dihapus (2026-12-15):
    // hidrasi staf membawa daftar peserta lengkap — meta yang
    // registrationId-nya tidak ada lagi adalah yatim, buang meta +
    // blob-nya. Hidrasi publik tidak memangkas (daftarnya subset).
    if (validRegistrationIds && m.registrationId && !validRegistrationIds.has(m.registrationId)) {
      removeGeneratedDesignMeta(m.key)
      void deleteArtwork(m.key)
      continue
    }
    const dedupeKey = `${m.templateType}|${m.registrationId ?? ''}|${m.variant ?? ''}`
    const existing = byKey.get(dedupeKey)
    if (existing) {
      if (m.kind === 'png') existing.pngKey = m.key
      else existing.psdKey = m.key
      if (existing.pngKey && existing.psdKey) existing.psdStatus = 'ready'
      if (m.edit && !existing.edit) existing.edit = m.edit
      continue
    }
    byKey.set(dedupeKey, {
      id: m.key,
      eventId: m.eventId,
      registrationId: m.registrationId,
      templateType: m.templateType as TemplateType,
      variant: m.variant,
      title: m.title,
      pngKey: m.kind === 'png' ? m.key : '',
      psdKey: m.kind === 'psd' ? m.key : undefined,
      psdStatus: m.kind === 'psd' ? 'ready' : 'pending',
      ...(m.edit ? { edit: m.edit } : {}),
      createdAt: m.createdAt,
    })
  }
  return [...byKey.values()].filter((d) => d.pngKey)
}

/**
 * Terapkan hasil hydrate ke state lokal. Slice yang hanya ada di GAS
 * diganti; Template dari GAS dipertahankan bila ada (A2) — bila tidak,
 * template lokal / default seed dipakai; notifikasi / laporan uji
 * dikosongkan karena menunjuk ke id lokal yang tidak lagi berlaku setelah
 * hydrate; hasil generate dipulihkan dari metadata lokal (A3).
 */
export const applyGasHydration = (current: AppState, hydrated: GasHydration): AppState => {
  const events = (hydrated.patch.events ?? current.events).map((e) => ({
    ...e,
    templates: e.templates && e.templates.length > 0
      ? e.templates
      : current.events.find((x) => x.id === e.id)?.templates ?? makeTemplates(e.id),
  }))
  // Bug 2026-12-12: patch hidrasi selalu membawa activeEventId = event
  // OPEN pertama, dan refresh latar staf (60 detik) menjalankan hidrasi
  // berulang — pilihan event user (mis. Event Ke-7 TEST) balik sendiri
  // ke Event Ke-1. Pilihan user bertahan selama eventnya masih ada di
  // hasil hidrasi; fallback ke event patch hanya bila pilihan hilang
  // (mis. publik: event TEST memang tidak ikut terhidrasi) atau belum
  // ada pilihan sama sekali.
  const chosenEventId = current.activeEventId != null && events.some((e) => e.id === current.activeEventId)
    ? current.activeEventId
    : hydrated.patch.activeEventId
  return {
    ...current,
    ...hydrated.patch,
    activeEventId: chosenEventId,
    events,
    // Pengaturan Beranda dari server menang (sama di semua perangkat);
    // server kosong -> nilai lokal lama dipertahankan (migrasi: tersimpan
    // ke server saat Owner menyimpan berikutnya).
    homeConfigs: events.map((e) =>
      e.homeConfig
        ? { ...e.homeConfig, eventId: e.id }
        : current.homeConfigs?.find((c) => c.eventId === e.id) ?? defaultHomeConfig(e.id),
    ),
    // Hotfix Beranda blank: `faqs` selalu ikut `faqItems` hasil hidrasi
    // (patch dari sumber lain mungkin hanya membawa `faqItems`).
    faqs: hydrated.patch.faqs ?? hydrated.patch.faqItems ?? current.faqs ?? current.faqItems ?? [],
    notifications: [],
    testReports: [],
    generatedDesigns: restoreGeneratedDesignsFromMeta(
      loadGeneratedDesignMeta(), events,
      hydrated.role === 'OWNER' || hydrated.role === 'ADMIN'
        ? new Set((hydrated.patch.registrations ?? []).map((r) => r.id))
        : undefined,
    ),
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
  /** Special Offer yang dipilih pendaftar (server memvalidasi ulang;
   *  promo vs kupon tidak ditumpuk — potongan lebih besar menang). */
  specialOfferId?: string
  /** Harga promo yang dilihat pendaftar — server menolak berkode
   *  SPECIAL_OFFER_UNAVAILABLE bila berubah/berakhir/habis. */
  expectedPromoPrice?: number
  onError?: (message: string) => void
}

export interface MirrorRegistrationResult {
  ok: boolean
  registrationId?: string
  message?: string
  /** Kode penolakan server (mis. SPECIAL_OFFER_UNAVAILABLE). */
  code?: string
  /** Id foto server sejajar urut foto pendaftaran (undefined bila foto itu
   *  tidak diunggah) — dipakai pemanggil untuk menyamakan id foto lokal
   *  dengan id server (BUG-4/5). */
  serverPhotoIds?: (string | undefined)[]
}

/** Samakan id foto pendaftaran lokal dengan id foto server (sejajar urut
 *  foto; entri tanpa id server dibiarkan). BUG-4/5 (uji live 2026-12-05):
 *  setWinner server memvalidasi selectedPhotoId terhadap tabel
 *  RegistrationPhotos, jadi id lokal (`photo-…`) selalu ditolak
 *  "Foto kemenangan harus milik peserta ini" — pemenang berfoto tidak
 *  pernah bisa ditetapkan di mode GAS sebelum hidrasi ulang (yang memakai
 *  id server lewat mapGasPhotoToLocal). */
export const applyServerPhotoIds = (
  reg: Registration,
  serverPhotoIds?: (string | undefined)[],
): Registration => {
  if (!serverPhotoIds?.length) return reg
  return {
    ...reg,
    photos: reg.photos.map((p, i) => (serverPhotoIds[i] ? { ...p, id: serverPhotoIds[i] as string } : p)),
  }
}

/**
 * Unggah foto-foto pendaftaran lokal (data URL) ke Telegram via GAS, lalu
 * kirim `submitRegistration`. Tidak melakukan apa-apa bila mode GAS mati.
 * C7/C8: validasi sudah dilakukan pemanggil SEBELUM foto diunggah; bila
 * submit gagal, foto yatim dibersihkan lewat `cleanupOrphanPhotos`
 * (best-effort — aksi itu staf-only di server, jadi untuk publik
 * pembersihan gagal diam-diam dan foto tetap bisa dibersihkan staf).
 * Mengembalikan hasil (bukan fire-and-forget) supaya pemanggil hanya
 * menampilkan sukses bila server menjawab ok:true.
 */
export const mirrorRegistrationToGas = async (
  reg: Registration,
  opts: MirrorRegistrationOptions,
): Promise<MirrorRegistrationResult> => {
  if (!isGasEnabled()) return { ok: true }
  try {
    const photoIds: string[] = []
    // BUG-4/5: id foto server sejajar urut foto (undefined bila tidak
    // diunggah) — pemanggil memakainya untuk menyamakan id foto lokal.
    const serverPhotoIds: (string | undefined)[] = []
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
        serverPhotoIds.push(uploaded.photoId)
      } else {
        serverPhotoIds.push(undefined)
      }
    }
    let paymentProofPhotoId: string | undefined
    if (typeof reg.paymentProofUrl === 'string' && reg.paymentProofUrl.indexOf('data:') === 0) {
      const resized = await resizeImageToJpeg(reg.paymentProofUrl)
      const uploaded = await uploadPhotoToGas(resized, {
        caption: `Bukti bayar ${reg.childFullName}`,
        draftId: reg.id,
        childName: reg.childFullName,
        // Bukti bayar → topik tetap "Bukti Transfer" di Telegram (bukan topik peserta).
        isPaymentProof: true,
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
      whatsappNumber: normalizeWa(reg.whatsappNumber),
      photoIds,
      couponCode: opts.couponCode ?? '',
      specialOfferId: opts.specialOfferId ?? '',
      expectedPromoPrice: opts.expectedPromoPrice ?? '',
      // Id lokal numerik hasil hash hidrasi BUKAN id Sheet — kembalikan
      // ke id asli supaya server menemukan metode pilihan peserta
      // (akar metode tercatat 'Lainnya').
      paymentMethodId: reg.paymentMethodId != null && reg.paymentMethodId !== ''
        ? resolveGasId('PaymentMethods', reg.paymentMethodId)
        : '',
      paymentMethodKind: reg.paymentMethod ?? '',
      paymentMethodLabel: reg.paymentMethodLabel ?? '',
      paymentProofPhotoId: paymentProofPhotoId ?? '',
      // draftId yang sama dengan unggahan foto → GAS mengaitkan topik
      // Telegram peserta ini ke baris pendaftaran GAS yang baru dibuat.
      draftId: reg.id,
    })
    // Catat pemetaan id lokal → id GAS supaya mirror verifikasi/hapus
    // berikutnya menargetkan baris Sheet yang benar (tanpa menunggu
    // hidrasi ulang).
    if (submitted?.registrationId) registerGasRegistrationId(reg.id, submitted.registrationId)
    return { ok: true, registrationId: submitted?.registrationId, serverPhotoIds }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Gagal menyinkronkan pendaftaran ke Google Sheets.'
    // C8: submit gagal → bersihkan foto yatim (best-effort, staf-only).
    try {
      await gas('cleanupOrphanPhotos', { draftId: reg.id }, { withSession: true })
    } catch {
      // Abaikan — publik tidak punya sesi; staf bisa membersihkan manual.
    }
    opts.onError?.(message)
    return { ok: false, message, code: (e as { code?: string })?.code }
  }
}

/**
 * Intake manual staf (MA-13/14): sama seperti mirrorRegistrationToGas,
 * tetapi memakai aksi server `submitManualRegistration` (intakeSource
 * ADMIN_MANUAL) + `paymentMethodKind` ('QRIS' | 'Bank' | 'E-Wallet').
 */
export const mirrorManualRegistrationToGas = async (
  reg: Registration,
  opts: MirrorRegistrationOptions & { paymentMethodKind?: string },
): Promise<MirrorRegistrationResult> => {
  if (!isGasEnabled()) return { ok: true }
  try {
    const photoIds: string[] = []
    // BUG-4/5: id foto server sejajar urut foto (lihat mirrorRegistrationToGas).
    const serverPhotoIds: (string | undefined)[] = []
    for (const photo of reg.photos) {
      if (typeof photo.rawPhotoUrl === 'string' && photo.rawPhotoUrl.indexOf('data:') === 0) {
        const resized = await resizeImageToJpeg(photo.rawPhotoUrl)
        const uploaded = await uploadPhotoToGas(resized, {
          caption: `Foto peserta ${reg.childFullName}`,
          photoIndex: photo.photoIndex,
          draftId: reg.id,
          childName: reg.childFullName,
        })
        photoIds.push(uploaded.photoId)
        serverPhotoIds.push(uploaded.photoId)
      } else {
        serverPhotoIds.push(undefined)
      }
    }
    let paymentProofPhotoId: string | undefined
    if (typeof reg.paymentProofUrl === 'string' && reg.paymentProofUrl.indexOf('data:') === 0) {
      const resized = await resizeImageToJpeg(reg.paymentProofUrl)
      const uploaded = await uploadPhotoToGas(resized, {
        caption: `Bukti bayar ${reg.childFullName}`,
        draftId: reg.id,
        childName: reg.childFullName,
        // Bukti bayar → topik tetap "Bukti Transfer" di Telegram (bukan topik peserta).
        isPaymentProof: true,
      })
      paymentProofPhotoId = uploaded.photoId
    }
    const submitted = await gas<{ registrationId: string }>('submitManualRegistration', {
      eventId: reg.eventId,
      packageId: opts.reversePkgMap.get(reg.packageId) ?? reg.packageId,
      childFullName: reg.childFullName,
      twinName: reg.twinName ?? '',
      isTwin: !!reg.isTwin,
      birthDate: reg.birthDate,
      domicile: reg.domicile,
      instagramHandle: reg.instagramHandle,
      whatsappNumber: normalizeWa(reg.whatsappNumber),
      photoIds,
      couponCode: opts.couponCode ?? '',
      specialOfferId: opts.specialOfferId ?? '',
      expectedPromoPrice: opts.expectedPromoPrice ?? '',
      paymentMethodId: reg.paymentMethodId != null && reg.paymentMethodId !== ''
        ? resolveGasId('PaymentMethods', reg.paymentMethodId)
        : '',
      paymentMethodLabel: reg.paymentMethodLabel ?? '',
      paymentMethodKind: opts.paymentMethodKind ?? reg.paymentMethod ?? '',
      paymentProofPhotoId: paymentProofPhotoId ?? '',
      draftId: reg.id,
    }, { withSession: true })
    if (submitted?.registrationId) registerGasRegistrationId(reg.id, submitted.registrationId)
    return { ok: true, registrationId: submitted?.registrationId, serverPhotoIds }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Gagal menyimpan pendaftaran manual ke Google Sheets.'
    try {
      await gas('cleanupOrphanPhotos', { draftId: reg.id }, { withSession: true })
    } catch {
      // Abaikan — pembersihan foto yatim bersifat best-effort.
    }
    opts.onError?.(message)
    return { ok: false, message, code: (e as { code?: string })?.code }
  }
}
