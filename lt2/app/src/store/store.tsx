import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type {
  Announcement, AppState, AppUser, AuditEntry, AutoGenerateJob, CatalogPackage, ContestEvent, CostItem,
  EventCoupon, EventPackage, EventTemplate, FaqItem, FulfillmentStatus, GeneratedDesign, JudgingMark, PackageUpgrade,
  HomeConfig, HomeSlide, ParticipantNotification, PaymentMethod, PaymentMethodItem, Prize, Registration,
  RegistrationStatus, Role, SpecialOffer, StaffSession, StaffUser, Testimonial, TestimonialItem, TestimonialStatus, TestReport, Winner,
} from '../types'
import { createSeedState, makeCatalogPackages, makePackages, makeTemplates } from '../data/seed'
import { DEFAULT_DESCRIPTION, DEFAULT_ENABLED_CATEGORIES, DEFAULT_GIVEAWAY_TITLE, DEFAULT_PAYMENT_INFO, makeDefaultPreset } from '../lib/defaultPreset'
import { buildBackupJson, buildSectionCsv, type ExportSection } from '../lib/exportData'
import { hashPassword, hashRecoveryCode, randomPassword, randomRecoveryCode, randomSalt, verifyPassword } from '../lib/hash'
import { clearGasSession, gas, gasCreateStaffUser as createStaffUserOnGas, gasSetStaffPassword as setStaffPasswordOnGas, getGasSession, getGasSessionExpiry, getTestimonialLink as getTestimonialLinkOnGas, isGasEnabled, isInstagramPostUrl, normalizePostUrl, regenerateTestimonialToken as regenerateTestimonialTokenOnGas, resolveTestimonialToken as resolveTestimonialTokenOnGas, setGasSession } from '../lib/gas'
import {
  announcementToGasRow, applyGasHydration, applyServerPhotoIds, buildPackageIdMap, buildReversePackageIdMap,
  catalogPackageCode, catalogPackageToGasRow, costItemToGasRow, createGasRow, eventCouponToGasRow, eventToGasRow,
  faqItemToGasRow, homeSlideToGasRow, loadGasState, mapGasRegistrationToLocal,
  mirrorManualRegistrationToGas, mirrorRegistrationToGas, paymentMethodToGasRow, prizeToGasRow,
  registerGasWinnerId, resolveGasId, resolveGasRegistrationId, resolveGasWinnerId, templateToGasRow,
  testimonialToGasRow, trophyTypeFromText,
} from '../lib/gasMap'
import { deleteArtwork, removeGeneratedDesignMeta, saveArtwork } from '../lib/assetStore'
import { clearPhotoCache } from '../lib/gasPhoto'
import { removeLocalArchiveMarks } from '../lib/telegramArchive'
import { readAssetAuditLog } from '../lib/assetAudit'
import { defaultSetupProgress, normalizeSetupProgress, SETUP_PROGRESS_STORAGE_KEY, type SetupProgress, type SetupServerFacts } from '../lib/setupWizard'
import type { BatchVerifyResult } from '../lib/batchVerify'
import { localUpgradeInfo, normalizeUpgradeInfo, upgradeAmountDue, upgradeMaxAdditionalPhotos, verifyUpgradeIdentity, type UpgradeInfo } from '../lib/packageUpgrade'
import { eventDeleteConfirmMatches, localEventDeletePreview, type EventDeletePreview, type EventDeleteStep } from '../lib/eventDelete'
import { canonicalEventTitle, eventNumberConflict, isValidEventNumber } from '../lib/eventTitle'
import { adjustLinkedCostQuantities } from '../lib/finance'
import {
  SOP_STATUS_LABELS, canReopenEvent, classifyAge, defaultHomeConfig, enabledCategoriesOf, eventCouponClaimError,
  formatWinnerAddress, isApprovedStatus, isTestEventTitle, migrateRegistrationStatus,
  formatWaDisplay, normalizeHandle, normalizeWa, parseStatusQuery, registrationStatusLabel, resolveWinnerPhoto, staleLockedCouponIds, uid,
  parseEnabledCategories, registrationAgeError, validateBirthDate, validateTestimonial, validateWaNumber, validateWinnerAddress, type WinnerAddressInput as UtilsWinnerAddressInput,
} from '../lib/utils'

const STORAGE_KEY = 'laksha-tuah-studio-v1'
const SCHEMA_VERSION = 4

/** Transisi status peserta yang diizinkan (SOP 5 tahap; tolak hanya dari PENDING_VERIFY). */
const ALLOWED_STATUS_TRANSITIONS: Record<string, RegistrationStatus[]> = {
  PENDING_VERIFY: ['REGISTERED', 'REJECTED'],
  REGISTERED: ['PUBLISHED'],
  PUBLISHED: ['JUDGED'],
  JUDGED: ['FULFILLED'],
  FULFILLED: [],
  REJECTED: [],
}

/** Hasil aksi yang bisa ditolak — UI WAJIB memeriksa `ok` sebelum toast sukses. */
export interface ActionResult { ok: boolean; message: string; code?: string }

/**
 * Validasi pendaftaran di klien — cermin `submitRegistrationInternal_`
 * server (C7): dijalankan SEBELUM foto diunggah, supaya submit yang
 * pasti ditolak tidak meninggalkan foto yatim di Telegram. Pesan error
 * memakai kalimat yang sama dengan server bila memungkinkan. Dipakai
 * submitRegistrationAsync + submitManualRegistrationAsync.
 */
const validateRegistrationInput = (reg: Registration, s: AppState): ActionResult => {
  const event = s.events.find((e) => e.id === reg.eventId)
  if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
  if (event.status !== 'OPEN') return { ok: false, message: 'Pendaftaran sedang ditutup untuk event ini.' }
  const pkg = event.packages.find((p) => p.id === reg.packageId)
  if (!pkg || !pkg.isActive) return { ok: false, message: 'Paket tidak ditemukan atau tidak aktif.' }
  const name = reg.childFullName.trim()
  const ig = reg.instagramHandle.trim()
  const domicile = reg.domicile.trim()
  if (!name) return { ok: false, message: 'Nama anak wajib diisi.' }
  if (name.length > 100) return { ok: false, message: 'Nama anak terlalu panjang (maks. 100 karakter).' }
  if (!ig) return { ok: false, message: 'Instagram orang tua wajib diisi.' }
  if (ig.length > 100) return { ok: false, message: 'Instagram terlalu panjang (maks. 100 karakter).' }
  if (!domicile) return { ok: false, message: 'Domisili wajib diisi.' }
  const wa = validateWaNumber(reg.whatsappNumber)
  if (!wa.ok) return { ok: false, message: wa.message ?? 'Nomor WhatsApp tidak valid.' }
  const bd = validateBirthDate(reg.birthDate)
  if (!bd.ok) return { ok: false, message: bd.message ?? 'Tanggal lahir tidak valid.' }
  const enabled = enabledCategoriesOf(event)
  const age = classifyAge(reg.birthDate, new Date(event.openDate), {
    babyMaxMonths: event.babyMaxMonths, kidsMaxMonths: event.kidsMaxMonths, enabledCategories: enabled,
  })
  const ageError = registrationAgeError(age, enabled)
  if (ageError) return { ok: false, message: ageError }
  // M5: duplikat nama + IG pada event yang sama (selain REJECTED).
  const dupe = s.registrations.find((r) => r.eventId === reg.eventId && r.status !== 'REJECTED'
    && r.childFullName.trim().toLowerCase() === name.toLowerCase()
    && normalizeHandle(r.instagramHandle) === normalizeHandle(ig))
  if (dupe) return { ok: false, message: 'Anak ini sudah terdaftar di event ini dengan Instagram yang sama.' }
  if (reg.photos.length < 1 || reg.photos.length > pkg.photoQuota) {
    return { ok: false, message: `Jumlah foto minimal 1 dan maksimal ${pkg.photoQuota} foto sesuai paket yang dipilih.` }
  }
  return { ok: true, message: 'Valid.' }
}

/** Hitung ulang `linkedCostCount`/`linkedCostTotal` tiap hadiah dari buku
 *  biaya (turunan live: server live menghitungnya dari baris CostItem yang
 *  `prizeId`-nya menunjuk hadiah itu, bukan dari field kaitan di Prize —
 *  lihat actions.ts; `Prize` live tidak punya `linkedCostId`). */
const withLinkedCostCounts = (prizes: Prize[], costItems: CostItem[]): Prize[] =>
  prizes.map((p) => {
    const linked = costItems.filter((c) => c.prizeId === p.id)
    return { ...p, linkedCostCount: linked.length, linkedCostTotal: linked.reduce((sum, c) => sum + c.totalCost, 0) }
  })

export interface WinnerSelection {
  registrationId: string
  photoId: string
  awardGroup: Winner['awardGroup']
  awardTitle: string
  categoryScope: Winner['categoryScope']
  cashPrize: number
  trophyType?: Winner['trophyType']
  /** Hadiah dari Daftar Hadiah (live: number; lt2: string — shim menerima
   *  keduanya, dicocokkan lewat String(id)). Diteruskan ke Winner + mirror
   *  GAS setWinner bila diisi. */
  prizeId?: number | string | null
  /** Catatan pemenang (live) — TIDAK ada fieldnya di Winner lt2, jadi
   *  diterima di tipe ini tapi tidak disimpan (lihat laporan F2 / F1). */
  notes?: string
}

/* ============================================================================
 * TIPE INPUT LIVE (disalin dari store live — lihat laporan F2 untuk adaptasi).
 * ========================================================================== */

/** Hasil aksi yang bisa mengembalikan kode pemulihan sekali tampil: kode
 *  hanya hidup di memori komponen yang menampilkannya, tidak pernah
 *  disimpan ke localStorage/state. */
export type RecoveryResult = ActionResult & { recoveryCode?: string }

export interface PaymentMethodInput {
  /** Live: number. Dilebarkan ke number | string karena id PaymentMethod
   *  lt2 adalah string (uid) — view port tetap mengoper editing.id. */
  id?: number | string
  eventId: number
  methodType: 'QRIS' | 'TRANSFER' | 'EWALLET'
  label: string
  detail?: string
  accountName?: string
  qrisKey?: string | null
  isActive?: boolean
}

export interface PackageInput {
  /** Id paket legacy (number) — cocok dengan EventPackage.id lt2. */
  id?: number
  eventId: number
  packageName: string
  price: number
  photoQuota: number
  groupLabel: string
  icon?: string | null
  trophyText?: string
  benefits: string[]
  sortOrder: number
  isFeatured: boolean
  isActive: boolean
}

export interface CustomWinnerInput {
  eventId: number
  registrationId: string
  awardTitle: string
  /** Live: number | null. Dilebarkan ke number | string | null karena
   *  Prize.id lt2 adalah string — view port mengoper id dari state.prizes. */
  prizeId?: number | string | null
  notes?: string
  /** Foto kemenangan yang dipilih Owner; kosong = foto pertama peserta. */
  selectedPhotoId?: string
}

export interface CouponInput {
  id?: string
  eventId?: number | null
  couponCode: string
  kind: 'GOLDEN_TICKET' | 'VOUCHER'
  discountKind?: 'FIXED' | 'PERCENT' | null
  discountValue: number
  /** Id paket LEGACY (number) — dipetakan shim ke id katalog (string). */
  packageIds?: number[] | null
  usageLimit?: number | null
  expiresAt?: string | null
}

export interface StaffUserInput {
  id?: string
  name: string
  email: string
  role: Exclude<Role, 'PUBLIC'>
  password?: string
}

/** Field formulir alamat pengiriman pemenang (Cek Status) — bentuk LIVE.
 *  BEDA dari WinnerAddressInput di lib/utils.ts lt2 (addressLine vs
 *  streetAddress di sini); view live mengimpor tipe ini dari store. */
export interface WinnerAddressInput {
  recipientName: string
  streetAddress: string
  districtCity: string
  postalCode: string
  recipientPhone: string
}

/** Info pemenang milik peserta itu sendiri dari lookup cocok-persis:
 *  status pengiriman hadiah + alamat terstruktur untuk formulir alamat. */
export interface WinnerInfo {
  awardTitle: string
  /** Foto yang memenangkan predikat utama peserta ini (id foto pendaftaran). */
  selectedPhotoId: string | null
  fulfillmentStatus: string
  trackingNumber: string | null
  /** Status testimoni pemenang ini: '' (belum ada) / PENDING / APPROVED /
   *  HIDDEN — dari lookupRegistration server (mode lokal: dari state). */
  testimonialStatus: string
  addressSubmitted: boolean
  addressLocked: boolean
  addressSubmittedAt: string | null
  address: {
    recipientName: string
    streetAddress: string
    districtCity: string
    postalCode: string
    recipientPhone: string
  } | null
}

/** Satu hasil Cek Status publik dari lookupRegistration server-side.
 *  `testimonialToken` hanya terisi bila hasil berasal dari resolve magic
 *  link — token inilah yang membuka form testimoni (tanpanya form tidak
 *  pernah muncul). */
export interface StatusLookupResult {
  registration: Registration
  eventTitle: string
  eventNumber: number
  eventStatus: string
  awardTitles: string[]
  winnerInfo: WinnerInfo | null
  notifications: { id: string; kind: string; title: string; message: string; createdAt: string }[]
  testimonialToken?: string
  /** Bagikan frame: varian desain Frame Peserta event dari server
   *  ('' = bawaan maroon; id lain = desain unggahan Owner). */
  frameDesignId: string
  /** Upgrade Paket: opsi + hitungan sisa + status pengajuan + kuota foto. */
  upgrade: UpgradeInfo | null
  /** Tema + IG event + harga paket untuk panel info frame peserta. */
  eventTheme: string
  eventIgHandle: string
  packagePrice: number
}

interface StoreValue {
  state: AppState
  storageError: string
  /** Sesi login staf perangkat ini (bentuk live StaffSession; null = tamu
   *  publik). Peran & pengguna aktif SELALU diturunkan dari sesi ini. */
  session: StaffSession | null
  /** True hanya saat mode GAS dan hidrasi awal masih berjalan; false di
   *  mode lokal (tidak ada pemuatan async). */
  loading: boolean
  /** True saat mode GAS dan hidrasi ULANG sedang berjalan (mis. sesudah
   *  login / aksi staf). Berbeda dengan `loading`: refresh ulang TIDAK
   *  mengosongkan halaman — angka lama (server, sudah terverifikasi)
   *  tetap tampil sampai angka baru tiba, supaya total tidak berkedip
   *  atau menghitung ulang dari 0 (temuan review 2026-12-10). */
  gasRefreshing: boolean
  /** Masuk staf (live): mode GAS → gasLogin, mode lokal → loginStaff. */
  signIn: (email: string, password: string) => Promise<ActionResult>
  /** Masuk staf dengan Google (mode GAS saja): credential ID token dari
   *  Google Identity Services diverifikasi server (loginGoogle); sesi
   *  yang diterbitkan sama persis dengan login kata sandi. */
  signInWithGoogle: (credential: string) => Promise<ActionResult>
  /** Owner mengatur/menghapus OAuth Client ID login Google (mode GAS). */
  setGoogleClientId: (clientId: string) => Promise<ActionResult>
  /** Buat Owner pertama (live): mode GAS → gasSetupOwner + login + kode
   *  pemulihan; mode lokal → jalur setup Login.tsx lt2 + kode pemulihan. */
  setupOwner: (name: string, email: string, password: string) => Promise<RecoveryResult>
  /** Keluar (live): hapus sesi GAS + sesi lokal + kunci sesi live. */
  signOut: () => void
  /** Terbitkan kode pemulihan baru untuk akun Owner yang sedang masuk. */
  generateRecoveryCode: () => Promise<RecoveryResult>
  /** Pemulihan password Owner lewat kode ("Lupa password"): sukses =
   *  masuk sebagai Owner + kode baru sekali tampil. */
  recoverWithCode: (email: string, code: string, newPassword: string) => Promise<RecoveryResult>
  setRole: (role: Role) => void
  login: (role: Exclude<Role, 'PUBLIC'>) => void
  logout: () => void
  /** Reset ke seed awal. Bila argumen diberikan, harus 'RESET' (tak
   *  peka huruf besar/kecil) — perilaku lt2 tanpa argumen tidak berubah. */
  resetData: (confirmText?: string) => Promise<ActionResult>
  setActiveEvent: (eventId: number) => void
  saveEvent: (event: ContestEvent) => ActionResult | Promise<ActionResult>
  createEvent: (eventNumber: number, theme: string, duplicateFrom?: number) => ActionResult | Promise<ActionResult>
  /** Duplikat event (DRAFT) — salin paket/hadiah/metode bayar/template/buku biaya, tanpa pendaftar/pemenang/kupon/desain. Kembalikan id event baru (null bila sumber tidak ada). */
  duplicateEvent: (eventId: number) => number | null | Promise<number | null>
  setEventStatus: (eventId: number, status: ContestEvent['status']) => ActionResult | Promise<ActionResult>
  saveTemplate: (template: EventTemplate) => ActionResult | Promise<ActionResult>
  addRegistration: (registration: AppState['registrations'][number]) => boolean
  /** Daftar publik async (C6/C7/C8): validasi dulu, unggah foto, submit
   *  ke GAS; sukses HANYA bila server menjawab ok. Mode lokal: simpan
   *  lokal seperti addRegistration. */
  submitRegistrationAsync: (registration: AppState['registrations'][number], couponCode?: string) => Promise<ActionResult>
  /** Intake manual staf async (MA-13/14): seperti submitRegistrationAsync
   *  lewat aksi server submitManualRegistration + paymentMethodKind. */
  submitManualRegistrationAsync: (registration: AppState['registrations'][number], paymentMethodKind?: string, couponCode?: string) => Promise<ActionResult>
  /** Buat/ubah Special Offer (Owner; mode GAS lewat aksi server khusus,
   *  satu aktif per event ditegakkan server). */
  saveSpecialOffer: (offer: SpecialOffer) => Promise<ActionResult>
  saveJudgingMark: (mark: JudgingMark) => Promise<ActionResult>
  /** Ajukan Upgrade Paket dari Cek Status (identitas WA; bukti transfer
   *  sisa sudah diunggah — GAS: id baris foto, lokal: data URL). */
  submitPackageUpgrade: (input: { registrationId: string; whatsappNumber: string; childBirthDate: string; toPackageId: string; proofPhotoId: string; draftId: string; paymentMethodId?: string; photoIds?: string[]; photoDraftId?: string }) => Promise<ActionResult & { amountDue?: number }>
  /** Putuskan pengajuan upgrade (staf ADMIN/OWNER). */
  verifyPackageUpgrade: (upgradeId: string, decision: 'APPROVE' | 'REJECT', rejectionReason?: string) => Promise<ActionResult>
  /** Tambah foto lomba sampai kuota paket sekarang (identitas WA;
   *  GAS: id baris foto terunggah, lokal: data URL). */
  addUpgradePhotos: (input: { registrationId: string; whatsappNumber: string; childBirthDate: string; photoIds: string[]; draftId: string }) => Promise<ActionResult>
  /** Hapus Special Offer (Owner; server menolak bila sudah diklaim). */
  deleteSpecialOffer: (id: string) => Promise<ActionResult>
  approveRegistration: (id: string, approverId?: string) => ActionResult | Promise<ActionResult>
  rejectRegistration: (id: string, reason: string) => ActionResult | Promise<ActionResult>
  /** Verifikasi massal (2026-12-12): setujui/tolak beberapa pendaftaran
   *  PENDING_VERIFY sekaligus. Mode GAS lewat aksi batch server (satu
   *  lock, hasil per pendaftaran); backend lama tanpa aksi batch →
   *  fallback berurutan lewat verifyRegistration satuan. Kegagalan satu
   *  tidak menggagalkan yang lain. */
  batchVerifyRegistrations: (ids: string[], decision: 'APPROVE' | 'REJECT', reason: string, approverId?: string) => Promise<ActionResult & { results: BatchVerifyResult[] }>
  setRegistrationStatus: (id: string, status: RegistrationStatus) => ActionResult | Promise<ActionResult>
  updateEngagement: (id: string, likes: number, comments: number) => ActionResult | Promise<ActionResult>
  toggleShortlist: (photoId: string) => void
  markPosted: (id: string) => ActionResult | Promise<ActionResult>
  /** Batalkan posting (MA-18): PUBLISHED → REGISTERED lewat aksi server
   *  unpublishRegistration; lokal hanya berubah bila server ok. */
  unpublishRegistration: (id: string) => ActionResult | Promise<ActionResult>
  claimCoupon: (query: string) => { ok: boolean; coupon?: AppState['coupons'][number]; message: string }
  publishWinners: (eventId: number, selections: WinnerSelection[]) => ActionResult | Promise<ActionResult>
  updateWinner: (id: string, patch: Partial<Winner>) => ActionResult | Promise<ActionResult>
  updateFulfillment: (id: string, status: FulfillmentStatus, trackingNumber?: string) => ActionResult | Promise<ActionResult>
  deleteWinner: (id: string) => ActionResult | Promise<ActionResult>
  /** Tambah pemenang predikat bebas (live) — di atas Winner lt2 + mirror
   *  GAS setWinner. */
  addCustomWinner: (input: CustomWinnerInput) => Promise<ActionResult>
  /** Ubah predikat/hadiah/foto pemenang (live) — di atas updateWinner lt2
   *  + mirror GAS updateWinner. */
  updateWinnerAward: (id: string, patch: { awardTitle: string; prizeId?: number | string | null; notes?: string; categoryScope?: Winner['categoryScope']; selectedPhotoId?: string }) => Promise<ActionResult>
  /** Cek Status publik (live): mode GAS → gasLookupRegistration, mode
   *  lokal → lookup cocok-persis WA dari state. */
  lookupStatus: (query: string) => Promise<StatusLookupResult[]>
  /** Resolve magic link testimoni (publik, GAS): token → satu hasil Cek
   *  Status pemenang COMPLETED + tokennya (untuk submit). Lempar bila
   *  token tidak valid / testimoni sudah tampil / mode lokal. */
  resolveTestimonialToken: (token: string) => Promise<StatusLookupResult>
  /** Ambil link magic testimoni pemenang (staf ADMIN/OWNER, GAS). */
  getTestimonialLink: (winnerId: string) => Promise<{ ok: boolean; link?: string; message: string }>
  /** Buat ulang token testimoni pemenang (staf ADMIN/OWNER, GAS) —
   *  link lama langsung tidak berlaku. */
  regenerateTestimonialToken: (winnerId: string) => Promise<{ ok: boolean; link?: string; message: string }>
  addUser: (user: AppUser) => void
  /** Hapus akun (live): akun staf (jalur deleteStaffUser + guard Owner)
   *  atau akun AppUser biasa (jalur addUser/removeUser lama). */
  removeUser: (id: string) => Promise<ActionResult>
  saveGeneratedDesign: (design: GeneratedDesign) => void
  removeGeneratedDesign: (id: string) => void
  // --- Fondasi baru: hadiah / paket katalog / metode bayar / buku biaya ---
  savePrize: (prize: Prize) => ActionResult | Promise<ActionResult>
  deletePrize: (id: string) => ActionResult | Promise<ActionResult>
  linkPrizeCost: (prizeId: string, costId: string) => ActionResult | Promise<ActionResult>
  unlinkPrizeCost: (prizeId: string) => ActionResult | Promise<ActionResult>
  saveCatalogPackage: (pkg: CatalogPackage) => ActionResult | Promise<ActionResult>
  deleteCatalogPackage: (id: string) => ActionResult | Promise<ActionResult>
  setCatalogPackageActive: (id: string, active: boolean) => ActionResult | Promise<ActionResult>
  /** Simpan paket (live) — tulis ganda: paket katalog lt2 + paket legacy
   *  event.packages, lalu mirror GAS Packages. */
  savePackage: (input: PackageInput) => Promise<ActionResult>
  /** Hapus paket (live, id = id paket legacy) — guard sama seperti
   *  deleteCatalogPackage; hapus katalog + legacy; mirror GAS. */
  deletePackage: (id: number) => Promise<ActionResult>
  /** Aktif/nonaktif paket (live, id = id paket legacy) — guard paket aktif
   *  terakhir; mirror GAS. */
  setPackageActive: (id: number, isActive: boolean) => Promise<ActionResult>
  savePaymentMethod: (method: PaymentMethod) => ActionResult | Promise<ActionResult>
  /** Buat metode bayar (live) — di atas PaymentMethod lt2 + mirror GAS. */
  createPaymentMethod: (input: PaymentMethodInput) => Promise<ActionResult>
  /** Ubah metode bayar (live) — di atas PaymentMethod lt2 + mirror GAS. */
  updatePaymentMethod: (input: PaymentMethodInput & { id: number | string }) => Promise<ActionResult>
  deletePaymentMethod: (id: string) => ActionResult | Promise<ActionResult>
  setPaymentMethodActive: (id: string, active: boolean) => ActionResult | Promise<ActionResult>
  movePaymentMethod: (id: string, direction: -1 | 1) => Promise<ActionResult>
  saveCostItem: (item: CostItem) => ActionResult | Promise<ActionResult>
  deleteCostItem: (id: string) => ActionResult | Promise<ActionResult>
  // --- Fondasi baru: kupon event ---
  saveEventCoupon: (coupon: EventCoupon) => ActionResult | Promise<ActionResult>
  /** Simpan kupon kelolaan Owner (live: Golden Ticket / Voucher) — di atas
   *  EventCoupon lt2 + mirror GAS Coupons. */
  saveCoupon: (input: CouponInput) => Promise<ActionResult>
  /** Hapus kupon kelolaan (live) — EventCoupon + mirror GAS; kupon legacy
   *  (retensi) juga bisa dihapus, lokal saja. */
  deleteCoupon: (id: string) => Promise<ActionResult>
  /** Nonaktifkan/aktifkan kupon kelolaan (live) — lt2 tidak punya field
   *  isDisabled, jadi dipetakan ke status EXPIRED ↔ ACTIVE (lihat laporan). */
  setCouponDisabled: (id: string, disabled: boolean) => Promise<ActionResult>
  deleteEventCoupon: (id: string) => ActionResult | Promise<ActionResult>
  claimEventCoupon: (code: string, packageId: number | string) => { ok: boolean; coupon?: EventCoupon; message: string } | Promise<{ ok: boolean; coupon?: EventCoupon; message: string }>
  releaseEventCoupon: (id: string) => ActionResult | Promise<ActionResult>
  redeemEventCoupon: (id: string) => ActionResult
  /** Lepas manual kupon legacy yang terkunci (tanpa menolak pendaftarannya). */
  releaseCoupon: (id: string) => ActionResult | Promise<ActionResult>
  /** Lepas semua klaim basi (>48 jam) — kupon legacy + kupon event. Kembalikan jumlah yang dilepas. */
  releaseStaleEventCouponClaims: () => number
  // --- Fondasi baru: konten ---
  saveAnnouncement: (announcement: Announcement) => ActionResult | Promise<ActionResult>
  deleteAnnouncement: (id: string) => ActionResult | Promise<ActionResult>
  saveHomeSlide: (slide: HomeSlide) => ActionResult | Promise<ActionResult>
  deleteHomeSlide: (id: string) => ActionResult | Promise<ActionResult>
  /** Tambah gambar carousel (live) — unggah via assetStore (IndexedDB) +
   *  HomeSlide lt2 (event aktif) + mirror GAS HomeSlides. */
  addHomeSlide: (image: { dataBase64: string; mimeType: string }, alt: string) => Promise<ActionResult>
  /** Geser urutan carousel (live) — tukar sortOrder dengan tetangga. */
  moveHomeSlide: (id: string, direction: 'UP' | 'DOWN') => Promise<ActionResult>
  /** Tampilkan/sembunyikan gambar carousel (live) — flag visible lt2. */
  setHomeSlideActive: (id: string, isActive: boolean) => Promise<ActionResult>
  saveFaqItem: (item: FaqItem) => ActionResult | Promise<ActionResult>
  deleteFaqItem: (id: string) => ActionResult | Promise<ActionResult>
  /** Geser urutan FAQ (live) — tukar sortOrder dengan tetangga. */
  moveFaqItem: (id: string, direction: 'UP' | 'DOWN') => Promise<ActionResult>
  saveTestimonial: (testimonial: Testimonial) => ActionResult | Promise<ActionResult>
  /** Kirim testimoni publik (live) — di atas Testimonial lt2 (status
   *  PENDING) + mirror GAS Testimonials. */
  submitTestimonial: (input: { name: string; role: string; eventLabel: string; quote: string }) => Promise<ActionResult>
  /** Kirim testimoni pemenang (foto/video + link IG) dari Cek Status —
   *  hanya Winner COMPLETED; server memvalidasi semuanya. `testimonialToken`
   *  wajib (dari magic link) — tanpa token server menolak. */
  submitWinnerTestimonial: (input: { registrationId: string; eventId: number; name: string; body: string; mediaType?: 'photo' | 'video'; mediaFileId?: string; mediaMessageId?: number; mediaChatId?: number | string; postUrl?: string; testimonialToken?: string }) => Promise<ActionResult>
  /** Hapus testimoni (live) — hapus lokal + aksi GAS deleteTestimonial
   *  (Owner saja; ikut menghapus pesan media di Telegram). */
  deleteTestimonial: (id: string) => Promise<ActionResult>
  setTestimonialStatus: (id: string, status: TestimonialStatus) => ActionResult | Promise<ActionResult>
  saveHomeConfig: (config: HomeConfig) => void
  restoreHomeConfig: (eventId: number) => void
  // --- Fondasi baru: notifikasi ---
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: (registrationId?: string) => void
  clearNotifications: (registrationId?: string) => void
  // --- Fondasi baru: staf & auth ---
  saveStaffUser: (user: StaffUser) => void
  /** Simpan akun staf (live, buat/ubah) — mode GAS: buat via
   *  gasCreateStaffUser, ubah lokal + kata sandi via gasSetStaffPassword;
   *  mode lokal: saveStaffUser + hash kata sandi. */
  saveUser: (input: StaffUserInput) => Promise<RecoveryResult>
  /** Aktif/nonaktifkan akun staf (live) — lokal saja (tidak ada aksi GAS);
   *  guard Owner aktif terakhir. */
  setUserActive: (id: string, isActive: boolean) => Promise<ActionResult>
  deleteStaffUser: (id: string) => ActionResult | Promise<ActionResult>
  /** Daftar sesi aktif (OWNER-only, OC-2) — mode GAS dari server (tanpa
   *  token); mode lokal dari state.sessions. */
  listSessions: () => Promise<{ id: string; userId: string; email: string; name: string; role: string; expiresAt: string; expired: boolean; createdAt: string; isCurrent?: boolean }[]>
  /** Cabut satu sesi (OWNER-only, OC-2) — mode GAS via aksi revokeSession;
   *  mode lokal menghapus dari state.sessions. */
  revokeSession: (sessionId: string) => Promise<ActionResult>
  loginStaff: (email: string, password: string) => ActionResult
  changeOwnPassword: (userId: string, oldPassword: string, newPassword: string) => RecoveryResult
  setPassword: (userId: string, newPassword: string) => ActionResult
  /** Terbitkan kode pemulihan (Owner saja). KODE PLAINTEXT DIKEMBALIKAN SEKALI — simpan hanya hash-nya. */
  issueRecoveryCode: (userId: string) => { ok: boolean; code?: string; message: string }
  /** Verifikasi kode pemulihan: 5x salah → kunci 30 menit; berhasil → kode dibakar (sekali pakai). */
  verifyRecoveryCode: (userId: string, code: string) => ActionResult
  // --- Fondasi baru: data uji / laporan uji ---
  seedTestData: (eventId: number) => { ok: boolean; message: string; adminPassword?: string } | Promise<{ ok: boolean; message: string; adminPassword?: string }>
  deleteRegistration: (id: string) => ActionResult | Promise<ActionResult>
  deleteTestEvent: (eventId: number) => ActionResult | Promise<ActionResult>
  /** Hapus Event + Telegram (2026-12-13): ringkasan sebelum hapus. */
  deleteEventPreview: (eventId: number) => Promise<EventDeletePreview>
  /** Satu langkah hapus event (bertahap/resumable di server). */
  deleteEventStep: (eventId: number, confirmText?: string, forceDataDelete?: boolean) => Promise<EventDeleteStep>
  saveTestReport: (report: TestReport) => void
  listTestReports: (eventId: number) => TestReport[]
  deleteTestReport: (id: string) => void
  // --- Fondasi baru: ekspor ---
  exportCsv: (section: ExportSection, eventId?: number) => { filename: string; content: string }
  exportBackup: () => { filename: string; content: string }
  /** Catat ekspor (live) — set appMeta.lastExportAt + mirror GAS
   *  recordExport (best-effort). lastExportSection tidak disimpan
   *  (tidak ada fieldnya di AppMeta lt2). */
  recordExport: (section: string) => Promise<ActionResult>
  // --- Fondasi baru: alamat pemenang ---
  submitWinnerAddress: (winnerId: string, whatsappNumber: string, input: UtilsWinnerAddressInput) => { ok: boolean; message: string; errors?: Partial<Record<keyof UtilsWinnerAddressInput, string>> } | Promise<{ ok: boolean; message: string; errors?: Partial<Record<keyof UtilsWinnerAddressInput, string>> }>
  // --- Backend Google Apps Script (opsional; aktif bila VITE_GAS_API_URL terisi) ---
  /** Mode GAS aktif (VITE_GAS_API_URL terisi). Bila false, semua aksi di bawah no-op / tidak dipakai. */
  gasEnabled: boolean
  /** Status pemuatan awal dari GAS: 'off' = mode lokal; 'loading' | 'ready' | 'error'. */
  gasStatus: 'off' | 'loading' | 'ready' | 'error'
  /** Pesan sinkronisasi GAS terakhir yang gagal (kosong bila tidak ada). */
  gasError: string
  /** Muat ulang seluruh state dari GAS (publik + staf bila ada sesi). */
  gasRefresh: (roleOverride?: 'OWNER' | 'ADMIN') => Promise<void>
  /** Login staf lewat GAS (staffLogin) — menggantikan loginStaff lokal saat mode GAS. */
  gasLogin: (email: string, password: string) => Promise<{ ok: boolean; message: string; role?: Role }>
  /** Status auth publik (OM-16/C1): apakah Owner sudah ada — dipakai
   *  Login untuk menyembunyikan form setup pertama bila Owner sudah ada.
   *  Mode GAS memanggil aksi publik getAuthStatus; mode lokal diturunkan
   *  dari state (Owner utama punya hash kata sandi). */
  gasAuthStatus: () => Promise<{ ownerExists: boolean; googleClientId: string }>
  /** Keluar: hapus sesi GAS + kembali ke PUBLIC. */
  gasLogout: () => void
  /** Buat Owner pertama di GAS (setupOwner — hanya bila belum ada Owner). */
  gasSetupOwner: (name: string, email: string, password: string) => Promise<ActionResult>
  /** Terbitkan kode pemulihan lewat GAS (createRecoveryCode — Owner saja, tampil sekali). */
  gasCreateRecoveryCode: () => Promise<{ ok: boolean; code?: string; message: string }>
  /** Ganti kata sandi sendiri lewat GAS (changePassword — butuh sesi). */
  gasChangePassword: (oldPassword: string, newPassword: string) => Promise<RecoveryResult>
  /** Reset kata sandi dengan kode pemulihan lewat GAS (sekali pakai). */
  gasResetPasswordWithCode: (email: string, code: string, newPassword: string) => Promise<ActionResult>
  /** Buat akun staf baru lewat GAS (createStaffUser — Owner saja, butuh sesi). */
  gasCreateStaffUser: (name: string, email: string, password: string, role: 'OWNER' | 'ADMIN') => Promise<{ ok: boolean; userId?: string; message: string }>
  /** Atur kata sandi akun staf lewat GAS (setStaffPassword — Owner saja, butuh sesi). */
  gasSetStaffPassword: (userId: string, password: string) => Promise<ActionResult>
  /** Cek Status lewat GAS (lookupRegistration — cocok-persis WA). */
  gasLookupRegistration: (whatsappNumber: string) => Promise<{ ok: boolean; registrations: Registration[]; message: string }>
  /** Validasi kupon lewat GAS (validateCoupon). */
  gasValidateCoupon: (code: string, packageId: number | string) => Promise<{ ok: boolean; discount: number; couponId?: string; message: string }>
  /** Unduh backup JSON penuh dari GAS (exportData + recordExport). */
  gasExportBackup: () => Promise<{ filename: string; content: string }>
  // --- Wizard Setup Owner (2026-12-11) ---
  /** Progres wizard (server AppMeta di mode GAS; localStorage di mode lokal). null = belum dimuat. */
  setupProgress: SetupProgress | null
  /** True bila progres wizard sudah dimuat (mode lokal: langsung dari localStorage). */
  setupProgressLoaded: boolean
  /** Fakta server untuk wizard (status kode pemulihan + cadangan terakhir). */
  setupFacts: SetupServerFacts | null
  /** Status kode pemulihan akun Owner yang sedang masuk (null = belum diketahui). */
  ownerHasRecoveryCode: boolean | null
  /** Muat progres + status akun wizard (best-effort; sekali per sesi kecuali dipaksa). */
  refreshSetupState: (force?: boolean) => Promise<void>
  /** Simpan sebagian progres wizard (digabung dengan yang ada). */
  saveSetupProgress: (patch: Partial<SetupProgress>) => Promise<ActionResult>
  /** Kirim cadangan database ke topik Telegram "Backup Database" (Owner, mode GAS). */
  gasBackupToTelegram: () => Promise<ActionResult>
}

const StoreContext = createContext<StoreValue | null>(null)

const trophyTextOf = (trophyType?: string): string | undefined => {
  if (trophyType === '1_LEG') return 'Piala 1 Kaki'
  if (trophyType === '2_LEGS') return 'Piala 2 Kaki'
  if (trophyType === '4_LEGS') return 'Piala 4 Kaki'
  return undefined
}

/** Turunkan paket katalog dari paket legacy (untuk migrasi state v3 → v4). */
const deriveCatalogPackages = (events: ContestEvent[]): CatalogPackage[] =>
  events.flatMap((e) => e.packages.map((p, i) => ({
    id: `cat-${e.id}-${p.packageCode}`,
    eventId: e.id,
    name: p.packageName,
    price: p.price,
    photoQuota: p.photoQuota,
    group: p.includesTrophy ? 'Promo Anti Zonk' : 'Reguler',
    trophyText: trophyTextOf(p.trophyType),
    benefits: p.includesTrophy
      ? [`${p.photoQuota} foto peserta`, trophyTextOf(p.trophyType) ?? 'Piala', 'Free Ongkir Pulau Jawa', 'E-sertifikat']
      : [`${p.photoQuota} foto peserta`, 'Dinilai juri', 'E-sertifikat'],
    sortOrder: i + 1,
    active: true,
    icon: null as string | null,
  })))

const loadState = (): AppState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (Array.isArray(parsed.events) && parsed.registrations) { // events=[] sah: install baru belum ada event
        return {
          ...parsed,
          // Migrasi aman status lama (APPROVED → REGISTERED dst.) ke state machine SOP 5 tahap.
          registrations: parsed.registrations.map((r) => ({
            ...r,
            status: migrateRegistrationStatus(r as { id: string; status: string; isPostedToIg: boolean }, parsed.winners ?? []),
            likes: r.likes ?? 0,
            comments: r.comments ?? 0,
          })),
          auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
          schemaVersion: SCHEMA_VERSION,
          // Migrasi skema v3 → v4: slice baru default kosong (kecuali yang bisa diturunkan).
          prizes: Array.isArray(parsed.prizes) ? parsed.prizes : [],
          eventPackages: Array.isArray(parsed.eventPackages) && parsed.eventPackages.length > 0
            ? parsed.eventPackages
            : deriveCatalogPackages(parsed.events),
          paymentMethods: Array.isArray(parsed.paymentMethods) ? parsed.paymentMethods : [],
          costItems: Array.isArray(parsed.costItems) ? parsed.costItems : [],
          eventCoupons: Array.isArray(parsed.eventCoupons) ? parsed.eventCoupons : [],
          announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          homeSlides: Array.isArray(parsed.homeSlides) ? parsed.homeSlides : [],
          specialOffers: Array.isArray(parsed.specialOffers) ? parsed.specialOffers : [],
          judgingMarks: Array.isArray(parsed.judgingMarks) ? parsed.judgingMarks : [],
          packageUpgrades: Array.isArray(parsed.packageUpgrades) ? parsed.packageUpgrades : [],
          faqItems: Array.isArray(parsed.faqItems) ? parsed.faqItems : [],
          // Hotfix Beranda blank: `faqs` (yang dibaca Beranda live) tidak ada
          // di cache era ccab4ea (hanya `faqItems`); tanpa default ini
          // `state.faqs` undefined dan Beranda throw saat render.
          faqs: Array.isArray(parsed.faqs) ? parsed.faqs : (Array.isArray(parsed.faqItems) ? parsed.faqItems : []),
          testimonials: Array.isArray(parsed.testimonials) ? parsed.testimonials : [],
          homeConfigs: Array.isArray(parsed.homeConfigs) && parsed.homeConfigs.length > 0
            ? parsed.homeConfigs
            : parsed.events.map((e) => defaultHomeConfig(e.id)),
          staffUsers: Array.isArray(parsed.staffUsers) && parsed.staffUsers.length > 0
            ? parsed.staffUsers
            : (parsed.users ?? []).map((u, i) => ({
              id: u.id, name: u.name, email: u.email, role: u.role,
              passwordHash: null, active: u.isActive, isPrimaryOwner: u.role === 'OWNER' && i === 0,
              recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
            })),
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
          testReports: Array.isArray(parsed.testReports) ? parsed.testReports : [],
          appMeta: parsed.appMeta ?? { lastExportAt: null },
        }
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return createSeedState()
}

/**
 * Penanda cache-first (percepatan muat 2026-12-11): state localStorage
 * ditulis pada SETIAP perubahan (termasuk seed kunjungan pertama), jadi
 * keberadaannya saja tidak membuktikan hidrasi GAS pernah sukses.
 * Penanda ini hanya ditulis setelah hidrasi GAS berhasil, lengkap dengan
 * peran + id pengguna saat itu. Render langsung dari cache HANYA bila
 * penanda cocok persis dengan sesi saat ini:
 *  - publik: penanda PUBLIC + tidak ada token sesi sama sekali + state
 *    publik tanpa pengguna;
 *  - staf: penanda peran staf + token sesi dengan expiry tercatat yang
 *    belum lewat + pengguna/sesi lokal yang sama persis.
 * Ragu sedikit saja → tidak layak → splash penuh seperti dulu. Dengan
 * begitu data staf tidak pernah tampil ke publik/sesi kedaluwarsa.
 */
const HYDRATED_MARKER_KEY = 'laksha-tuah-hydrated-v1'
interface HydratedMarker { role: 'PUBLIC' | 'ADMIN' | 'OWNER'; userId: string | null; at: string }

const readHydratedMarker = (): HydratedMarker | null => {
  try {
    const raw = localStorage.getItem(HYDRATED_MARKER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<HydratedMarker>
    if (parsed.role !== 'PUBLIC' && parsed.role !== 'ADMIN' && parsed.role !== 'OWNER') return null
    return { role: parsed.role, userId: parsed.userId ?? null, at: String(parsed.at ?? '') }
  } catch {
    return null
  }
}

const writeHydratedMarker = (role: 'PUBLIC' | 'ADMIN' | 'OWNER', userId: string | null): void => {
  try {
    const marker: HydratedMarker = { role, userId, at: new Date().toISOString() }
    localStorage.setItem(HYDRATED_MARKER_KEY, JSON.stringify(marker))
  } catch {
    // Penyimpanan tidak tersedia — kunjungan berikutnya splash lagi.
  }
}

const clearHydratedMarker = (): void => {
  try { localStorage.removeItem(HYDRATED_MARKER_KEY) } catch { /* abaikan */ }
}

const cacheFirstEligible = (state: AppState): boolean => {
  if (!isGasEnabled()) return false
  const marker = readHydratedMarker()
  if (!marker) return false
  if (marker.role === 'PUBLIC') {
    return !getGasSession() && state.currentRole === 'PUBLIC' && !state.currentUser
  }
  const expiry = getGasSessionExpiry()
  return !!getGasSession() && !!expiry && new Date(expiry).getTime() > Date.now() &&
    state.currentRole === marker.role &&
    state.currentUser?.id === marker.userId &&
    state.currentUser?.role === marker.role &&
    (state.sessions ?? []).some((ses) => ses.userId === marker.userId)
}

const audit = (s: AppState, action: string, detail: string): AuditEntry[] => {
  const actor = s.currentUser?.name ?? 'Sistem'
  const last = s.auditLog[s.auditLog.length - 1]
  // Dedupe: kejadian sama persis berurutan dalam 5 detik (klik ganda /
  // mirror ganda) dicatat sekali saja.
  if (last && last.action === action && last.detail === detail && last.actor === actor
    && Date.now() - new Date(last.at).getTime() < 5000) return s.auditLog
  return [...s.auditLog, { id: uid('log'), at: new Date().toISOString(), actor, action, detail }].slice(-200)
}

/** Notifikasi peserta (bentuk live ParticipantNotification: wajib eventId,
 *  kind, title). eventId diambil dari pendaftarannya; kind/title default
 *  generik bila pemanggil tidak menyebutkannya. */
const pushNotification = (
  s: AppState, registrationId: string, message: string,
  kind: ParticipantNotification['kind'] = 'APPROVED',
  title = 'Status pendaftaran',
): ParticipantNotification[] => [
  ...(s.notifications ?? []),
  {
    id: uid('ntf'), registrationId,
    eventId: s.registrations.find((r) => r.id === registrationId)?.eventId ?? 0,
    kind, title, message, createdAt: new Date().toISOString(), read: false,
  },
]

/** Lepas kaitan kupon (legacy + event) yang dikunci oleh satu pendaftaran. */
const releaseCouponsForRegistration = (s: AppState, registrationId: string) => ({
  coupons: s.coupons.map((c) => c.status === 'LOCKED' && c.redeemedInRegistrationId === registrationId
    ? { ...c, status: 'ACTIVE' as const, redeemedInRegistrationId: undefined, lockedAt: null }
    : c),
  eventCoupons: (s.eventCoupons ?? []).map((c) => c.status === 'LOCKED' && c.lockedByRegistrationId === registrationId
    ? { ...c, status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']), lockedByRegistrationId: null, lockedAt: null }
    : c),
})

const TEST_PHOTO_SVG = (label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><rect width="600" height="750" fill="#94a3b8"/><circle cx="300" cy="300" r="120" fill="#7c1d3e"/><text x="300" y="520" font-family="Arial" font-size="42" fill="#fff" text-anchor="middle" font-weight="bold">${label}</text><text x="300" y="570" font-family="Arial" font-size="22" fill="#fff" text-anchor="middle">DATA UJI — BUKAN PESERTA ASLI</text></svg>`,
  )}`

/* ============================================================================
 * SHIM LIVE (port literal) — pembantu untuk method-method live.
 *
 * CATATAN TIPE (rekonsiliasi F1, types.ts cabang live-port): `StaffSession`
 * di types.ts SUDAH berbentuk live { token, userId, name, email, role } —
 * session StoreValue memakai tipe itu langsung (bentuk sesi lt2 lama =
 * `LocalSession`, dipakai AppState.sessions).
 * ========================================================================== */

/** Kunci sesi live (`laksha.session`) — dibaca Login.tsx live sesudah masuk
 *  untuk menentukan peran tujuan navigasi. Ditulis seiring signIn /
 *  setupOwner / recoverWithCode, dihapus saat signOut / resetData. */
const LIVE_SESSION_KEY = 'laksha.session'
const persistLiveSession = (s: StaffSession) => {
  try {
    localStorage.setItem(LIVE_SESSION_KEY, JSON.stringify(s))
  } catch {
    // penyimpanan perangkat tidak tersedia — sesi hanya di memori
  }
}
const clearLiveSession = () => {
  try {
    localStorage.removeItem(LIVE_SESSION_KEY)
  } catch {
    // abaikan
  }
}

/** Kode paket katalog dari nama paket (untuk paket baru dari input live). */
const packageCodeFromName = (name: string, taken: Set<string>): string => {
  const base = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'PAKET'
  if (!taken.has(base)) return base
  let i = 2
  while (taken.has(`${base}_${i}`)) i += 1
  return `${base}_${i}`
}

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * Satu hasil Cek Status dari satu Registration + winnerInfo server
 * (dipakai lookupStatus + resolveTestimonialToken — satu-satunya tempat
 * pemetaan ini, supaya keduanya selalu membawa data yang sama).
 */
const toStatusLookupResult = (
  r: Registration,
  serverInfo: Record<string, unknown> | undefined,
  s: AppState,
  // Nama + nomor event dari server (lookupRegistration) — dipakai bila
  // event itu tidak ada di state lokal (hidrasi publik hanya memuat event
  // OPEN + yang sudah diumumkan; nomor dobel antar event jadi ambigu
  // bila judulnya hilang dan nomor jatuh ke 0).
  serverEvent?: { title?: string; number?: number; frameDesignId?: string; theme?: string; igHandle?: string; packagePrice?: number; upgrade?: unknown },
): StatusLookupResult => {
  const event = s.events.find((e) => e.id === r.eventId)
  const regWinners = s.winners.filter((w) => w.registrationId === r.id)
  const primary = regWinners[0]
  // Nama paket: utamakan yang dikirim server (lookup GAS); bila tidak
  // ada (mode lokal / respons lama), cari dari paket event di state.
  const packageName = r.packageName
    || event?.packages.find((p) => p.id === r.packageId)?.packageName
    || ''
  // M2: bila server mengirim winnerInfo, pakai itu; addressLocked
  // diturunkan dari fulfillmentStatus === 'COMPLETED' (server tidak
  // mengirim addressLocked/addressSubmittedAt/alamat).
  const winnerInfo: WinnerInfo | null = serverInfo
    ? {
        awardTitle: String(serverInfo.awardTitle ?? ''),
        selectedPhotoId: (serverInfo.selectedPhotoId as string | null) ?? null,
        fulfillmentStatus: String(serverInfo.fulfillmentStatus ?? 'PENDING'),
        trackingNumber: (serverInfo.trackingNumber as string | null) ?? null,
        testimonialStatus: String(serverInfo.testimonialStatus ?? ''),
        addressSubmitted: !!serverInfo.addressSubmitted,
        addressLocked: serverInfo.fulfillmentStatus === 'COMPLETED',
        addressSubmittedAt: null,
        address: null,
      }
    : primary ? {
        awardTitle: primary.awardTitle,
        selectedPhotoId: primary.selectedPhotoId ?? null,
        fulfillmentStatus: primary.fulfillmentStatus,
        trackingNumber: primary.trackingNumber || null,
        testimonialStatus: ((s.testimonials ?? []).find((t) => t.registrationId === r.id && t.status === 'PENDING')
          ?? (s.testimonials ?? []).find((t) => t.registrationId === r.id && t.status === 'APPROVED'))?.status ?? '',
        addressSubmitted: primary.shippingSubmittedBy != null,
        addressLocked: primary.fulfillmentStatus === 'COMPLETED',
        addressSubmittedAt: primary.shippingSubmittedAt ?? null,
        address: primary.recipientName ? {
          recipientName: primary.recipientName,
          streetAddress: primary.addressLine ?? '',
          districtCity: primary.districtCity ?? '',
          postalCode: primary.postalCode ?? '',
          recipientPhone: primary.recipientPhone ?? '',
        } : null,
      } : null
  return {
    registration: { ...r, packageName },
    eventTitle: event?.title ?? serverEvent?.title ?? '',
    eventNumber: event?.eventNumber ?? serverEvent?.number ?? 0,
    eventStatus: event?.status ?? '',
    awardTitles: regWinners.length > 0
      ? regWinners.map((w) => w.awardTitle)
      : serverInfo ? [String(serverInfo.awardTitle ?? '')] : [],
    winnerInfo,
    // lt2 ParticipantNotification tidak punya kind/title — diisi
    // nilai tetap 'status' agar bentuk live terpenuhi.
    notifications: (s.notifications ?? [])
      .filter((n) => n.registrationId === r.id)
      .map((n) => ({ id: n.id, kind: 'status', title: 'Status pendaftaran', message: n.message, createdAt: n.createdAt })),
    // Bagikan frame: utamakan kiriman server; mode lokal dari template
    // event di state (designId pilihan Owner).
    upgrade: normalizeUpgradeInfo(serverEvent?.upgrade) ?? localUpgradeInfo(s, r),
    frameDesignId: serverEvent?.frameDesignId
      ?? event?.templates.find((t) => t.templateType === 'PARTICIPANT_FRAME')?.layoutConfig?.designId
      ?? '',
    eventTheme: serverEvent?.theme ?? event?.theme ?? '',
    eventIgHandle: serverEvent?.igHandle ?? event?.igHandle ?? '',
    packagePrice: serverEvent?.packagePrice
      ?? event?.packages.find((p) => p.id === r.packageId)?.price
      ?? r.originalAmount
      ?? 0,
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // Cache-first: state awal + kelayakannya dihitung SEKALI. Bila layak,
  // aplikasi langsung tampil dari cache (gasStatus 'ready' + penanda
  // memperbarui) dan hidrasi GAS menyusul di latar; bila tidak, splash
  // penuh seperti dulu sampai hidrasi pertama selesai.
  const [initial] = useState(() => {
    const loaded = loadState()
    return { state: loaded, cacheFirst: cacheFirstEligible(loaded) }
  })
  const [state, setState] = useState<AppState>(initial.state)
  const [storageError, setStorageError] = useState('')
  // --- Backend Google Apps Script (opsional) ---
  const [gasStatus, setGasStatus] = useState<'off' | 'loading' | 'ready' | 'error'>(
    !isGasEnabled() ? 'off' : initial.cacheFirst ? 'ready' : 'loading',
  )
  const [gasError, setGasError] = useState('')
  /** Hidrasi pertama sudah selesai (sukses) — refresh berikutnya tidak
   *  lagi memakai `gasStatus='loading'` (yang membuat GasHydrationGate
   *  melepas seluruh halaman + animasi angka mulai dari 0). Cache-first
   *  dihitung sudah terhidrasi: kegagalan hidrasi latar tidak boleh
   *  mengosongkan layar yang sudah tampil dari cache. */
  const hydratedOnceRef = useRef(initial.cacheFirst)
  /** Hidrasi yang sedang berjalan — panggilan gasRefresh bersamaan
   *  (mount + login) digabung ke janji yang sama, bukan dua hidrasi. */
  const gasRefreshInflightRef = useRef<Promise<void> | null>(null)
  const [gasRefreshing, setGasRefreshing] = useState(initial.cacheFirst)
  // --- Wizard Setup Owner (2026-12-11) ---
  /** Progres wizard: mode lokal dibaca langsung dari localStorage (sinkron);
   *  mode GAS dimuat dari server lewat refreshSetupState (null = belum dimuat). */
  const [setupProgress, setSetupProgress] = useState<SetupProgress | null>(() => {
    if (isGasEnabled()) return null
    try {
      const raw = localStorage.getItem(SETUP_PROGRESS_STORAGE_KEY)
      return raw ? normalizeSetupProgress(JSON.parse(raw)) : defaultSetupProgress()
    } catch { return defaultSetupProgress() }
  })
  const [setupProgressLoaded, setSetupProgressLoaded] = useState(!isGasEnabled())
  const [setupFacts, setSetupFacts] = useState<SetupServerFacts | null>(null)
  const [ownerHasRecoveryCode, setOwnerHasRecoveryCode] = useState<boolean | null>(null)
  const setupRefreshInflightRef = useRef<Promise<void> | null>(null)

  useEffect(() => {
    try {
      // M19: di mode GAS jangan persist foto/bukti ukuran penuh (data URL)
      // — localStorage cepat penuh, dan foto GAS selalu bisa diambil ulang
      // lewat getPhoto. Di mode lokal data URL adalah satu-satunya salinan
      // foto, jadi tetap disimpan.
      const persistable = isGasEnabled()
        ? {
            ...state,
            registrations: state.registrations.map((r) => ({
              ...r,
              photos: r.photos.map((p) => ({
                ...p,
                rawPhotoUrl: typeof p.rawPhotoUrl === 'string' && p.rawPhotoUrl.startsWith('data:') ? '' : p.rawPhotoUrl,
              })),
              paymentProofUrl: typeof r.paymentProofUrl === 'string' && r.paymentProofUrl.startsWith('data:') ? '' : r.paymentProofUrl,
            })),
          }
        : state
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable))
      setStorageError('')
    } catch {
      setStorageError('Penyimpanan penuh. Foto/bukti besar mungkin tidak tersimpan; ekspor cadangan dari halaman Akun & Audit.')
    }
  }, [state])

  /** Muat ulang state dari GAS dan terapkan ke state lokal. Peran staf
   *  diteruskan supaya hidrasi OWNER-only (Users/CostItems/Coupons) hanya
   *  dimuat untuk Owner (MA-1/OM-36). */
  const gasRefresh = useCallback(async (roleOverride?: 'OWNER' | 'ADMIN') => {
    if (!isGasEnabled()) return
    // Temuan review 2026-12-10 (angka berubah-ubah saat load): mount +
    // login memanggil gasRefresh bersamaan → dua hidrasi berurutan, tiap
    // hidrasi menghidupkan GasHydrationGate (unmount seluruh halaman) dan
    // AnimatedNumber menghitung ulang dari 0. Gabung ke satu janji.
    const inflight = gasRefreshInflightRef.current
    if (inflight) return inflight
    // Hidrasi pertama memakai gasStatus 'loading' (Gate menampilkan layar
    // loading, angka seed/cache TIDAK pernah tampil sebagai angka final).
    // Hidrasi ulang hanya menandai gasRefreshing — halaman + angka lama
    // tetap tampil sampai setState atomik menukar ke angka baru.
    const first = !hydratedOnceRef.current
    if (first) setGasStatus('loading')
    else setGasRefreshing(true)
    let run!: Promise<void>
    run = (async () => {
      try {
        // roleOverride dari login: closure ini bisa berasal dari render
        // sebelum login (currentRole masih PUBLIC) — tanpa override,
        // hidrasi sesudah login melewatkan tabel Owner (bug kupon
        // 2026-12-12). gasMap juga menerima peran dari sesi server.
        const role = roleOverride ?? (state.currentRole === 'OWNER' ? 'OWNER' : state.currentRole === 'ADMIN' ? 'ADMIN' : null)
        const hydrated = await loadGasState(role)
        setState((s) => {
          let next = applyGasHydration(s, hydrated)
          // M6: lepas klaim kupon basi (>48 jam) setiap hidrasi.
          const staleLegacy = staleLockedCouponIds(next.coupons)
          const staleEvent = staleLockedCouponIds(next.eventCoupons ?? [])
          if (staleLegacy.length + staleEvent.length > 0) {
            next = {
              ...next,
              coupons: next.coupons.map((c) => staleLegacy.includes(c.id)
                ? { ...c, status: 'ACTIVE' as const, redeemedInRegistrationId: undefined, lockedAt: null } : c),
              eventCoupons: (next.eventCoupons ?? []).map((c) => staleEvent.includes(c.id)
                ? { ...c, status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']), lockedByRegistrationId: null, lockedAt: null }
                : c),
            }
          }
          // A11: salin jejak audit aset ke AppState.auditLog (tanpa duplikat).
          const known = new Set(next.auditLog.map((a) => a.id))
          const extra = readAssetAuditLog()
            .filter((e) => !known.has(e.id))
            .map((e) => ({
              id: e.id,
              at: e.at,
              actor: e.actor,
              action: `Aset: ${e.action}`,
              detail: [e.title, e.detail].filter(Boolean).join(' — ') || e.action,
            }))
          if (extra.length > 0) next = { ...next, auditLog: [...next.auditLog, ...extra].slice(-200) }
          return next
        })
        hydratedOnceRef.current = true
        // Penanda cache-first: hanya hidrasi sukses yang boleh menulisnya,
        // dengan peran persis yang baru dimuat dari server.
        writeHydratedMarker(hydrated.role ?? role ?? 'PUBLIC', (hydrated.role ?? role) && (hydrated.role ?? role) !== 'PUBLIC' ? (state.currentUser?.id ?? null) : null)
        setGasStatus('ready')
        setGasError('')
      } catch (e) {
        const message = e instanceof Error ? e.message : ''
        if (/sesi|kedaluwarsa|tidak aktif/i.test(message) && getGasSession()) {
          // Sesi ditolak server (dicabut/kedaluwarsa di server walau expiry
          // lokal belum lewat): data staf dari cache TIDAK boleh tetap
          // tampil. Bersihkan sesi + penanda dan turunkan state ke irisan
          // publik; RequireStaff melempar rute staf ke login.
          clearGasSession()
          clearHydratedMarker()
          setState((s) => ({
            ...s,
            currentRole: 'PUBLIC',
            currentUser: null,
            sessions: [],
            registrations: s.registrations
              .filter((r) => r.status === 'PUBLISHED' || r.status === 'JUDGED' || r.status === 'FULFILLED')
              .map((r) => ({ ...r, whatsappNumber: '', birthDate: '', domicile: '', instagramHandle: '', paymentProofUrl: '', paymentProofPhotoId: undefined })),
            winners: s.winners.map((w) => ({ ...w, shippingAddress: '', recipientName: undefined, recipientPhone: undefined, testimonialToken: undefined, postalCode: undefined, addressLine: undefined, districtCity: undefined, paymentAccount: '', trackingNumber: '' })),
            testimonials: s.testimonials.filter((t) => t.status === 'APPROVED'),
            costItems: [],
            eventCoupons: [],
            staffUsers: [],
            users: [],
          }))
          setGasStatus('error')
          setGasError(message)
          return
        }
        // Gagal hidrasi ULANG: angka lama (server, terakhir terverifikasi)
        // dipertahankan — jangan turunkan ke 'error'/'loading' karena itu
        // melepas halaman atau menampilkan layar error atas data yang
        // masih sah; cukup catat galatnya untuk OfflineBanner/percobaan
        // ulang. Hidrasi PERTAMA yang gagal tetap 'error' seperti dulu.
        if (first) {
          setGasStatus('error')
          setGasError(e instanceof Error ? e.message : 'Gagal memuat data dari Google Sheets.')
        } else {
          setGasError(e instanceof Error ? e.message : 'Gagal memuat data dari Google Sheets.')
        }
      } finally {
        setGasRefreshing(false)
        if (gasRefreshInflightRef.current === run) gasRefreshInflightRef.current = null
      }
    })()
    gasRefreshInflightRef.current = run
    return run
  }, [state.currentRole, state.currentUser?.id])

  // Saat mode GAS aktif: sekali saat mount, ganti state lokal (seed/cache)
  // dengan data server — GAS adalah sumber kebenaran untuk slice yang ada
  // di Sheets (event, pendaftaran, pemenang, hadiah, paket, biaya, kupon,
  // pengumuman, FAQ, testimoni, slide, akun staf).
  useEffect(() => {
    if (!isGasEnabled()) return
    void gasRefresh()
    // Sengaja hanya saat mount — refresh manual lewat gasRefresh().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Simpan pendaftaran ke state lokal + kunci kupon legacy (dipakai
   *  addRegistration sinkron dan cabang lokal submitRegistrationAsync /
   *  submitManualRegistrationAsync). */
  const insertRegistrationLocal = (rawRegistration: Registration): boolean => {
    const registration: Registration = {
      ...rawRegistration,
      whatsappNumber: formatWaDisplay(rawRegistration.whatsappNumber),
      paymentMethodLabel: rawRegistration.paymentMethodLabel
        ?? (rawRegistration.paymentMethod ? undefined : 'Tidak tercatat'),
    }
    const coupon = state.coupons.find((c) => c.id === registration.couponId)
    if (registration.couponId && (!coupon || coupon.status !== 'ACTIVE')) return false
    setState((s) => {
      const current = s.coupons.find((c) => c.id === registration.couponId)
      if (registration.couponId && (!current || current.status !== 'ACTIVE')) return s
      return {
        ...s,
        registrations: [...s.registrations, registration],
        coupons: s.coupons.map((c) => c.id === registration.couponId ? {
          ...c, status: 'LOCKED', redeemedInRegistrationId: registration.id, lockedAt: new Date().toISOString(),
        } : c),
      }
    })
    return true
  }

  /** Terapkan approve ke state lokal (dipakai cabang lokal + cabang GAS
   *  setelah server menjawab ok — CA-2: state tidak berubah sebelum
   *  server menjawab). `participantNumber` dari server bila ada. */
  const applyApproveLocal = (id: string, approverId: string | undefined, participantNumber?: number) => {
    setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      const usedNumber = s.registrations
        .filter((r) => r.eventId === target.eventId && typeof r.participantNumber === 'number')
        .reduce((max, r) => Math.max(max, r.participantNumber as number), 0)
      const alreadyRegistered = isApprovedStatus(target.status)
      const number = participantNumber ?? target.participantNumber ?? usedNumber + 1
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status: alreadyRegistered ? r.status : 'REGISTERED',
          participantNumber: number,
          approvedBy: approverId, approvedAt: new Date().toISOString(), rejectionReason: undefined,
        } : r),
        coupons: s.coupons.map((c) => c.id === target.couponId ? { ...c, status: 'REDEEMED', redeemedInRegistrationId: target.id, lockedAt: null } : c),
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === target.eventCouponId && c.status === 'LOCKED' ? {
          ...c, status: 'REDEEMED' as const, usedCount: c.usedCount + 1, lockedByRegistrationId: null, lockedAt: null,
        } : c),
        notifications: pushNotification(s, id, `Pendaftaran ${target.childFullName} disetujui. Nomor peserta #${number}.`, 'APPROVED', 'Pendaftaran disetujui'),
        auditLog: audit(s, 'Pendaftar disetujui', `${target.childFullName} · #${number}`),
      }
    })
  }

  /** Terapkan reject ke state lokal (kupon ikut dilepas — server juga
   *  melepas kupon + menghapus foto/topik saat REJECT). */
  const applyRejectLocal = (id: string, reason: string) => {
    setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status: 'REJECTED', rejectionReason: reason,
        } : r),
        coupons: s.coupons.map((c) => {
          const reg = s.registrations.find((r) => r.id === id)
          return reg?.couponId === c.id ? { ...c, status: 'ACTIVE', redeemedInRegistrationId: undefined, lockedAt: null } : c
        }),
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === target.eventCouponId && c.status === 'LOCKED' ? {
          ...c,
          status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']),
          lockedByRegistrationId: null, lockedAt: null,
        } : c),
        notifications: pushNotification(s, id, `Pendaftaran ${target.childFullName} ditolak: ${reason}.`, 'REJECTED', 'Pendaftaran ditolak'),
        auditLog: audit(s, 'Pendaftar ditolak', `${target.childFullName} · ${reason}`),
      }
    })
  }

  /** Terapkan perubahan status SOP ke state lokal (transisi legal saja). */
  const applyRegistrationStatusLocal = (id: string, status: RegistrationStatus) => {
    setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      if (!(ALLOWED_STATUS_TRANSITIONS[target.status] ?? []).includes(status)) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status, isPostedToIg: status === 'PUBLISHED' ? true : r.isPostedToIg,
        } : r),
        notifications: pushNotification(s, id, `Status pendaftaran ${target.childFullName} berubah menjadi ${SOP_STATUS_LABELS[status] ?? status}.`, status === 'PUBLISHED' ? 'POSTED' : status === 'JUDGED' ? 'JUDGED' : status === 'REJECTED' ? 'REJECTED' : 'APPROVED', 'Status pendaftaran'),
        auditLog: audit(s, 'Status peserta diubah', `${target.childFullName} · ${registrationStatusLabel(target.status)} → ${registrationStatusLabel(status)}`),
      }
    })
  }

  /** Terapkan "sudah diposting" ke state lokal. */
  const applyMarkPostedLocal = (id: string) => {
    setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r,
          isPostedToIg: true,
          status: r.status === 'REGISTERED' ? 'PUBLISHED' : r.status,
        } : r),
        notifications: pushNotification(s, id, `Foto ${target.childFullName} sudah diposting ke Instagram.`, 'POSTED', 'Foto diposting'),
      }
    })
  }

  /** Terapkan "batal posting" ke state lokal (MA-18). */
  const applyUnpublishLocal = (id: string) => {
    setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r,
          isPostedToIg: false,
          status: r.status === 'PUBLISHED' ? 'REGISTERED' : r.status,
        } : r),
        notifications: pushNotification(s, id, `Posting foto ${target.childFullName} dibatalkan — pendaftaran kembali Terdaftar.`, 'APPROVED', 'Posting dibatalkan'),
        auditLog: audit(s, 'Posting dibatalkan', `${target.childFullName} · Sudah Diposting → Terdaftar`),
      }
    })
  }

  /** Terapkan hapus pendaftaran ke state lokal (kupon ikut dilepas).
   *  Hasil generate peserta ikut dibersihkan (state + meta + blob +
   *  tanda arsip) — tanpa ini sisa generate tertinggal di Aset
   *  (temuan user 2026-12-15). */
  const applyDeleteRegistrationLocal = (id: string, target: Registration) => {
    const orphanDesigns = (state.generatedDesigns ?? []).filter((d) => d.registrationId === id)
    orphanDesigns.forEach((d) => {
      void deleteArtwork(d.pngKey)
      if (d.psdKey) void deleteArtwork(d.psdKey)
      removeGeneratedDesignMeta(d.pngKey)
      if (d.psdKey) removeGeneratedDesignMeta(d.psdKey)
    })
    removeLocalArchiveMarks(orphanDesigns.map((d) => d.id))
    setState((s) => {
      const released = releaseCouponsForRegistration(s, id)
      return {
        ...s,
        registrations: s.registrations.filter((r) => r.id !== id),
        generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.registrationId !== id),
        coupons: released.coupons,
        eventCoupons: released.eventCoupons,
        notifications: (s.notifications ?? []).filter((n) => n.registrationId !== id),
        auditLog: audit(s, 'Pendaftaran dihapus', `${target.childFullName} · Event #${target.eventId}`),
      }
    })
  }

  /** Terapkan perubahan pemenang ke state lokal (dipakai updateWinner
   *  setelah server menjawab ok di mode GAS, atau langsung di mode lokal). */
  const applyUpdateWinnerLocal = (id: string, patch: Partial<Winner>) => {
    setState((s) => {
      const target = s.winners.find((w) => w.id === id)
      if (!target) return s
      let nextPatch = patch
      if (patch.selectedPhotoId !== undefined) {
        const resolved = resolveWinnerPhoto(s.registrations, target.registrationId, patch.selectedPhotoId)
        nextPatch = { ...patch, selectedPhotoId: resolved || patch.selectedPhotoId }
      }
      // Alamat Admin: samakan state lokal dengan yang ditulis server
      // (actionUpdateFulfillment menyusun shippingAddress + stempel ADMIN +
      // waktu setiap edit alamat) — tanpa ini badge Pengiriman tetap
      // "Alamat belum diisi" sampai muat ulang, padahal alamat tersimpan.
      // Sama seperti applyLocal submitWinnerAddress (stempel WINNER).
      const addressFields = ['recipientName', 'addressLine', 'districtCity', 'postalCode', 'recipientPhone'] as const
      if (addressFields.some((f) => patch[f] !== undefined)) {
        const merged = {
          recipientName: patch.recipientName ?? target.recipientName ?? '',
          addressLine: patch.addressLine ?? target.addressLine ?? '',
          districtCity: patch.districtCity ?? target.districtCity ?? '',
          postalCode: patch.postalCode ?? target.postalCode ?? '',
          recipientPhone: patch.recipientPhone ?? target.recipientPhone ?? '',
        }
        nextPatch = {
          ...nextPatch,
          shippingAddress: formatWinnerAddress(merged),
          shippingSubmittedBy: 'ADMIN' as const,
          shippingSubmittedAt: new Date().toISOString(),
        }
      }
      const next: AppState = { ...s, winners: s.winners.map((w) => w.id === id ? { ...w, ...nextPatch } : w) }
      if (patch.fulfillmentStatus === 'COMPLETED') {
        next.registrations = s.registrations.map((r) =>
          r.id === target.registrationId && r.status === 'JUDGED' ? { ...r, status: 'FULFILLED' as const } : r)
        next.notifications = pushNotification(next, target.registrationId, `Hadiah ${target.awardTitle} sudah selesai dikirim.`, 'FULFILLED', 'Hadiah dikirim')
      }
      return next
    })
  }

  /**
   * Terapkan publish pemenang ke state lokal dari snapshot `state`
   * (dipakai cabang lokal + cabang GAS setelah server menjawab ok).
   * Mengembalikan daftar pemenang baru (untuk pemetaan id GAS, MA-10).
   * OM-22: kupon retensi GT/VO TIDAK lagi dibuat — server publishWinners
   * tidak menerbitkan kupon; klaim lama dihapus.
   */
  const applyPublishWinnersLocal = (eventId: number, selections: WinnerSelection[]): Winner[] => {
    const s = state
    const now = new Date().toISOString()
    const seen = new Map<Winner['awardGroup'], Set<string>>()
    const allowed = selections.filter((sel) => {
      if (sel.awardGroup !== 'GOLDEN_TICKET' && sel.awardGroup !== 'VOUCHER_EXTRA') return true
      const group = seen.get(sel.awardGroup) ?? new Set<string>()
      if (group.has(sel.registrationId) || group.size >= 20) return false
      group.add(sel.registrationId)
      seen.set(sel.awardGroup, group)
      return true
    })
    const existing = s.winners.filter((w) => w.eventId === eventId)
    const kept = existing.filter((w) => !allowed.some((sel) => sel.registrationId === w.registrationId && sel.awardTitle === w.awardTitle))
    const createdIds = new Set<string>()
    const newWinners: Winner[] = allowed.map((sel) => {
      const prev = existing.find((w) => w.registrationId === sel.registrationId && w.awardTitle === sel.awardTitle)
      if (prev) {
        return {
          ...prev,
          selectedPhotoId: resolveWinnerPhoto(s.registrations, sel.registrationId, sel.photoId ?? prev.selectedPhotoId ?? undefined),
          cashPrize: sel.cashPrize,
          trophyType: sel.trophyType,
          categoryScope: sel.categoryScope,
          ...(sel.prizeId !== undefined ? { prizeId: sel.prizeId } : {}),
        }
      }
      const fresh: Winner = {
        id: uid('win'),
        eventId,
        registrationId: sel.registrationId,
        selectedPhotoId: resolveWinnerPhoto(s.registrations, sel.registrationId, sel.photoId),
        awardGroup: sel.awardGroup,
        categoryScope: sel.categoryScope,
        awardTitle: sel.awardTitle,
        cashPrize: sel.cashPrize,
        trophyType: sel.trophyType,
        ...(sel.prizeId ? { prizeId: sel.prizeId } : {}),
        fulfillmentStatus: 'PENDING',
        trackingNumber: '',
        shippingAddress: '',
        paymentAccount: '',
        createdAt: now,
      }
      createdIds.add(fresh.id)
      return fresh
    })
    let notifications = s.notifications ?? []
    for (const w of newWinners) {
      if (!createdIds.has(w.id)) continue
      const reg = s.registrations.find((r) => r.id === w.registrationId)
      if (reg) notifications = [...notifications, { id: uid('ntf'), registrationId: reg.id, eventId: reg.eventId, kind: 'WINNER', title: 'Pemenang diumumkan', message: `Selamat! ${reg.childFullName} memenangkan ${w.awardTitle}.`, createdAt: now, read: false }]
    }
    setState((cur) => ({
      ...cur,
      winners: [...cur.winners.filter((w) => w.eventId !== eventId), ...kept, ...newWinners],
      registrations: cur.registrations.map((r) =>
        newWinners.some((w) => w.registrationId === r.id) && (r.status === 'REGISTERED' || r.status === 'PUBLISHED')
          ? { ...r, status: 'JUDGED' as const }
          : r),
      events: cur.events.map((e) => e.id === eventId ? { ...e, status: 'ANNOUNCED' } : e),
      notifications,
      auditLog: audit(cur, 'Pemenang diterbitkan', `${newWinners.length} pemenang · Event #${eventId}`),
    }))
    return newWinners
  }

  /**
   * Alur tulis pemenang di server (CA-3) — dipakai updateWinner dan
   * updateFulfillment: updateFulfillment dulu (alamat + rekening +
   * metode + status + resi), lalu updateWinner (field pemenang).
   * State lokal hanya berubah bila server ok.
   */
  const updateWinnerOnGas = async (id: string, patch: Partial<Winner>): Promise<ActionResult> => {
    const target = state.winners.find((w) => w.id === id)
    if (!target) return { ok: false, message: 'Pemenang tidak ditemukan.' }
    try {
      const addressFields = ['recipientName', 'addressLine', 'districtCity', 'postalCode', 'recipientPhone'] as const
      const hasAddressPatch = addressFields.some((f) => patch[f] !== undefined)
      const hasFulfillmentPatch = patch.fulfillmentStatus !== undefined || patch.trackingNumber !== undefined
        || patch.paymentAccount !== undefined || patch.paymentMethod !== undefined || hasAddressPatch
      if (hasFulfillmentPatch) {
        const fulfillmentPatch: Record<string, unknown> = {
          winnerId: resolveGasWinnerId(id),
          fulfillmentStatus: patch.fulfillmentStatus ?? target.fulfillmentStatus,
          trackingNumber: patch.trackingNumber ?? target.trackingNumber ?? '',
          paymentAccount: patch.paymentAccount ?? target.paymentAccount ?? '',
          paymentMethod: patch.paymentMethod ?? target.paymentMethod ?? '',
        }
        for (const f of addressFields) {
          if (patch[f] !== undefined) fulfillmentPatch[f] = patch[f]
        }
        await gas('updateFulfillment', fulfillmentPatch, { withSession: true })
      }
      const winnerFields: Record<string, unknown> = {}
      if (patch.selectedPhotoId !== undefined) {
        winnerFields.selectedPhotoId = resolveWinnerPhoto(state.registrations, target.registrationId, patch.selectedPhotoId) || patch.selectedPhotoId
      }
      if (patch.awardTitle !== undefined) winnerFields.awardTitle = patch.awardTitle
      if (patch.awardGroup !== undefined) winnerFields.awardGroup = patch.awardGroup
      if (patch.categoryScope !== undefined) winnerFields.categoryScope = patch.categoryScope
      if (patch.cashPrize !== undefined) winnerFields.cashPrize = patch.cashPrize
      if (patch.prizeChoice !== undefined) winnerFields.prizeChoice = patch.prizeChoice
      if (patch.trophyType !== undefined) winnerFields.trophyType = patch.trophyType
      if (patch.prizeId !== undefined) winnerFields.prizeId = patch.prizeId === null ? null : resolveGasId('Prizes', patch.prizeId)
      if (Object.keys(winnerFields).length > 0) {
        await gas('updateWinner', { winnerId: resolveGasWinnerId(id), ...winnerFields }, { withSession: true })
      }
      applyUpdateWinnerLocal(id, patch)
      return { ok: true, message: 'Pemenang diperbarui.' }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Gagal memperbarui pemenang.'
      setGasError(`Perubahan pemenang gagal: ${message}`)
      return { ok: false, message }
    }
  }

  /**
   * Bangun event baru (dipakai createEvent lokal + GAS). Murni komputasi
   * dari snapshot `state` — tanpa efek samping — sehingga bisa dipanggil
   * dua kali (draf untuk create server, lalu final dengan id balikan).
   */
  const buildNewEvent = (eventNumber: number, theme: string, duplicateFrom: number | undefined, id: number): { newEvent: ContestEvent; catalogPackages: CatalogPackage[]; homeConfig: HomeConfig; paymentMethods: PaymentMethodItem[]; prizes: Prize[]; costItems: CostItem[]; faqItems: FaqItem[] } => {
    const source = state.events.find((e) => e.id === duplicateFrom)
    // Metode bayar default (keputusan user 2026-12-13: QRIS+DANA+BNI):
    // event baru menyalin metode AKTIF dari event sumber duplikat, atau
    // dari event OPEN terakhir yang punya metode aktif (fallback event
    // terakhir ber-metode aktif) — Owner tidak mengisi ulang tiap event.
    const activeMethodsOf = (eventId: number) => (state.paymentMethods ?? []).filter((m) => m.eventId === eventId && m.isActive)
    const defaultSource = source && activeMethodsOf(source.id).length > 0
      ? source
      : [...state.events].sort((a, b) => b.eventNumber - a.eventNumber).find((e) => e.status === 'OPEN' && activeMethodsOf(e.id).length > 0)
        ?? [...state.events].sort((a, b) => b.eventNumber - a.eventNumber).find((e) => activeMethodsOf(e.id).length > 0)
    const maxMethodId = (state.paymentMethods ?? []).reduce((mx, m) => Math.max(mx, m.id), 0)
    // Tanpa sumber duplikat = DEFAULT PRESET utuh (2026-12-14): paket,
    // hadiah, buku modal, FAQ, template, pembayaran QRIS/DANA/BNI.
    const preset = source ? null : makeDefaultPreset(id, maxMethodId)
    const paymentMethods: PaymentMethodItem[] = defaultSource
      ? activeMethodsOf(defaultSource.id).map((m, i) => ({ ...m, id: maxMethodId + i + 1, eventId: id, usageCount: 0 }))
      : preset ? preset.paymentMethods : []
    const now = new Date().toISOString()
    const packages = source
      ? source.packages.map((p, i) => ({ ...p, id: id * 100 + i + 1, eventId: id }))
      : makePackages(id, id * 100)
    const templates = source
      ? source.templates.map((t) => ({
        ...t, id: uid('tpl'), eventId: id, layoutConfig: JSON.parse(JSON.stringify(t.layoutConfig)), updatedAt: now,
      }))
      : makeTemplates(id)
    const newEvent: ContestEvent = {
      id,
      eventNumber,
      title: canonicalEventTitle(eventNumber),
      theme,
      description: source?.description ?? DEFAULT_DESCRIPTION,
      openDate: now,
      closeDate: source?.closeDate ?? now,
      announcementDate: source?.announcementDate ?? now,
      status: 'DRAFT',
      isAntiZonkActive: source?.isAntiZonkActive ?? true,
      isGiveawayActive: source?.isGiveawayActive ?? true,
      giveawayTitle: source?.giveawayTitle ?? DEFAULT_GIVEAWAY_TITLE,
      babyMaxMonths: source?.babyMaxMonths ?? 30,
      kidsMaxMonths: source?.kidsMaxMonths ?? 167,
      enabledCategories: source ? enabledCategoriesOf(source) : [...DEFAULT_ENABLED_CATEGORIES],
      paymentInfo: source?.paymentInfo ?? DEFAULT_PAYMENT_INFO,
      qrisImageKey: source?.qrisImageKey,
      packages,
      templates,
      createdAt: now,
    }
    return { newEvent, catalogPackages: makeCatalogPackages(id), homeConfig: defaultHomeConfig(id), paymentMethods, prizes: preset?.prizes ?? [], costItems: preset?.costItems ?? [], faqItems: preset?.faqItems ?? [] }
  }

  /**
   * Bangun salinan event (dipakai duplicateEvent lokal + GAS). Murni
   * komputasi dari snapshot `state`. Set salinan sama seperti dulu:
   * paket/hadiah (dengan jenisnya)/metode bayar/template/teks SOP/
   * struktur buku biaya (harga direset Rp 0 / RENCANA, kaitan hadiah↔biaya
   * dipetakan ulang); TIDAK disalin: registrations, winners, coupons,
   * generatedDesigns. OM-21: tanggal hasil duplikat divalidasi — bila
   * tutup/pengumuman sumber sudah lewat, digeser (tutup = buka + 30 hari,
   * pengumuman = tutup + 7 hari).
   */
  const buildDuplicatedEvent = (eventId: number, newId: number, newEventNumber: number): {
    newEvent: ContestEvent; prizes: Prize[]; costItems: CostItem[]; catalogPackages: CatalogPackage[];
    paymentMethods: PaymentMethodItem[]; faqItems: FaqItem[]; homeConfig: HomeConfig;
  } | null => {
    const src = state.events.find((e) => e.id === eventId)
    if (!src) return null
    const now = new Date().toISOString()
    const srcPrizes = (state.prizes ?? []).filter((p) => p.eventId === eventId)
    const srcCosts = (state.costItems ?? []).filter((c) => c.eventId === eventId)
    const maxPrizeId = (state.prizes ?? []).reduce((m, p) => Math.max(m, p.id), 0)
    const maxCostId = (state.costItems ?? []).reduce((m, c) => Math.max(m, c.id), 0)
    const prizeIdMap = new Map(srcPrizes.map((p, i) => [p.id, maxPrizeId + i + 1]))
    const costIdMap = new Map(srcCosts.map((c, i) => [c.id, maxCostId + i + 1]))
    const newCostItems: CostItem[] = srcCosts.map((c) => ({
      ...c, id: costIdMap.get(c.id)!, eventId: newId, unitCost: 0, totalCost: 0, status: 'RENCANA' as const,
      prizeId: c.prizeId !== undefined ? prizeIdMap.get(c.prizeId) : undefined,
    }))
    const prizes: Prize[] = withLinkedCostCounts(
      srcPrizes.map((p) => ({ ...p, id: prizeIdMap.get(p.id)!, eventId: newId, usageCount: 0 })),
      newCostItems,
    )
    const catalogSuffix = (catId: string) => {
      const prefix = `cat-${eventId}-`
      return catId.startsWith(prefix) ? catId.slice(prefix.length) : uid('cat')
    }
    const openDate = now
    const closeDate = new Date(src.closeDate).getTime() > new Date(openDate).getTime()
      ? src.closeDate
      : new Date(new Date(openDate).getTime() + 30 * 24 * 3600 * 1000).toISOString()
    const announcementDate = new Date(src.announcementDate).getTime() > new Date(closeDate).getTime()
      ? src.announcementDate
      : new Date(new Date(closeDate).getTime() + 7 * 24 * 3600 * 1000).toISOString()
    const newEvent: ContestEvent = {
      id: newId,
      eventNumber: newEventNumber,
      title: canonicalEventTitle(newEventNumber),
      theme: src.theme,
      description: src.description,
      openDate,
      closeDate,
      announcementDate,
      status: 'DRAFT',
      isAntiZonkActive: src.isAntiZonkActive,
      isGiveawayActive: src.isGiveawayActive,
      giveawayTitle: src.giveawayTitle,
      babyMaxMonths: src.babyMaxMonths,
      kidsMaxMonths: src.kidsMaxMonths,
      enabledCategories: enabledCategoriesOf(src),
      paymentInfo: src.paymentInfo,
      qrisImageKey: src.qrisImageKey,
      packages: src.packages.map((p, i) => ({ ...p, id: newId * 100 + i + 1, eventId: newId })),
      templates: src.templates.map((t) => ({
        ...t, id: uid('tpl'), eventId: newId, layoutConfig: JSON.parse(JSON.stringify(t.layoutConfig)), updatedAt: now,
      })),
      createdAt: now,
    }
    const srcConfig = (state.homeConfigs ?? []).find((c) => c.eventId === eventId)
    return {
      newEvent,
      prizes,
      costItems: newCostItems,
      catalogPackages: (state.eventPackages ?? []).filter((p) => p.eventId === eventId)
        .map((p) => ({ ...p, id: `cat-${newId}-${catalogSuffix(p.id)}`, eventId: newId })),
      paymentMethods: (state.paymentMethods ?? []).filter((m) => m.eventId === eventId)
        .map((m, i) => ({
          ...m,
          id: (state.paymentMethods ?? []).reduce((mx, x) => Math.max(mx, x.id), 0) + i + 1,
          eventId: newId,
        })),
      faqItems: (state.faqItems ?? []).filter((f) => f.eventId === eventId)
        .map((f) => ({ ...f, id: uid('faq'), eventId: newId })),
      homeConfig: srcConfig ? { ...srcConfig, eventId: newId } : defaultHomeConfig(newId),
    }
  }

  /**
   * Auto-generate aset (disetujui user 2026-12-09): frame peserta dibuat
   * otomatis saat Admin menandai Diposting, poster pemenang saat Owner
   * menetapkan pemenang. Generate jalan di latar belakang (fire-and-forget,
   * TIDAK memblokir aksi utama), hasilnya masuk generatedDesigns (antrean
   * di halaman Aset) — TIDAK PERNAH mengunduh otomatis. Gagal generate
   * tidak menggagalkan aksi utama; statusnya tercatat di autoGenerateJobs
   * dan bisa dibuat ulang manual dari Aset.
   */

  /** Simpan satu desain hasil generate — dipakai aksi saveGeneratedDesign
   *  dan pemicu auto-generate (logika dedupe yang sama, satu tempat). */
  const applySaveGeneratedDesign = (design: GeneratedDesign) => {
    // A3: menimpa desain yang sama (kunci dedupe templateType +
    // registrationId + variant) menghapus blob lama + metanya agar
    // tidak jadi yatim di IndexedDB. Meta baru sudah ditulis lib
    // (generateType) — di sini JANGAN dobel.
    setState((s) => {
      const old = (s.generatedDesigns ?? []).find((d) =>
        d.templateType === design.templateType
        && (d.registrationId ?? '') === (design.registrationId ?? '')
        && (d.variant ?? '') === (design.variant ?? ''))
      if (old && old.id !== design.id) {
        void deleteArtwork(old.pngKey)
        if (old.psdKey) void deleteArtwork(old.psdKey)
        removeGeneratedDesignMeta(old.pngKey)
        if (old.psdKey) removeGeneratedDesignMeta(old.psdKey)
      }
      return {
        ...s,
        generatedDesigns: [
          ...(s.generatedDesigns ?? []).filter((d) =>
            !(d.templateType === design.templateType
              && (d.registrationId ?? '') === (design.registrationId ?? '')
              && (d.variant ?? '') === (design.variant ?? ''))),
          design,
        ],
      }
    })
    // Arsip Telegram hasil generate (2026-12-14): antre di latar belakang,
    // dedupe hash di server, gagal tidak memblokir generate. Dinamis
    // supaya tidak ikut bundle publik.
    void import('../lib/telegramArchive')
      .then((m) => m.archiveGeneratedDesign(design, design.title))
      .catch(() => undefined)
  }

  /** Catat status satu pekerjaan auto-generate. */
  const applyAutoGenerateJob = (job: AutoGenerateJob) => {
    setState((s) => ({
      ...s,
      autoGenerateJobs: { ...(s.autoGenerateJobs ?? {}), [job.key]: job },
    }))
  }

  const autoGenerateDeps = (snapshot: AppState) => ({
    saveDesign: applySaveGeneratedDesign,
    setJob: applyAutoGenerateJob,
    actor: snapshot.currentUser?.name ?? snapshot.currentUser?.email ?? 'staf',
  })

  /** Pemicu frame peserta — dipanggil setelah markPosted berhasil.
   *  Mesin desain (Fabric/ag-psd/JSZip) dimuat dinamis supaya tidak ikut
   *  bundle utama publik (percepatan muat 2026-12-11). */
  const triggerAutoGenerateParticipantFrame = (snapshot: AppState, registrationId: string) => {
    void import('../lib/autoGenerate')
      .then((m) => m.autoGenerateParticipantFrame(snapshot, registrationId, autoGenerateDeps(snapshot)))
      .catch(() => applyAutoGenerateJob({
        key: `frame:${registrationId}`, templateType: 'PARTICIPANT_FRAME', status: 'failed',
        message: 'Mesin desain gagal dimuat. Coba generate manual dari menu Aset.',
        updatedAt: new Date().toISOString(),
      }))
  }

  /** Pemicu poster pemenang — dipanggil setelah pemenang ditetapkan. */
  const triggerAutoGenerateWinnerPosters = (snapshot: AppState, winners: Winner[]) => {
    for (const w of winners) {
      void import('../lib/autoGenerate')
        .then((m) => m.autoGenerateWinnerPoster(snapshot, w, autoGenerateDeps(snapshot)))
        .catch(() => applyAutoGenerateJob({
          key: `poster:${w.id}`, templateType: 'WINNER_SINGLE_FRAME', status: 'failed',
          message: 'Mesin desain gagal dimuat. Coba generate manual dari menu Aset.',
          updatedAt: new Date().toISOString(),
        }))
    }
  }

  const value = useMemo<StoreValue>(() => ({
    state,
    storageError,

    // --- Sesi & muat awal (shim live) ---
    // Diturunkan dari currentUser/currentRole lt2. Mode GAS: sesi hanya
    // ada bila token sesi GAS tersimpan (getGasSession) — state lokal yang
    // basi (currentUser dari localStorage tanpa sesi GAS) tidak dihitung.
    session: state.currentUser && state.currentRole !== 'PUBLIC' && (!isGasEnabled() || getGasSession())
      ? {
          token: isGasEnabled() ? (getGasSession() ?? '') : `local:${state.currentUser.id}`,
          userId: state.currentUser.id,
          name: state.currentUser.name,
          email: state.currentUser.email,
          role: state.currentRole as Exclude<Role, 'PUBLIC'>,
        }
      : null,
    loading: isGasEnabled() ? gasStatus === 'loading' : false,

    signIn: async (email, password) => {
      const clean = email.trim()
      if (isGasEnabled()) {
        // Cabang GAS — logika yang sama dengan gasLogin lt2.
        try {
          const res = await gas<{
            session: string
            expiresAt: string
            user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean; isPrimaryOwner: boolean }
          }>('staffLogin', { email: clean, password })
          setGasSession(res.session, res.expiresAt)
          const role = res.user.role
          setState((s) => ({
            ...s,
            currentRole: role,
            currentUser: s.users.find((u) => u.id === res.user.id)
              ?? { id: res.user.id, name: res.user.name, email: res.user.email, role, isActive: res.user.active, hasPassword: true },
            sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: res.user.id, createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() }],
          }))
          persistLiveSession({ token: res.session, userId: res.user.id, name: res.user.name, email: res.user.email, role })
          void gasRefresh(role)
          return { ok: true, message: `Selamat datang, ${res.user.name}.` }
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Login gagal.' }
        }
      }
      // Cabang lokal — logika yang sama dengan loginStaff lt2.
      const user = (state.staffUsers ?? []).find((u) => u.email.trim().toLowerCase() === clean.toLowerCase())
      if (!user) return { ok: false, message: 'Email atau kata sandi salah.' }
      if (!user.active) return { ok: false, message: 'Akun ini tidak aktif.' }
      if (!user.passwordHash) return { ok: false, message: 'Kata sandi belum diatur. Minta Owner mengatur kata sandi Anda.' }
      if (!verifyPassword(password, user.passwordHash)) return { ok: false, message: 'Email atau kata sandi salah.' }
      const now = new Date().toISOString()
      setState((s) => ({
        ...s,
        currentRole: user.role,
        currentUser: s.users.find((u) => u.id === user.id) ?? s.users.find((u) => u.email === user.email) ?? null,
        sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: user.id, createdAt: now, lastActiveAt: now }],
      }))
      persistLiveSession({ token: `local:${user.id}`, userId: user.id, name: user.name, email: user.email, role: user.role })
      return { ok: true, message: `Selamat datang, ${user.name}.` }
    },

    signInWithGoogle: async (credential) => {
      if (!isGasEnabled()) {
        return { ok: false, message: 'Login dengan Google hanya tersedia di mode server. Masuk dengan email dan kata sandi.' }
      }
      try {
        // Parameter SENGAJA googleCredential — nama token/session akan
        // menimpa token API/sesi pada payload GAS.
        const res = await gas<{
          session: string
          expiresAt: string
          user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean; isPrimaryOwner: boolean }
        }>('loginGoogle', { googleCredential: credential })
        setGasSession(res.session, res.expiresAt)
        const role = res.user.role
        setState((s) => ({
          ...s,
          currentRole: role,
          currentUser: s.users.find((u) => u.id === res.user.id)
            ?? { id: res.user.id, name: res.user.name, email: res.user.email, role, isActive: res.user.active, hasPassword: true },
          sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: res.user.id, createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() }],
        }))
        persistLiveSession({ token: res.session, userId: res.user.id, name: res.user.name, email: res.user.email, role })
        void gasRefresh(role)
        return { ok: true, message: `Selamat datang, ${res.user.name}.` }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Login Google gagal.' }
      }
    },

    setGoogleClientId: async (clientId) => {
      if (!isGasEnabled()) {
        return { ok: false, message: 'Login dengan Google hanya tersedia di mode server.' }
      }
      try {
        const res = await gas<{ googleClientId: string; message: string }>(
          'setGoogleClientId',
          { googleClientId: clientId.trim() },
          { withSession: true },
        )
        return { ok: true, message: res.message }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal menyimpan Client ID.' }
      }
    },

    setupOwner: async (name, email, password) => {
      const cleanEmail = email.trim()
      // OM-16/mA-20: samakan minimum kata sandi klien dengan server (8).
      if (password.length < 8) return { ok: false, message: 'Password/PIN minimal 8 karakter.' }
      if (isGasEnabled()) {
        // Cabang GAS — alur yang sama dengan Login.tsx lt2 (gasSetupOwner
        // lalu gasLogin), ditambah penerbitan kode pemulihan seperti live.
        try {
          await gas('setupOwner', { name: name.trim(), email: cleanEmail, password })
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat Owner.' }
        }
        try {
          const login = await gas<{
            session: string
            expiresAt: string
            user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean }
          }>('staffLogin', { email: cleanEmail, password })
          setGasSession(login.session, login.expiresAt)
          setState((s) => ({
            ...s,
            currentRole: login.user.role,
            currentUser: s.users.find((u) => u.id === login.user.id)
              ?? { id: login.user.id, name: login.user.name, email: login.user.email, role: login.user.role, isActive: login.user.active, hasPassword: true },
            sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: login.user.id, createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() }],
          }))
          persistLiveSession({ token: login.session, userId: login.user.id, name: login.user.name, email: login.user.email, role: login.user.role })
          void gasRefresh(login.user.role)
        } catch {
          return { ok: false, message: 'Akun Owner dibuat, tetapi login otomatis gagal. Silakan masuk dengan kata sandi baru.' }
        }
        try {
          const rc = await gas<{ recoveryCode: string }>('createRecoveryCode', {}, { withSession: true })
          return { ok: true, message: 'Akun Owner siap. Selamat datang!', recoveryCode: rc.recoveryCode }
        } catch {
          return { ok: true, message: 'Akun Owner siap. Selamat datang! Buat kode pemulihan dari halaman Akun & Audit.' }
        }
      }
      // Cabang lokal — jalur setup Login.tsx lt2 (saveStaffUser + loginStaff).
      const staffUsers = state.staffUsers ?? []
      const primaryOwner = staffUsers.find((u) => u.isPrimaryOwner) ?? staffUsers.find((u) => u.role === 'OWNER')
      if (primaryOwner?.passwordHash) {
        return { ok: false, message: 'Akun Owner sudah diatur. Masuk dengan kata sandi Owner.' }
      }
      let owner: StaffUser
      if (primaryOwner) {
        owner = { ...primaryOwner, passwordHash: hashPassword(password) }
      } else {
        if (!name.trim()) return { ok: false, message: 'Nama Owner wajib diisi.' }
        if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return { ok: false, message: 'Email Owner tidak valid.' }
        owner = {
          id: uid('usr'), name: name.trim(), email: cleanEmail, role: 'OWNER',
          passwordHash: hashPassword(password), active: true, isPrimaryOwner: true,
          recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
        }
      }
      // Terbitkan kode pemulihan sekali tampil (seperti live) + simpan hash-nya.
      const code = randomRecoveryCode()
      const salt = randomSalt()
      const ownerWithCode: StaffUser = {
        ...owner,
        recoveryCodeHash: hashRecoveryCode(code, salt),
        recoverySalt: salt,
        recoveryAttempts: 0,
        recoveryLockedUntil: null,
      }
      const mirror: AppUser = { id: ownerWithCode.id, name: ownerWithCode.name, email: ownerWithCode.email, role: 'OWNER', isActive: true, hasPassword: true }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).some((u) => u.id === ownerWithCode.id)
          ? (s.staffUsers ?? []).map((u) => (u.id === ownerWithCode.id ? ownerWithCode : u))
          : [...(s.staffUsers ?? []), ownerWithCode],
        users: s.users.some((u) => u.id === ownerWithCode.id)
          ? s.users.map((u) => (u.id === ownerWithCode.id ? mirror : u))
          : [...s.users, mirror],
        auditLog: audit(s, 'Akun Owner dibuat', `${ownerWithCode.name} (setup awal)`),
      }))
      const now = new Date().toISOString()
      setState((s) => ({
        ...s,
        currentRole: 'OWNER',
        currentUser: s.users.find((u) => u.id === ownerWithCode.id) ?? mirror,
        sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: ownerWithCode.id, createdAt: now, lastActiveAt: now }],
      }))
      persistLiveSession({ token: `local:${ownerWithCode.id}`, userId: ownerWithCode.id, name: ownerWithCode.name, email: ownerWithCode.email, role: 'OWNER' })
      return { ok: true, message: 'Akun Owner siap. Selamat datang!', recoveryCode: code }
    },

    signOut: () => {
      clearLiveSession()
      clearHydratedMarker()
      clearPhotoCache()
      if (isGasEnabled()) clearGasSession()
      setState((s) => ({
        ...s,
        currentRole: 'PUBLIC',
        currentUser: null,
        sessions: (s.sessions ?? []).filter((ses) => ses.userId !== s.currentUser?.id),
      }))
    },

    generateRecoveryCode: async () => {
      if (isGasEnabled()) {
        // Cabang GAS — sama dengan gasCreateRecoveryCode lt2.
        try {
          const res = await gas<{ recoveryCode: string }>('createRecoveryCode', {}, { withSession: true })
          return { ok: true, message: 'Kode pemulihan baru dibuat.', recoveryCode: res.recoveryCode }
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat kode pemulihan.' }
        }
      }
      // Cabang lokal — logika yang sama dengan issueRecoveryCode lt2,
      // untuk akun Owner yang sedang masuk.
      const user = state.currentUser ? (state.staffUsers ?? []).find((u) => u.id === state.currentUser?.id) : undefined
      if (!user || state.currentRole !== 'OWNER') {
        return { ok: false, message: 'Hanya Owner yang boleh menerbitkan kode pemulihan.' }
      }
      const code = randomRecoveryCode()
      const salt = randomSalt()
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === user.id ? {
          ...u, recoveryCodeHash: hashRecoveryCode(code, salt), recoverySalt: salt,
          recoveryAttempts: 0, recoveryLockedUntil: null,
        } : u)),
        auditLog: audit(s, 'Kode pemulihan diterbitkan', user.name),
      }))
      return { ok: true, message: 'Kode pemulihan baru dibuat.', recoveryCode: code }
    },

    recoverWithCode: async (email, code, newPassword) => {
      const cleanEmail = email.trim()
      // OM-16: samakan minimum kata sandi klien dengan server (8).
      if (newPassword.length < 8) return { ok: false, message: 'Kata sandi baru minimal 8 karakter.' }
      if (isGasEnabled()) {
        // Cabang GAS — reset di server (gasResetPasswordWithCode), lalu
        // masuk + terbitkan kode pemulihan baru seperti live.
        try {
          await gas('resetPasswordWithCode', { email: cleanEmail, code, newPassword })
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Pemulihan gagal. Coba lagi.' }
        }
        try {
          const login = await gas<{
            session: string
            expiresAt: string
            user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean }
          }>('staffLogin', { email: cleanEmail, password: newPassword })
          setGasSession(login.session, login.expiresAt)
          setState((s) => ({
            ...s,
            currentRole: login.user.role,
            currentUser: s.users.find((u) => u.id === login.user.id)
              ?? { id: login.user.id, name: login.user.name, email: login.user.email, role: login.user.role, isActive: login.user.active, hasPassword: true },
            sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: login.user.id, createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() }],
          }))
          persistLiveSession({ token: login.session, userId: login.user.id, name: login.user.name, email: login.user.email, role: login.user.role })
          void gasRefresh(login.user.role)
        } catch {
          return { ok: true, message: 'Password berhasil direset. Silakan masuk dengan kata sandi baru.' }
        }
        try {
          const rc = await gas<{ recoveryCode: string }>('createRecoveryCode', {}, { withSession: true })
          return { ok: true, message: 'Password berhasil direset. Anda sudah masuk sebagai Owner.', recoveryCode: rc.recoveryCode }
        } catch {
          return { ok: true, message: 'Password berhasil direset. Anda sudah masuk sebagai Owner.' }
        }
      }
      // Cabang lokal — alur yang sama dengan Login.tsx lt2 (verifyRecoveryCode
      // lalu saveStaffUser dengan hash baru), ditambah masuk + kode baru.
      const user = (state.staffUsers ?? []).find((u) => u.email.trim().toLowerCase() === cleanEmail.toLowerCase())
      if (!user) return { ok: false, message: 'Akun tidak ditemukan.' }
      const nowMs = Date.now()
      if (user.recoveryLockedUntil && user.recoveryLockedUntil > nowMs) {
        const minutes = Math.ceil((user.recoveryLockedUntil - nowMs) / 60000)
        return { ok: false, message: `Terlalu banyak percobaan salah. Coba lagi dalam ${minutes} menit.` }
      }
      if (!user.recoveryCodeHash || !user.recoverySalt) {
        return { ok: false, message: 'Tidak ada kode pemulihan aktif untuk akun ini.' }
      }
      if (hashRecoveryCode(code, user.recoverySalt) !== user.recoveryCodeHash) {
        const attempts = (user.recoveryAttempts ?? 0) + 1
        const locked = attempts >= 5
        setState((s) => ({
          ...s,
          staffUsers: (s.staffUsers ?? []).map((u) => (u.id === user.id ? {
            ...u,
            recoveryAttempts: attempts,
            recoveryLockedUntil: locked ? nowMs + 30 * 60 * 1000 : u.recoveryLockedUntil ?? null,
          } : u)),
        }))
        return {
          ok: false,
          message: locked
            ? 'Terlalu banyak percobaan salah. Verifikasi kode pemulihan dikunci 30 menit.'
            : `Kode pemulihan salah. Sisa percobaan: ${5 - attempts}.`,
        }
      }
      // Kode benar → dibakar (sekali pakai), kata sandi baru disimpan,
      // kode pemulihan BARU diterbitkan sekali tampil, lalu masuk.
      const freshCode = randomRecoveryCode()
      const freshSalt = randomSalt()
      const updated: StaffUser = {
        ...user,
        passwordHash: hashPassword(newPassword),
        recoveryCodeHash: hashRecoveryCode(freshCode, freshSalt),
        recoverySalt: freshSalt,
        recoveryAttempts: 0,
        recoveryLockedUntil: null,
      }
      const mirror: AppUser = { id: updated.id, name: updated.name, email: updated.email, role: updated.role, isActive: updated.active, hasPassword: updated.passwordHash != null }
      const now = new Date().toISOString()
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === user.id ? updated : u)),
        users: s.users.some((u) => u.id === updated.id)
          ? s.users.map((u) => (u.id === updated.id ? mirror : u))
          : [...s.users, mirror],
        currentRole: updated.role,
        currentUser: s.users.find((u) => u.id === updated.id) ?? mirror,
        sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: updated.id, createdAt: now, lastActiveAt: now }],
        auditLog: audit(s, 'Kode pemulihan dipakai', updated.name),
      }))
      persistLiveSession({ token: `local:${updated.id}`, userId: updated.id, name: updated.name, email: updated.email, role: updated.role })
      return { ok: true, message: 'Password berhasil direset. Anda sudah masuk sebagai Owner.', recoveryCode: freshCode }
    },

    setRole: (role) => setState((s) => ({
      ...s, currentRole: role,
      currentUser: role === 'PUBLIC' ? null : (s.currentUser ?? s.users.find((u) => u.role === role) ?? null),
    })),

    login: (role) => setState((s) => ({
      ...s,
      currentRole: role,
      currentUser: s.users.find((u) => u.role === role) ?? null,
    })),

    logout: () => {
      clearLiveSession()
      clearHydratedMarker()
      if (isGasEnabled()) clearGasSession()
      setState((s) => ({
        ...s,
        currentRole: 'PUBLIC',
        currentUser: null,
        sessions: (s.sessions ?? []).filter((ses) => ses.userId !== s.currentUser?.id),
      }))
    },

    resetData: (confirmText?: string) => {
      if (confirmText !== undefined && confirmText.trim().toUpperCase() !== 'RESET') {
        return Promise.resolve({ ok: false, message: 'Ketik RESET untuk mengonfirmasi reset data.' })
      }
      // OM-15: di mode GAS reset DITOLAK — tidak ada aksi reset di server;
      // reset lokal hanya akan tertimpa hidrasi berikutnya dan bisa
      // menghapus sesi/kredensial lokal secara keliru. Tombol reset
      // disembunyikan di mode GAS (lihat Layout).
      if (isGasEnabled()) {
        return Promise.resolve({ ok: false, message: 'Reset data tidak tersedia di mode GAS (tidak ada aksi reset di server).' })
      }
      clearLiveSession()
      setState(createSeedState())
      return Promise.resolve({ ok: true, message: 'Data berhasil direset ke keadaan awal.' })
    },

    saveGeneratedDesign: applySaveGeneratedDesign,

    removeGeneratedDesign: (id) => {
      // A3: hapus desain juga menghapus blob PNG/PSD + metanya.
      setState((s) => {
        const old = (s.generatedDesigns ?? []).find((d) => d.id === id)
        if (old) {
          void deleteArtwork(old.pngKey)
          if (old.psdKey) void deleteArtwork(old.psdKey)
          removeGeneratedDesignMeta(old.pngKey)
          if (old.psdKey) removeGeneratedDesignMeta(old.psdKey)
        }
        return {
          ...s,
          generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.id !== id),
        }
      })
    },

    setActiveEvent: (eventId) => setState((s) => ({
      ...s,
      activeEventId: s.events.some((e) => e.id === eventId) ? eventId : s.activeEventId,
    })),

    saveEvent: (event) => {
      // OM-20: eventToGasRow mengirim nilai form apa adanya.
      // OC-3: re-OPEN lewat upsertRow tetap dijaga server.
      // Saklar kategori (2026-12-14): minimal satu kategori aktif.
      const enabled = parseEnabledCategories(event.enabledCategories)
      if (event.enabledCategories !== undefined && event.enabledCategories.length === 0) {
        return { ok: false, message: 'Minimal satu kategori harus aktif.' }
      }
      if (!isValidEventNumber(event.eventNumber)) {
        return { ok: false, message: 'Nomor event harus bilangan bulat mulai dari 1.' }
      }
      if (eventNumberConflict(state.events, event.eventNumber, event.id)) {
        return { ok: false, message: `Nomor Event Ke-${event.eventNumber} sudah dipakai event lain — pilih nomor lain.` }
      }
      const normalized = { ...event, title: canonicalEventTitle(event.eventNumber, event.title), enabledCategories: enabled, waNumber: event.waNumber?.trim() ? formatWaDisplay(event.waNumber) : event.waNumber }
      const previous = state.events.find((e) => e.id === event.id)
      const oldSlots = previous ? enabledCategoriesOf(previous).length : enabled.length
      const adjustedCosts = adjustLinkedCostQuantities(
        state.costItems ?? [], state.prizes ?? [], event.id, oldSlots, enabled.length,
      )
      const changedCosts = adjustedCosts.filter((c, i) => c !== (state.costItems ?? [])[i])
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          events: s.events.map((e) => (e.id === normalized.id ? normalized : e)),
          costItems: adjustLinkedCostQuantities(
            s.costItems ?? [], s.prizes ?? [], normalized.id, oldSlots, enabled.length,
          ),
          auditLog: audit(s, 'Event diperbarui', normalized.title),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Events', row: eventToGasRow(normalized) }, { withSession: true })
            // Qty piala tertaut predikat utama mengikuti jumlah slot baru.
            await Promise.all(changedCosts.map((c) =>
              gas('upsertRow', { table: 'CostItems', row: costItemToGasRow(c) }, { withSession: true })))
            applyLocal()
            return { ok: true, message: 'Event diperbarui.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan event.'
            setGasError(`Simpan event gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Event diperbarui.' }
    },

    createEvent: (eventNumber, theme, duplicateFrom) => {
      if (!isValidEventNumber(eventNumber)) {
        return { ok: false, message: 'Nomor event harus bilangan bulat mulai dari 1 — contoh: 4 untuk Event Ke-4.' }
      }
      if (eventNumberConflict(state.events, eventNumber)) {
        return { ok: false, message: `Nomor Event Ke-${eventNumber} sudah dipakai event lain — pilih nomor lain.` }
      }
      // OC-4/M16: mode GAS — event dibuat server dulu TANPA id (server
      // memberi id numerik max+1); baris lokal memakai id balikan itu.
      // Paket + template dibuat menyusul via upsertRow.
      if (isGasEnabled()) {
        return (async () => {
          try {
            const draft = buildNewEvent(eventNumber, theme, duplicateFrom, 0)
            const created = await createGasRow('Events', eventToGasRow(draft.newEvent))
            const serverId = Number(created.id)
            if (!Number.isFinite(serverId) || serverId <= 0) throw new Error('Server tidak mengembalikan id event.')
            const built = buildNewEvent(eventNumber, theme, duplicateFrom, serverId)
            const subResults = await Promise.allSettled([
              ...built.catalogPackages.map((p) => gas('upsertRow', { table: 'Packages', row: catalogPackageToGasRow(p) }, { withSession: true })),
              ...built.newEvent.templates.map((t) => gas('upsertRow', { table: 'Templates', row: templateToGasRow(t) }, { withSession: true })),
              ...built.paymentMethods.map((m) => gas('upsertRow', { table: 'PaymentMethods', row: paymentMethodToGasRow(m) }, { withSession: true })),
              ...built.prizes.map((pr) => gas('upsertRow', { table: 'Prizes', row: prizeToGasRow(pr) }, { withSession: true })),
              ...built.costItems.map((c) => gas('upsertRow', { table: 'CostItems', row: costItemToGasRow(c) }, { withSession: true })),
              ...built.faqItems.map((f) => gas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow(f) }, { withSession: true })),
            ])
            const failed = subResults.filter((r) => r.status === 'rejected').length
            setState((s) => ({
              ...s,
              events: [...s.events, built.newEvent],
              activeEventId: serverId,
              eventPackages: [...(s.eventPackages ?? []), ...built.catalogPackages],
              paymentMethods: [...(s.paymentMethods ?? []), ...built.paymentMethods],
              prizes: [...(s.prizes ?? []), ...built.prizes],
              costItems: [...(s.costItems ?? []), ...built.costItems],
              faqItems: [...(s.faqItems ?? []), ...built.faqItems],
              homeConfigs: [...(s.homeConfigs ?? []), built.homeConfig],
              auditLog: audit(s, 'Event dibuat', built.newEvent.title),
            }))
            if (failed > 0) {
              const message = `Event dibuat, tetapi ${failed} paket/template gagal tersimpan di server.`
              setGasError(message)
              return { ok: false, message }
            }
            return { ok: true, message: 'Event dibuat.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal membuat event.'
            setGasError(`Buat event gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      const id = state.events.reduce((max, e) => Math.max(max, e.id), 0) + 1
      const built = buildNewEvent(eventNumber, theme, duplicateFrom, id)
      setState((s) => ({
        ...s,
        events: [...s.events, built.newEvent],
        activeEventId: id,
        eventPackages: [...(s.eventPackages ?? []), ...built.catalogPackages],
        paymentMethods: [...(s.paymentMethods ?? []), ...built.paymentMethods],
        prizes: [...(s.prizes ?? []), ...built.prizes],
        costItems: [...(s.costItems ?? []), ...built.costItems],
        faqItems: [...(s.faqItems ?? []), ...built.faqItems],
        homeConfigs: [...(s.homeConfigs ?? []), built.homeConfig],
        auditLog: audit(s, 'Event dibuat', built.newEvent.title),
      }))
      return { ok: true, message: 'Event dibuat.' }
    },

    duplicateEvent: (eventId) => {
      const source = state.events.find((e) => e.id === eventId)
      if (!source) return null
      // OM-21: satu sumber kebenaran — salinan lengkap dikirim ke server
      // via upsertRow (event dibuat TANPA id; server memberi id numerik),
      // lalu state lokal memakai id balikan itu. Aksi server
      // `duplicateEvent` TIDAK dipakai di sini: ia membuat event TEST
      // (judul 'Event Ke-N — TEST', tanpa template/homeConfig dan tanpa
      // tautan biaya) — itu jalur Test Mode, bukan duplikat event nyata.
      if (isGasEnabled()) {
        return (async () => {
          try {
            const newEventNumber = state.events.reduce((max, e) => Math.max(max, e.eventNumber), 0) + 1
            const draft = buildDuplicatedEvent(eventId, 0, newEventNumber)
            if (!draft) return null
            const created = await createGasRow('Events', eventToGasRow(draft.newEvent))
            const serverId = Number(created.id)
            if (!Number.isFinite(serverId) || serverId <= 0) throw new Error('Server tidak mengembalikan id event.')
            const built = buildDuplicatedEvent(eventId, serverId, newEventNumber)
            if (!built) return null
            const subResults = await Promise.allSettled([
              ...built.prizes.map((p) => gas('upsertRow', { table: 'Prizes', row: prizeToGasRow(p) }, { withSession: true })),
              ...built.costItems.map((c) => gas('upsertRow', { table: 'CostItems', row: costItemToGasRow(c) }, { withSession: true })),
              ...built.catalogPackages.map((p) => gas('upsertRow', { table: 'Packages', row: catalogPackageToGasRow(p) }, { withSession: true })),
              ...built.paymentMethods.map((m) => gas('upsertRow', { table: 'PaymentMethods', row: paymentMethodToGasRow(m) }, { withSession: true })),
              ...built.faqItems.map((f) => gas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow(f) }, { withSession: true })),
              ...built.newEvent.templates.map((t) => gas('upsertRow', { table: 'Templates', row: templateToGasRow(t) }, { withSession: true })),
            ])
            const failed = subResults.filter((r) => r.status === 'rejected').length
            setState((s) => ({
              ...s,
              events: [...s.events, built.newEvent],
              activeEventId: serverId,
              prizes: [...(s.prizes ?? []), ...built.prizes],
              costItems: [...(s.costItems ?? []), ...built.costItems],
              eventPackages: [...(s.eventPackages ?? []), ...built.catalogPackages],
              paymentMethods: [...(s.paymentMethods ?? []), ...built.paymentMethods],
              faqItems: [...(s.faqItems ?? []), ...built.faqItems],
              homeConfigs: [...(s.homeConfigs ?? []), built.homeConfig],
              auditLog: audit(s, 'Event diduplikasi', `${source.title} → ${built.newEvent.title}`),
            }))
            if (failed > 0) setGasError(`Event diduplikasi, tetapi ${failed} baris salinan gagal tersimpan di server.`)
            return serverId
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menduplikasi event.'
            setGasError(`Duplikat event gagal: ${message}`)
            return null
          }
        })()
      }
      const id = state.events.reduce((max, e) => Math.max(max, e.id), 0) + 1
      const eventNumber = state.events.reduce((max, e) => Math.max(max, e.eventNumber), 0) + 1
      const built = buildDuplicatedEvent(eventId, id, eventNumber)
      if (!built) return null
      setState((s) => ({
        ...s,
        events: [...s.events, built.newEvent],
        activeEventId: id,
        prizes: [...(s.prizes ?? []), ...built.prizes],
        costItems: [...(s.costItems ?? []), ...built.costItems],
        eventPackages: [...(s.eventPackages ?? []), ...built.catalogPackages],
        paymentMethods: [...(s.paymentMethods ?? []), ...built.paymentMethods],
        faqItems: [...(s.faqItems ?? []), ...built.faqItems],
        homeConfigs: [...(s.homeConfigs ?? []), built.homeConfig],
        // TIDAK disalin: registrations, winners, coupons (legacy + event), generatedDesigns.
        auditLog: audit(s, 'Event diduplikasi', `${source.title} → ${built.newEvent.title}`),
      }))
      return id
    },

    setEventStatus: (eventId, status) => {
      if (status === 'OPEN') {
        const guard = canReopenEvent(eventId, state.winners)
        if (!guard.ok) return { ok: false, message: guard.message ?? 'Event tidak bisa dibuka kembali.' }
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          events: s.events.map((e) => (e.id === eventId ? { ...e, status } : e)),
          auditLog: audit(s, 'Status event diubah', `Event #${eventId} → ${status}`),
        }))
      }
      // OM-27/OC-3: mode GAS memakai aksi setEventStatus (bukan upsertRow)
      // — server menjaga guard re-OPEN dan mengaudit perubahan.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('setEventStatus', { eventId, status }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Status event diperbarui.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengubah status event.'
            setGasError(`Perubahan status event gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Status event diperbarui.' }
    },

    saveTemplate: (template) => {
      // A2: template ikut dicerminkan ke server (tabel Templates,
      // layoutConfig sebagai JSON) — bukan hanya lokal.
      // §B10/D4: pencocokan lokal berdasarkan `id` dulu (bukan
      // templateType) — Event Ke-1 punya DUA baris PARTICIPANT_FRAME
      // (baris asli + baris warisan PARTICIPANT_FRAME_PINK); cocok per
      // tipe menimpa keduanya secara lokal sementara server hanya
      // memperbarui baris ber-id cocok, sehingga hidrasi berikutnya
      // mengembalikan baris warisan. Bila id tidak ditemukan (baris
      // sintetis/bundled), baru cocok per tipe, lalu append.
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          events: s.events.map((e) => e.id !== template.eventId ? e : {
            ...e,
            templates: e.templates.some((t) => t.id === template.id)
              ? e.templates.map((t) => (t.id === template.id ? template : t))
              : e.templates.some((t) => t.templateType === template.templateType)
                ? e.templates.map((t) => (t.templateType === template.templateType ? template : t))
                : [...e.templates, template],
          }),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Templates', row: templateToGasRow(template) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Template disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan template.'
            setGasError(`Simpan template gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Template disimpan.' }
    },

    addRegistration: (registration) => {
      const ok = insertRegistrationLocal(registration)
      if (!ok) return false
      // Mode GAS: unggah foto ke Telegram + kirim pendaftaran ke Sheets
      // (async, best-effort — pendaftaran lokal tetap tersimpan bila gagal).
      // Jalur utama publik memakai submitRegistrationAsync (menunggu hasil);
      // mirror di sini dipertahankan untuk pemanggil lama.
      const eventCoupon = (state.eventCoupons ?? []).find((c) => c.id === registration.eventCouponId)
      const legacyCoupon = state.coupons.find((c) => c.id === registration.couponId)
      void mirrorRegistrationToGas(registration, {
        reversePkgMap: buildReversePackageIdMap(state.events, state.eventPackages ?? []),
        couponCode: eventCoupon?.code ?? legacyCoupon?.couponCode ?? '',
        onError: (message) => setGasError(`Sinkronisasi pendaftaran ke Google Sheets gagal: ${message}`),
      })
      return true
    },

    submitRegistrationAsync: async (registration, couponCode) => {
      // C7: validasi dulu (sebelum foto diunggah) — cermin server.
      const check = validateRegistrationInput(registration, state)
      if (!check.ok) return { ok: false, message: check.message }
      if (!isGasEnabled()) {
        const ok = insertRegistrationLocal(registration)
        return ok
          ? { ok: true, message: 'Pendaftaran berhasil.' }
          : { ok: false, message: 'Kupon tidak aktif.' }
      }
      // C6: sukses HANYA bila server menjawab ok — unggah foto + submit.
      const mirror = await mirrorRegistrationToGas(registration, {
        reversePkgMap: buildReversePackageIdMap(state.events, state.eventPackages ?? []),
        couponCode: couponCode ?? '',
        specialOfferId: registration.specialOfferId ?? '',
        expectedPromoPrice: registration.specialOfferId
          ? registration.originalAmount - (registration.promoDiscountAmount ?? 0)
          : undefined,
        onError: (message) => setGasError(`Sinkronisasi pendaftaran ke Google Sheets gagal: ${message}`),
      })
      if (!mirror.ok) {
        // M6: klaim kupon dilepas bila submit gagal.
        if (registration.eventCouponId) {
          setState((s) => ({
            ...s,
            eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === registration.eventCouponId && c.status === 'LOCKED' ? {
              ...c,
              status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']),
              lockedByRegistrationId: null, lockedAt: null,
            } : c),
          }))
        }
        return { ok: false, message: mirror.message ?? 'Pendaftaran gagal dikirim ke server.', code: mirror.code }
      }
      setState((s) => ({
        ...s,
        // BUG-4/5: samakan id foto dengan id server supaya setWinner
        // berikutnya tidak ditolak server ("Foto kemenangan harus milik
        // peserta ini").
        registrations: [...s.registrations, { ...applyServerPhotoIds(registration, mirror.serverPhotoIds), whatsappNumber: formatWaDisplay(registration.whatsappNumber) }],
      }))
      return { ok: true, message: 'Pendaftaran berhasil.' }
    },

    submitManualRegistrationAsync: async (registration, paymentMethodKind, couponCode) => {
      // MA-13/14: validasi yang sama dengan jalur publik (server).
      const check = validateRegistrationInput(registration, state)
      if (!check.ok) return { ok: false, message: check.message }
      if (!isGasEnabled()) {
        const ok = insertRegistrationLocal({ ...registration, intakeSource: 'ADMIN_MANUAL' })
        return ok
          ? { ok: true, message: 'Pendaftaran manual disimpan.' }
          : { ok: false, message: 'Kupon tidak aktif.' }
      }
      const mirror = await mirrorManualRegistrationToGas(registration, {
        reversePkgMap: buildReversePackageIdMap(state.events, state.eventPackages ?? []),
        couponCode: couponCode ?? '',
        specialOfferId: registration.specialOfferId ?? '',
        expectedPromoPrice: registration.specialOfferId
          ? registration.originalAmount - (registration.promoDiscountAmount ?? 0)
          : undefined,
        paymentMethodKind: paymentMethodKind ?? '',
        onError: (message) => setGasError(`Sinkronisasi pendaftaran manual ke Google Sheets gagal: ${message}`),
      })
      if (!mirror.ok) {
        return { ok: false, message: mirror.message ?? 'Pendaftaran manual gagal dikirim ke server.', code: mirror.code }
      }
      setState((s) => ({
        ...s,
        // BUG-4/5: samakan id foto dengan id server (lihat submitRegistrationAsync).
        registrations: [...s.registrations, { ...applyServerPhotoIds(registration, mirror.serverPhotoIds), whatsappNumber: formatWaDisplay(registration.whatsappNumber), intakeSource: 'ADMIN_MANUAL' }],
      }))
      return { ok: true, message: 'Pendaftaran manual disimpan.' }
    },

    saveSpecialOffer: async (offer) => {
      if (isGasEnabled()) {
        try {
          const reverse = buildReversePackageIdMap(state.events, state.eventPackages ?? [])
          await gas('saveSpecialOffer', {
            id: offer.id.startsWith('so-') ? '' : offer.id,
            eventId: offer.eventId,
            title: offer.title,
            packageId: offer.gasPackageId ?? reverse.get(offer.packageId) ?? offer.packageId,
            promoPrice: offer.promoPrice,
            endsAt: offer.endsAt,
            claimLimit: offer.claimLimit,
            blurb: offer.blurb,
            displayTypes: (offer.displayTypes ?? ['card']).join(','),
            popupFrequency: offer.popupFrequency ?? 'daily',
            barFrequency: offer.barFrequency ?? 'daily',
            isActive: offer.isActive,
          }, { withSession: true })
          await gasRefresh()
          return { ok: true, message: 'Promo tersimpan.' }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menyimpan promo.'
          setGasError(`Simpan promo gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        specialOffers: [
          ...(s.specialOffers ?? [])
            .filter((o) => o.id !== offer.id)
            .map((o) => (offer.isActive && o.eventId === offer.eventId ? { ...o, isActive: false } : o)),
          offer,
        ],
      }))
      return { ok: true, message: 'Promo tersimpan.' }
    },

    deleteSpecialOffer: async (id) => {
      if (isGasEnabled()) {
        try {
          await gas('deleteSpecialOffer', { id }, { withSession: true })
          await gasRefresh()
          return { ok: true, message: 'Promo dihapus.' }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menghapus promo.'
          setGasError(`Hapus promo gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({ ...s, specialOffers: (s.specialOffers ?? []).filter((o) => o.id !== id) }))
      return { ok: true, message: 'Promo dihapus.' }
    },

    saveJudgingMark: async (mark) => {
      // Optimistik: tanda tampil seketika; server gagal → kembalikan.
      const previous = state.judgingMarks ?? []
      setState((s) => ({
        ...s,
        judgingMarks: [
          ...(s.judgingMarks ?? []).filter(
            (m) => !(m.eventId === mark.eventId && m.photoId === mark.photoId),
          ),
          mark,
        ],
      }))
      if (!isGasEnabled()) return { ok: true, message: 'Tanda penjurian tersimpan.' }
      try {
        const res = await gas<{ mark?: JudgingMark }>('saveJudgingMark', {
          eventId: mark.eventId,
          photoId: mark.photoId,
          round: mark.round,
          eliminated: mark.eliminated,
          isCandidate: mark.isCandidate,
          score: mark.score ?? '',
        }, { withSession: true })
        if (res.mark) {
          setState((s) => ({
            ...s,
            judgingMarks: [
              ...(s.judgingMarks ?? []).filter(
                (m) => !(m.eventId === mark.eventId && m.photoId === mark.photoId),
              ),
              res.mark as JudgingMark,
            ],
          }))
        }
        return { ok: true, message: 'Tanda penjurian tersimpan.' }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Gagal menyimpan tanda penjurian.'
        setState((s) => ({ ...s, judgingMarks: previous }))
        setGasError(`Simpan tanda penjurian gagal: ${message}`)
        return { ok: false, message }
      }
    },

    submitPackageUpgrade: async (input) => {
      if (isGasEnabled()) {
        try {
          const res = await gas<{ amountDue?: number; message?: string }>('submitPackageUpgrade', {
            registrationId: input.registrationId,
            whatsappNumber: input.whatsappNumber,
            childBirthDate: input.childBirthDate,
            toPackageId: input.toPackageId,
            proofPhotoId: input.proofPhotoId,
            draftId: input.draftId,
            paymentMethodId: input.paymentMethodId ?? '',
            photoIds: input.photoIds ?? [],
            photoDraftId: input.photoDraftId ?? '',
          })
          return { ok: true, message: res.message ?? 'Pengajuan upgrade terkirim.', amountDue: res.amountDue }
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Gagal mengajukan upgrade.' }
        }
      }
      // Mode lokal: aturan sama seperti server.
      const reg = state.registrations.find((r) => r.id === input.registrationId)
      if (!reg) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      const identity = verifyUpgradeIdentity(reg, input.whatsappNumber, input.childBirthDate)
      if (!identity.ok) return { ok: false, message: identity.message }
      const info = localUpgradeInfo(state, reg)
      if (!info.eligible) return { ok: false, message: info.reason }
      const option = info.options.find((o) => o.id === input.toPackageId)
      if (!option) return { ok: false, message: 'Upgrade hanya bisa ke paket yang lebih tinggi dari paket sekarang.' }
      if (!input.proofPhotoId) return { ok: false, message: 'Bukti transfer sisa pembayaran wajib diunggah.' }
      if (info.paymentMethods.length === 0) {
        return { ok: false, message: 'Metode pembayaran untuk event ini belum diatur Owner. Hubungi Admin lewat WhatsApp untuk upgrade paket.' }
      }
      if (!input.paymentMethodId) return { ok: false, message: 'Pilih metode pembayaran sisa upgrade dulu.' }
      const method = info.paymentMethods.find((m) => m.id === input.paymentMethodId)
      if (!method) return { ok: false, message: 'Metode pembayaran tidak ditemukan untuk event ini.' }
      // Foto tambahan formulir daftar-ulang (opsional, menunggu
      // verifikasi): maks selisih kuota paket tujuan — sama seperti server.
      const pendingPhotoIds = input.photoIds ?? []
      const maxAdditional = upgradeMaxAdditionalPhotos(reg.photos.length, option.photoQuota)
      if (pendingPhotoIds.length > maxAdditional) {
        return { ok: false, message: `Paket ${option.name} kuotanya ${option.photoQuota} foto dan fotomu sekarang ${reg.photos.length} — foto tambahan maksimal ${maxAdditional} foto.` }
      }
      const upgrade: PackageUpgrade = {
        id: uid('upg'), eventId: reg.eventId, registrationId: reg.id,
        fromPackageId: reg.packageId, fromPackageName: info.currentPackageName,
        toPackageId: Number(option.id), toPackageName: option.name,
        fromAmount: reg.originalAmount, toAmount: option.price,
        amountDue: upgradeAmountDue(reg, option.price),
        paidBefore: reg.finalAmount, discountKept: reg.discountAmount,
        proofPhotoId: input.proofPhotoId,
        pendingPhotoIds,
        paymentMethodLabel: method.label,
        status: 'PENDING', createdAt: new Date().toISOString(),
      }
      setState((s) => ({
        ...s,
        packageUpgrades: [...(s.packageUpgrades ?? []), upgrade],
        auditLog: audit(s, 'Upgrade paket diajukan', `${reg.childFullName}: ${info.currentPackageName} -> ${option.name}, sisa ${upgrade.amountDue}.`),
      }))
      return {
        ok: true,
        message: pendingPhotoIds.length
          ? `Pengajuan upgrade terkirim. Admin akan memeriksa bukti transfer dan ${pendingPhotoIds.length} foto tambahanmu — foto resmi masuk setelah disetujui.`
          : 'Pengajuan upgrade terkirim. Admin akan memeriksa bukti transfer sisa pembayaranmu.',
        amountDue: upgrade.amountDue,
      }
    },

    verifyPackageUpgrade: async (upgradeId, decision, rejectionReason) => {
      if (isGasEnabled()) {
        try {
          const res = await gas<{ message?: string }>('verifyPackageUpgrade', {
            upgradeId, decision, rejectionReason: rejectionReason ?? '',
          }, { withSession: true })
          await gasRefresh()
          return { ok: true, message: res.message ?? 'Pengajuan upgrade diputuskan.' }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal memutuskan pengajuan upgrade.'
          setGasError(`Keputusan upgrade gagal: ${message}`)
          return { ok: false, message }
        }
      }
      const up = (state.packageUpgrades ?? []).find((u) => u.id === upgradeId)
      if (!up) return { ok: false, message: 'Pengajuan upgrade tidak ditemukan.' }
      if (up.status !== 'PENDING') return { ok: false, message: 'Pengajuan upgrade ini sudah diputuskan.' }
      const reg = state.registrations.find((r) => r.id === up.registrationId)
      if (!reg) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      if (decision === 'REJECT' && !(rejectionReason ?? '').trim()) {
        return { ok: false, message: 'Alasan penolakan upgrade wajib diisi.' }
      }
      const event = state.events.find((e) => e.id === reg.eventId)
      if (decision === 'APPROVE' && (!event || event.status !== 'OPEN'
        || (reg.status !== 'REGISTERED' && reg.status !== 'PUBLISHED'))) {
        return { ok: false, message: 'Upgrade tidak bisa disetujui lagi: pendaftaran event sudah ditutup atau tahap peserta sudah lewat.' }
      }
      const now = new Date().toISOString()
      const pendingCount = up.pendingPhotoIds?.length ?? 0
      setState((s) => ({
        ...s,
        packageUpgrades: (s.packageUpgrades ?? []).map((u) => u.id === upgradeId
          ? {
            ...u,
            status: decision === 'APPROVE' ? 'APPROVED' as const : 'REJECTED' as const,
            rejectionReason: decision === 'REJECT' ? (rejectionReason ?? '').trim() : '',
            decidedAt: now,
            // Ditolak: foto menunggu dibuang. Disetujui: sudah resmi
            // masuk ke foto peserta, tidak lagi menunggu.
            pendingPhotoIds: [],
          }
          : u),
        registrations: decision === 'APPROVE'
          ? s.registrations.map((r) => r.id === reg.id
            ? {
              ...r, packageId: up.toPackageId, packageName: up.toPackageName,
              originalAmount: up.toAmount, finalAmount: up.toAmount - r.discountAmount,
              photos: [
                ...r.photos,
                ...(up.pendingPhotoIds ?? []).map((dataUrl, i) => ({
                  id: uid('pho'), photoIndex: r.photos.length + i + 1,
                  rawPhotoUrl: dataUrl, isShortlisted: false,
                })),
              ],
            }
            : r)
          : s.registrations,
        auditLog: audit(s, decision === 'APPROVE' ? 'Upgrade paket disetujui' : 'Upgrade paket ditolak',
          `${reg.childFullName}: ${up.fromPackageName} -> ${up.toPackageName}, sisa ${up.amountDue}.`),
      }))
      return {
        ok: true,
        message: decision === 'APPROVE'
          ? `Upgrade disetujui — ${reg.childFullName} sekarang memakai paket ${up.toPackageName}. Nomor peserta tetap, kuota foto mengikuti paket baru.${pendingCount ? ` ${pendingCount} foto tambahan resmi masuk.` : ''}`
          : 'Pengajuan upgrade ditolak. Peserta bisa mengajukan lagi dengan bukti yang benar.',
      }
    },

    addUpgradePhotos: async (input) => {
      if (isGasEnabled()) {
        try {
          const res = await gas<{ message?: string }>('addUpgradePhotos', {
            registrationId: input.registrationId,
            whatsappNumber: input.whatsappNumber,
            childBirthDate: input.childBirthDate,
            photoIds: input.photoIds,
            draftId: input.draftId,
          })
          return { ok: true, message: res.message ?? 'Foto ditambahkan.' }
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Gagal menambah foto.' }
        }
      }
      const reg = state.registrations.find((r) => r.id === input.registrationId)
      if (!reg) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      const identity = verifyUpgradeIdentity(reg, input.whatsappNumber, input.childBirthDate)
      if (!identity.ok) return { ok: false, message: identity.message }
      const info = localUpgradeInfo(state, reg)
      if (!info.canAddPhotos) return { ok: false, message: 'Tambah foto sudah tidak bisa dilakukan pada tahap ini.' }
      if (input.photoIds.length === 0) return { ok: false, message: 'Pilih foto yang mau ditambahkan dulu.' }
      if (reg.photos.length + input.photoIds.length > info.photoQuota) {
        return { ok: false, message: `Kuota paketmu ${info.photoQuota} foto dan sudah terisi ${reg.photos.length} foto — hanya bisa menambah ${Math.max(0, info.photoQuota - reg.photos.length)} foto lagi.` }
      }
      const start = reg.photos.length
      setState((s) => ({
        ...s,
        registrations: s.registrations.map((r) => r.id === reg.id
          ? {
            ...r,
            photos: [
              ...r.photos,
              ...input.photoIds.map((dataUrl, i) => ({
                id: uid('pho'), photoIndex: start + i + 1, rawPhotoUrl: dataUrl, isShortlisted: false,
              })),
            ],
          }
          : r),
        auditLog: audit(s, 'Foto tambahan upgrade', `${reg.childFullName} menambah ${input.photoIds.length} foto (total ${start + input.photoIds.length}/${info.photoQuota}).`),
      }))
      return { ok: true, message: `${input.photoIds.length} foto ditambahkan. Total fotomu sekarang ${start + input.photoIds.length} dari kuota ${info.photoQuota}.` }
    },

    approveRegistration: (id, approverId) => {
      // CA-2: mode GAS — server dulu (verifyRegistration mengembalikan
      // nomor peserta), state lokal hanya berubah bila server ok.
      if (isGasEnabled()) {
        return (async () => {
          try {
            const res = await gas<{ participantNumber?: number }>('verifyRegistration', { registrationId: resolveGasRegistrationId(id), decision: 'APPROVE' }, { withSession: true })
            applyApproveLocal(id, approverId, res.participantNumber)
            return { ok: true, message: res.participantNumber ? `Pendaftaran disetujui. Nomor peserta #${res.participantNumber}.` : 'Pendaftaran disetujui.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyetujui pendaftaran.'
            setGasError(`Verifikasi pendaftaran gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyApproveLocal(id, approverId)
      return { ok: true, message: 'Pendaftaran disetujui.' }
    },

    rejectRegistration: (id, reason) => {
      // CA-2: mode GAS — server dulu (REJECT melepas kupon + menghapus
      // foto/topik di server), state lokal hanya berubah bila server ok.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('verifyRegistration', { registrationId: resolveGasRegistrationId(id), decision: 'REJECT', rejectionReason: reason }, { withSession: true })
            applyRejectLocal(id, reason)
            return { ok: true, message: 'Pendaftaran ditolak.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menolak pendaftaran.'
            setGasError(`Verifikasi pendaftaran gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyRejectLocal(id, reason)
      return { ok: true, message: 'Pendaftaran ditolak.' }
    },

    batchVerifyRegistrations: async (ids, decision, reason, approverId) => {
      const uniqueIds = [...new Set(ids)]
      if (uniqueIds.length === 0) {
        return { ok: false, message: 'Pilih minimal satu pendaftaran.', results: [] }
      }
      const applyResult = (r: BatchVerifyResult) => {
        if (!r.ok) return
        if (decision === 'APPROVE') applyApproveLocal(r.registrationId, approverId, r.participantNumber)
        else applyRejectLocal(r.registrationId, reason)
      }
      if (isGasEnabled()) {
        try {
          const res = await gas<{ results: BatchVerifyResult[]; successCount: number; failureCount: number }>(
            'verifyRegistrationsBatch',
            {
              registrationIds: uniqueIds.map((id) => resolveGasRegistrationId(id)),
              decision,
              rejectionReason: reason,
            },
            { withSession: true },
          )
          // Server melaporkan id GAS; petakan kembali ke id lokal agar
          // state lokal + ringkasan UI memakai id yang dikenal halaman.
          const localByGasId = new Map(uniqueIds.map((id) => [resolveGasRegistrationId(id), id]))
          const results = (res.results ?? []).map((r) => ({
            ...r,
            registrationId: localByGasId.get(r.registrationId) ?? r.registrationId,
          }))
          results.forEach(applyResult)
          return {
            ok: res.failureCount === 0,
            message: `${res.successCount} dari ${results.length} pendaftaran berhasil diproses.`,
            results,
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : ''
          // Backend lama belum punya aksi batch (deploy terbalik):
          // proses berurutan lewat jalur satuan yang sama, hasil per
          // pendaftaran tetap dilaporkan. Error lain = gagal total.
          if (!/tidak dikenal|unknown/i.test(message)) {
            setGasError(`Verifikasi massal gagal: ${message || 'Gagal memproses verifikasi massal.'}`)
            return { ok: false, message: message || 'Gagal memproses verifikasi massal.', results: [] }
          }
          const results: BatchVerifyResult[] = []
          for (const id of uniqueIds) {
            try {
              const single = await gas<{ participantNumber?: number }>(
                'verifyRegistration',
                { registrationId: resolveGasRegistrationId(id), decision, rejectionReason: reason },
                { withSession: true },
              )
              results.push({ registrationId: id, ok: true, participantNumber: single.participantNumber, message: decision === 'APPROVE' ? 'Pendaftaran disetujui.' : 'Pendaftaran ditolak dan kupon dilepas.' })
            } catch (err) {
              results.push({ registrationId: id, ok: false, message: err instanceof Error ? err.message : 'Gagal memproses pendaftaran ini.' })
            }
          }
          results.forEach(applyResult)
          const okCount = results.filter((r) => r.ok).length
          return { ok: okCount === results.length, message: `${okCount} dari ${results.length} pendaftaran berhasil diproses.`, results }
        }
      }
      // Mode lokal: hanya yang masih PENDING_VERIFY yang diproses.
      const results: BatchVerifyResult[] = uniqueIds.map((id) => {
        const target = state.registrations.find((r) => r.id === id)
        if (!target) return { registrationId: id, ok: false, message: 'Pendaftaran tidak ditemukan.' }
        if (target.status !== 'PENDING_VERIFY') return { registrationId: id, ok: false, message: 'Pendaftaran ini sudah diputuskan.' }
        return { registrationId: id, ok: true, message: decision === 'APPROVE' ? 'Pendaftaran disetujui.' : 'Pendaftaran ditolak.' }
      })
      results.forEach(applyResult)
      const okCount = results.filter((r) => r.ok).length
      return { ok: okCount === results.length, message: `${okCount} dari ${results.length} pendaftaran berhasil diproses.`, results }
    },

    setRegistrationStatus: (id, status) => {
      // CA-1: transisi SOP lewat aksi server setRegistrationStatus.
      const target = state.registrations.find((r) => r.id === id)
      if (!target) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      if (!(ALLOWED_STATUS_TRANSITIONS[target.status] ?? []).includes(status)) {
        return { ok: false, message: `Transisi ${target.status} → ${status} tidak diizinkan.` }
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('setRegistrationStatus', { registrationId: resolveGasRegistrationId(id), status }, { withSession: true })
            applyRegistrationStatusLocal(id, status)
            return { ok: true, message: 'Status pendaftaran diperbarui.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengubah status pendaftaran.'
            setGasError(`Perubahan status gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyRegistrationStatusLocal(id, status)
      return { ok: true, message: 'Status pendaftaran diperbarui.' }
    },

    updateEngagement: (id, likes, comments) => {
      // CA-1: like/komentar lewat aksi server updateEngagement
      // (bilangan bulat 0–1.000.000, sama seperti server).
      const target = state.registrations.find((r) => r.id === id)
      if (!target) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      const safeLikes = Math.min(1000000, Math.max(0, Math.floor(likes) || 0))
      const safeComments = Math.min(1000000, Math.max(0, Math.floor(comments) || 0))
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('updateEngagement', { registrationId: resolveGasRegistrationId(id), likes: safeLikes, comments: safeComments }, { withSession: true })
            setState((s) => ({
              ...s,
              registrations: s.registrations.map((r) => r.id === id ? {
                ...r, likes: safeLikes, comments: safeComments, engagementUpdatedAt: new Date().toISOString(),
              } : r),
            }))
            return { ok: true, message: 'Engagement diperbarui.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal memperbarui engagement.'
            setGasError(`Perubahan engagement gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      setState((s) => ({
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, likes: safeLikes, comments: safeComments, engagementUpdatedAt: new Date().toISOString(),
        } : r),
      }))
      return { ok: true, message: 'Engagement diperbarui.' }
    },

    toggleShortlist: (photoId) => {
      // Bintang Favorit tersimpan di server (setPhotoShortlist →
      // RegistrationPhotos.isShortlisted), bukan state lokal saja —
      // dulu hilang saat data dimuat ulang dari server. Optimistik,
      // gagal → kembalikan + tampilkan error.
      const current = state.registrations
        .flatMap((r) => r.photos)
        .find((p) => p.id === photoId)
      const nextValue = !(current?.isShortlisted ?? false)
      const apply = (value: boolean) => setState((s) => ({
        ...s,
        registrations: s.registrations.map((r) => ({
          ...r,
          photos: r.photos.map((p) => p.id === photoId ? { ...p, isShortlisted: value } : p),
        })),
      }))
      apply(nextValue)
      if (!isGasEnabled()) return
      void (async () => {
        try {
          await gas('setPhotoShortlist', { photoId, isShortlisted: nextValue }, { withSession: true })
        } catch (e) {
          apply(!nextValue)
          const message = e instanceof Error ? e.message : 'Gagal menyimpan favorit.'
          setGasError(`Simpan bintang favorit gagal: ${message}`)
        }
      })()
    },

    markPosted: (id) => {
      // m32: id pendaftaran diterjemahkan ke id GAS sebelum dikirim.
      const target = state.registrations.find((r) => r.id === id)
      if (!target) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('publishRegistration', { registrationId: resolveGasRegistrationId(id) }, { withSession: true })
            applyMarkPostedLocal(id)
            // Auto-generate: frame peserta dibuat di latar belakang —
            // aksi utama sudah selesai, generate tidak ditunggu.
            triggerAutoGenerateParticipantFrame(state, id)
            return { ok: true, message: 'Foto ditandai sudah diposting.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menandai foto sudah diposting.'
            setGasError(`Penandaan posting gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyMarkPostedLocal(id)
      // Auto-generate: frame peserta dibuat di latar belakang.
      triggerAutoGenerateParticipantFrame(state, id)
      return { ok: true, message: 'Foto ditandai sudah diposting.' }
    },

    unpublishRegistration: (id) => {
      // MA-18: id pendaftaran diterjemahkan ke id GAS sebelum dikirim.
      const target = state.registrations.find((r) => r.id === id)
      if (!target) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      if (target.status !== 'PUBLISHED') return { ok: false, message: 'Hanya pendaftaran berstatus Diposting yang bisa dibatalkan postingnya.' }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('unpublishRegistration', { registrationId: resolveGasRegistrationId(id) }, { withSession: true })
            applyUnpublishLocal(id)
            return { ok: true, message: 'Posting dibatalkan — pendaftaran kembali Terdaftar.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal membatalkan posting.'
            setGasError(`Pembatalan posting gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyUnpublishLocal(id)
      return { ok: true, message: 'Posting dibatalkan — pendaftaran kembali Terdaftar.' }
    },

    claimCoupon: (query) => {
      const q = normalizeHandle(query)
      const currentEvent = state.events.find((e) => e.status === 'OPEN')?.eventNumber ?? 0
      const coupon = state.coupons.find((c) => {
        if (c.status !== 'ACTIVE') return false
        const sourceEvent = state.events.find((e) => e.id === c.issuedFromEventId)?.eventNumber ?? 0
        return sourceEvent < currentEvent && (c.couponCode.toLowerCase() === q || normalizeHandle(c.ownerInstagram) === q)
      })
      if (!coupon) return { ok: false, message: 'Kupon tidak ditemukan, sudah terpakai, tidak aktif, atau belum berlaku.' }
      return { ok: true, coupon, message: 'Kupon valid dan siap digunakan.' }
    },

    publishWinners: (eventId, selections) => {
      // OM-22: publish hanya dari CLOSED_JUDGING (server juga menjaga ini).
      const event = state.events.find((e) => e.id === eventId)
      if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
      if (event.status !== 'CLOSED_JUDGING') {
        return { ok: false, message: 'Pemenang hanya bisa diterbitkan setelah event masuk tahap CLOSED_JUDGING.' }
      }
      // CA-2: mode GAS — server dulu (setWinner per seleksi, lalu
      // publishWinners), state lokal hanya berubah bila server ok.
      if (isGasEnabled()) {
        return (async () => {
          try {
            const winnerIds = new Map<string, string>()
            for (const sel of selections) {
              // Publish 2026-12-05: jangan validasi ulang pemenang yang
              // sudah ditetapkan — baris Winner-nya sudah ada di server
              // (hasil hidrasi), jadi memanggil setWinner lagi hanya
              // mengulang guard status dan bisa menolak publish bila judul
              // tersimpan sedikit berbeda dari judul slot. Lewati bila
              // (event, peserta, predikat, foto) sudah cocok dengan baris
              // Winner lokal; setWinner tetap dipanggil untuk seleksi baru
              // atau bila foto terpilih berubah.
              const alreadySet = state.winners.some((w) =>
                w.eventId === eventId &&
                w.registrationId === sel.registrationId &&
                w.awardTitle === sel.awardTitle &&
                (!sel.photoId || w.selectedPhotoId === sel.photoId))
              if (alreadySet) continue
              const res = await gas<{ winnerId: string; selectedPhotoId?: string }>('setWinner', {
                registrationId: resolveGasRegistrationId(sel.registrationId),
                awardTitle: sel.awardTitle,
                awardGroup: sel.awardGroup,
                categoryScope: sel.categoryScope,
                cashPrize: sel.cashPrize,
                trophyType: sel.trophyType ?? '',
                selectedPhotoId: sel.photoId,
                ...(sel.prizeId ? { prizeId: resolveGasId('Prizes', sel.prizeId) } : {}),
              }, { withSession: true })
              if (res.winnerId) winnerIds.set(`${sel.registrationId}|${sel.awardTitle}`, res.winnerId)
            }
            await gas('publishWinners', { eventId }, { withSession: true })
            const applied = applyPublishWinnersLocal(eventId, selections)
            // Auto-generate: poster tiap pemenang dibuat di latar belakang
            // (pemenang yang posternya sudah ada dilewati — dedupe di lib).
            triggerAutoGenerateWinnerPosters(state, applied)
            // MA-10: catat pemetaan id pemenang lokal → id Sheet.
            for (const w of applied) {
              const gasId = winnerIds.get(`${w.registrationId}|${w.awardTitle}`)
              if (gasId) registerGasWinnerId(w.id, gasId)
            }
            return { ok: true, message: 'Pemenang diterbitkan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menerbitkan pemenang.'
            setGasError(`Penerbitan pemenang gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      // Cabang lokal memakai helper yang sama dengan cabang GAS (isinya
      // identik — duplikasi lama dihapus) agar daftar pemenang baru
      // tersedia untuk pemicu auto-generate di bawah.
      const applied = applyPublishWinnersLocal(eventId, selections)
      // Auto-generate: poster tiap pemenang dibuat di latar belakang.
      triggerAutoGenerateWinnerPosters(state, applied)
      return { ok: true, message: 'Pemenang diterbitkan.' }
    },

    updateWinner: (id, patch) => {
      const target = state.winners.find((w) => w.id === id)
      if (!target) return { ok: false, message: 'Pemenang tidak ditemukan.' }
      // CA-3/MA-6: mode GAS — server dulu (updateWinnerOnGas), state lokal
      // hanya berubah bila server ok.
      if (isGasEnabled()) return updateWinnerOnGas(id, patch)
      applyUpdateWinnerLocal(id, patch)
      return { ok: true, message: 'Pemenang diperbarui.' }
    },

    updateFulfillment: (id, status, trackingNumber) => {
      // mA-9: method ini kini dipakai — satu jalur fulfillment dengan
      // updateWinner (CA-3). Tidak lagi mengirim trackingNumber '' yang
      // menimpa resi server.
      if (isGasEnabled()) {
        return updateWinnerOnGas(id, {
          fulfillmentStatus: status,
          ...(trackingNumber !== undefined ? { trackingNumber } : {}),
        })
      }
      applyUpdateWinnerLocal(id, {
        fulfillmentStatus: status,
        ...(trackingNumber !== undefined ? { trackingNumber } : {}),
      })
      return { ok: true, message: 'Pengiriman diperbarui.' }
    },

    deleteWinner: (id) => {
      // MA-2/OC-3: hapus pemenang lewat aksi server deleteWinner
      // (OWNER-only di server; menolak SHIPPED/COMPLETED). Mode lokal
      // tetap menghapus langsung (dipakai test).
      const target = state.winners.find((w) => w.id === id)
      if (!target) return { ok: false, message: 'Pemenang tidak ditemukan.' }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteWinner', { winnerId: resolveGasWinnerId(id) }, { withSession: true })
            setState((s) => ({ ...s, winners: s.winners.filter((w) => w.id !== id) }))
            return { ok: true, message: 'Pemenang dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus pemenang.'
            setGasError(`Hapus pemenang gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      setState((s) => ({ ...s, winners: s.winners.filter((w) => w.id !== id) }))
      return { ok: true, message: 'Pemenang dihapus.' }
    },

    addCustomWinner: async (input) => {
      const reg = state.registrations.find((r) => r.id === input.registrationId)
      if (!reg) return { ok: false, message: 'Peserta tidak ditemukan.' }
      if (!input.awardTitle.trim()) return { ok: false, message: 'Predikat / gelar pemenang wajib diisi.' }
      const prize = input.prizeId !== undefined && input.prizeId !== null
        ? (state.prizes ?? []).find((p) => String(p.id) === String(input.prizeId))
        : undefined
      if (input.prizeId !== undefined && input.prizeId !== null && !prize) {
        return { ok: false, message: 'Hadiah tidak ditemukan.' }
      }
      const selectedPhotoId = resolveWinnerPhoto(state.registrations, input.registrationId, input.selectedPhotoId)
        || reg.photos[0]?.id || ''
      // Beda dari live (cashPrize 0): tunai diisi dari hadiah tertaut agar
      // tampilan Pemenang + P&L lt2 konsisten (finance memakai
      // Prize.cashAmount bila prizeId cocok, jadi tidak ada hitung ganda).
      const awardTitle = input.awardTitle.trim()
      const notes = input.notes?.trim() ? input.notes.trim() : undefined
      const now = new Date().toISOString()
      const prev = state.winners.find((w) => w.registrationId === input.registrationId && w.awardTitle === awardTitle)
      const winner: Winner = prev
        ? {
            ...prev,
            selectedPhotoId,
            ...(prize ? { prizeId: prize.id, cashPrize: prize.cashAmount } : {}),
            ...(notes !== undefined ? { notes } : {}),
          }
        : {
            id: uid('win'),
            eventId: input.eventId,
            registrationId: input.registrationId,
            selectedPhotoId,
            ...(prize ? { prizeId: prize.id } : {}),
            awardGroup: 'MAIN_CATEGORY',
            categoryScope: reg.category,
            awardTitle,
            cashPrize: prize ? prize.cashAmount : 0,
            ...(notes !== undefined ? { notes } : {}),
            fulfillmentStatus: 'PENDING',
            trackingNumber: '',
            shippingAddress: '',
            paymentAccount: '',
            createdAt: now,
          }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          winners: prev ? s.winners.map((w) => w.id === prev.id ? winner : w) : [...s.winners, winner],
          registrations: s.registrations.map((r) =>
            r.id === input.registrationId && (r.status === 'REGISTERED' || r.status === 'PUBLISHED')
              ? { ...r, status: 'JUDGED' as const }
              : r),
          notifications: pushNotification(s, input.registrationId, `Selamat! ${reg.childFullName} memenangkan ${awardTitle}.`, 'WINNER', 'Pemenang diumumkan'),
          auditLog: audit(s, 'Pemenang ditambahkan', `${reg.childFullName} · ${awardTitle}`),
        }))
      }
      if (isGasEnabled()) {
        try {
          const res = await gas<{ winnerId: string }>('setWinner', {
            registrationId: resolveGasRegistrationId(input.registrationId),
            awardTitle,
            awardGroup: 'MAIN_CATEGORY',
            categoryScope: reg.category,
            cashPrize: prize ? prize.cashAmount : 0,
            trophyType: '',
            selectedPhotoId,
            ...(prize ? { prizeId: resolveGasId('Prizes', prize.id) } : {}),
          }, { withSession: true })
          applyLocal()
          // Auto-generate: poster pemenang baru dibuat di latar belakang
          // (pemenang lama yang diedit ulang tidak digenerate ulang).
          if (!prev) triggerAutoGenerateWinnerPosters(state, [winner])
          // MA-10: catat pemetaan id pemenang lokal → id Sheet.
          if (res.winnerId) registerGasWinnerId(winner.id, res.winnerId)
          return { ok: true, message: 'Pemenang ditambahkan.' }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menambahkan pemenang.'
          setGasError(`Tambah pemenang gagal: ${message}`)
          return { ok: false, message }
        }
      }
      applyLocal()
      // Auto-generate: poster pemenang baru dibuat di latar belakang.
      if (!prev) triggerAutoGenerateWinnerPosters(state, [winner])
      return { ok: true, message: 'Pemenang ditambahkan.' }
    },

    updateWinnerAward: async (id, patch) => {
      const target = state.winners.find((w) => w.id === id)
      if (!target) return { ok: false, message: 'Pemenang tidak ditemukan.' }
      if (!patch.awardTitle.trim()) return { ok: false, message: 'Predikat / gelar pemenang wajib diisi.' }
      let prizeId: number | string | null | undefined
      let prizeCash: number | undefined
      if (patch.prizeId !== undefined) {
        if (patch.prizeId === null) {
          prizeId = null
        } else {
          const prize = (state.prizes ?? []).find((p) => String(p.id) === String(patch.prizeId))
          if (!prize) return { ok: false, message: 'Hadiah tidak ditemukan.' }
          prizeId = prize.id
          prizeCash = prize.cashAmount
        }
      }
      // Foto pemenang harus milik peserta itu (logika updateWinner lt2).
      const resolvedPhoto = patch.selectedPhotoId !== undefined
        ? resolveWinnerPhoto(state.registrations, target.registrationId, patch.selectedPhotoId) || patch.selectedPhotoId
        : undefined
      const awardTitle = patch.awardTitle.trim()
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          winners: s.winners.map((w) => w.id === id ? {
            ...w,
            awardTitle,
            ...(prizeId !== undefined ? { prizeId } : {}),
            // Hadiah baru → tunai ikut hadiahnya (lihat addCustomWinner).
            ...(prizeCash !== undefined ? { cashPrize: prizeCash } : {}),
            ...(patch.categoryScope ? { categoryScope: patch.categoryScope } : {}),
            ...(resolvedPhoto !== undefined ? { selectedPhotoId: resolvedPhoto } : {}),
            ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
          } : w),
          auditLog: audit(s, 'Pemenang diperbarui', awardTitle),
        }))
      }
      if (isGasEnabled()) {
        // OM-24: cashPrize ikut dikirim ke server (bukan hanya lokal).
        const res = await updateWinnerOnGas(id, {
          awardTitle,
          ...(prizeId !== undefined ? { prizeId } : {}),
          ...(prizeCash !== undefined ? { cashPrize: prizeCash } : {}),
          ...(patch.categoryScope ? { categoryScope: patch.categoryScope } : {}),
          ...(resolvedPhoto !== undefined ? { selectedPhotoId: resolvedPhoto } : {}),
        })
        if (!res.ok) return res
        applyLocal()
        return { ok: true, message: 'Pemenang diperbarui.' }
      }
      applyLocal()
      return { ok: true, message: 'Pemenang diperbarui.' }
    },

    lookupStatus: async (query) => {
      const q = query.trim()
      if (!q) return []
      let regs: Registration[]
      // M2: winnerInfo dari respons lookup server (bukan dari state lokal
      // yang bisa basi) — disimpan per pendaftaran di peta ini.
      let serverWinnerInfo = new Map<string, Record<string, unknown>>()
      if (isGasEnabled()) {
        // Cabang GAS — lookupRegistration server; query nomor peserta
        // ("#001") dikirim sebagai participantNumber, selain itu sebagai
        // whatsappNumber (cocok-persis di server). Galat dilempar agar
        // Status live bisa toast 'Pencarian gagal'.
        const parsed = parseStatusQuery(q)
        const res = await gas<{ registrations: Record<string, unknown>[] }>(
          'lookupRegistration',
          parsed.participantNumber !== undefined
            ? { participantNumber: parsed.participantNumber }
            : { whatsappNumber: parsed.whatsappNumber ?? q },
        )
        const pkgIdMap = buildPackageIdMap(state.events, state.eventPackages ?? [])
        const rawRegs = res.registrations ?? []
        serverWinnerInfo = new Map(rawRegs
          .filter((r) => (r.winnerInfo as Record<string, unknown> | undefined) !== undefined)
          .map((r) => [String(r.id), r.winnerInfo as Record<string, unknown>]))
        // Judul + nomor event per pendaftaran (dari server) — lihat
        // toStatusLookupResult: state lokal belum tentu memuat event itu.
        const serverEventByReg = new Map(rawRegs.map((r) => [String(r.id), {
          title: typeof r.eventTitle === 'string' ? r.eventTitle : undefined,
          number: typeof r.eventNumber === 'number' ? r.eventNumber : undefined,
          frameDesignId: typeof r.frameDesignId === 'string' ? r.frameDesignId : undefined,
          theme: typeof r.eventTheme === 'string' ? r.eventTheme : undefined,
          igHandle: typeof r.eventIgHandle === 'string' ? r.eventIgHandle : undefined,
          packagePrice: typeof r.packagePrice === 'number' ? r.packagePrice : undefined,
          upgrade: r.upgrade,
        }]))
        regs = rawRegs.map((r) =>
          mapGasRegistrationToLocal(r, (r.photos as Record<string, unknown>[] | undefined) ?? [], pkgIdMap),
        )
        return regs.map((r) => toStatusLookupResult(r, serverWinnerInfo.get(r.id), state, serverEventByReg.get(r.id)))
      } else {
        // Cabang lokal — cocok-persis WA atau nomor peserta dari state
        // (sama seperti Status.tsx lt2 sekarang).
        const parsed = parseStatusQuery(q)
        if (parsed.participantNumber !== undefined) {
          regs = state.registrations.filter((r) => r.participantNumber === parsed.participantNumber)
        } else {
          const norm = normalizeWa(parsed.whatsappNumber ?? q)
          regs = state.registrations.filter((r) => normalizeWa(r.whatsappNumber) === norm)
        }
      }
      return regs.map((r) => toStatusLookupResult(r, serverWinnerInfo.get(r.id), state))
    },

    /** Resolve magic link testimoni (publik, GAS): token → satu hasil Cek
     *  Status pemenang COMPLETED + tokennya (untuk submit). Lempar bila
     *  token tidak valid / testimoni sudah tampil / mode lokal. */
    resolveTestimonialToken: async (token) => {
      const t = token.trim()
      if (!t) throw new Error('Link testimoni tidak valid.')
      if (!isGasEnabled()) throw new Error('Link testimoni hanya bisa dibuka saat terhubung ke server.')
      const res = await resolveTestimonialTokenOnGas(t)
      const raw = res.registration
      if (!raw) throw new Error('Link testimoni tidak valid.')
      const pkgIdMap = buildPackageIdMap(state.events, state.eventPackages ?? [])
      const reg = mapGasRegistrationToLocal(raw, (raw.photos as Record<string, unknown>[] | undefined) ?? [], pkgIdMap)
      const serverInfo = raw.winnerInfo as Record<string, unknown> | undefined
      const serverEvent = {
        title: typeof raw.eventTitle === 'string' ? raw.eventTitle : undefined,
        number: typeof raw.eventNumber === 'number' ? raw.eventNumber : undefined,
        frameDesignId: typeof raw.frameDesignId === 'string' ? raw.frameDesignId : undefined,
        theme: typeof raw.eventTheme === 'string' ? raw.eventTheme : undefined,
        igHandle: typeof raw.eventIgHandle === 'string' ? raw.eventIgHandle : undefined,
        packagePrice: typeof raw.packagePrice === 'number' ? raw.packagePrice : undefined,
        upgrade: raw.upgrade,
      }
      return { ...toStatusLookupResult(reg, serverInfo, state, serverEvent), testimonialToken: t }
    },

    /** Ambil link magic testimoni pemenang (staf ADMIN/OWNER, GAS). */
    getTestimonialLink: async (winnerId) => {
      if (!isGasEnabled()) return { ok: false, message: 'Link testimoni hanya tersedia saat terhubung ke server.' }
      try {
        const res = await getTestimonialLinkOnGas(winnerId)
        return { ok: true, link: res.link, message: 'Link testimoni siap disalin.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal mengambil link testimoni.' }
      }
    },

    /** Buat ulang token testimoni pemenang (staf ADMIN/OWNER, GAS) —
     *  link lama langsung tidak berlaku. */
    regenerateTestimonialToken: async (winnerId) => {
      if (!isGasEnabled()) return { ok: false, message: 'Link testimoni hanya tersedia saat terhubung ke server.' }
      try {
        const res = await regenerateTestimonialTokenOnGas(winnerId)
        return { ok: true, link: res.link, message: 'Link testimoni baru dibuat. Link lama tidak berlaku.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat link testimoni baru.' }
      }
    },

    addUser: (user) => setState((s) => ({
      ...s, users: [...s.users, user], auditLog: audit(s, 'Akun ditambahkan', `${user.name} (${user.role})`),
    })),

    removeUser: (id) => {
      // Akun staf → jalur deleteStaffUser lt2 (guard Owner utama + Owner
      // terakhir). BUKAN Promise async: setState jalan sinkron agar
      // pemanggil lama (test addUser/removeUser) tetap melihat hasil
      // langsung; Promise hanya pembungkus nilai kembali live.
      const staffTarget = (state.staffUsers ?? []).find((u) => u.id === id)
      if (staffTarget) {
        if (staffTarget.isPrimaryOwner) return Promise.resolve({ ok: false, message: 'Owner utama tidak bisa dihapus.' })
        if (staffTarget.role === 'OWNER' && (state.staffUsers ?? []).filter((u) => u.role === 'OWNER' && u.active).length <= 1) {
          return Promise.resolve({ ok: false, message: 'Tidak bisa menghapus Owner terakhir yang aktif.' })
        }
        // OC-2: mode GAS memakai aksi deleteStaffUser (server menjaga
        // guard Owner terakhir + diri sendiri, dan menghapus sesi target).
        if (isGasEnabled()) {
          return (async () => {
            try {
              await gas('deleteStaffUser', { userId: id }, { withSession: true })
            } catch (e) {
              const message = e instanceof Error ? e.message : 'Gagal menghapus akun staf.'
              setGasError(`Hapus akun staf gagal: ${message}`)
              return { ok: false, message }
            }
            setState((s) => ({
              ...s,
              staffUsers: (s.staffUsers ?? []).filter((u) => u.id !== id),
              users: s.users.filter((u) => u.id !== id),
              auditLog: audit(s, 'Akun staf dihapus', staffTarget.name),
            }))
            return { ok: true, message: 'Akun dihapus.' }
          })()
        }
        setState((s) => ({
          ...s,
          staffUsers: (s.staffUsers ?? []).filter((u) => u.id !== id),
          users: s.users.filter((u) => u.id !== id),
          auditLog: audit(s, 'Akun staf dihapus', staffTarget.name),
        }))
        return Promise.resolve({ ok: true, message: 'Akun dihapus.' })
      }
      const appTarget = state.users.find((u) => u.id === id)
      if (!appTarget) return Promise.resolve({ ok: false, message: 'Akun tidak ditemukan.' })
      if (appTarget.role === 'OWNER' && state.users.filter((u) => u.role === 'OWNER').length <= 1) {
        return Promise.resolve({ ok: false, message: 'Tidak bisa menghapus Owner terakhir.' })
      }
      setState((s) => ({
        ...s,
        users: s.users.filter((u) => u.id !== id),
        auditLog: audit(s, 'Akun dihapus', appTarget.name),
      }))
      return Promise.resolve({ ok: true, message: 'Akun dihapus.' })
    },

    // --- Hadiah ---
    savePrize: (prize) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          prizes: (s.prizes ?? []).some((p) => p.id === prize.id)
            ? (s.prizes ?? []).map((p) => (p.id === prize.id ? prize : p))
            : [...(s.prizes ?? []), prize],
          auditLog: audit(s, 'Hadiah disimpan', `${prize.title} · Event #${prize.eventId}`),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Prizes', row: prizeToGasRow(prize) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Hadiah disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan hadiah.'
            setGasError(`Simpan hadiah gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Hadiah disimpan.' }
    },

    deletePrize: (id) => {
      const target = (state.prizes ?? []).find((p) => String(p.id) === id)
      if (!target) return { ok: false, message: 'Hadiah tidak ditemukan.' }
      // OM-3: hadiah yang dipakai pemenang tidak bisa dihapus (server juga menjaga).
      const usage = (state.winners ?? []).filter((w) => w.prizeId === target.id).length
      if (usage > 0) return { ok: false, message: 'Hadiah sedang dipakai pemenang dan tidak bisa dihapus.' }
      const prizeNum = Number(id)
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          prizes: (s.prizes ?? []).filter((p) => String(p.id) !== id),
          // Baris biaya yang terkait dilepas kaitannya (tidak dihapus).
          costItems: (s.costItems ?? []).map((c) => (c.prizeId === prizeNum ? { ...c, prizeId: undefined } : c)),
          auditLog: audit(s, 'Hadiah dihapus', target.title),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'Prizes', id: resolveGasId('Prizes', id) }, { withSession: true })
            applyLocal()
            // OM-28: kaitan biaya dilepas SETELAH hadiah berhasil dihapus,
            // dan pelepasannya ikut dicerminkan ke server.
            const linked = (state.costItems ?? []).filter((c) => c.prizeId === prizeNum)
            for (const c of linked) {
              try {
                await gas('upsertRow', { table: 'CostItems', row: { id: resolveGasId('CostItems', c.id), prizeId: '' } }, { withSession: true })
              } catch (e) {
                setGasError(`Hadiah dihapus, tetapi kaitan biaya '${c.name}' gagal dilepas: ${e instanceof Error ? e.message : ''}`)
              }
            }
            return { ok: true, message: 'Hadiah dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus hadiah.'
            setGasError(`Hapus hadiah gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Hadiah dihapus.' }
    },

    linkPrizeCost: (prizeId, costId) => {
      const prizeNum = Number(prizeId)
      const costNum = Number(costId)
      const applyLocal = () => {
        setState((s) => {
          // Kaitan hadiah↔biaya hidup di CostItem.prizeId (live) — satu
          // hadiah ↔ satu baris biaya: baris lain yang menunjuk hadiah ini
          // dilepas, lalu hitungan tertaut hadiah dihitung ulang.
          const costItems = (s.costItems ?? []).map((c) => {
            if (c.id === costNum) return { ...c, prizeId: prizeNum }
            if (c.prizeId === prizeNum) return { ...c, prizeId: undefined }
            return c
          })
          return {
            ...s,
            prizes: withLinkedCostCounts(s.prizes ?? [], costItems),
            costItems,
          }
        })
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            // Kaitan hidup di CostItem.prizeId — cukup upsertRow CostItems
            // (baris Prizes tidak punya kolom kaitan di server).
            await gas('upsertRow', { table: 'CostItems', row: { id: resolveGasId('CostItems', costId), prizeId: resolveGasId('Prizes', prizeId) } }, { withSession: true })
            // Baris lain yang tadinya menunjuk hadiah ini ikut dilepas di server.
            const others = (state.costItems ?? []).filter((c) => c.prizeId === prizeNum && c.id !== costNum)
            for (const c of others) {
              try {
                await gas('upsertRow', { table: 'CostItems', row: { id: resolveGasId('CostItems', c.id), prizeId: '' } }, { withSession: true })
              } catch (e) {
                setGasError(`Kaitan biaya '${c.name}' gagal dilepas: ${e instanceof Error ? e.message : ''}`)
              }
            }
            applyLocal()
            return { ok: true, message: 'Biaya dikaitkan ke hadiah.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengaitkan biaya.'
            setGasError(`Kait biaya gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Biaya dikaitkan ke hadiah.' }
    },

    unlinkPrizeCost: (prizeId) => {
      const prizeNum = Number(prizeId)
      const linked = (state.costItems ?? []).find((c) => c.prizeId === prizeNum)
      const applyLocal = () => {
        setState((s) => {
          const costItems = (s.costItems ?? []).map((c) => (c.prizeId === prizeNum ? { ...c, prizeId: undefined } : c))
          return {
            ...s,
            prizes: withLinkedCostCounts(s.prizes ?? [], costItems),
            costItems,
          }
        })
      }
      if (isGasEnabled() && linked) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'CostItems', row: { id: resolveGasId('CostItems', linked.id), prizeId: '' } }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Kaitan biaya dilepas.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal melepas kaitan biaya.'
            setGasError(`Lepas kaitan gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Kaitan biaya dilepas.' }
    },

    // --- Paket katalog ---
    saveCatalogPackage: (pkg) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventPackages: (s.eventPackages ?? []).some((p) => p.id === pkg.id)
            ? (s.eventPackages ?? []).map((p) => (p.id === pkg.id ? pkg : p))
            : [...(s.eventPackages ?? []), pkg],
          auditLog: audit(s, 'Paket disimpan', `${pkg.name} · Event #${pkg.eventId}`),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Packages', row: catalogPackageToGasRow(pkg) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Paket disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan paket.'
            setGasError(`Simpan paket gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Paket disimpan.' }
    },

    deleteCatalogPackage: (id) => {
      const pkg = (state.eventPackages ?? []).find((p) => p.id === id)
      if (!pkg) return { ok: false, message: 'Paket tidak ditemukan.' }
      // Dipakai = ada pendaftar pada paket legacy yang berkode sama di event yang sama.
      // Cocokkan lewat kode paket (catalogPackageCode), bukan id mentah:
      // id GAS `pkg-reg_1` vs kode `REG_1` tidak cocok dengan endsWith
      // yang case-sensitive, sehingga paket GAS yang terpakai bisa keliru
      // dianggap belum dipakai.
      const legacy = state.events.find((e) => e.id === pkg.eventId)?.packages
        .find((p) => catalogPackageCode(pkg.id) === p.packageCode)
      const used = legacy ? state.registrations.some((r) => r.eventId === pkg.eventId && r.packageId === legacy.id) : false
      if (used) return { ok: false, message: 'Paket sudah dipakai pendaftar dan tidak bisa dihapus. Nonaktifkan saja.' }
      const activeCount = (state.eventPackages ?? []).filter((p) => p.eventId === pkg.eventId && p.active).length
      if (pkg.active && activeCount <= 1) return { ok: false, message: 'Tidak bisa menghapus paket aktif terakhir pada event ini.' }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventPackages: (s.eventPackages ?? []).filter((p) => p.id !== id),
          auditLog: audit(s, 'Paket dihapus', pkg.name),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'Packages', id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Paket dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus paket.'
            setGasError(`Hapus paket gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Paket dihapus.' }
    },

    setCatalogPackageActive: (id, active) => {
      const pkg = (state.eventPackages ?? []).find((p) => p.id === id)
      if (!pkg) return { ok: false, message: 'Paket tidak ditemukan.' }
      if (!active) {
        const activeCount = (state.eventPackages ?? []).filter((p) => p.eventId === pkg.eventId && p.active).length
        if (pkg.active && activeCount <= 1) return { ok: false, message: 'Minimal satu paket harus tetap aktif pada event ini.' }
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventPackages: (s.eventPackages ?? []).map((p) => (p.id === id ? { ...p, active } : p)),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Packages', row: { id, active } }, { withSession: true })
            applyLocal()
            return { ok: true, message: active ? 'Paket diaktifkan.' : 'Paket dinonaktifkan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengubah status paket.'
            setGasError(`Ubah status paket gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: active ? 'Paket diaktifkan.' : 'Paket dinonaktifkan.' }
    },

    savePackage: async (input) => {
      const event = state.events.find((e) => e.id === input.eventId)
      if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
      if (!input.packageName.trim()) return { ok: false, message: 'Nama paket wajib diisi.' }
      if (!Number.isFinite(input.price) || input.price < 0) return { ok: false, message: 'Harga paket tidak boleh negatif.' }
      if (!Number.isInteger(input.photoQuota) || input.photoQuota < 1 || input.photoQuota > 20) return { ok: false, message: 'Kuota foto harus antara 1 dan 20.' }
      if (!input.groupLabel.trim()) return { ok: false, message: 'Kelompok paket wajib diisi.' }
      const isUpdate = input.id !== undefined && input.id !== null
      const legacy = isUpdate ? event.packages.find((p) => p.id === input.id) : undefined
      if (isUpdate && !legacy) return { ok: false, message: 'Paket tidak ditemukan.' }
      const groupLabel = input.groupLabel.trim()
      // Live tidak mengirim includesTrophy — diturunkan dari grup Anti Zonk
      // (seperti seed lt2: grup 'Promo Anti Zonk' ↔ berpiala).
      const includesTrophy = /zonk/i.test(groupLabel)
      const trophyType = trophyTypeFromText(input.trophyText?.trim() ?? '')
      const code = legacy
        ? legacy.packageCode
        : packageCodeFromName(input.packageName, new Set(event.packages.map((p) => p.packageCode.toUpperCase())))
      const catalogId = legacy
        ? (state.eventPackages ?? []).find((p) => p.eventId === input.eventId && catalogPackageCode(p.id) === legacy.packageCode)?.id
          ?? `cat-${input.eventId}-${code}`
        : `cat-${input.eventId}-${code}`
      const legacyId = legacy
        ? legacy.id
        : event.packages.reduce((m, p) => Math.max(m, p.id), input.eventId * 100) + 1
      const catalogPkg: CatalogPackage = {
        id: catalogId,
        eventId: input.eventId,
        name: input.packageName.trim(),
        price: Math.round(input.price),
        photoQuota: Math.round(input.photoQuota),
        group: groupLabel,
        trophyText: input.trophyText?.trim() ? input.trophyText.trim() : undefined,
        benefits: input.benefits,
        sortOrder: Math.round(input.sortOrder) || 1,
        featured: input.isFeatured,
        active: input.isActive,
        icon: input.icon ?? null,
      }
      const legacyPkg: EventPackage = {
        id: legacyId,
        eventId: input.eventId,
        packageCode: code,
        packageName: input.packageName.trim(),
        photoQuota: Math.round(input.photoQuota),
        price: Math.round(input.price),
        includesTrophy,
        trophyType,
        icon: input.icon ?? null,
        groupLabel,
        trophyText: input.trophyText?.trim() ? input.trophyText.trim() : undefined,
        benefits: input.benefits,
        isActive: input.isActive,
        sortOrder: Math.round(input.sortOrder) || 1,
        isFeatured: input.isFeatured,
        usageCount: legacy?.usageCount ?? 0,
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          events: s.events.map((e) => e.id !== input.eventId ? e : {
            ...e,
            packages: legacy
              ? e.packages.map((p) => (p.id === legacyId ? legacyPkg : p))
              : [...e.packages, legacyPkg],
          }),
          eventPackages: (s.eventPackages ?? []).some((p) => p.id === catalogId)
            ? (s.eventPackages ?? []).map((p) => (p.id === catalogId ? catalogPkg : p))
            : [...(s.eventPackages ?? []), catalogPkg],
          auditLog: audit(s, 'Paket disimpan', `${catalogPkg.name} · Event #${input.eventId}`),
        }))
      }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'Packages', row: catalogPackageToGasRow(catalogPkg) }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menyimpan paket.'
          setGasError(`Simpan paket gagal: ${message}`)
          return { ok: false, message }
        }
      }
      applyLocal()
      return { ok: true, message: isUpdate ? 'Paket diperbarui.' : 'Paket ditambahkan.' }
    },

    deletePackage: async (id) => {
      const event = state.events.find((e) => e.packages.some((p) => p.id === id))
      const legacy = event?.packages.find((p) => p.id === id)
      if (!event || !legacy) return { ok: false, message: 'Paket tidak ditemukan.' }
      // Guard yang sama dengan deleteCatalogPackage lt2.
      const used = state.registrations.some((r) => r.eventId === event.id && r.packageId === legacy.id)
      if (used) return { ok: false, message: 'Paket sudah dipakai pendaftar dan tidak bisa dihapus. Nonaktifkan saja.' }
      const catalogPkg = (state.eventPackages ?? []).find((p) => p.eventId === event.id && catalogPackageCode(p.id) === legacy.packageCode)
      const activeCount = (state.eventPackages ?? []).filter((p) => p.eventId === event.id && p.active).length
      if (catalogPkg?.active && activeCount <= 1) return { ok: false, message: 'Tidak bisa menghapus paket aktif terakhir pada event ini.' }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          // Beda dari deleteCatalogPackage lt2 (hanya hapus katalog): entri
          // legacy ikut dihapus agar view live yang membaca event.packages
          // tidak lagi menampilkan paket yang sudah dihapus.
          events: s.events.map((e) => e.id !== event.id ? e : {
            ...e,
            packages: e.packages.filter((p) => p.id !== legacy.id),
          }),
          eventPackages: (s.eventPackages ?? []).filter((p) => p.id !== catalogPkg?.id),
          auditLog: audit(s, 'Paket dihapus', legacy.packageName),
        }))
      }
      if (isGasEnabled() && catalogPkg) {
        try {
          await gas('deleteRow', { table: 'Packages', id: catalogPkg.id }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menghapus paket.'
          setGasError(`Hapus paket gagal: ${message}`)
          return { ok: false, message }
        }
      }
      applyLocal()
      return { ok: true, message: 'Paket dihapus.' }
    },

    setPackageActive: async (id, isActive) => {
      const event = state.events.find((e) => e.packages.some((p) => p.id === id))
      const legacy = event?.packages.find((p) => p.id === id)
      if (!event || !legacy) return { ok: false, message: 'Paket tidak ditemukan.' }
      const catalogPkg = (state.eventPackages ?? []).find((p) => p.eventId === event.id && catalogPackageCode(p.id) === legacy.packageCode)
      if (!catalogPkg) return { ok: false, message: 'Paket tidak ditemukan.' }
      if (!isActive) {
        const activeCount = (state.eventPackages ?? []).filter((p) => p.eventId === event.id && p.active).length
        if (catalogPkg.active && activeCount <= 1) return { ok: false, message: 'Minimal satu paket harus tetap aktif pada event ini.' }
      }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'Packages', row: { id: catalogPkg.id, active: isActive } }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah status paket.'
          setGasError(`Ubah status paket gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        eventPackages: (s.eventPackages ?? []).map((p) => (p.id === catalogPkg.id ? { ...p, active: isActive } : p)),
      }))
      return { ok: true, message: isActive ? 'Paket diaktifkan.' : 'Paket dinonaktifkan.' }
    },

    // --- Metode bayar ---
    // Signature lama menerima `PaymentMethod` lt2 (id string, kind
    // QRIS/Bank/E-Wallet, accountNumber, active) — dikonversi di batas
    // ini ke `PaymentMethodItem` live (id number, methodType, detail,
    // isActive) sebelum disimpan; mirror GAS memakai bentuk live.
    savePaymentMethod: (method) => {
      const existing = (state.paymentMethods ?? []).find((m) => String(m.id) === method.id)
      const numericIds = (state.paymentMethods ?? []).map((m) => Number(m.id)).filter((n) => Number.isFinite(n))
      const parsedId = /^\d+$/.test(method.id) ? Number(method.id) : undefined
      const item: PaymentMethodItem = {
        id: existing?.id ?? parsedId ?? Math.max(method.eventId * 100, ...numericIds) + 1,
        eventId: method.eventId,
        methodType: method.kind === 'Bank' ? 'TRANSFER' : method.kind === 'E-Wallet' ? 'EWALLET' : 'QRIS',
        label: method.label,
        detail: method.accountNumber,
        accountName: method.accountName,
        qrisImageKey: method.qrisImageKey,
        isActive: method.active,
        sortOrder: existing?.sortOrder ?? (state.paymentMethods ?? []).filter((m) => m.eventId === method.eventId).length + 1,
        usageCount: existing?.usageCount ?? 0,
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          paymentMethods: (s.paymentMethods ?? []).some((m) => m.id === item.id)
            ? (s.paymentMethods ?? []).map((m) => (m.id === item.id ? item : m))
            : [...(s.paymentMethods ?? []), item],
          auditLog: audit(s, 'Metode bayar disimpan', `${item.label} · Event #${item.eventId}`),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'PaymentMethods', row: paymentMethodToGasRow(item) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Metode bayar disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan metode bayar.'
            setGasError(`Simpan metode bayar gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Metode bayar disimpan.' }
    },

    createPaymentMethod: async (input) => {
      if (!input.label.trim()) return { ok: false, message: 'Label metode wajib diisi.' }
      if (!state.events.some((e) => e.id === input.eventId)) return { ok: false, message: 'Event tidak ditemukan.' }
      // AppState.paymentMethods kini PaymentMethodItem (live, id number).
      // Id baru = max id numerik + 1 (fallback eventId*100+1).
      const numericIds = (state.paymentMethods ?? []).map((m) => Number(m.id)).filter((n) => Number.isFinite(n))
      const newId = Math.max(input.eventId * 100, ...numericIds) + 1
      const method: PaymentMethodItem = {
        id: newId,
        eventId: input.eventId,
        methodType: input.methodType,
        label: input.label.trim(),
        detail: input.detail?.trim() ? input.detail.trim() : undefined,
        accountName: input.accountName?.trim() ? input.accountName.trim() : undefined,
        qrisImageKey: input.qrisKey ?? undefined,
        isActive: input.isActive ?? true,
        sortOrder: (state.paymentMethods ?? []).filter((m) => m.eventId === input.eventId).length + 1,
        usageCount: 0,
      }
      if (isGasEnabled()) {
        try {
          // paymentMethodToGasRow memakai bentuk lt2 (PaymentMethod) — baris
          // GAS dibangun inline dari PaymentMethodItem.
          await gas('upsertRow', {
            table: 'PaymentMethods',
            row: {
              id: resolveGasId('PaymentMethods', method.id), eventId: method.eventId,
              kind: method.methodType === 'TRANSFER' ? 'Bank' : method.methodType === 'EWALLET' ? 'E-Wallet' : 'QRIS',
              label: method.label, accountNumber: method.detail ?? '',
              accountName: method.accountName ?? '', qrisImageKey: method.qrisImageKey ?? '',
              active: method.isActive, sortOrder: method.sortOrder,
            },
          }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menambahkan metode bayar.'
          setGasError(`Tambah metode bayar gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        paymentMethods: [...(s.paymentMethods ?? []), method],
        auditLog: audit(s, 'Metode bayar disimpan', `${method.label} · Event #${method.eventId}`),
      }))
      return { ok: true, message: 'Metode pembayaran ditambahkan.' }
    },

    updatePaymentMethod: async (input) => {
      if (!input.label.trim()) return { ok: false, message: 'Label metode wajib diisi.' }
      const existing = (state.paymentMethods ?? []).find((m) => String(m.id) === String(input.id))
      if (!existing) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      const method: PaymentMethodItem = {
        ...existing,
        methodType: input.methodType,
        label: input.label.trim(),
        detail: input.detail?.trim() ? input.detail.trim() : undefined,
        accountName: input.accountName?.trim() ? input.accountName.trim() : undefined,
        qrisImageKey: input.qrisKey ?? undefined,
        isActive: input.isActive ?? existing.isActive,
      }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', {
            table: 'PaymentMethods',
            row: {
              id: resolveGasId('PaymentMethods', method.id), eventId: method.eventId,
              kind: method.methodType === 'TRANSFER' ? 'Bank' : method.methodType === 'EWALLET' ? 'E-Wallet' : 'QRIS',
              label: method.label, accountNumber: method.detail ?? '',
              accountName: method.accountName ?? '', qrisImageKey: method.qrisImageKey ?? '',
              active: method.isActive, sortOrder: method.sortOrder,
            },
          }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal memperbarui metode bayar.'
          setGasError(`Ubah metode bayar gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        paymentMethods: (s.paymentMethods ?? []).map((m) => (m.id === existing.id ? method : m)),
        auditLog: audit(s, 'Metode bayar disimpan', `${method.label} · Event #${method.eventId}`),
      }))
      return { ok: true, message: 'Metode pembayaran diperbarui.' }
    },

    deletePaymentMethod: (id) => {
      const method = (state.paymentMethods ?? []).find((m) => String(m.id) === id)
      if (!method) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      const used = state.registrations.some((r) => r.eventId === method.eventId && String(r.paymentMethodId) === id)
      if (used) return { ok: false, message: 'Metode bayar sudah dipakai pendaftar dan tidak bisa dihapus. Nonaktifkan saja.' }
      const activeCount = (state.paymentMethods ?? []).filter((m) => m.eventId === method.eventId && m.isActive).length
      if (method.isActive && activeCount <= 1) return { ok: false, message: 'Tidak bisa menghapus metode bayar aktif terakhir pada event ini.' }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          paymentMethods: (s.paymentMethods ?? []).filter((m) => String(m.id) !== id),
          auditLog: audit(s, 'Metode bayar dihapus', method.label),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'PaymentMethods', id: resolveGasId('PaymentMethods', id) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Metode bayar dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus metode bayar.'
            setGasError(`Hapus metode bayar gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Metode bayar dihapus.' }
    },

    setPaymentMethodActive: (id, active) => {
      const method = (state.paymentMethods ?? []).find((m) => String(m.id) === id)
      if (!method) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      if (!active) {
        const activeCount = (state.paymentMethods ?? []).filter((m) => m.eventId === method.eventId && m.isActive).length
        if (method.isActive && activeCount <= 1) return { ok: false, message: 'Minimal satu metode bayar harus tetap aktif pada event ini.' }
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          paymentMethods: (s.paymentMethods ?? []).map((m) => (String(m.id) === id ? { ...m, isActive: active } : m)),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'PaymentMethods', row: { id: resolveGasId('PaymentMethods', id), active } }, { withSession: true })
            applyLocal()
            return { ok: true, message: active ? 'Metode bayar diaktifkan.' : 'Metode bayar dinonaktifkan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengubah status metode bayar.'
            setGasError(`Ubah status metode bayar gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: active ? 'Metode bayar diaktifkan.' : 'Metode bayar dinonaktifkan.' }
    },


    movePaymentMethod: async (id, direction) => {
      const all = state.paymentMethods ?? []
      const method = all.find((m) => String(m.id) === id)
      if (!method) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      const siblings = all.filter((m) => m.eventId === method.eventId)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      const idx = siblings.findIndex((m) => m.id === method.id)
      const swap = idx + direction
      if (swap < 0 || swap >= siblings.length) return { ok: true, message: 'Sudah di ujung urutan.' }
      const reordered = [...siblings]
      ;[reordered[idx], reordered[swap]] = [reordered[swap], reordered[idx]]
      const renumbered = reordered.map((m, i) => ({ ...m, sortOrder: i + 1 }))
      if (isGasEnabled()) {
        try {
          for (const m of renumbered) {
            await gas('upsertRow', { table: 'PaymentMethods', row: { id: resolveGasId('PaymentMethods', m.id), sortOrder: m.sortOrder } }, { withSession: true })
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah urutan metode bayar.'
          setGasError(`Urut metode bayar gagal: ${message}`)
          return { ok: false, message }
        }
      }
      const byId = new Map(renumbered.map((m) => [m.id, m]))
      setState((st) => ({
        ...st,
        paymentMethods: (st.paymentMethods ?? []).map((m) => byId.get(m.id) ?? m),
        auditLog: audit(st, 'Urutan metode bayar diubah', `${method.label} · Event #${method.eventId}`),
      }))
      return { ok: true, message: 'Urutan metode pembayaran diubah.' }
    },

    // --- Buku biaya ---
    saveCostItem: (item) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          costItems: (s.costItems ?? []).some((c) => c.id === item.id)
            ? (s.costItems ?? []).map((c) => (c.id === item.id ? item : c))
            : [...(s.costItems ?? []), item],
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'CostItems', row: costItemToGasRow(item) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Biaya disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan biaya.'
            setGasError(`Simpan biaya gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Biaya disimpan.' }
    },

    deleteCostItem: (id) => {
      const applyLocal = () => {
        setState((s) => {
          const costItems = (s.costItems ?? []).filter((c) => String(c.id) !== id)
          return {
            ...s,
            costItems,
            // Hadiah yang baris biayanya terhapus: hitungan tertaut dihitung ulang.
            prizes: withLinkedCostCounts(s.prizes ?? [], costItems),
          }
        })
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'CostItems', id: resolveGasId('CostItems', id) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Biaya dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus biaya.'
            setGasError(`Hapus biaya gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Biaya dihapus.' }
    },

    // --- Kupon event ---
    saveEventCoupon: (coupon) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventCoupons: (s.eventCoupons ?? []).some((c) => c.id === coupon.id)
            ? (s.eventCoupons ?? []).map((c) => (c.id === coupon.id ? coupon : c))
            : [...(s.eventCoupons ?? []), coupon],
          auditLog: audit(s, 'Kupon disimpan', `${coupon.code} · Event #${coupon.eventId}`),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Coupons', row: eventCouponToGasRow(coupon) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Kupon disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan kupon.'
            setGasError(`Simpan kupon gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Kupon disimpan.' }
    },

    deleteEventCoupon: (id) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventCoupons: (s.eventCoupons ?? []).filter((c) => c.id !== id),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'Coupons', id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Kupon dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus kupon.'
            setGasError(`Hapus kupon gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Kupon dihapus.' }
    },

    saveCoupon: async (input) => {
      if (!input.couponCode.trim()) return { ok: false, message: 'Kode kupon wajib diisi.' }
      const code = input.couponCode.trim().toUpperCase()
      if (input.kind === 'VOUCHER' && (!Number.isFinite(input.discountValue) || input.discountValue < 1)) {
        return { ok: false, message: 'Nilai potongan harus lebih dari 0.' }
      }
      if (input.kind === 'VOUCHER' && input.discountKind === 'PERCENT' && input.discountValue > 100) {
        return { ok: false, message: 'Potongan persen maksimal 100%.' }
      }
      const existing = (state.eventCoupons ?? []).find((c) => c.id === input.id)
      if (input.id && !existing) {
        // Kupon retensi legacy tidak bisa diubah lewat jalur kelolaan ini.
        return { ok: false, message: 'Kupon tidak ditemukan atau tidak bisa diubah dari sini.' }
      }
      // OM-31: kupon yang sedang diklaim (LOCKED), sudah ditebus
      // (REDEEMED), atau sudah pernah dipakai tidak bisa diubah — riwayat
      // pemakaian (siapa memakai apa, diskon berapa) harus tetap utuh.
      if (existing && (existing.status === 'LOCKED' || existing.status === 'REDEEMED' || (existing.usedCount ?? 0) > 0)) {
        return { ok: false, message: 'Kupon sudah pernah diklaim/dipakai dan tidak bisa diubah.' }
      }
      const eventId = existing?.eventId ?? input.eventId ?? state.activeEventId
        ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[state.events.length - 1]?.id
      if (!eventId) return { ok: false, message: 'Belum ada event.' }
      const dupe = (state.eventCoupons ?? []).find((c) => c.eventId === eventId
        && c.code.trim().toUpperCase() === code && c.id !== input.id)
      if (dupe) return { ok: false, message: 'Kode kupon sudah dipakai pada event ini.' }
      // Id paket legacy (number) → id katalog (string), seperti yang
      // dipakai klaim kupon wizard (eventCouponClaimError membandingkan
      // String(packageId) dengan appliesToPackageIds).
      const appliesToPackageIds = (input.packageIds ?? []).map((legacyId) => {
        const legacyPkg = state.events.find((e) => e.id === eventId)?.packages.find((p) => p.id === legacyId)
        return legacyPkg ? `cat-${eventId}-${legacyPkg.packageCode}` : String(legacyId)
      })
      const coupon: EventCoupon = {
        id: existing?.id ?? uid('ecpn'),
        eventId,
        kind: input.kind === 'GOLDEN_TICKET' ? 'Golden Ticket' : 'Voucher',
        code,
        // OC-7: Golden Ticket = 'full' (menutup harga paket penuh), bukan
        // 'fixed' 0. Server juga menormalisasi fixed 0 → 'full'.
        discountType: input.kind === 'GOLDEN_TICKET' ? 'full' : input.discountKind === 'PERCENT' ? 'percent' : 'fixed',
        discountValue: input.kind === 'GOLDEN_TICKET' ? 0 : Math.round(input.discountValue),
        appliesToPackageIds,
        limit: input.usageLimit ?? 0,
        usedCount: existing?.usedCount ?? 0,
        expiresAt: input.expiresAt ?? undefined,
        status: existing?.status ?? 'ACTIVE',
        lockedByRegistrationId: existing?.lockedByRegistrationId ?? null,
        lockedAt: existing?.lockedAt ?? null,
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventCoupons: (s.eventCoupons ?? []).some((c) => c.id === coupon.id)
            ? (s.eventCoupons ?? []).map((c) => (c.id === coupon.id ? coupon : c))
            : [...(s.eventCoupons ?? []), coupon],
          auditLog: audit(s, 'Kupon disimpan', `${coupon.code} · Event #${eventId}`),
        }))
      }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'Coupons', row: eventCouponToGasRow(coupon) }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menyimpan kupon.'
          setGasError(`Simpan kupon gagal: ${message}`)
          return { ok: false, message }
        }
        applyLocal()
        return { ok: true, message: existing ? 'Kupon diperbarui.' : 'Kupon dibuat.' }
      }
      applyLocal()
      return { ok: true, message: existing ? 'Kupon diperbarui.' : 'Kupon dibuat.' }
    },

    deleteCoupon: async (id) => {
      const eventCoupon = (state.eventCoupons ?? []).find((c) => c.id === id)
      if (eventCoupon) {
        if (eventCoupon.status === 'LOCKED') return { ok: false, message: 'Kupon sedang diklaim pendaftar dan tidak bisa dihapus.' }
        // OM-31: kupon yang sudah ditebus / pernah dipakai tidak bisa
        // dihapus — riwayat pemakaian harus tetap utuh. (Server deleteRow
        // tidak punya penjaga Coupons; penjaga ini di klien.)
        if (eventCoupon.status === 'REDEEMED' || (eventCoupon.usedCount ?? 0) > 0) {
          return { ok: false, message: 'Kupon sudah pernah dipakai dan tidak bisa dihapus. Nonaktifkan saja.' }
        }
        if (isGasEnabled()) {
          try {
            await gas('deleteRow', { table: 'Coupons', id }, { withSession: true })
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus kupon.'
            setGasError(`Hapus kupon gagal: ${message}`)
            return { ok: false, message }
          }
        }
        setState((s) => ({
          ...s,
          eventCoupons: (s.eventCoupons ?? []).filter((c) => c.id !== id),
        }))
        return { ok: true, message: 'Kupon dihapus.' }
      }
      const legacy = state.coupons.find((c) => c.id === id)
      if (!legacy) return { ok: false, message: 'Kupon tidak ditemukan.' }
      if (legacy.status === 'LOCKED') return { ok: false, message: 'Kupon sedang diklaim pendaftar dan tidak bisa dihapus.' }
      // OM-31: sama seperti kupon event — yang sudah ditebus / pernah
      // dipakai tidak bisa dihapus.
      if (legacy.status === 'REDEEMED' || (legacy.usedCount ?? 0) > 0 || legacy.redeemedInRegistrationId) {
        return { ok: false, message: 'Kupon sudah pernah dipakai dan tidak bisa dihapus. Nonaktifkan saja.' }
      }
      setState((s) => ({
        ...s,
        coupons: s.coupons.filter((c) => c.id !== id),
      }))
      // Kupon legacy tidak punya tabel di GAS — hapus lokal saja.
      return { ok: true, message: 'Kupon dihapus.' }
    },

    setCouponDisabled: async (id, disabled) => {
      // Kupon legacy (Coupon live): isDisabled ada di tipe — persis seperti
      // server live. Kupon umum (EventCoupon lt2): tidak ada isDisabled,
      // dipetakan ke status EXPIRED ↔ ACTIVE (hanya ACTIVE/EXPIRED).
      const legacy = state.coupons.find((c) => c.id === id)
      if (legacy) {
        setState((s) => ({
          ...s,
          coupons: s.coupons.map((c) => (c.id === id ? { ...c, isDisabled: disabled } : c)),
          auditLog: audit(s, 'Kupon diubah', `${id} ${disabled ? 'dinonaktifkan' : 'diaktifkan'}`),
        }))
        // Kupon legacy tidak punya tabel di GAS — perubahan lokal saja.
        return { ok: true, message: disabled ? 'Kupon dinonaktifkan.' : 'Kupon diaktifkan.' }
      }
      const eventCoupon = (state.eventCoupons ?? []).find((c) => c.id === id)
      if (!eventCoupon) return { ok: false, message: 'Kupon tidak ditemukan.' }
      const next = disabled
        ? (eventCoupon.status === 'ACTIVE' ? 'EXPIRED' : null)
        : (eventCoupon.status === 'EXPIRED' ? 'ACTIVE' : null)
      if (next === null) return { ok: false, message: 'Kupon sedang diklaim/ditebus, tidak bisa diubah statusnya.' }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'Coupons', row: { id, status: next } }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah status kupon.'
          setGasError(`Ubah status kupon gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).map((c) => (c.id === id ? { ...c, status: next as EventCoupon['status'] } : c)),
      }))
      return { ok: true, message: disabled ? 'Kupon dinonaktifkan.' : 'Kupon diaktifkan.' }
    },

    claimEventCoupon: (code, packageId) => {
      // C4: mode GAS — validasi kupon lewat server (validateCoupon, cek
      // eventId + status + kedaluwarsa + limit), bukan dari state lokal
      // yang bisa basi. Kupon dikunci lokal untuk wizard; server
      // menguncinya saat submitRegistration.
      if (isGasEnabled()) {
        return (async () => {
          const gasPackageId = buildReversePackageIdMap(state.events, state.eventPackages ?? []).get(Number(packageId)) ?? packageId
          try {
            const res = await gas<{ valid: boolean; discount: number; couponId?: string; finalAmount?: number; message?: string }>(
              'validateCoupon',
              { code, packageId: gasPackageId },
            )
            if (!res.valid) return { ok: false, message: res.message ?? 'Kupon tidak valid.' }
            const coupon = (state.eventCoupons ?? []).find((c) => c.id === res.couponId)
              ?? (state.eventCoupons ?? []).find((c) => c.code.trim().toLowerCase() === code.trim().toLowerCase())
            if (coupon) {
              setState((s) => ({
                ...s,
                eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === coupon.id ? {
                  ...c, status: 'LOCKED' as const, lockedAt: new Date().toISOString(),
                } : c),
              }))
              return { ok: true, coupon: { ...coupon, status: 'LOCKED' }, message: res.message ?? 'Kupon valid dan sudah dikunci untuk pendaftaran ini.' }
            }
            // Kupon valid di server tapi belum ada di state lokal (belum
            // hidrasi) — kembalikan info seadanya; wizard memakai
            // discount/finalAmount dari server lewat gasValidateCoupon.
            return { ok: true, message: res.message ?? 'Kupon valid dan sudah dikunci untuk pendaftaran ini.' }
          } catch (e) {
            return { ok: false, message: e instanceof Error ? e.message : 'Gagal memvalidasi kupon.' }
          }
        })()
      }
      const coupon = (state.eventCoupons ?? []).find((c) => c.code.trim().toLowerCase() === code.trim().toLowerCase())
      const err = eventCouponClaimError(coupon, packageId)
      if (err) return { ok: false, message: err }
      if (coupon!.status === 'LOCKED') return { ok: false, message: 'Kupon sedang diklaim pendaftar lain.' }
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === coupon!.id ? {
          ...c, status: 'LOCKED' as const, lockedAt: new Date().toISOString(),
        } : c),
      }))
      return { ok: true, coupon: { ...coupon!, status: 'LOCKED' }, message: 'Kupon valid dan sudah dikunci untuk pendaftaran ini.' }
    },

    releaseEventCoupon: (id) => {
      const coupon = (state.eventCoupons ?? []).find((c) => c.id === id)
      if (!coupon) return { ok: false, message: 'Kupon tidak ditemukan.' }
      if (coupon.status !== 'LOCKED') return { ok: false, message: 'Kupon tidak sedang dikunci.' }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === id ? {
            ...c,
            status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']),
            lockedByRegistrationId: null, lockedAt: null,
          } : c),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('releaseCoupon', { couponId: id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Klaim kupon dilepas; kupon kembali aktif.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal melepas klaim kupon.'
            setGasError(`Lepas klaim kupon gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Klaim kupon dilepas; kupon kembali aktif.' }
    },

    redeemEventCoupon: (id) => {
      const coupon = (state.eventCoupons ?? []).find((c) => c.id === id)
      if (!coupon) return { ok: false, message: 'Kupon tidak ditemukan.' }
      if (coupon.status !== 'LOCKED') return { ok: false, message: 'Kupon tidak sedang dikunci.' }
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === id ? {
          ...c, status: 'REDEEMED' as const, usedCount: c.usedCount + 1,
          lockedByRegistrationId: null, lockedAt: null,
        } : c),
      }))
      return { ok: true, message: 'Kupon ditebus.' }
    },

    /** Lepas manual kupon legacy yang terkunci — tanpa menolak pendaftarannya. */
    releaseCoupon: (id) => {
      const coupon = state.coupons.find((c) => c.id === id)
      if (!coupon) return { ok: false, message: 'Kupon tidak ditemukan.' }
      if (coupon.status !== 'LOCKED') return { ok: false, message: 'Kupon tidak sedang dikunci.' }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          coupons: s.coupons.map((c) => c.id === id ? {
            ...c, status: 'ACTIVE' as const, redeemedInRegistrationId: undefined, lockedAt: null,
          } : c),
          auditLog: audit(s, 'Klaim kupon dilepas', `${coupon.couponCode} · dilepas manual`),
        }))
      }
      // MA-16: mode GAS melepas klaim di server (aksi releaseCoupon);
      // lokal baru dilepas setelah server menjawab ok.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('releaseCoupon', { couponId: id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Klaim kupon dilepas; kupon kembali aktif.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal melepas klaim kupon.'
            setGasError(`Lepas klaim kupon gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Klaim kupon dilepas; kupon kembali aktif.' }
    },

    releaseStaleEventCouponClaims: () => {
      const staleLegacy = staleLockedCouponIds(state.coupons)
      const staleEvent = staleLockedCouponIds(state.eventCoupons ?? [])
      const total = staleLegacy.length + staleEvent.length
      if (total === 0) return 0
      setState((s) => ({
        ...s,
        coupons: s.coupons.map((c) => staleLegacy.includes(c.id)
          ? { ...c, status: 'ACTIVE' as const, redeemedInRegistrationId: undefined, lockedAt: null } : c),
        eventCoupons: (s.eventCoupons ?? []).map((c) => staleEvent.includes(c.id)
          ? { ...c, status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']), lockedByRegistrationId: null, lockedAt: null }
          : c),
        auditLog: audit(s, 'Klaim kupon basi dilepas', `${total} kupon (>48 jam)`),
      }))
      return total
    },

    // --- Konten ---
    saveAnnouncement: (announcement) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          announcements: (s.announcements ?? []).some((a) => a.id === announcement.id)
            ? (s.announcements ?? []).map((a) => (a.id === announcement.id ? announcement : a))
            : [...(s.announcements ?? []), announcement],
          auditLog: audit(s, 'Pengumuman disimpan', announcement.title),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Announcements', row: announcementToGasRow(announcement) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Pengumuman disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan pengumuman.'
            setGasError(`Simpan pengumuman gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Pengumuman disimpan.' }
    },

    deleteAnnouncement: (id) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          announcements: (s.announcements ?? []).filter((a) => a.id !== id),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'Announcements', id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Pengumuman dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus pengumuman.'
            setGasError(`Hapus pengumuman gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Pengumuman dihapus.' }
    },

    saveHomeSlide: (slide) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          homeSlides: (s.homeSlides ?? []).some((x) => x.id === slide.id)
            ? (s.homeSlides ?? []).map((x) => (x.id === slide.id ? slide : x))
            : [...(s.homeSlides ?? []), slide],
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow(slide) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Gambar carousel disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan gambar carousel.'
            setGasError(`Simpan gambar carousel gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Gambar carousel disimpan.' }
    },

    deleteHomeSlide: (id) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          homeSlides: (s.homeSlides ?? []).filter((x) => x.id !== id),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'HomeSlides', id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Gambar carousel dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus gambar carousel.'
            setGasError(`Hapus gambar carousel gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Gambar carousel dihapus.' }
    },

    addHomeSlide: async (image, alt) => {
      // HomeSlide live tidak punya eventId (global); lt2 wajib eventId —
      // dipakai event aktif (asumsi dicatat; Konten live per-event di lt2).
      const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id
        ?? state.events[state.events.length - 1]?.id
      if (!eventId) return { ok: false, message: 'Belum ada event.' }
      try {
        const mimeType = image.mimeType || 'image/png'
        const blob = new Blob([base64ToBytes(image.dataBase64) as unknown as BlobPart], { type: mimeType })
        const dataUrl = `data:${mimeType};base64,${image.dataBase64}`
        const imageKey = await saveArtwork(blob, dataUrl)
        const slide: HomeSlide = {
          id: uid('slide'),
          eventId,
          imageKey,
          alt: alt.trim() || 'Gambar carousel Beranda',
          sortOrder: (state.homeSlides ?? [])
            .filter((s) => s.eventId === eventId)
            .reduce((m, s) => Math.max(m, s.sortOrder), 0) + 1,
          isActive: true,
          visible: true,
        }
        if (isGasEnabled()) {
          try {
            await gas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow(slide) }, { withSession: true })
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan gambar carousel.'
            setGasError(`Tambah gambar carousel gagal: ${message}`)
            return { ok: false, message }
          }
        }
        setState((s) => ({
          ...s,
          homeSlides: [...(s.homeSlides ?? []), slide],
        }))
        return { ok: true, message: 'Gambar carousel ditambahkan.' }
      } catch {
        return { ok: false, message: 'Gagal menyimpan gambar carousel.' }
      }
    },

    moveHomeSlide: async (id, direction) => {
      const slide = (state.homeSlides ?? []).find((s) => s.id === id)
      if (!slide) return { ok: false, message: 'Gambar carousel tidak ditemukan.' }
      const siblings = (state.homeSlides ?? [])
        .filter((s) => s.eventId === slide.eventId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      const idx = siblings.findIndex((s) => s.id === id)
      const other = direction === 'UP' ? siblings[idx - 1] : siblings[idx + 1]
      if (!other) return { ok: false, message: 'Gambar sudah di posisi ujung.' }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow({ ...slide, sortOrder: other.sortOrder }) }, { withSession: true })
          await gas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow({ ...other, sortOrder: slide.sortOrder }) }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah urutan carousel.'
          setGasError(`Ubah urutan carousel gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        homeSlides: (s.homeSlides ?? []).map((x) => x.id === id
          ? { ...x, sortOrder: other.sortOrder }
          : x.id === other.id ? { ...x, sortOrder: slide.sortOrder } : x),
      }))
      return { ok: true, message: 'Urutan carousel diubah.' }
    },

    setHomeSlideActive: async (id, isActive) => {
      const slide = (state.homeSlides ?? []).find((s) => s.id === id)
      if (!slide) return { ok: false, message: 'Gambar carousel tidak ditemukan.' }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow({ ...slide, visible: isActive }) }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah tampilan gambar.'
          setGasError(`Ubah tampilan gambar gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        homeSlides: (s.homeSlides ?? []).map((x) => (x.id === id ? { ...x, visible: isActive } : x)),
      }))
      return { ok: true, message: isActive ? 'Gambar ditampilkan.' : 'Gambar disembunyikan.' }
    },

    saveFaqItem: (item) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          faqItems: (s.faqItems ?? []).some((f) => f.id === item.id)
            ? (s.faqItems ?? []).map((f) => (f.id === item.id ? item : f))
            : [...(s.faqItems ?? []), item],
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow(item) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'FAQ disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan FAQ.'
            setGasError(`Simpan FAQ gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'FAQ disimpan.' }
    },

    deleteFaqItem: (id) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          faqItems: (s.faqItems ?? []).filter((f) => f.id !== id),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteRow', { table: 'FaqItems', id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'FAQ dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus FAQ.'
            setGasError(`Hapus FAQ gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'FAQ dihapus.' }
    },

    moveFaqItem: async (id, direction) => {
      const item = (state.faqItems ?? []).find((f) => f.id === id)
      if (!item) return { ok: false, message: 'FAQ tidak ditemukan.' }
      const siblings = (state.faqItems ?? [])
        .filter((f) => f.eventId === item.eventId)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      const idx = siblings.findIndex((f) => f.id === id)
      const other = direction === 'UP' ? siblings[idx - 1] : siblings[idx + 1]
      if (!other) return { ok: false, message: 'FAQ sudah di posisi ujung.' }
      if (isGasEnabled()) {
        try {
          await gas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow({ ...item, sortOrder: other.sortOrder }) }, { withSession: true })
          await gas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow({ ...other, sortOrder: item.sortOrder }) }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah urutan FAQ.'
          setGasError(`Ubah urutan FAQ gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        faqItems: (s.faqItems ?? []).map((x) => x.id === id
          ? { ...x, sortOrder: other.sortOrder }
          : x.id === other.id ? { ...x, sortOrder: item.sortOrder } : x),
      }))
      return { ok: true, message: 'Urutan FAQ diubah.' }
    },

    // Signature lama menerima `Testimonial` lt2 (field `body`, ada
    // `eventId`) — dikonversi di batas ini ke `TestimonialItem` live
    // (`quote`, tanpa `eventId`, + `createdAt`); eventId diteruskan ke
    // baris GAS lewat argumen kedua testimonialToGasRow.
    saveTestimonial: (testimonial) => {
      const check = validateTestimonial(testimonial.body)
      if (!check.ok) return { ok: false, message: check.message ?? 'Testimoni tidak valid.' }
      const item: TestimonialItem = {
        id: testimonial.id,
        name: testimonial.name,
        role: testimonial.role,
        eventLabel: testimonial.eventLabel,
        quote: testimonial.body,
        status: testimonial.status,
        createdAt: new Date().toISOString(),
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          testimonials: (s.testimonials ?? []).some((t) => t.id === item.id)
            ? (s.testimonials ?? []).map((t) => (t.id === item.id ? item : t))
            : [...(s.testimonials ?? []), item],
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Testimonials', row: testimonialToGasRow(item, testimonial.eventId) }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Testimoni disimpan.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menyimpan testimoni.'
            setGasError(`Simpan testimoni gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Testimoni disimpan.' }
    },

    setTestimonialStatus: (id, status) => {
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          testimonials: (s.testimonials ?? []).map((t) => (t.id === id ? { ...t, status } : t)),
        }))
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('upsertRow', { table: 'Testimonials', row: { id, status } }, { withSession: true })
            applyLocal()
            return { ok: true, message: status === 'APPROVED' ? 'Testimoni disetujui.' : 'Testimoni ditolak.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal mengubah status testimoni.'
            setGasError(`Ubah status testimoni gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: status === 'APPROVED' ? 'Testimoni disetujui.' : 'Testimoni ditolak.' }
    },

    submitTestimonial: async (input) => {
      // Input live tidak punya eventId — dipakai event aktif (asumsi).
      // AppState.testimonials kini TestimonialItem (live: quote, tanpa
      // eventId); baris GAS dibangun inline dari bentuk lt2 (body).
      const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id
        ?? state.events[state.events.length - 1]?.id
      if (!eventId) return { ok: false, message: 'Belum ada event.' }
      const check = validateTestimonial(input.quote)
      if (!check.ok) return { ok: false, message: check.message ?? 'Testimoni tidak valid.' }
      const testimonial: TestimonialItem = {
        id: uid('tst'),
        name: input.name.trim(),
        role: input.role.trim(),
        eventLabel: input.eventLabel.trim(),
        quote: input.quote.trim(),
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      }
      // C9: kirim publik via aksi submitTestimonial (TANPA sesi staf) —
      // server memvalidasi nama/body/role dan menyimpan sebagai PENDING.
      // Testimoni baru tampil lokal hanya bila server menjawab ok.
      if (isGasEnabled()) {
        try {
          await gas('submitTestimonial', {
            name: testimonial.name,
            body: testimonial.quote,
            role: testimonial.role,
            eventId,
            eventLabel: testimonial.eventLabel,
          })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengirim testimoni.'
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        testimonials: [...(s.testimonials ?? []), testimonial],
      }))
      return { ok: true, message: 'Terima kasih! Testimoni Anda menunggu persetujuan Owner sebelum tampil.' }
    },

    submitWinnerTestimonial: async (input) => {
      // Validasi klien (cermin server — server tetap memvalidasi ulang
      // tanpa percaya klien): teks boleh kosong bila ada media, wajib
      // bermakna bila diisi; postUrl harus postingan/reel Instagram.
      const body = input.body.trim()
      if (body) {
        const check = validateTestimonial(body)
        if (!check.ok) return { ok: false, message: check.message ?? 'Testimoni tidak valid.' }
      }
      if (!body && !input.mediaFileId) return { ok: false, message: 'Tulis testimoni atau lampirkan foto/video.' }
      const postUrl = input.postUrl ? normalizePostUrl(input.postUrl) : ''
      if (postUrl && !isInstagramPostUrl(postUrl)) return { ok: false, message: 'Link postingan harus berupa URL postingan atau reel Instagram (instagram.com/p/... atau /reel/...).' }
      if (isGasEnabled()) {
        try {
          await gas('submitTestimonial', {
            registrationId: input.registrationId,
            eventId: input.eventId,
            name: input.name.trim(),
            body,
            mediaType: input.mediaType ?? '',
            mediaFileId: input.mediaFileId ?? '',
            mediaMessageId: input.mediaMessageId ?? '',
            mediaChatId: input.mediaChatId ?? '',
            postUrl,
            testimonialToken: input.testimonialToken ?? '',
          })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengirim testimoni.'
          return { ok: false, message }
        }
      }
      const event = state.events.find((e) => e.id === input.eventId)
      setState((s) => ({
        ...s,
        testimonials: [...(s.testimonials ?? []), {
          id: uid('tst'),
          name: input.name.trim(),
          role: 'Orang tua peserta',
          eventLabel: event?.title ?? '',
          quote: body,
          status: 'PENDING',
          createdAt: new Date().toISOString(),
          mediaType: input.mediaType ?? '',
          mediaFileId: input.mediaFileId,
          postUrl: postUrl || undefined,
          registrationId: input.registrationId,
        }],
      }))
      return { ok: true, message: 'Terima kasih! Testimoni Anda menunggu persetujuan Owner sebelum tampil.' }
    },

    deleteTestimonial: async (id) => {
      if (!(state.testimonials ?? []).some((t) => t.id === id)) {
        return { ok: false, message: 'Testimoni tidak ditemukan.' }
      }
      if (isGasEnabled()) {
        try {
          // Aksi khusus (Owner saja): hapus baris + pesan media di
          // Telegram — deleteRow generik tidak menghapus pesan media.
          await gas('deleteTestimonial', { testimonialId: id }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menghapus testimoni.'
          setGasError(`Hapus testimoni gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        testimonials: (s.testimonials ?? []).filter((t) => t.id !== id),
      }))
      return { ok: true, message: 'Testimoni dihapus.' }
    },

    saveHomeConfig: (config) => {
      // Tersimpan ke server (Events.homeConfigJson) agar sama di semua
      // perangkat; lokal diperbarui seketika, server menyusul.
      if (isGasEnabled()) {
        const { eventId: _eventId, ...rest } = config
        void gas('saveHomeConfig', { eventId: config.eventId, homeConfig: rest }, { withSession: true })
          .catch((e) => setGasError(`Simpan tampilan Beranda ke server gagal: ${e instanceof Error ? e.message : String(e)}`))
      }
      setState((s) => ({
      ...s,
      homeConfigs: (s.homeConfigs ?? []).some((c) => c.eventId === config.eventId)
        ? (s.homeConfigs ?? []).map((c) => (c.eventId === config.eventId ? config : c))
        : [...(s.homeConfigs ?? []), config],
      auditLog: audit(s, 'Tampilan Beranda disimpan', `Event #${config.eventId}`),
      }))
    },

    restoreHomeConfig: (eventId) => {
      if (isGasEnabled()) {
        void gas('saveHomeConfig', { eventId, homeConfig: null }, { withSession: true })
          .catch((e) => setGasError(`Pulihkan tampilan Beranda di server gagal: ${e instanceof Error ? e.message : String(e)}`))
      }
      setState((s) => ({
      ...s,
      homeConfigs: [
        ...(s.homeConfigs ?? []).filter((c) => c.eventId !== eventId),
        defaultHomeConfig(eventId),
      ],
      auditLog: audit(s, 'Tampilan Beranda dipulihkan', `Event #${eventId} → default`),
      }))
    },

    // --- Notifikasi ---
    markNotificationRead: (id) => setState((s) => ({
      ...s,
      notifications: (s.notifications ?? []).map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

    markAllNotificationsRead: (registrationId) => setState((s) => ({
      ...s,
      notifications: (s.notifications ?? []).map((n) =>
        (!registrationId || n.registrationId === registrationId) ? { ...n, read: true } : n),
    })),

    clearNotifications: (registrationId) => setState((s) => ({
      ...s,
      notifications: (s.notifications ?? []).filter((n) => registrationId ? n.registrationId !== registrationId : false),
    })),

    // --- Staf & auth ---
    saveStaffUser: (user) => setState((s) => {
      const mirror: AppUser = { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.active, hasPassword: user.passwordHash != null }
      return {
        ...s,
        staffUsers: (s.staffUsers ?? []).some((u) => u.id === user.id)
          ? (s.staffUsers ?? []).map((u) => (u.id === user.id ? user : u))
          : [...(s.staffUsers ?? []), user],
        users: s.users.some((u) => u.id === user.id)
          ? s.users.map((u) => (u.id === user.id ? mirror : u))
          : [...s.users, mirror],
        auditLog: audit(s, 'Akun staf disimpan', `${user.name} (${user.role})`),
      }
    }),

    saveUser: async (input) => {
      const email = input.email.trim()
      if (!input.name.trim() || !/^\S+@\S+\.\S+$/.test(email)) {
        return { ok: false, message: 'Nama dan email valid wajib diisi.' }
      }
      const dupe = (state.staffUsers ?? []).find((u) => u.email.toLowerCase() === email.toLowerCase() && u.id !== input.id)
      if (dupe) return { ok: false, message: 'Email sudah dipakai akun lain.' }
      const isNew = !input.id
      if (isGasEnabled()) {
        if (isNew) {
          // Buat akun HANYA via GAS (gasCreateStaffUser): server memegang
          // hash; akun dicerminkan lokal dengan passwordHash null.
          if (input.password && input.password.length < 8) {
            return { ok: false, message: 'Kata sandi minimal 8 karakter.' }
          }
          try {
            const res = await createStaffUserOnGas(input.name.trim(), email, input.password ?? '', input.role) as { userId: string; message: string; recoveryCode?: string }
            return { ok: true, message: res.message ?? 'Akun staf dibuat.', recoveryCode: res.recoveryCode }
          } catch (e) {
            return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat akun staf.' }
          }
        }
        // Ubah akun via aksi updateStaffUser (OM-7) — server menjaga
        // duplikat email + guard Owner terakhir; kata sandi TIDAK diubah
        // di sini (pakai setStaffPassword di bawah).
        const existing = (state.staffUsers ?? []).find((u) => u.id === input.id)
        if (!existing) return { ok: false, message: 'Akun tidak ditemukan.' }
        const updated: StaffUser = {
          ...existing,
          name: input.name.trim(),
          email,
          role: input.role,
        }
        const mirror: AppUser = { id: updated.id, name: updated.name, email: updated.email, role: updated.role, isActive: updated.active, hasPassword: state.users.find((u) => u.id === updated.id)?.hasPassword ?? updated.passwordHash != null }
        try {
          await gas('updateStaffUser', { userId: input.id, name: updated.name, email: updated.email, role: updated.role }, { withSession: true })
        } catch (e) {
          return { ok: false, message: e instanceof Error ? e.message : 'Gagal memperbarui akun staf di server.' }
        }
        setState((s) => ({
          ...s,
          staffUsers: (s.staffUsers ?? []).map((u) => (u.id === updated.id ? updated : u)),
          users: s.users.some((u) => u.id === updated.id)
            ? s.users.map((u) => (u.id === updated.id ? mirror : u))
            : [...s.users, mirror],
          auditLog: audit(s, 'Akun staf disimpan', `${updated.name} (${updated.role})`),
        }))
        if (input.password) {
          if (input.password.length < 8) return { ok: false, message: 'Kata sandi minimal 8 karakter.' }
          try {
            const res = await setStaffPasswordOnGas(input.id!, input.password) as { message: string; recoveryCode?: string }
            setState((s) => ({ ...s, users: s.users.map((u) => (u.id === updated.id ? { ...u, hasPassword: true } : u)) }))
            return { ok: true, message: 'Akun diperbarui.', recoveryCode: res.recoveryCode }
          } catch (e) {
            return { ok: false, message: e instanceof Error ? e.message : 'Akun diperbarui, tetapi kata sandi gagal diatur di server.' }
          }
        }
        return { ok: true, message: 'Akun diperbarui.' }
      }
      // Cabang lokal — saveStaffUser lt2 + hash kata sandi bila diisi.
      // OM-16: minimum kata sandi disamakan dengan server (8 karakter).
      if (input.password && input.password.length < 8) {
        return { ok: false, message: 'Password/PIN minimal 8 karakter.' }
      }
      const staffUser: StaffUser | null = isNew
        ? {
            id: uid('usr'),
            name: input.name.trim(),
            email,
            role: input.role,
            passwordHash: input.password ? hashPassword(input.password) : null,
            active: true,
            isPrimaryOwner: false,
            recoveryCodeHash: null,
            recoverySalt: null,
            recoveryAttempts: 0,
            recoveryLockedUntil: null,
          }
        : (() => {
            const existing = (state.staffUsers ?? []).find((u) => u.id === input.id)
            if (!existing) return null
            return {
              ...existing,
              name: input.name.trim(),
              email,
              role: input.role,
              passwordHash: input.password ? hashPassword(input.password) : existing.passwordHash,
            }
          })()
      if (!staffUser) return { ok: false, message: 'Akun tidak ditemukan.' }
      const mirror: AppUser = { id: staffUser.id, name: staffUser.name, email: staffUser.email, role: staffUser.role, isActive: staffUser.active, hasPassword: staffUser.passwordHash != null }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).some((u) => u.id === staffUser.id)
          ? (s.staffUsers ?? []).map((u) => (u.id === staffUser.id ? staffUser : u))
          : [...(s.staffUsers ?? []), staffUser],
        users: s.users.some((u) => u.id === staffUser.id)
          ? s.users.map((u) => (u.id === staffUser.id ? mirror : u))
          : [...s.users, mirror],
        auditLog: audit(s, 'Akun staf disimpan', `${staffUser.name} (${staffUser.role})`),
      }))
      // Beda dari live: server live menerbitkan recoveryCode bila kata
      // sandi Owner diatur — lokal tidak menerbitkannya di sini.
      return { ok: true, message: isNew ? 'Akun staf dibuat.' : 'Akun diperbarui.' }
    },

    setUserActive: async (id, isActive) => {
      const target = (state.staffUsers ?? []).find((u) => u.id === id)
      if (!target) return { ok: false, message: 'Akun tidak ditemukan.' }
      if (!isActive && target.isPrimaryOwner && state.currentUser?.id !== target.id) {
        return { ok: false, message: 'Owner utama tidak bisa dinonaktifkan oleh Owner cadangan.' }
      }
      if (!isActive && target.role === 'OWNER'
        && (state.staffUsers ?? []).filter((u) => u.role === 'OWNER' && u.active).length <= 1) {
        return { ok: false, message: 'Tidak bisa menonaktifkan Owner terakhir yang aktif.' }
      }
      // OC-2: mode GAS memakai aksi setStaffActive — server menjaga guard
      // (Owner terakhir, diri sendiri) dan menghapus sesi target bila
      // dinonaktifkan. Lokal baru diubah setelah server menjawab ok.
      if (isGasEnabled()) {
        try {
          await gas('setStaffActive', { userId: id, active: isActive }, { withSession: true })
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mengubah status akun.'
          setGasError(`Ubah status akun gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === id ? { ...u, active: isActive } : u)),
        users: s.users.map((u) => (u.id === id ? { ...u, isActive } : u)),
        auditLog: audit(s, isActive ? 'Akun diaktifkan' : 'Akun dinonaktifkan', target.name),
      }))
      return { ok: true, message: isActive ? 'Akun diaktifkan.' : 'Akun dinonaktifkan.' }
    },

    deleteStaffUser: (id) => {
      const target = (state.staffUsers ?? []).find((u) => u.id === id)
      if (!target) return { ok: false, message: 'Akun staf tidak ditemukan.' }
      if (target.isPrimaryOwner) return { ok: false, message: 'Owner utama tidak bisa dihapus.' }
      if (target.role === 'OWNER' && (state.staffUsers ?? []).filter((u) => u.role === 'OWNER' && u.active).length <= 1) {
        return { ok: false, message: 'Tidak bisa menghapus Owner terakhir yang aktif.' }
      }
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          staffUsers: (s.staffUsers ?? []).filter((u) => u.id !== id),
          users: s.users.filter((u) => u.id !== id),
          auditLog: audit(s, 'Akun staf dihapus', target.name),
        }))
      }
      // OC-2: mode GAS memakai aksi deleteStaffUser — server menjaga guard
      // (Owner terakhir, diri sendiri) dan menghapus semua sesi target.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteStaffUser', { userId: id }, { withSession: true })
            applyLocal()
            return { ok: true, message: 'Akun staf dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus akun staf.'
            setGasError(`Hapus akun staf gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Akun staf dihapus.' }
    },

    listSessions: async () => {
      // OC-2: mode GAS memuat daftar sesi dari server (tanpa token);
      // mode lokal dari state.sessions.
      if (isGasEnabled()) {
        try {
          const res = await gas<{ items: { id: string; userId: string; email: string; name: string; role: string; expiresAt: string; expired: boolean; createdAt: string }[] }>('listSessions', {}, { withSession: true })
          return res.items ?? []
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal memuat sesi.'
          setGasError(`Muat sesi gagal: ${message}`)
          return []
        }
      }
      // Sesi lokal tidak punya masa kedaluwarsa (tidak dilacak) — selalu
      // dilaporkan belum kedaluwarsa.
      const mine = (state.sessions ?? []).filter((s) => s.userId === state.currentUser?.id)
      const currentId = mine[mine.length - 1]?.id
      return (state.sessions ?? []).map((s) => {
        const user = state.users.find((u) => u.id === s.userId)
        return {
          id: s.id, userId: s.userId, email: user?.email ?? '', name: user?.name ?? '',
          role: user?.role ?? '', expiresAt: '', expired: false,
          createdAt: s.createdAt, isCurrent: s.id === currentId,
        }
      })
    },

    revokeSession: async (sessionId) => {
      if (isGasEnabled()) {
        try {
          const res = await gas<{ message: string }>('revokeSession', { sessionId }, { withSession: true })
          return { ok: true, message: res.message ?? 'Sesi dicabut.' }
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal mencabut sesi.'
          setGasError(`Cabut sesi gagal: ${message}`)
          return { ok: false, message }
        }
      }
      setState((s) => ({ ...s, sessions: (s.sessions ?? []).filter((x) => x.id !== sessionId) }))
      return { ok: true, message: 'Sesi dicabut.' }
    },

    loginStaff: (email, password) => {
      const user = (state.staffUsers ?? []).find((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase())
      if (!user) return { ok: false, message: 'Email atau kata sandi salah.' }
      if (!user.active) return { ok: false, message: 'Akun ini tidak aktif.' }
      if (!user.passwordHash) return { ok: false, message: 'Kata sandi belum diatur. Minta Owner mengatur kata sandi Anda.' }
      if (!verifyPassword(password, user.passwordHash)) return { ok: false, message: 'Email atau kata sandi salah.' }
      const now = new Date().toISOString()
      setState((s) => ({
        ...s,
        currentRole: user.role,
        currentUser: s.users.find((u) => u.id === user.id) ?? s.users.find((u) => u.email === user.email) ?? null,
        sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: user.id, createdAt: now, lastActiveAt: now }],
      }))
      return { ok: true, message: `Selamat datang, ${user.name}.` }
    },

    changeOwnPassword: (userId, oldPassword, newPassword) => {
      const user = (state.staffUsers ?? []).find((u) => u.id === userId)
      if (!user) return { ok: false, message: 'Akun tidak ditemukan.' }
      // Akun tanpa kata sandi (masuk lewat Google): atur kata sandi
      // pertama tanpa meminta kata sandi saat ini.
      if (user.passwordHash && !verifyPassword(oldPassword, user.passwordHash)) {
        return { ok: false, message: 'Kata sandi saat ini salah.' }
      }
      if (newPassword.length < 8) return { ok: false, message: 'Kata sandi baru minimal 8 karakter.' }
      // Owner: kode pemulihan baru sekalian (kode lama gugur), sama
      // seperti jalur server — teks di Akun menjanjikan ini.
      const code = user.role === 'OWNER' ? randomRecoveryCode() : undefined
      const salt = code ? randomSalt() : ''
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? {
          ...u, passwordHash: hashPassword(newPassword),
          ...(code ? { recoveryCodeHash: hashRecoveryCode(code, salt), recoverySalt: salt, recoveryAttempts: 0, recoveryLockedUntil: null } : {}),
        } : u)),
        users: s.users.map((u) => (u.id === userId ? { ...u, hasPassword: true } : u)),
        auditLog: audit(s, 'Kata sandi diubah', user.name),
      }))
      return { ok: true, message: 'Kata sandi berhasil diubah.', recoveryCode: code } as RecoveryResult
    },

    setPassword: (userId, newPassword) => {
      if (state.currentRole !== 'OWNER') return { ok: false, message: 'Hanya Owner yang boleh mengatur kata sandi staf.' }
      const user = (state.staffUsers ?? []).find((u) => u.id === userId)
      if (!user) return { ok: false, message: 'Akun tidak ditemukan.' }
      if (newPassword.length < 8) return { ok: false, message: 'Kata sandi minimal 8 karakter.' }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? { ...u, passwordHash: hashPassword(newPassword) } : u)),
        auditLog: audit(s, 'Kata sandi staf diatur', user.name),
      }))
      return { ok: true, message: `Kata sandi ${user.name} berhasil diatur.` }
    },

    issueRecoveryCode: (userId) => {
      if (state.currentRole !== 'OWNER') return { ok: false, message: 'Hanya Owner yang boleh menerbitkan kode pemulihan.' }
      const user = (state.staffUsers ?? []).find((u) => u.id === userId)
      if (!user) return { ok: false, message: 'Akun tidak ditemukan.' }
      const code = randomRecoveryCode()
      const salt = randomSalt()
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? {
          ...u, recoveryCodeHash: hashRecoveryCode(code, salt), recoverySalt: salt,
          recoveryAttempts: 0, recoveryLockedUntil: null,
        } : u)),
        auditLog: audit(s, 'Kode pemulihan diterbitkan', user.name),
      }))
      return { ok: true, code, message: 'Kode pemulihan diterbitkan. Simpan baik-baik — kode ini hanya ditampilkan sekali.' }
    },

    verifyRecoveryCode: (userId, code) => {
      const user = (state.staffUsers ?? []).find((u) => u.id === userId)
      if (!user) return { ok: false, message: 'Akun tidak ditemukan.' }
      const now = Date.now()
      if (user.recoveryLockedUntil && user.recoveryLockedUntil > now) {
        const minutes = Math.ceil((user.recoveryLockedUntil - now) / 60000)
        return { ok: false, message: `Terlalu banyak percobaan salah. Coba lagi dalam ${minutes} menit.` }
      }
      if (!user.recoveryCodeHash || !user.recoverySalt) {
        return { ok: false, message: 'Tidak ada kode pemulihan aktif untuk akun ini.' }
      }
      if (hashRecoveryCode(code, user.recoverySalt) === user.recoveryCodeHash) {
        // Berhasil → kode dibakar (sekali pakai).
        setState((s) => ({
          ...s,
          staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? {
            ...u, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
          } : u)),
          auditLog: audit(s, 'Kode pemulihan dipakai', user.name),
        }))
        return { ok: true, message: 'Kode pemulihan benar. Silakan atur kata sandi baru.' }
      }
      const attempts = (user.recoveryAttempts ?? 0) + 1
      const locked = attempts >= 5
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? {
          ...u,
          recoveryAttempts: attempts,
          recoveryLockedUntil: locked ? now + 30 * 60 * 1000 : u.recoveryLockedUntil ?? null,
        } : u)),
      }))
      return {
        ok: false,
        message: locked
          ? 'Terlalu banyak percobaan salah. Verifikasi kode pemulihan dikunci 30 menit.'
          : `Kode pemulihan salah. Sisa percobaan: ${5 - attempts}.`,
      }
    },

    // --- Data uji / laporan uji ---
    seedTestData: (eventId) => {
      const s0 = state
      const event = s0.events.find((e) => e.id === eventId)
      if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
      if (s0.currentRole !== 'OWNER') return { ok: false, message: 'Hanya Owner yang boleh menjalankan data uji.' }
      if (event.status !== 'DRAFT' || !isTestEventTitle(event.title)) {
        return { ok: false, message: 'Data uji hanya boleh dibuat pada event DRAFT yang judulnya mengandung kata TEST.' }
      }
      if (s0.registrations.some((r) => r.eventId === eventId && r.childFullName.startsWith('Uji'))) {
        return { ok: false, message: 'Event ini sudah berisi data uji. Hapus event uji untuk mengulang.' }
      }
      // OC-11: mode GAS memakai aksi server seedTestEvent (Owner-only,
      // DRAFT+TEST) — 10 pendaftar dummy diisi server, lalu state
      // dihidrasi ulang. Tidak ada akun Admin dummy di mode GAS.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('seedTestEvent', { eventId }, { withSession: true })
            await gasRefresh()
            return { ok: true, message: `Data uji dibuat untuk ${event.title}.` }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal membuat data uji.'
            setGasError(`Buat data uji gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      const adminPassword = randomPassword(12)
      const now = new Date().toISOString()
      setState((s) => {
        const ev = s.events.find((e) => e.id === eventId)
        if (!ev) return s
        // Metode bayar / hadiah / biaya uji dalam bentuk LIVE (id number).
        const maxPayId = (s.paymentMethods ?? []).reduce((m, x) => Math.max(m, Number(x.id) || 0), 0)
        const existingMethods = (s.paymentMethods ?? []).filter((m) => m.eventId === eventId)
        const methods: PaymentMethodItem[] = existingMethods.length > 0 ? existingMethods : [
          { id: Math.max(eventId * 100, maxPayId) + 1, eventId, methodType: 'QRIS', label: 'QRIS Uji', isActive: true, sortOrder: 1, usageCount: 0 },
          { id: Math.max(eventId * 100, maxPayId) + 2, eventId, methodType: 'TRANSFER', label: 'Transfer Bank Uji', detail: '0000000000', accountName: 'Uji', isActive: true, sortOrder: 2, usageCount: 0 },
          { id: Math.max(eventId * 100, maxPayId) + 3, eventId, methodType: 'EWALLET', label: 'E-Wallet Uji', detail: '080000000000', accountName: 'Uji', isActive: true, sortOrder: 3, usageCount: 0 },
        ]
        const maxPrizeId = (s.prizes ?? []).reduce((m, x) => Math.max(m, x.id), 0)
        const prizeBase: Prize[] = [
          { id: maxPrizeId + 1, eventId, title: 'Medali Uji', cashAmount: 0, trophyText: 'Medali', prizeType: 'MEDALI', typeDetail: 'Kuningan Emas', certificate: 'PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 1, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
          { id: maxPrizeId + 2, eventId, title: 'Emas 1 Gram Uji', cashAmount: 0, trophyText: 'Logam Mulia 1 Gram', prizeType: 'EMAS', goldGrams: 1, certificate: 'PIAGAM', categoryScope: 'ALL', awardGroup: 'MAIN_CATEGORY', sortOrder: 2, usageCount: 0, linkedCostCount: 0, linkedCostTotal: 0 },
        ]
        const maxCostId = (s.costItems ?? []).reduce((m, x) => Math.max(m, x.id), 0)
        const testCosts: CostItem[] = [
          { id: maxCostId + 1, eventId, name: 'Piala Uji (Medali)', category: 'PIALA', quantity: 2, unitCost: 50000, unitBasis: 'PER_UNIT', totalCost: 100000, status: 'DIBELI', prizeId: prizeBase[0].id },
          { id: maxCostId + 2, eventId, name: 'Emas 1 Gram Uji', category: 'LAINNYA', quantity: 1, unitCost: 1000000, unitBasis: 'PER_UNIT', totalCost: 1000000, status: 'DIBELI', prizeId: prizeBase[1].id },
          { id: maxCostId + 3, eventId, name: 'Ongkir Uji', category: 'OPERASIONAL', quantity: 1, unitCost: 25000, unitBasis: 'PER_UNIT', totalCost: 25000, status: 'DIBAYAR' },
        ]
        const prizes: Prize[] = withLinkedCostCounts(prizeBase, testCosts)
        const testRegs: { name: string; birth: string; status: RegistrationStatus; pkgIdx: number; twin?: string }[] = [
          { name: 'Uji Alya', birth: '2024-01-15', status: 'PENDING_VERIFY', pkgIdx: 1 },
          { name: 'Uji Bima', birth: '2020-05-10', status: 'PENDING_VERIFY', pkgIdx: 0 },
          { name: 'Uji Cinta', birth: '2024-06-20', status: 'REGISTERED', pkgIdx: 1 },
          { name: 'Uji Daffa', birth: '2018-03-12', status: 'REGISTERED', pkgIdx: 2 },
          { name: 'Uji Elsa', birth: '2023-11-05', status: 'PUBLISHED', pkgIdx: 1 },
          { name: 'Uji Fajar', birth: '2017-08-25', status: 'PUBLISHED', pkgIdx: 0 },
          { name: 'Uji Gita', birth: '2025-02-14', status: 'JUDGED', pkgIdx: 3, twin: 'Uji Giti' },
          { name: 'Uji Hana', birth: '2022-09-30', status: 'JUDGED', pkgIdx: 1 },
          { name: 'Uji Irfan', birth: '2021-04-18', status: 'FULFILLED', pkgIdx: 2 },
          { name: 'Uji Kirana', birth: '2019-12-05', status: 'REJECTED', pkgIdx: 0 },
        ]
        const usedNumber = s.registrations
          .filter((r) => r.eventId === eventId && typeof r.participantNumber === 'number')
          .reduce((max, r) => Math.max(max, r.participantNumber as number), 0)
        let seq = usedNumber
        const registrations: Registration[] = testRegs.map((t, i) => {
          const pkg = ev.packages[t.pkgIdx] ?? ev.packages[0]
          const { category, ageDisplay } = classifyAge(t.birth, new Date(ev.openDate))
          const approved = t.status !== 'PENDING_VERIFY' && t.status !== 'REJECTED'
          if (approved) seq += 1
          const method = methods[i % methods.length]
          return {
            id: uid('reg'),
            eventId,
            participantNumber: approved ? seq : undefined,
            childFullName: t.name,
            birthDate: t.birth,
            ageDisplay,
            category,
            domicile: 'Kota Uji',
            instagramHandle: `@${t.name.toLowerCase().replace(' ', '.')}`,
            whatsappNumber: `0800000000${String(i + 1).padStart(2, '0')}`,
            packageId: pkg.id,
            originalAmount: pkg.price,
            discountAmount: 0,
            finalAmount: pkg.price,
            paymentMethod: method.methodType,
            paymentMethodId: method.id,
            paymentMethodLabel: method.label,
            intakeSource: 'SELF_SERVICE',
            status: t.status,
            isPostedToIg: t.status === 'PUBLISHED' || t.status === 'JUDGED' || t.status === 'FULFILLED',
            isTwin: !!t.twin,
            twinName: t.twin,
            likes: 10 + i,
            comments: 2 + i,
            approvedAt: approved ? now : undefined,
            createdAt: now,
            photos: Array.from({ length: pkg.photoQuota }, (_, j) => ({
              id: uid('photo'),
              photoIndex: j + 1,
              rawPhotoUrl: TEST_PHOTO_SVG(`${t.name} ${j + 1}`),
              isShortlisted: false,
            })),
          }
        })
        const adminId = uid('usr')
        return {
          ...s,
          registrations: [...s.registrations, ...registrations],
          prizes: [...(s.prizes ?? []), ...prizes],
          paymentMethods: existingMethods.length > 0 ? s.paymentMethods : [...(s.paymentMethods ?? []), ...methods],
          eventCoupons: [
            ...(s.eventCoupons ?? []),
            { id: uid('ecpn'), eventId, kind: 'Golden Ticket' as const, code: 'UJI-GT-001', discountType: 'fixed' as const, discountValue: 30000, appliesToPackageIds: [], limit: 20, usedCount: 0, status: 'ACTIVE' as const },
            { id: uid('ecpn'), eventId, kind: 'Voucher' as const, code: 'UJI-VO-001', discountType: 'fixed' as const, discountValue: 10000, appliesToPackageIds: [], limit: 20, usedCount: 0, status: 'ACTIVE' as const },
          ],
          announcements: [...(s.announcements ?? []), { id: uid('ann'), eventId, title: 'Pengumuman Uji', body: 'Ini adalah pengumuman uji. Bukan pengumuman resmi.', kind: 'INFO' as const, startsAt: now, isActive: true, createdAt: now }],
          faqItems: [
            ...(s.faqItems ?? []),
            { id: uid('faq'), eventId, question: 'Apakah ini data uji?', answer: 'Ya. Semua data pada event ini adalah data uji dan akan dihapus.', sortOrder: 1, isActive: true },
            { id: uid('faq'), eventId, question: 'Bagaimana cara menghapus data uji?', answer: 'Owner dapat menghapus event uji beserta seluruh datanya dari halaman Laporan Uji.', sortOrder: 2, isActive: true },
          ],
          testimonials: [
            ...(s.testimonials ?? []),
            { id: uid('tst'), name: 'Orang Tua Uji', role: 'Orang tua peserta uji', eventLabel: 'Event Uji', quote: 'Acara uji ini sangat menyenangkan, anak saya senang sekali ikut lomba foto ini.', status: 'APPROVED' as const, createdAt: now },
            { id: uid('tst'), name: 'Wali Uji', role: 'Wali peserta uji', eventLabel: 'Event Uji', quote: 'Pendaftaran uji berjalan lancar dan panitia uji sangat membantu kami.', status: 'APPROVED' as const, createdAt: now },
          ],
          costItems: [
            ...(s.costItems ?? []),
            ...testCosts,
          ],
          staffUsers: [
            ...(s.staffUsers ?? []),
            { id: adminId, name: 'Admin Uji', email: 'uji-admin@laksha.test', role: 'ADMIN' as const, passwordHash: hashPassword(adminPassword), active: true, isPrimaryOwner: false, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
          ],
          users: [...s.users, { id: adminId, name: 'Admin Uji', email: 'uji-admin@laksha.test', role: 'ADMIN' as const, isActive: true, hasPassword: true }],
          auditLog: audit(s, 'Data uji dibuat', `${ev.title} · 10 pendaftar uji`),
        }
      })
      return { ok: true, message: `Data uji dibuat untuk ${event.title}.`, adminPassword }
    },

    deleteRegistration: (id) => {
      const target = state.registrations.find((r) => r.id === id)
      if (!target) return { ok: false, message: 'Pendaftaran tidak ditemukan.' }
      if (state.winners.some((w) => w.registrationId === id)) {
        return { ok: false, message: 'Pendaftaran ini sudah menjadi pemenang dan tidak bisa dihapus.' }
      }
      if (isGasEnabled()) {
        return (async () => {
          try {
            // Mode GAS: hapus baris Sheet + foto-foto Telegram peserta;
            // lokal baru dihapus setelah server menjawab ok.
            await gas('deleteRegistration', { registrationId: resolveGasRegistrationId(id) }, { withSession: true })
            applyDeleteRegistrationLocal(id, target)
            return { ok: true, message: 'Pendaftaran dihapus.' }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus pendaftaran.'
            setGasError(`Hapus pendaftaran gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyDeleteRegistrationLocal(id, target)
      return { ok: true, message: 'Pendaftaran dihapus.' }
    },

    deleteTestEvent: (eventId) => {
      const event = state.events.find((e) => e.id === eventId)
      if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
      if (event.status !== 'DRAFT' || !isTestEventTitle(event.title)) {
        return { ok: false, message: 'Hanya event DRAFT yang judulnya mengandung kata TEST yang bisa dihapus sebagai event uji.' }
      }
      const applyLocal = () => {
        setState((s) => {
          const regIds = new Set(s.registrations.filter((r) => r.eventId === eventId).map((r) => r.id))
          return {
            ...s,
            events: s.events.filter((e) => e.id !== eventId),
            activeEventId: s.activeEventId === eventId ? undefined : s.activeEventId,
            registrations: s.registrations.filter((r) => r.eventId !== eventId),
            winners: s.winners.filter((w) => w.eventId !== eventId),
            coupons: s.coupons.filter((c) => c.issuedFromEventId !== eventId),
            prizes: (s.prizes ?? []).filter((p) => p.eventId !== eventId),
            eventPackages: (s.eventPackages ?? []).filter((p) => p.eventId !== eventId),
            paymentMethods: (s.paymentMethods ?? []).filter((m) => m.eventId !== eventId),
            costItems: (s.costItems ?? []).filter((c) => c.eventId !== eventId),
            eventCoupons: (s.eventCoupons ?? []).filter((c) => c.eventId !== eventId),
            announcements: (s.announcements ?? []).filter((a) => a.eventId !== eventId),
            notifications: (s.notifications ?? []).filter((n) => !regIds.has(n.registrationId)),
            homeSlides: (s.homeSlides ?? []).filter((x) => x.eventId !== eventId),
            faqItems: (s.faqItems ?? []).filter((f) => f.eventId !== eventId),
            // TestimonialItem live tidak punya eventId — testimoni uji
            // dikenali lewat eventLabel 'Event Uji' yang ditulis seedTestData.
            testimonials: (s.testimonials ?? []).filter((t) => t.eventLabel !== 'Event Uji'),
            homeConfigs: (s.homeConfigs ?? []).filter((c) => c.eventId !== eventId),
            testReports: (s.testReports ?? []).filter((t) => t.eventId !== eventId),
            generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.eventId !== eventId),
            // Akun Admin uji (bila ada) ikut dihapus.
            staffUsers: (s.staffUsers ?? []).filter((u) => u.email !== 'uji-admin@laksha.test'),
            users: s.users.filter((u) => u.email !== 'uji-admin@laksha.test'),
            auditLog: audit(s, 'Event uji dihapus', `${event.title} beserta seluruh datanya`),
          }
        })
      }
      // OC-11: mode GAS memakai aksi server deleteTestEvent (Owner-only,
      // DRAFT+TEST) — server menghapus seluruh data event uji.
      if (isGasEnabled()) {
        return (async () => {
          try {
            await gas('deleteTestEvent', { eventId }, { withSession: true })
            applyLocal()
            return { ok: true, message: `Event uji ${event.title} beserta seluruh datanya dihapus.` }
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Gagal menghapus event uji.'
            setGasError(`Hapus event uji gagal: ${message}`)
            return { ok: false, message }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: `Event uji ${event.title} beserta seluruh datanya dihapus.` }
    },


    deleteEventPreview: async (eventId) => {
      const empty = (message: string): EventDeletePreview => ({
        ok: false, message, eventId, eventNumber: 0, title: '', status: '', confirmPhrase: '',
        counts: { registrations: 0, photos: 0, winners: 0, coupons: 0, promos: 0, topics: 0, sharedMessages: 0, summaryTopic: 0, skippedNoMessageId: 0 },
        paidRegistrations: 0, dataRows: 0, telegramWork: 0, jobInProgress: false,
      })
      if (isGasEnabled()) {
        try {
          return await gas<EventDeletePreview>('deleteEventPreview', { eventId }, { withSession: true })
        } catch (e) {
          return empty(e instanceof Error ? e.message : 'Gagal memuat ringkasan hapus event.')
        }
      }
      return localEventDeletePreview(state, eventId) ?? empty('Event tidak ditemukan.')
    },

    deleteEventStep: async (eventId, confirmText, forceDataDelete) => {
      const fail = (message: string): EventDeleteStep => ({
        ok: false, message, done: false, phase: 'telegram', eventId, remaining: 0,
        telegramRemaining: 0, dataRowsRemaining: 0, topicsDeleted: 0, messagesDeleted: 0,
        dataRowsDeleted: 0, failures: 0, failuresThisStep: 0, rateLimited: false,
        skippedNoMessageId: 0, lastError: message,
      })
      const event = state.events.find((e) => e.id === eventId)
      if (!event) return fail('Event tidak ditemukan.')
      const applyLocalDelete = (s: AppState): AppState => {
        const remainingEvents = s.events.filter((e) => e.id !== eventId)
        const regIds = new Set(s.registrations.filter((r) => r.eventId === eventId).map((r) => r.id))
        return {
          ...s,
          events: remainingEvents,
          // Pemilih event berpindah aman ke event OPEN lain / event pertama.
          activeEventId: s.activeEventId === eventId
            ? (remainingEvents.find((e) => e.status === 'OPEN')?.id ?? remainingEvents[0]?.id)
            : s.activeEventId,
          registrations: s.registrations.filter((r) => r.eventId !== eventId),
          winners: s.winners.filter((w) => w.eventId !== eventId),
          prizes: (s.prizes ?? []).filter((x) => x.eventId !== eventId),
          coupons: s.coupons.filter((c) => c.issuedFromEventId !== eventId),
          eventCoupons: (s.eventCoupons ?? []).filter((c) => c.eventId !== eventId),
          eventPackages: (s.eventPackages ?? []).filter((x) => x.eventId !== eventId),
          paymentMethods: (s.paymentMethods ?? []).filter((m) => m.eventId !== eventId),
          costItems: (s.costItems ?? []).filter((c) => c.eventId !== eventId),
          announcements: (s.announcements ?? []).filter((a) => a.eventId !== eventId),
          notifications: (s.notifications ?? []).filter((n) => !regIds.has(n.registrationId)),
          homeSlides: (s.homeSlides ?? []).filter((x) => x.eventId !== eventId),
          faqs: (s.faqs ?? []).filter((f) => f.eventId !== eventId),
          faqItems: (s.faqItems ?? []).filter((f) => f.eventId !== eventId),
          specialOffers: (s.specialOffers ?? []).filter((o) => o.eventId !== eventId),
          judgingMarks: (s.judgingMarks ?? []).filter((m) => m.eventId !== eventId),
          packageUpgrades: (s.packageUpgrades ?? []).filter((u) => u.eventId !== eventId),
          testimonials: (s.testimonials ?? []).filter((t) => !(t.registrationId && regIds.has(t.registrationId))),
          homeConfigs: (s.homeConfigs ?? []).filter((c) => c.eventId !== eventId),
          testReports: (s.testReports ?? []).filter((t) => t.eventId !== eventId),
          generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.eventId !== eventId),
          auditLog: audit(s, 'Event dihapus', `${event.title} beserta data dan penyimpanan Telegram-nya`),
        }
      }
      if (isGasEnabled()) {
        try {
          // Langkah server bisa lama (batch Telegram) — batas waktu longgar.
          const res = await gas<EventDeleteStep>('deleteEventStep',
            { eventId, confirmText: confirmText ?? '', forceDataDelete: !!forceDataDelete },
            { withSession: true, timeoutMs: 180000 })
          if (res.done) {
            setState(applyLocalDelete)
            void gasRefresh()
          }
          return res
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Gagal menghapus event.'
          setGasError(`Hapus event gagal: ${message}`)
          return fail(message)
        }
      }
      // Mode lokal (dummy): konfirmasi sama, hapus seluruh data event ini.
      if (!eventDeleteConfirmMatches(confirmText ?? '', event.eventNumber)) {
        return fail(`Konfirmasi tidak cocok. Ketik persis: HAPUS EVENT ${event.eventNumber}`)
      }
      const preview = localEventDeletePreview(state, eventId)
      setState(applyLocalDelete)
      return {
        ok: true, done: true, phase: 'done', eventId, remaining: 0,
        telegramRemaining: 0, dataRowsRemaining: 0, topicsDeleted: 0, messagesDeleted: 0,
        dataRowsDeleted: preview?.dataRows ?? 0, failures: 0, failuresThisStep: 0,
        rateLimited: false, skippedNoMessageId: 0, lastError: '',
        message: `Event Ke-${event.eventNumber} beserta seluruh datanya sudah dihapus.`,
      }
    },

    saveTestReport: (report) => setState((s) => ({
      // OC-14: tidak ada aksi server untuk laporan uji — tersimpan lokal
      // saja. Halaman Laporan Uji menampilkan label jujur untuk batas ini.
      ...s,
      testReports: (s.testReports ?? []).some((t) => t.id === report.id)
        ? (s.testReports ?? []).map((t) => (t.id === report.id ? report : t))
        : [...(s.testReports ?? []), report],
      auditLog: audit(s, 'Laporan uji disimpan', report.title),
    })),

    listTestReports: (eventId) => (state.testReports ?? []).filter((t) => t.eventId === eventId),

    deleteTestReport: (id) => setState((s) => ({
      ...s,
      testReports: (s.testReports ?? []).filter((t) => t.id !== id),
    })),

    // --- Ekspor ---
    exportCsv: (section, eventId = 0) => {
      const result = buildSectionCsv(state, section, eventId)
      setState((s) => ({ ...s, appMeta: { lastExportAt: new Date().toISOString() } }))
      return result
    },

    exportBackup: () => {
      const result = buildBackupJson(state)
      setState((s) => ({ ...s, appMeta: { lastExportAt: new Date().toISOString() } }))
      return result
    },

    recordExport: async (section) => {
      // AppState kini punya lastExportAt/lastExportSection top-level (live);
      // appMeta.lastExportAt lt2 ikut ditulis agar Akun.tsx lama tetap jalan.
      // Mirror GAS recordExport (best-effort; backup tetap valid bila gagal;
      // action GAS mengabaikan `section`, hanya mencatat lastExportAt).
      const at = new Date().toISOString()
      setState((s) => ({ ...s, lastExportAt: at, lastExportSection: section, appMeta: { lastExportAt: at } }))
      if (isGasEnabled()) {
        try { await gas('recordExport', { section }, { withSession: true }) } catch { /* best-effort — ekspor tetap tercatat lokal */ }
      }
      return { ok: true, message: 'Ekspor tercatat.' }
    },

    // --- Alamat pemenang (diisi pemenang sendiri lewat Cek Status) ---
    submitWinnerAddress: (winnerId, whatsappNumber, input) => {
      const winner = state.winners.find((w) => w.id === winnerId)
      if (!winner) return { ok: false, message: 'Data pemenang tidak ditemukan.' }
      if (winner.fulfillmentStatus === 'COMPLETED') {
        return { ok: false, message: 'Hadiah sudah selesai dikirim; alamat tidak bisa diubah lagi.' }
      }
      const reg = state.registrations.find((r) => r.id === winner.registrationId)
      if (!reg) return { ok: false, message: 'Data peserta pemenang tidak ditemukan.' }
      // Verifikasi pemenang via kecocokan WA EKS AK (bukan substring/nama).
      if (normalizeWa(reg.whatsappNumber) !== normalizeWa(whatsappNumber)) {
        return { ok: false, message: 'Nomor WhatsApp tidak cocok dengan data pemenang.' }
      }
      const check = validateWinnerAddress(input)
      if (!check.ok) return { ok: false, message: 'Periksa kembali isian alamat.', errors: check.errors }
      const now = new Date().toISOString()
      const applyLocal = () => {
        setState((s) => ({
          ...s,
          winners: s.winners.map((w) => w.id === winnerId ? {
            ...w,
            recipientName: input.recipientName.trim(),
            addressLine: input.addressLine.trim(),
            districtCity: input.districtCity.trim(),
            postalCode: input.postalCode.trim(),
            recipientPhone: input.recipientPhone.trim(),
            shippingAddress: formatWinnerAddress(input),
            shippingSubmittedBy: 'WINNER' as const,
            shippingSubmittedAt: now,
          } : w),
          auditLog: audit(s, 'Alamat pemenang diisi', `${reg.childFullName} · ${winner.awardTitle}`),
        }))
      }
      // M24: mode GAS — alamat dikirim ke server dulu (aksi publik
      // submitWinnerAddress, tanpa sesi); lokal baru diubah setelah server
      // menjawab ok, dan pesan server dipakai apa adanya.
      if (isGasEnabled()) {
        return (async () => {
          try {
            const res = await gas<{ message: string }>('submitWinnerAddress', {
              registrationId: reg.id,
              whatsappNumber,
              recipientName: input.recipientName.trim(),
              addressLine: input.addressLine.trim(),
              districtCity: input.districtCity.trim(),
              postalCode: input.postalCode.trim(),
              recipientPhone: input.recipientPhone.trim(),
            })
            applyLocal()
            return { ok: true, message: res.message ?? 'Alamat pengiriman tersimpan.' }
          } catch (e) {
            return { ok: false, message: e instanceof Error ? e.message : 'Gagal menyimpan alamat.' }
          }
        })()
      }
      applyLocal()
      return { ok: true, message: 'Alamat pengiriman tersimpan.' }
    },

    // --- Backend Google Apps Script (async; no-op bila mode GAS mati) ---
    gasEnabled: isGasEnabled(),
    gasStatus,
    gasError,
    gasRefreshing,
    gasRefresh,

    gasLogin: async (email, password) => {
      try {
        const res = await gas<{
          session: string
          expiresAt: string
          user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean; isPrimaryOwner: boolean }
        }>('staffLogin', { email, password })
        setGasSession(res.session, res.expiresAt)
        const role = res.user.role
        setState((s) => ({
          ...s,
          currentRole: role,
          currentUser: s.users.find((u) => u.id === res.user.id)
            ?? { id: res.user.id, name: res.user.name, email: res.user.email, role, isActive: res.user.active, hasPassword: true },
          sessions: [...(s.sessions ?? []), { id: uid('ses'), userId: res.user.id, createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() }],
        }))
        // Muat ulang data staf (pendaftaran lengkap, biaya, kupon, pengguna).
        void gasRefresh()
        return { ok: true, message: `Selamat datang, ${res.user.name}.`, role }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Login gagal.' }
      }
    },

    gasLogout: () => {
      clearGasSession()
      clearHydratedMarker()
      clearPhotoCache()
      setState((s) => ({ ...s, currentRole: 'PUBLIC', currentUser: null }))
    },

    gasAuthStatus: async () => {
      if (isGasEnabled()) {
        const res = await gas<{ ownerExists: boolean; googleClientId?: string }>('getAuthStatus', {})
        return { ownerExists: !!res.ownerExists, googleClientId: String(res.googleClientId ?? '') }
      }
      const staffUsers = state.staffUsers ?? []
      const primaryOwner = staffUsers.find((u) => u.isPrimaryOwner) ?? staffUsers.find((u) => u.role === 'OWNER')
      return { ownerExists: !!primaryOwner?.passwordHash, googleClientId: '' }
    },

    gasSetupOwner: async (name, email, password) => {
      try {
        await gas('setupOwner', { name, email, password })
        return { ok: true, message: 'Owner berhasil dibuat. Simpan kata sandi ini baik-baik dan buat kode pemulihan.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat Owner.' }
      }
    },

    gasCreateRecoveryCode: async () => {
      try {
        const res = await gas<{ recoveryCode: string }>('createRecoveryCode', {}, { withSession: true })
        return { ok: true, code: res.recoveryCode, message: 'Simpan kode ini di tempat aman. Kode hanya ditampilkan sekali.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal menerbitkan kode pemulihan.' }
      }
    },

    gasChangePassword: async (oldPassword, newPassword) => {
      try {
        const res = await gas<{ message: string; recoveryCode?: string }>('changePassword', { currentPassword: oldPassword, newPassword }, { withSession: true })
        return { ok: true, message: res.message ?? 'Kata sandi berhasil diubah.', recoveryCode: res.recoveryCode }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal mengubah kata sandi.' }
      }
    },

    gasResetPasswordWithCode: async (email, code, newPassword) => {
      try {
        const res = await gas<{ message: string }>('resetPasswordWithCode', { email, code, newPassword })
        return { ok: true, message: res.message ?? 'Kata sandi berhasil direset. Silakan login dengan kata sandi baru.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal mereset kata sandi.' }
      }
    },

    gasCreateStaffUser: async (name, email, password, role) => {
      try {
        const res = await createStaffUserOnGas(name, email, password, role)
        // Hash kata sandi tidak pernah ada di lokal (server memegangnya) —
        // akun baru dicerminkan dengan passwordHash null, seperti hasil
        // hydrate GAS. Audit dicatat; gasRefresh menyelaraskan ulang.
        setState((s) => ({
          ...s,
          staffUsers: [
            ...(s.staffUsers ?? []),
            {
              id: res.userId, name, email, role, passwordHash: null, active: true, isPrimaryOwner: false,
              recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
            },
          ],
          users: [...s.users, { id: res.userId, name, email, role, isActive: true, hasPassword: true }],
          auditLog: audit(s, 'Akun staf dibuat', `${name} (${role})`),
        }))
        void gasRefresh()
        return { ok: true, userId: res.userId, message: res.message ?? 'Akun staf berhasil dibuat.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal membuat akun staf.' }
      }
    },

    gasSetStaffPassword: async (userId, password) => {
      try {
        const res = await setStaffPasswordOnGas(userId, password)
        setState((s) => ({
          ...s,
          auditLog: audit(s, 'Kata sandi staf diatur', (s.staffUsers ?? []).find((u) => u.id === userId)?.name ?? userId),
        }))
        return { ok: true, message: res.message ?? 'Kata sandi berhasil diatur.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal mengatur kata sandi.' }
      }
    },

    gasLookupRegistration: async (whatsappNumber) => {
      try {
        const res = await gas<{ registrations: Record<string, unknown>[] }>('lookupRegistration', { whatsappNumber })
        const pkgIdMap = buildPackageIdMap(state.events, state.eventPackages ?? [])
        const registrations = (res.registrations ?? []).map((r) =>
          mapGasRegistrationToLocal(r, (r.photos as Record<string, unknown>[] | undefined) ?? [], pkgIdMap),
        )
        return { ok: true, registrations, message: registrations.length > 0 ? 'Pendaftaran ditemukan.' : 'Tidak ada pendaftaran dengan nomor WhatsApp tersebut.' }
      } catch (e) {
        return { ok: false, registrations: [], message: e instanceof Error ? e.message : 'Gagal memeriksa status.' }
      }
    },

    gasValidateCoupon: async (code, packageId) => {
      try {
        const res = await gas<{ valid: boolean; discount: number; couponId?: string; finalAmount?: number; message?: string }>(
          'validateCoupon',
          { code, packageId },
        )
        return {
          ok: res.valid,
          discount: res.discount ?? 0,
          couponId: res.couponId,
          message: res.message ?? (res.valid ? 'Kupon valid.' : 'Kupon tidak valid.'),
        }
      } catch (e) {
        return { ok: false, discount: 0, message: e instanceof Error ? e.message : 'Gagal memvalidasi kupon.' }
      }
    },

    gasExportBackup: async () => {
      const res = await gas<{ exportedAt: string; data: Record<string, unknown> }>(
        'exportData',
        {},
        { withSession: true },
      )
      const content = JSON.stringify(
        { exportedAt: res.exportedAt, schemaVersion: SCHEMA_VERSION, gasData: res.data },
        null,
        2,
      )
      const filename = `laksha-backup-gas-${new Date().toISOString().slice(0, 10)}.json`
      setState((s) => ({ ...s, appMeta: { lastExportAt: new Date().toISOString() } }))
      // Catat lastExportAt di server (best-effort — backup tetap valid bila gagal).
      gas('recordExport', {}, { withSession: true }).catch(() => undefined)
      return { filename, content }
    },

    // --- Wizard Setup Owner (2026-12-11) ---
    setupProgress,
    setupProgressLoaded,
    setupFacts,
    ownerHasRecoveryCode,

    refreshSetupState: async (force = false) => {
      if (setupProgressLoaded && !force) return
      const inflight = setupRefreshInflightRef.current
      if (inflight) return inflight
      const run = (async () => {
        if (!isGasEnabled()) {
          // Mode lokal: kode pemulihan dari hash lokal akun Owner yang
          // sedang masuk (atau Owner pertama bila belum login sebagai Owner).
          const me = state.currentUser
            ? (state.staffUsers ?? []).find((u) => u.id === state.currentUser?.id)
            : (state.staffUsers ?? []).find((u) => u.role === 'OWNER')
          const hasCode = !!me?.recoveryCodeHash
          setOwnerHasRecoveryCode(hasCode)
          setSetupFacts({ hasRecoveryCode: hasCode, lastExportAt: state.lastExportAt ?? null, lastTelegramBackupAt: null })
          setSetupProgressLoaded(true)
          return
        }
        // Mode GAS: progres + fakta dari server (3 aksi OWNER-only, paralel).
        // Kegagalan satu aksi tidak menggagalkan yang lain (allSettled).
        const [progressRes, recoveryRes, pwRes] = await Promise.allSettled([
          gas<{ progress: SetupProgress; lastExportAt?: string | null; lastTelegramBackupAt?: string | null }>('getSetupProgress', {}, { withSession: true }),
          gas<{ hasRecoveryCode: boolean }>('getRecoveryStatus', {}, { withSession: true }),
          gas<{ items: { userId: string; hasPassword: boolean }[] }>('getStaffPasswordStatus', {}, { withSession: true }),
        ])
        if (progressRes.status === 'fulfilled') {
          setSetupProgress(normalizeSetupProgress(progressRes.value.progress))
          setSetupFacts({
            hasRecoveryCode: recoveryRes.status === 'fulfilled' ? recoveryRes.value.hasRecoveryCode : null,
            lastExportAt: progressRes.value.lastExportAt ?? null,
            lastTelegramBackupAt: progressRes.value.lastTelegramBackupAt ?? null,
          })
          if (recoveryRes.status === 'fulfilled') setOwnerHasRecoveryCode(recoveryRes.value.hasRecoveryCode)
        } else {
          // Server tidak terjangkau: pakai cermin localStorage bila ada
          // (progres tidak hilang), fakta server ditandai belum diketahui.
          try {
            const raw = localStorage.getItem(SETUP_PROGRESS_STORAGE_KEY)
            if (raw) setSetupProgress(normalizeSetupProgress(JSON.parse(raw)))
          } catch { /* abaikan — progres tetap null */ }
          setSetupFacts({ hasRecoveryCode: null, lastExportAt: state.lastExportAt ?? null, lastTelegramBackupAt: null })
        }
        if (pwRes.status === 'fulfilled') {
          // Perbaiki flag hasPassword yang selalu false dari hidrasi GAS
          // (gasMap tidak pernah menerima hash) — sekaligus memperbaiki
          // checklist pra-peluncuran Dashboard yang menandai semua akun
          // tanpa password di mode GAS.
          const byId = new Map(pwRes.value.items.map((i) => [i.userId, i.hasPassword]))
          setState((s) => ({ ...s, users: s.users.map((u) => (byId.has(u.id) ? { ...u, hasPassword: byId.get(u.id)! } : u)) }))
        }
        setSetupProgressLoaded(true)
      })()
      setupRefreshInflightRef.current = run
      try { await run } finally { setupRefreshInflightRef.current = null }
    },

    saveSetupProgress: async (patch) => {
      const merged = normalizeSetupProgress({ ...(setupProgress ?? defaultSetupProgress()), ...patch, updatedAt: new Date().toISOString() })
      if (!isGasEnabled()) {
        try { localStorage.setItem(SETUP_PROGRESS_STORAGE_KEY, JSON.stringify(merged)) } catch { /* penyimpanan penuh — progres tetap di memori */ }
        setSetupProgress(merged)
        return { ok: true, message: 'Progres setup disimpan.' }
      }
      try {
        const res = await gas<{ progress: SetupProgress }>('setSetupProgress', { progress: merged }, { withSession: true })
        setSetupProgress(normalizeSetupProgress(res.progress))
        try { localStorage.setItem(SETUP_PROGRESS_STORAGE_KEY, JSON.stringify(merged)) } catch { /* cermin lokal opsional */ }
        return { ok: true, message: 'Progres setup disimpan di server.' }
      } catch (e) {
        // Fallback: server gagal — simpan lokal supaya progres tidak hilang.
        try { localStorage.setItem(SETUP_PROGRESS_STORAGE_KEY, JSON.stringify(merged)) } catch { /* abaikan */ }
        setSetupProgress(merged)
        return { ok: false, message: e instanceof Error ? `Gagal menyimpan ke server — progres disimpan lokal sementara: ${e.message}` : 'Gagal menyimpan ke server — progres disimpan lokal sementara.' }
      }
    },

    gasBackupToTelegram: async () => {
      if (!isGasEnabled()) return { ok: false, message: 'Backup Telegram hanya tersedia di mode GAS.' }
      try {
        const res = await gas<{ fileName?: string }>('backupToTelegram', {}, { withSession: true })
        // Segarkan fakta cadangan (lastTelegramBackupAt) supaya checklist
        // langkah 7 langsung hijau tanpa muat ulang halaman.
        void value.refreshSetupState(true)
        return { ok: true, message: res.fileName ? `Cadangan terkirim ke Telegram (${res.fileName}).` : 'Cadangan terkirim ke Telegram.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal mengirim cadangan ke Telegram.' }
      }
    },
  }), [state, storageError, gasStatus, gasError, gasRefreshing, setupProgress, setupProgressLoaded, setupFacts, ownerHasRecoveryCode])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export const useStore = () => {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
