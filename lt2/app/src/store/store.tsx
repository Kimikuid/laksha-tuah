import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type {
  Announcement, AppState, AppUser, AuditEntry, CatalogPackage, ContestEvent, CostItem,
  CouponType, EventCoupon, EventTemplate, FaqItem, FulfillmentStatus, GeneratedDesign,
  HomeConfig, HomeSlide, ParticipantNotification, PaymentMethod, Prize, Registration,
  RegistrationStatus, Role, StaffUser, Testimonial, TestimonialStatus, TestReport, Winner,
} from '../types'
import { createSeedState, makeCatalogPackages, makePackages, makeTemplates } from '../data/seed'
import { buildBackupJson, buildSectionCsv, type ExportSection } from '../lib/exportData'
import { hashPassword, hashRecoveryCode, randomPassword, randomRecoveryCode, randomSalt, verifyPassword } from '../lib/hash'
import { clearGasSession, gas, gasCreateStaffUser as createStaffUserOnGas, gasSetStaffPassword as setStaffPasswordOnGas, isGasEnabled, setGasSession } from '../lib/gas'
import {
  announcementToGasRow, applyGasHydration, buildPackageIdMap, buildReversePackageIdMap,
  catalogPackageCode, catalogPackageToGasRow, costItemToGasRow, eventCouponToGasRow, eventToGasRow,
  faqItemToGasRow, homeSlideToGasRow, loadGasState, mapGasRegistrationToLocal,
  mirrorRegistrationToGas, paymentMethodToGasRow, prizeToGasRow, testimonialToGasRow,
} from '../lib/gasMap'
import {
  SOP_STATUS_LABELS, canReopenEvent, classifyAge, defaultHomeConfig, eventCouponClaimError,
  formatWinnerAddress, isApprovedStatus, isTestEventTitle, migrateRegistrationStatus,
  normalizeHandle, normalizeWa, resolveWinnerPhoto, staleLockedCouponIds, uid,
  validateTestimonial, validateWinnerAddress, type WinnerAddressInput,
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
export interface ActionResult { ok: boolean; message: string }

export interface WinnerSelection {
  registrationId: string
  photoId: string
  awardGroup: Winner['awardGroup']
  awardTitle: string
  categoryScope: Winner['categoryScope']
  cashPrize: number
  trophyType?: Winner['trophyType']
}

interface StoreValue {
  state: AppState
  storageError: string
  setRole: (role: Role) => void
  login: (role: Exclude<Role, 'PUBLIC'>) => void
  logout: () => void
  resetData: () => void
  setActiveEvent: (eventId: number) => void
  saveEvent: (event: ContestEvent) => void
  createEvent: (eventNumber: number, theme: string, duplicateFrom?: number) => void
  /** Duplikat event (DRAFT) — salin paket/hadiah/metode bayar/template/buku biaya, tanpa pendaftar/pemenang/kupon/desain. Kembalikan id event baru (null bila sumber tidak ada). */
  duplicateEvent: (eventId: number) => number | null
  setEventStatus: (eventId: number, status: ContestEvent['status']) => ActionResult
  saveTemplate: (template: EventTemplate) => void
  addRegistration: (registration: AppState['registrations'][number]) => boolean
  approveRegistration: (id: string, approverId?: string) => void
  rejectRegistration: (id: string, reason: string) => void
  setRegistrationStatus: (id: string, status: RegistrationStatus) => void
  updateEngagement: (id: string, likes: number, comments: number) => void
  toggleShortlist: (photoId: string) => void
  markPosted: (id: string) => void
  claimCoupon: (query: string) => { ok: boolean; coupon?: AppState['coupons'][number]; message: string }
  publishWinners: (eventId: number, selections: WinnerSelection[]) => void
  updateWinner: (id: string, patch: Partial<Winner>) => void
  updateFulfillment: (id: string, status: FulfillmentStatus, trackingNumber?: string) => void
  deleteWinner: (id: string) => void
  addUser: (user: AppUser) => void
  removeUser: (id: string) => void
  saveGeneratedDesign: (design: GeneratedDesign) => void
  removeGeneratedDesign: (id: string) => void
  // --- Fondasi baru: hadiah / paket katalog / metode bayar / buku biaya ---
  savePrize: (prize: Prize) => void
  deletePrize: (id: string) => void
  linkPrizeCost: (prizeId: string, costId: string) => void
  unlinkPrizeCost: (prizeId: string) => void
  saveCatalogPackage: (pkg: CatalogPackage) => void
  deleteCatalogPackage: (id: string) => ActionResult
  setCatalogPackageActive: (id: string, active: boolean) => ActionResult
  savePaymentMethod: (method: PaymentMethod) => void
  deletePaymentMethod: (id: string) => ActionResult
  setPaymentMethodActive: (id: string, active: boolean) => ActionResult
  saveCostItem: (item: CostItem) => void
  deleteCostItem: (id: string) => void
  // --- Fondasi baru: kupon event ---
  saveEventCoupon: (coupon: EventCoupon) => void
  deleteEventCoupon: (id: string) => void
  claimEventCoupon: (code: string, packageId: number | string) => { ok: boolean; coupon?: EventCoupon; message: string }
  releaseEventCoupon: (id: string) => ActionResult
  redeemEventCoupon: (id: string) => ActionResult
  /** Lepas manual kupon legacy yang terkunci (tanpa menolak pendaftarannya). */
  releaseCoupon: (id: string) => ActionResult
  /** Lepas semua klaim basi (>48 jam) — kupon legacy + kupon event. Kembalikan jumlah yang dilepas. */
  releaseStaleEventCouponClaims: () => number
  // --- Fondasi baru: konten ---
  saveAnnouncement: (announcement: Announcement) => void
  deleteAnnouncement: (id: string) => void
  saveHomeSlide: (slide: HomeSlide) => void
  deleteHomeSlide: (id: string) => void
  saveFaqItem: (item: FaqItem) => void
  deleteFaqItem: (id: string) => void
  saveTestimonial: (testimonial: Testimonial) => ActionResult
  setTestimonialStatus: (id: string, status: TestimonialStatus) => void
  saveHomeConfig: (config: HomeConfig) => void
  restoreHomeConfig: (eventId: number) => void
  // --- Fondasi baru: notifikasi ---
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: (registrationId?: string) => void
  clearNotifications: (registrationId?: string) => void
  // --- Fondasi baru: staf & auth ---
  saveStaffUser: (user: StaffUser) => void
  deleteStaffUser: (id: string) => ActionResult
  loginStaff: (email: string, password: string) => ActionResult
  changeOwnPassword: (userId: string, oldPassword: string, newPassword: string) => ActionResult
  setPassword: (userId: string, newPassword: string) => ActionResult
  /** Terbitkan kode pemulihan (Owner saja). KODE PLAINTEXT DIKEMBALIKAN SEKALI — simpan hanya hash-nya. */
  issueRecoveryCode: (userId: string) => { ok: boolean; code?: string; message: string }
  /** Verifikasi kode pemulihan: 5x salah → kunci 30 menit; berhasil → kode dibakar (sekali pakai). */
  verifyRecoveryCode: (userId: string, code: string) => ActionResult
  // --- Fondasi baru: data uji / laporan uji ---
  seedTestData: (eventId: number) => { ok: boolean; message: string; adminPassword?: string }
  deleteRegistration: (id: string) => ActionResult
  deleteTestEvent: (eventId: number) => ActionResult
  saveTestReport: (report: TestReport) => void
  listTestReports: (eventId: number) => TestReport[]
  deleteTestReport: (id: string) => void
  // --- Fondasi baru: ekspor ---
  exportCsv: (section: ExportSection, eventId?: number) => { filename: string; content: string }
  exportBackup: () => { filename: string; content: string }
  // --- Fondasi baru: alamat pemenang ---
  submitWinnerAddress: (winnerId: string, whatsappNumber: string, input: WinnerAddressInput) => { ok: boolean; message: string; errors?: Partial<Record<keyof WinnerAddressInput, string>> }
  // --- Backend Google Apps Script (opsional; aktif bila VITE_GAS_API_URL terisi) ---
  /** Mode GAS aktif (VITE_GAS_API_URL terisi). Bila false, semua aksi di bawah no-op / tidak dipakai. */
  gasEnabled: boolean
  /** Status pemuatan awal dari GAS: 'off' = mode lokal; 'loading' | 'ready' | 'error'. */
  gasStatus: 'off' | 'loading' | 'ready' | 'error'
  /** Pesan sinkronisasi GAS terakhir yang gagal (kosong bila tidak ada). */
  gasError: string
  /** Muat ulang seluruh state dari GAS (publik + staf bila ada sesi). */
  gasRefresh: () => Promise<void>
  /** Login staf lewat GAS (staffLogin) — menggantikan loginStaff lokal saat mode GAS. */
  gasLogin: (email: string, password: string) => Promise<{ ok: boolean; message: string; role?: Role }>
  /** Keluar: hapus sesi GAS + kembali ke PUBLIC. */
  gasLogout: () => void
  /** Buat Owner pertama di GAS (setupOwner — hanya bila belum ada Owner). */
  gasSetupOwner: (name: string, email: string, password: string) => Promise<ActionResult>
  /** Terbitkan kode pemulihan lewat GAS (createRecoveryCode — Owner saja, tampil sekali). */
  gasCreateRecoveryCode: () => Promise<{ ok: boolean; code?: string; message: string }>
  /** Ganti kata sandi sendiri lewat GAS (changePassword — butuh sesi). */
  gasChangePassword: (oldPassword: string, newPassword: string) => Promise<ActionResult>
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
  /** Isi alamat pemenang lewat GAS (submitWinnerAddress — cocok-persis WA). */
  gasSubmitWinnerAddress: (winnerId: string, whatsappNumber: string, input: WinnerAddressInput) => Promise<ActionResult>
  /** Unduh backup JSON penuh dari GAS (exportData + recordExport). */
  gasExportBackup: () => Promise<{ filename: string; content: string }>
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
      if (parsed.events?.length && parsed.registrations) {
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
          faqItems: Array.isArray(parsed.faqItems) ? parsed.faqItems : [],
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

const audit = (s: AppState, action: string, detail: string): AuditEntry[] => [
  ...s.auditLog,
  { id: uid('log'), at: new Date().toISOString(), actor: s.currentUser?.name ?? 'Sistem', action, detail },
].slice(-200)

const pushNotification = (s: AppState, registrationId: string, message: string): ParticipantNotification[] => [
  ...(s.notifications ?? []),
  { id: uid('ntf'), registrationId, message, createdAt: new Date().toISOString(), read: false },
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

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState)
  const [storageError, setStorageError] = useState('')
  // --- Backend Google Apps Script (opsional) ---
  const [gasStatus, setGasStatus] = useState<'off' | 'loading' | 'ready' | 'error'>(isGasEnabled() ? 'loading' : 'off')
  const [gasError, setGasError] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      setStorageError('')
    } catch {
      setStorageError('Penyimpanan penuh. Foto/bukti besar mungkin tidak tersimpan; ekspor cadangan dari halaman Akun & Audit.')
    }
  }, [state])

  /**
   * Cerminkan satu aksi tulis ke GAS (fire-and-forget). No-op total bila mode
   * GAS mati. Kegagalan TIDAK menggagalkan aksi lokal — hanya dicatat di
   * `gasError` supaya Admin tahu sinkronisasi tertinggal. Aksi staf butuh
   * sesi GAS (`withSession`); aksi publik tidak.
   */
  const mirrorGas = useCallback((action: string, params: Record<string, unknown>, staff = true) => {
    if (!isGasEnabled()) return
    gas(action, params, { withSession: staff }).catch((e) => {
      setGasError(`Sinkronisasi ke Google Sheets gagal (${action}): ${e instanceof Error ? e.message : 'kesalahan tidak dikenal'}`)
    })
  }, [])

  /** Muat ulang state dari GAS dan terapkan ke state lokal. */
  const gasRefresh = useCallback(async () => {
    if (!isGasEnabled()) return
    setGasStatus('loading')
    try {
      const hydrated = await loadGasState()
      setState((s) => applyGasHydration(s, hydrated))
      setGasStatus('ready')
      setGasError('')
    } catch (e) {
      setGasStatus('error')
      setGasError(e instanceof Error ? e.message : 'Gagal memuat data dari Google Sheets.')
    }
  }, [])

  // Saat mode GAS aktif: sekali saat mount, ganti state lokal (seed/cache)
  // dengan data server — GAS adalah sumber kebenaran untuk slice yang ada
  // di Sheets (event, pendaftaran, pemenang, hadiah, paket, biaya, kupon,
  // pengumuman, FAQ, testimoni, slide, akun staf).
  useEffect(() => {
    if (!isGasEnabled()) return
    let cancelled = false
    setGasStatus('loading')
    loadGasState()
      .then((hydrated) => {
        if (cancelled) return
        setState((s) => applyGasHydration(s, hydrated))
        setGasStatus('ready')
        setGasError('')
      })
      .catch((e) => {
        if (cancelled) return
        setGasStatus('error')
        setGasError(e instanceof Error ? e.message : 'Gagal memuat data dari Google Sheets.')
      })
    return () => {
      cancelled = true
    }
    // Sengaja hanya saat mount — refresh manual lewat gasRefresh().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value = useMemo<StoreValue>(() => ({
    state,
    storageError,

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
      if (isGasEnabled()) clearGasSession()
      setState((s) => ({
        ...s,
        currentRole: 'PUBLIC',
        currentUser: null,
        sessions: (s.sessions ?? []).filter((ses) => ses.userId !== s.currentUser?.id),
      }))
    },

    resetData: () => setState(createSeedState()),

    saveGeneratedDesign: (design) => setState((s) => ({
      ...s,
      generatedDesigns: [
        ...(s.generatedDesigns ?? []).filter((d) =>
          !(d.templateType === design.templateType
            && (d.registrationId ?? '') === (design.registrationId ?? '')
            && (d.variant ?? '') === (design.variant ?? ''))),
        design,
      ],
    })),

    removeGeneratedDesign: (id) => setState((s) => ({
      ...s,
      generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.id !== id),
    })),

    setActiveEvent: (eventId) => setState((s) => ({
      ...s,
      activeEventId: s.events.some((e) => e.id === eventId) ? eventId : s.activeEventId,
    })),

    saveEvent: (event) => {
      setState((s) => ({
        ...s,
        events: s.events.map((e) => (e.id === event.id ? event : e)),
        auditLog: audit(s, 'Event diperbarui', event.title),
      }))
      mirrorGas('upsertRow', { table: 'Events', row: eventToGasRow(event) })
    },

    createEvent: (eventNumber, theme, duplicateFrom) => setState((s) => {
      const source = s.events.find((e) => e.id === duplicateFrom)
      const base = s.events.reduce((max, e) => Math.max(max, e.id), 0)
      const id = base + 1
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
        title: `Laksha Tuah Photo Contest Event Ke-${eventNumber}`,
        theme,
        description: source?.description ?? 'Lomba foto anak Laksha Tuah Photo Contest.',
        openDate: now,
        closeDate: source?.closeDate ?? now,
        announcementDate: source?.announcementDate ?? now,
        status: 'DRAFT',
        isAntiZonkActive: source?.isAntiZonkActive ?? true,
        isGiveawayActive: source?.isGiveawayActive ?? true,
        giveawayTitle: source?.giveawayTitle ?? 'Giveaway Piala',
        paymentInfo: source?.paymentInfo,
        qrisImageKey: source?.qrisImageKey,
        packages,
        templates,
        createdAt: now,
      }
      return {
        ...s,
        events: [...s.events, newEvent],
        activeEventId: id,
        // Event baru juga mendapat paket katalog + konfigurasi beranda default.
        eventPackages: [...(s.eventPackages ?? []), ...makeCatalogPackages(id)],
        homeConfigs: [...(s.homeConfigs ?? []), defaultHomeConfig(id)],
        auditLog: audit(s, 'Event dibuat', newEvent.title),
      }
    }),

    duplicateEvent: (eventId) => {
      const source = state.events.find((e) => e.id === eventId)
      if (!source) return null
      const id = state.events.reduce((max, e) => Math.max(max, e.id), 0) + 1
      const eventNumber = state.events.reduce((max, e) => Math.max(max, e.eventNumber), 0) + 1
      const now = new Date().toISOString()
      setState((s) => {
        const src = s.events.find((e) => e.id === eventId)
        if (!src) return s
        // Peta id baru dulu, supaya kaitan hadiah ↔ biaya bisa dipetakan ulang.
        const srcPrizes = (s.prizes ?? []).filter((p) => p.eventId === eventId)
        const srcCosts = (s.costItems ?? []).filter((c) => c.eventId === eventId)
        const prizeIdMap = new Map(srcPrizes.map((p) => [p.id, uid('prz')]))
        const costIdMap = new Map(srcCosts.map((c) => [c.id, uid('cost')]))
        const prizes: Prize[] = srcPrizes.map((p) => ({
          ...p, id: prizeIdMap.get(p.id)!, eventId: id,
          linkedCostId: p.linkedCostId ? costIdMap.get(p.linkedCostId) ?? null : null,
        }))
        // Struktur buku biaya disalin, harga direset Rp 0 / RENCANA.
        const costItems: CostItem[] = srcCosts.map((c) => ({
          ...c, id: costIdMap.get(c.id)!, eventId: id, unitCost: 0, status: 'Rencana' as const,
          prizeId: c.prizeId ? prizeIdMap.get(c.prizeId) ?? null : null,
        }))
        const catalogSuffix = (catId: string) => {
          const prefix = `cat-${eventId}-`
          return catId.startsWith(prefix) ? catId.slice(prefix.length) : uid('cat')
        }
        const newEvent: ContestEvent = {
          id,
          eventNumber,
          title: `Laksha Tuah Photo Contest Event Ke-${eventNumber}`,
          theme: src.theme,
          description: src.description,
          openDate: now,
          closeDate: src.closeDate,
          announcementDate: src.announcementDate,
          status: 'DRAFT',
          isAntiZonkActive: src.isAntiZonkActive,
          isGiveawayActive: src.isGiveawayActive,
          giveawayTitle: src.giveawayTitle,
          paymentInfo: src.paymentInfo,
          qrisImageKey: src.qrisImageKey,
          packages: src.packages.map((p, i) => ({ ...p, id: id * 100 + i + 1, eventId: id })),
          templates: src.templates.map((t) => ({
            ...t, id: uid('tpl'), eventId: id, layoutConfig: JSON.parse(JSON.stringify(t.layoutConfig)), updatedAt: now,
          })),
          createdAt: now,
        }
        const srcConfig = (s.homeConfigs ?? []).find((c) => c.eventId === eventId)
        return {
          ...s,
          events: [...s.events, newEvent],
          activeEventId: id,
          prizes: [...(s.prizes ?? []), ...prizes],
          costItems: [...(s.costItems ?? []), ...costItems],
          eventPackages: [
            ...(s.eventPackages ?? []),
            ...(s.eventPackages ?? []).filter((p) => p.eventId === eventId)
              .map((p) => ({ ...p, id: `cat-${id}-${catalogSuffix(p.id)}`, eventId: id })),
          ],
          paymentMethods: [
            ...(s.paymentMethods ?? []),
            ...(s.paymentMethods ?? []).filter((m) => m.eventId === eventId)
              .map((m) => ({ ...m, id: uid('pay'), eventId: id })),
          ],
          faqItems: [
            ...(s.faqItems ?? []),
            ...(s.faqItems ?? []).filter((f) => f.eventId === eventId)
              .map((f) => ({ ...f, id: uid('faq'), eventId: id })),
          ],
          homeConfigs: [...(s.homeConfigs ?? []), srcConfig ? { ...srcConfig, eventId: id } : defaultHomeConfig(id)],
          // TIDAK disalin: registrations, winners, coupons (legacy + event), generatedDesigns.
          auditLog: audit(s, 'Event diduplikasi', `${src.title} → ${newEvent.title}`),
        }
      })
      // GAS membuat event TEST-nya sendiri (id berbeda) — muncul setelah refresh.
      mirrorGas('duplicateEvent', { eventId })
      return id
    },

    setEventStatus: (eventId, status) => {
      if (status === 'OPEN') {
        const guard = canReopenEvent(eventId, state.winners)
        if (!guard.ok) return { ok: false, message: guard.message ?? 'Event tidak bisa dibuka kembali.' }
      }
      setState((s) => ({
        ...s,
        events: s.events.map((e) => (e.id === eventId ? { ...e, status } : e)),
        auditLog: audit(s, 'Status event diubah', `Event #${eventId} → ${status}`),
      }))
      mirrorGas('upsertRow', { table: 'Events', row: { id: eventId, status } })
      return { ok: true, message: 'Status event diperbarui.' }
    },

    saveTemplate: (template) => setState((s) => ({
      ...s,
      events: s.events.map((e) => e.id !== template.eventId ? e : {
        ...e,
        templates: e.templates.some((t) => t.templateType === template.templateType)
          ? e.templates.map((t) => (t.templateType === template.templateType ? template : t))
          : [...e.templates, template],
      }),
    })),

    addRegistration: (registration) => {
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
      // Mode GAS: unggah foto ke Telegram + kirim pendaftaran ke Sheets
      // (async, best-effort — pendaftaran lokal tetap tersimpan bila gagal).
      const eventCoupon = (state.eventCoupons ?? []).find((c) => c.id === registration.eventCouponId)
      const legacyCoupon = state.coupons.find((c) => c.id === registration.couponId)
      void mirrorRegistrationToGas(registration, {
        reversePkgMap: buildReversePackageIdMap(state.events, state.eventPackages ?? []),
        couponCode: eventCoupon?.code ?? legacyCoupon?.couponCode ?? '',
        onError: (message) => setGasError(`Sinkronisasi pendaftaran ke Google Sheets gagal: ${message}`),
      })
      return true
    },

    approveRegistration: (id, approverId) => {
      setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      const usedNumber = s.registrations
        .filter((r) => r.eventId === target.eventId && typeof r.participantNumber === 'number')
        .reduce((max, r) => Math.max(max, r.participantNumber as number), 0)
      // Approve hanya memajukan PENDING_VERIFY → REGISTERED; peserta yang sudah
      // terdaftar (atau lebih jauh) tidak dimundurkan dan nomornya dipertahankan.
      const alreadyRegistered = isApprovedStatus(target.status)
      const number = target.participantNumber ?? usedNumber + 1
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status: alreadyRegistered ? r.status : 'REGISTERED',
          participantNumber: number,
          approvedBy: approverId, approvedAt: new Date().toISOString(), rejectionReason: undefined,
        } : r),
        coupons: s.coupons.map((c) => c.id === target.couponId ? { ...c, status: 'REDEEMED', redeemedInRegistrationId: target.id, lockedAt: null } : c),
        // Kupon event yang diklaim saat daftar ikut ditebus saat approve.
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === target.eventCouponId && c.status === 'LOCKED' ? {
          ...c, status: 'REDEEMED' as const, usedCount: c.usedCount + 1, lockedByRegistrationId: null, lockedAt: null,
        } : c),
        notifications: pushNotification(s, id, `Pendaftaran ${target.childFullName} disetujui. Nomor peserta #${number}.`),
        auditLog: audit(s, 'Pendaftar disetujui', `${target.childFullName} · #${number}`),
      }
      })
      // GAS menetapkan nomornya sendiri (max+1 di server) — samakan lewat refresh.
      mirrorGas('verifyRegistration', { registrationId: id, decision: 'APPROVE' })
    },

    rejectRegistration: (id, reason) => {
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
        // Kupon event yang diklaim ikut dilepas saat reject.
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === target.eventCouponId && c.status === 'LOCKED' ? {
          ...c,
          status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']),
          lockedByRegistrationId: null, lockedAt: null,
        } : c),
        notifications: pushNotification(s, id, `Pendaftaran ${target.childFullName} ditolak: ${reason}.`),
        auditLog: audit(s, 'Pendaftar ditolak', `${target.childFullName} · ${reason}`),
      }
      })
      mirrorGas('verifyRegistration', { registrationId: id, decision: 'REJECT', rejectionReason: reason })
    },

    setRegistrationStatus: (id, status) => setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      if (!(ALLOWED_STATUS_TRANSITIONS[target.status] ?? []).includes(status)) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status, isPostedToIg: status === 'PUBLISHED' ? true : r.isPostedToIg,
        } : r),
        notifications: pushNotification(s, id, `Status pendaftaran ${target.childFullName} berubah menjadi ${SOP_STATUS_LABELS[status] ?? status}.`),
        auditLog: audit(s, 'Status peserta diubah', `${target.childFullName} · ${target.status} → ${status}`),
      }
    }),

    updateEngagement: (id, likes, comments) => setState((s) => ({
      ...s,
      registrations: s.registrations.map((r) => r.id === id ? {
        ...r,
        likes: Math.max(0, Math.floor(likes) || 0),
        comments: Math.max(0, Math.floor(comments) || 0),
        engagementUpdatedAt: new Date().toISOString(),
      } : r),
    })),

    toggleShortlist: (photoId) => setState((s) => ({
      ...s,
      registrations: s.registrations.map((r) => ({
        ...r,
        photos: r.photos.map((p) => p.id === photoId ? { ...p, isShortlisted: !p.isShortlisted } : p),
      })),
    })),

    markPosted: (id) => {
      setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r,
          isPostedToIg: true,
          // REGISTERED → PUBLISHED; tahap lain tidak dimundurkan.
          status: r.status === 'REGISTERED' ? 'PUBLISHED' : r.status,
        } : r),
        notifications: pushNotification(s, id, `Foto ${target.childFullName} sudah diposting ke Instagram.`),
      }
      })
      mirrorGas('publishRegistration', { registrationId: id })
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
      setState((s) => {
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
      // Pemenang yang sudah ada di event ini dan TIDAK tercakup seleksi baru
      // (mis. pemenang predikat bebas) dipertahankan utuh — publish tidak
      // lagi menghapus pemenang kustom di luar slot. Seleksi yang cocok
      // dengan pemenang lama memakai baris lama (alamat/resi/fulfillment
      // tidak hilang), hanya foto/hadiah diperbarui dari seleksi.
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
          fulfillmentStatus: 'PENDING',
          trackingNumber: '',
          shippingAddress: '',
          paymentAccount: '',
          createdAt: now,
        }
        createdIds.add(fresh.id)
        return fresh
      })
      let seq = 1000 + s.coupons.length
      const newCoupons = allowed
        .filter((sel) => sel.awardGroup === 'GOLDEN_TICKET' || sel.awardGroup === 'VOUCHER_EXTRA')
        .map((sel) => {
          const reg = s.registrations.find((r) => r.id === sel.registrationId)
          const isGT = sel.awardGroup === 'GOLDEN_TICKET'
          const couponType: CouponType = isGT ? 'FREE_3_PHOTO' : 'VOUCHER_10K'
          seq += 1
          return {
            id: uid('cpn'),
            couponCode: `LT${eventId}-${isGT ? 'GT' : 'VO'}-${seq}`,
            couponType,
            discountValue: isGT ? 30000 : 10000,
            issuedFromEventId: eventId,
            ownerInstagram: reg?.instagramHandle ?? '',
            ownerChildName: reg?.childFullName ?? '',
            status: 'ACTIVE' as const,
            createdAt: now,
          }
        })
      let notifications = s.notifications ?? []
      for (const w of newWinners) {
        if (!createdIds.has(w.id)) continue // pemenang lama tidak dinotifikasi ulang
        const reg = s.registrations.find((r) => r.id === w.registrationId)
        if (reg) notifications = [...notifications, { id: uid('ntf'), registrationId: reg.id, message: `Selamat! ${reg.childFullName} memenangkan ${w.awardTitle}.`, createdAt: now, read: false }]
      }
      return {
        ...s,
        winners: [...s.winners.filter((w) => w.eventId !== eventId), ...kept, ...newWinners],
        // Peserta yang ditetapkan sebagai pemenang masuk tahap JUDGED (SOP tahap 4).
        registrations: s.registrations.map((r) =>
          newWinners.some((w) => w.registrationId === r.id) && (r.status === 'REGISTERED' || r.status === 'PUBLISHED')
            ? { ...r, status: 'JUDGED' as const }
            : r),
        coupons: [
          ...s.coupons.filter((c) => c.issuedFromEventId !== eventId || c.status === 'REDEEMED'),
          ...newCoupons,
        ],
        events: s.events.map((e) => e.id === eventId ? { ...e, status: 'ANNOUNCED' } : e),
        notifications,
        auditLog: audit(s, 'Pemenang diterbitkan', `${newWinners.length} pemenang · Event #${eventId}`),
      }
      })
      // GAS: tetapkan tiap pemenang lewat setWinner, lalu terbitkan sekaligus.
      // Kupon GT/VO legacy TIDAK dibuat di GAS (publishWinners GAS tidak
      // menerbitkan kupon) — kupon pemenang tetap lokal saja.
      void (async () => {
        try {
          for (const sel of selections) {
            await gas('setWinner', {
              registrationId: sel.registrationId,
              awardTitle: sel.awardTitle,
              awardGroup: sel.awardGroup,
              categoryScope: sel.categoryScope,
              cashPrize: sel.cashPrize,
              trophyType: sel.trophyType ?? '',
              selectedPhotoId: sel.photoId,
            }, { withSession: true })
          }
          await gas('publishWinners', { eventId }, { withSession: true })
        } catch (e) {
          setGasError(`Sinkronisasi pemenang ke Google Sheets gagal: ${e instanceof Error ? e.message : 'kesalahan tidak dikenal'}`)
        }
      })()
    },

    updateWinner: (id, patch) => {
      setState((s) => {
      const target = s.winners.find((w) => w.id === id)
      if (!target) return s
      // Foto pemenang harus milik peserta itu; bila tidak valid → foto pertama peserta.
      let nextPatch = patch
      if (patch.selectedPhotoId !== undefined) {
        const resolved = resolveWinnerPhoto(s.registrations, target.registrationId, patch.selectedPhotoId)
        nextPatch = { ...patch, selectedPhotoId: resolved || patch.selectedPhotoId }
      }
      const next: AppState = { ...s, winners: s.winners.map((w) => w.id === id ? { ...w, ...nextPatch } : w) }
      // Hadiah selesai dikirim (fulfillment COMPLETED) → peserta masuk tahap FULFILLED (SOP tahap 5).
      if (patch.fulfillmentStatus === 'COMPLETED') {
        next.registrations = s.registrations.map((r) =>
          r.id === target.registrationId && r.status === 'JUDGED' ? { ...r, status: 'FULFILLED' as const } : r)
        next.notifications = pushNotification(next, target.registrationId, `Hadiah ${target.awardTitle} sudah selesai dikirim.`)
      }
      return next
      })
      const target = state.winners.find((w) => w.id === id)
      if (target) {
        if (patch.fulfillmentStatus !== undefined || patch.trackingNumber !== undefined) {
          mirrorGas('updateFulfillment', {
            winnerId: id,
            fulfillmentStatus: patch.fulfillmentStatus ?? target.fulfillmentStatus,
            trackingNumber: patch.trackingNumber ?? target.trackingNumber,
          })
        }
        const winnerFields: Record<string, unknown> = {}
        if (patch.selectedPhotoId !== undefined) {
          winnerFields.selectedPhotoId = resolveWinnerPhoto(state.registrations, target.registrationId, patch.selectedPhotoId) || patch.selectedPhotoId
        }
        if (patch.awardTitle !== undefined) winnerFields.awardTitle = patch.awardTitle
        if (patch.awardGroup !== undefined) winnerFields.awardGroup = patch.awardGroup
        if (patch.categoryScope !== undefined) winnerFields.categoryScope = patch.categoryScope
        if (patch.cashPrize !== undefined) winnerFields.cashPrize = patch.cashPrize
        if (patch.trophyType !== undefined) winnerFields.trophyType = patch.trophyType
        if (patch.prizeId !== undefined) winnerFields.prizeId = patch.prizeId
        if (Object.keys(winnerFields).length > 0) mirrorGas('updateWinner', { winnerId: id, ...winnerFields })
      }
    },

    updateFulfillment: (id, status, trackingNumber) => {
      setState((s) => {
      const target = s.winners.find((w) => w.id === id)
      if (!target) return s
      const next: AppState = {
        ...s,
        winners: s.winners.map((w) => w.id === id ? {
          ...w, fulfillmentStatus: status, trackingNumber: trackingNumber ?? w.trackingNumber,
        } : w),
      }
      if (status === 'COMPLETED') {
        next.registrations = s.registrations.map((r) =>
          r.id === target.registrationId && r.status === 'JUDGED' ? { ...r, status: 'FULFILLED' as const } : r)
        next.notifications = pushNotification(next, target.registrationId, `Hadiah ${target.awardTitle} sudah selesai dikirim.`)
      }
      return next
      })
      mirrorGas('updateFulfillment', { winnerId: id, fulfillmentStatus: status, trackingNumber: trackingNumber ?? '' })
    },

    deleteWinner: (id) => setState((s) => ({ ...s, winners: s.winners.filter((w) => w.id !== id) })),

    addUser: (user) => setState((s) => ({
      ...s, users: [...s.users, user], auditLog: audit(s, 'Akun ditambahkan', `${user.name} (${user.role})`),
    })),

    removeUser: (id) => setState((s) => {
      const target = s.users.find((u) => u.id === id)
      if (!target) return s
      if (target.role === 'OWNER' && s.users.filter((u) => u.role === 'OWNER').length <= 1) return s
      return {
        ...s,
        users: s.users.filter((u) => u.id !== id),
        auditLog: audit(s, 'Akun dihapus', target.name),
      }
    }),

    // --- Hadiah ---
    savePrize: (prize) => {
      setState((s) => ({
        ...s,
        prizes: (s.prizes ?? []).some((p) => p.id === prize.id)
          ? (s.prizes ?? []).map((p) => (p.id === prize.id ? prize : p))
          : [...(s.prizes ?? []), prize],
        auditLog: audit(s, 'Hadiah disimpan', `${prize.name} · Event #${prize.eventId}`),
      }))
      mirrorGas('upsertRow', { table: 'Prizes', row: prizeToGasRow(prize) })
    },

    deletePrize: (id) => {
      setState((s) => {
        const target = (s.prizes ?? []).find((p) => p.id === id)
        if (!target) return s
        return {
          ...s,
          prizes: (s.prizes ?? []).filter((p) => p.id !== id),
          // Baris biaya yang terkait dilepas kaitannya (tidak dihapus).
          costItems: (s.costItems ?? []).map((c) => c.prizeId === id ? { ...c, prizeId: null } : c),
          auditLog: audit(s, 'Hadiah dihapus', target.name),
        }
      })
      mirrorGas('deleteRow', { table: 'Prizes', id })
    },

    linkPrizeCost: (prizeId, costId) => {
      setState((s) => ({
        ...s,
        prizes: (s.prizes ?? []).map((p) => (p.id === prizeId ? { ...p, linkedCostId: costId } : p)),
        costItems: (s.costItems ?? []).map((c) => {
          if (c.id === costId) return { ...c, prizeId }
          if (c.prizeId === prizeId) return { ...c, prizeId: null }
          return c
        }),
      }))
      mirrorGas('upsertRow', { table: 'Prizes', row: { id: prizeId, linkedCostId: costId } })
      mirrorGas('upsertRow', { table: 'CostItems', row: { id: costId, prizeId } })
    },

    unlinkPrizeCost: (prizeId) => {
      const linked = (state.costItems ?? []).find((c) => c.prizeId === prizeId)
      setState((s) => ({
        ...s,
        prizes: (s.prizes ?? []).map((p) => (p.id === prizeId ? { ...p, linkedCostId: null } : p)),
        costItems: (s.costItems ?? []).map((c) => (c.prizeId === prizeId ? { ...c, prizeId: null } : c)),
      }))
      mirrorGas('upsertRow', { table: 'Prizes', row: { id: prizeId, linkedCostId: '' } })
      if (linked) mirrorGas('upsertRow', { table: 'CostItems', row: { id: linked.id, prizeId: '' } })
    },

    // --- Paket katalog ---
    saveCatalogPackage: (pkg) => {
      setState((s) => ({
        ...s,
        eventPackages: (s.eventPackages ?? []).some((p) => p.id === pkg.id)
          ? (s.eventPackages ?? []).map((p) => (p.id === pkg.id ? pkg : p))
          : [...(s.eventPackages ?? []), pkg],
        auditLog: audit(s, 'Paket disimpan', `${pkg.name} · Event #${pkg.eventId}`),
      }))
      mirrorGas('upsertRow', { table: 'Packages', row: catalogPackageToGasRow(pkg) })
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
      setState((s) => ({
        ...s,
        eventPackages: (s.eventPackages ?? []).filter((p) => p.id !== id),
        auditLog: audit(s, 'Paket dihapus', pkg.name),
      }))
      mirrorGas('deleteRow', { table: 'Packages', id })
      return { ok: true, message: 'Paket dihapus.' }
    },

    setCatalogPackageActive: (id, active) => {
      const pkg = (state.eventPackages ?? []).find((p) => p.id === id)
      if (!pkg) return { ok: false, message: 'Paket tidak ditemukan.' }
      if (!active) {
        const activeCount = (state.eventPackages ?? []).filter((p) => p.eventId === pkg.eventId && p.active).length
        if (pkg.active && activeCount <= 1) return { ok: false, message: 'Minimal satu paket harus tetap aktif pada event ini.' }
      }
      setState((s) => ({
        ...s,
        eventPackages: (s.eventPackages ?? []).map((p) => (p.id === id ? { ...p, active } : p)),
      }))
      mirrorGas('upsertRow', { table: 'Packages', row: { id, active } })
      return { ok: true, message: active ? 'Paket diaktifkan.' : 'Paket dinonaktifkan.' }
    },

    // --- Metode bayar ---
    savePaymentMethod: (method) => {
      setState((s) => ({
        ...s,
        paymentMethods: (s.paymentMethods ?? []).some((m) => m.id === method.id)
          ? (s.paymentMethods ?? []).map((m) => (m.id === method.id ? method : m))
          : [...(s.paymentMethods ?? []), method],
        auditLog: audit(s, 'Metode bayar disimpan', `${method.label} · Event #${method.eventId}`),
      }))
      mirrorGas('upsertRow', { table: 'PaymentMethods', row: paymentMethodToGasRow(method) })
    },

    deletePaymentMethod: (id) => {
      const method = (state.paymentMethods ?? []).find((m) => m.id === id)
      if (!method) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      const used = state.registrations.some((r) => r.eventId === method.eventId && r.paymentMethodId === id)
      if (used) return { ok: false, message: 'Metode bayar sudah dipakai pendaftar dan tidak bisa dihapus. Nonaktifkan saja.' }
      const activeCount = (state.paymentMethods ?? []).filter((m) => m.eventId === method.eventId && m.active).length
      if (method.active && activeCount <= 1) return { ok: false, message: 'Tidak bisa menghapus metode bayar aktif terakhir pada event ini.' }
      setState((s) => ({
        ...s,
        paymentMethods: (s.paymentMethods ?? []).filter((m) => m.id !== id),
        auditLog: audit(s, 'Metode bayar dihapus', method.label),
      }))
      mirrorGas('deleteRow', { table: 'PaymentMethods', id })
      return { ok: true, message: 'Metode bayar dihapus.' }
    },

    setPaymentMethodActive: (id, active) => {
      const method = (state.paymentMethods ?? []).find((m) => m.id === id)
      if (!method) return { ok: false, message: 'Metode bayar tidak ditemukan.' }
      if (!active) {
        const activeCount = (state.paymentMethods ?? []).filter((m) => m.eventId === method.eventId && m.active).length
        if (method.active && activeCount <= 1) return { ok: false, message: 'Minimal satu metode bayar harus tetap aktif pada event ini.' }
      }
      setState((s) => ({
        ...s,
        paymentMethods: (s.paymentMethods ?? []).map((m) => (m.id === id ? { ...m, active } : m)),
      }))
      mirrorGas('upsertRow', { table: 'PaymentMethods', row: { id, active } })
      return { ok: true, message: active ? 'Metode bayar diaktifkan.' : 'Metode bayar dinonaktifkan.' }
    },

    // --- Buku biaya ---
    saveCostItem: (item) => {
      setState((s) => ({
        ...s,
        costItems: (s.costItems ?? []).some((c) => c.id === item.id)
          ? (s.costItems ?? []).map((c) => (c.id === item.id ? item : c))
          : [...(s.costItems ?? []), item],
      }))
      mirrorGas('upsertRow', { table: 'CostItems', row: costItemToGasRow(item) })
    },

    deleteCostItem: (id) => {
      setState((s) => ({
        ...s,
        costItems: (s.costItems ?? []).filter((c) => c.id !== id),
        prizes: (s.prizes ?? []).map((p) => (p.linkedCostId === id ? { ...p, linkedCostId: null } : p)),
      }))
      mirrorGas('deleteRow', { table: 'CostItems', id })
    },

    // --- Kupon event ---
    saveEventCoupon: (coupon) => {
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).some((c) => c.id === coupon.id)
          ? (s.eventCoupons ?? []).map((c) => (c.id === coupon.id ? coupon : c))
          : [...(s.eventCoupons ?? []), coupon],
        auditLog: audit(s, 'Kupon disimpan', `${coupon.code} · Event #${coupon.eventId}`),
      }))
      mirrorGas('upsertRow', { table: 'Coupons', row: eventCouponToGasRow(coupon) })
    },

    deleteEventCoupon: (id) => {
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).filter((c) => c.id !== id),
      }))
      mirrorGas('deleteRow', { table: 'Coupons', id })
    },

    claimEventCoupon: (code, packageId) => {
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
      setState((s) => ({
        ...s,
        eventCoupons: (s.eventCoupons ?? []).map((c) => c.id === id ? {
          ...c,
          status: ((c.limit > 0 && c.usedCount >= c.limit ? 'EXPIRED' : 'ACTIVE') as EventCoupon['status']),
          lockedByRegistrationId: null, lockedAt: null,
        } : c),
      }))
      mirrorGas('releaseCoupon', { couponId: id })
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
      setState((s) => ({
        ...s,
        coupons: s.coupons.map((c) => c.id === id ? {
          ...c, status: 'ACTIVE' as const, redeemedInRegistrationId: undefined, lockedAt: null,
        } : c),
        auditLog: audit(s, 'Klaim kupon dilepas', `${coupon.couponCode} · dilepas manual`),
      }))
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
      setState((s) => ({
        ...s,
        announcements: (s.announcements ?? []).some((a) => a.id === announcement.id)
          ? (s.announcements ?? []).map((a) => (a.id === announcement.id ? announcement : a))
          : [...(s.announcements ?? []), announcement],
        auditLog: audit(s, 'Pengumuman disimpan', announcement.title),
      }))
      mirrorGas('upsertRow', { table: 'Announcements', row: announcementToGasRow(announcement) })
    },

    deleteAnnouncement: (id) => {
      setState((s) => ({
        ...s,
        announcements: (s.announcements ?? []).filter((a) => a.id !== id),
      }))
      mirrorGas('deleteRow', { table: 'Announcements', id })
    },

    saveHomeSlide: (slide) => {
      setState((s) => ({
        ...s,
        homeSlides: (s.homeSlides ?? []).some((x) => x.id === slide.id)
          ? (s.homeSlides ?? []).map((x) => (x.id === slide.id ? slide : x))
          : [...(s.homeSlides ?? []), slide],
      }))
      mirrorGas('upsertRow', { table: 'HomeSlides', row: homeSlideToGasRow(slide) })
    },

    deleteHomeSlide: (id) => {
      setState((s) => ({
        ...s,
        homeSlides: (s.homeSlides ?? []).filter((x) => x.id !== id),
      }))
      mirrorGas('deleteRow', { table: 'HomeSlides', id })
    },

    saveFaqItem: (item) => {
      setState((s) => ({
        ...s,
        faqItems: (s.faqItems ?? []).some((f) => f.id === item.id)
          ? (s.faqItems ?? []).map((f) => (f.id === item.id ? item : f))
          : [...(s.faqItems ?? []), item],
      }))
      mirrorGas('upsertRow', { table: 'FaqItems', row: faqItemToGasRow(item) })
    },

    deleteFaqItem: (id) => {
      setState((s) => ({
        ...s,
        faqItems: (s.faqItems ?? []).filter((f) => f.id !== id),
      }))
      mirrorGas('deleteRow', { table: 'FaqItems', id })
    },

    saveTestimonial: (testimonial) => {
      const check = validateTestimonial(testimonial.body)
      if (!check.ok) return { ok: false, message: check.message ?? 'Testimoni tidak valid.' }
      setState((s) => ({
        ...s,
        testimonials: (s.testimonials ?? []).some((t) => t.id === testimonial.id)
          ? (s.testimonials ?? []).map((t) => (t.id === testimonial.id ? testimonial : t))
          : [...(s.testimonials ?? []), testimonial],
      }))
      mirrorGas('upsertRow', { table: 'Testimonials', row: testimonialToGasRow(testimonial) })
      return { ok: true, message: 'Testimoni disimpan.' }
    },

    setTestimonialStatus: (id, status) => {
      setState((s) => ({
        ...s,
        testimonials: (s.testimonials ?? []).map((t) => (t.id === id ? { ...t, status } : t)),
      }))
      mirrorGas('upsertRow', { table: 'Testimonials', row: { id, status } })
    },

    saveHomeConfig: (config) => setState((s) => ({
      ...s,
      homeConfigs: (s.homeConfigs ?? []).some((c) => c.eventId === config.eventId)
        ? (s.homeConfigs ?? []).map((c) => (c.eventId === config.eventId ? config : c))
        : [...(s.homeConfigs ?? []), config],
      auditLog: audit(s, 'Tampilan Beranda disimpan', `Event #${config.eventId}`),
    })),

    restoreHomeConfig: (eventId) => setState((s) => ({
      ...s,
      homeConfigs: [
        ...(s.homeConfigs ?? []).filter((c) => c.eventId !== eventId),
        defaultHomeConfig(eventId),
      ],
      auditLog: audit(s, 'Tampilan Beranda dipulihkan', `Event #${eventId} → default`),
    })),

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
      const mirror: AppUser = { id: user.id, name: user.name, email: user.email, role: user.role, isActive: user.active }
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

    deleteStaffUser: (id) => {
      const target = (state.staffUsers ?? []).find((u) => u.id === id)
      if (!target) return { ok: false, message: 'Akun staf tidak ditemukan.' }
      if (target.isPrimaryOwner) return { ok: false, message: 'Owner utama tidak bisa dihapus.' }
      if (target.role === 'OWNER' && (state.staffUsers ?? []).filter((u) => u.role === 'OWNER' && u.active).length <= 1) {
        return { ok: false, message: 'Tidak bisa menghapus Owner terakhir yang aktif.' }
      }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).filter((u) => u.id !== id),
        users: s.users.filter((u) => u.id !== id),
        auditLog: audit(s, 'Akun staf dihapus', target.name),
      }))
      return { ok: true, message: 'Akun staf dihapus.' }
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
      if (!user.passwordHash || !verifyPassword(oldPassword, user.passwordHash)) {
        return { ok: false, message: 'Kata sandi lama salah.' }
      }
      if (newPassword.length < 8) return { ok: false, message: 'Kata sandi baru minimal 8 karakter.' }
      setState((s) => ({
        ...s,
        staffUsers: (s.staffUsers ?? []).map((u) => (u.id === userId ? { ...u, passwordHash: hashPassword(newPassword) } : u)),
        auditLog: audit(s, 'Kata sandi diubah', user.name),
      }))
      return { ok: true, message: 'Kata sandi berhasil diubah.' }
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
      const adminPassword = randomPassword(12)
      const now = new Date().toISOString()
      setState((s) => {
        const ev = s.events.find((e) => e.id === eventId)
        if (!ev) return s
        const methods: PaymentMethod[] = [
          { id: uid('pay'), eventId, kind: 'QRIS', label: 'QRIS Uji', active: true },
          { id: uid('pay'), eventId, kind: 'Bank', label: 'Transfer Bank Uji', accountNumber: '0000000000', accountName: 'Uji', active: true },
          { id: uid('pay'), eventId, kind: 'E-Wallet', label: 'E-Wallet Uji', accountNumber: '080000000000', accountName: 'Uji', active: true },
        ]
        const prizes: Prize[] = [
          { id: uid('prz'), eventId, name: 'Medali Uji', kind: 'Medali', cash: 0, trophyText: 'Medali', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 1, medalMaterial: 'Kuningan', medalFinish: 'Emas' },
          { id: uid('prz'), eventId, name: 'Emas 1 Gram Uji', kind: 'Emas', cash: 0, trophyText: 'Logam Mulia 1 Gram', certificate: 'Piagam', scope: 'Semua', group: 'Utama', sortOrder: 2, goldGrams: 1 },
        ]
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
            paymentMethod: method.kind === 'QRIS' ? 'QRIS' : method.kind === 'Bank' ? 'TRANSFER' : 'EWALLET',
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
          paymentMethods: [...(s.paymentMethods ?? []), ...methods],
          eventCoupons: [
            ...(s.eventCoupons ?? []),
            { id: uid('ecpn'), eventId, kind: 'Golden Ticket' as const, code: 'UJI-GT-001', discountType: 'fixed' as const, discountValue: 30000, appliesToPackageIds: [], limit: 20, usedCount: 0, status: 'ACTIVE' as const },
            { id: uid('ecpn'), eventId, kind: 'Voucher' as const, code: 'UJI-VO-001', discountType: 'fixed' as const, discountValue: 10000, appliesToPackageIds: [], limit: 20, usedCount: 0, status: 'ACTIVE' as const },
          ],
          announcements: [...(s.announcements ?? []), { id: uid('ann'), eventId, title: 'Pengumuman Uji', body: 'Ini adalah pengumuman uji. Bukan pengumuman resmi.', kind: 'info' as const }],
          faqItems: [
            ...(s.faqItems ?? []),
            { id: uid('faq'), eventId, question: 'Apakah ini data uji?', answer: 'Ya. Semua data pada event ini adalah data uji dan akan dihapus.', sortOrder: 1 },
            { id: uid('faq'), eventId, question: 'Bagaimana cara menghapus data uji?', answer: 'Owner dapat menghapus event uji beserta seluruh datanya dari halaman Laporan Uji.', sortOrder: 2 },
          ],
          testimonials: [
            ...(s.testimonials ?? []),
            { id: uid('tst'), eventId, name: 'Orang Tua Uji', role: 'Orang tua peserta uji', eventLabel: 'Event Uji', body: 'Acara uji ini sangat menyenangkan, anak saya senang sekali ikut lomba foto ini.', status: 'APPROVED' as const },
            { id: uid('tst'), eventId, name: 'Wali Uji', role: 'Wali peserta uji', eventLabel: 'Event Uji', body: 'Pendaftaran uji berjalan lancar dan panitia uji sangat membantu kami.', status: 'APPROVED' as const },
          ],
          costItems: [
            ...(s.costItems ?? []),
            { id: uid('cost'), eventId, name: 'Piala Uji (Medali)', category: 'Piala' as const, quantity: 2, unitCost: 50000, status: 'Sudah dibeli' as const, prizeId: prizes[0].id },
            { id: uid('cost'), eventId, name: 'Emas 1 Gram Uji', category: 'Lainnya' as const, quantity: 1, unitCost: 1000000, status: 'Sudah dibeli' as const, prizeId: prizes[1].id },
            { id: uid('cost'), eventId, name: 'Ongkir Uji', category: 'Operasional' as const, quantity: 1, unitCost: 25000, status: 'Sudah dibayar' as const },
          ],
          staffUsers: [
            ...(s.staffUsers ?? []),
            { id: adminId, name: 'Admin Uji', email: 'uji-admin@laksha.test', role: 'ADMIN' as const, passwordHash: hashPassword(adminPassword), active: true, isPrimaryOwner: false, recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null },
          ],
          users: [...s.users, { id: adminId, name: 'Admin Uji', email: 'uji-admin@laksha.test', role: 'ADMIN' as const, isActive: true }],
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
      setState((s) => {
        const released = releaseCouponsForRegistration(s, id)
        return {
          ...s,
          registrations: s.registrations.filter((r) => r.id !== id),
          coupons: released.coupons,
          eventCoupons: released.eventCoupons,
          notifications: (s.notifications ?? []).filter((n) => n.registrationId !== id),
          auditLog: audit(s, 'Pendaftaran dihapus', `${target.childFullName} · Event #${target.eventId}`),
        }
      })
      return { ok: true, message: 'Pendaftaran dihapus.' }
    },

    deleteTestEvent: (eventId) => {
      const event = state.events.find((e) => e.id === eventId)
      if (!event) return { ok: false, message: 'Event tidak ditemukan.' }
      if (event.status !== 'DRAFT' || !isTestEventTitle(event.title)) {
        return { ok: false, message: 'Hanya event DRAFT yang judulnya mengandung kata TEST yang bisa dihapus sebagai event uji.' }
      }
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
          testimonials: (s.testimonials ?? []).filter((t) => t.eventId !== eventId),
          homeConfigs: (s.homeConfigs ?? []).filter((c) => c.eventId !== eventId),
          testReports: (s.testReports ?? []).filter((t) => t.eventId !== eventId),
          generatedDesigns: (s.generatedDesigns ?? []).filter((d) => d.eventId !== eventId),
          // Akun Admin uji (bila ada) ikut dihapus.
          staffUsers: (s.staffUsers ?? []).filter((u) => u.email !== 'uji-admin@laksha.test'),
          users: s.users.filter((u) => u.email !== 'uji-admin@laksha.test'),
          auditLog: audit(s, 'Event uji dihapus', `${event.title} beserta seluruh datanya`),
        }
      })
      return { ok: true, message: `Event uji ${event.title} beserta seluruh datanya dihapus.` }
    },

    saveTestReport: (report) => setState((s) => ({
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
      // Mode GAS: alamat juga dikirim ke server (aksi publik, tanpa sesi).
      mirrorGas('submitWinnerAddress', {
        registrationId: reg.id,
        whatsappNumber,
        recipientName: input.recipientName.trim(),
        addressLine: input.addressLine.trim(),
        districtCity: input.districtCity.trim(),
        postalCode: input.postalCode.trim(),
        recipientPhone: input.recipientPhone.trim(),
      }, false)
      return { ok: true, message: 'Alamat pengiriman tersimpan.' }
    },

    // --- Backend Google Apps Script (async; no-op bila mode GAS mati) ---
    gasEnabled: isGasEnabled(),
    gasStatus,
    gasError,
    gasRefresh,

    gasLogin: async (email, password) => {
      try {
        const res = await gas<{
          session: string
          expiresAt: string
          user: { id: string; name: string; email: string; role: 'OWNER' | 'ADMIN'; active: boolean; isPrimaryOwner: boolean }
        }>('staffLogin', { email, password })
        setGasSession(res.session)
        const role = res.user.role
        setState((s) => ({
          ...s,
          currentRole: role,
          currentUser: s.users.find((u) => u.id === res.user.id)
            ?? { id: res.user.id, name: res.user.name, email: res.user.email, role, isActive: res.user.active },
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
      setState((s) => ({ ...s, currentRole: 'PUBLIC', currentUser: null }))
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
        await gas('changePassword', { currentPassword: oldPassword, newPassword }, { withSession: true })
        return { ok: true, message: 'Kata sandi berhasil diubah.' }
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
          users: [...s.users, { id: res.userId, name, email, role, isActive: true }],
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

    gasSubmitWinnerAddress: async (winnerId, whatsappNumber, input) => {
      const winner = state.winners.find((w) => w.id === winnerId)
      if (!winner) return { ok: false, message: 'Data pemenang tidak ditemukan.' }
      try {
        const res = await gas<{ message: string }>('submitWinnerAddress', {
          registrationId: winner.registrationId,
          whatsappNumber,
          recipientName: input.recipientName.trim(),
          addressLine: input.addressLine.trim(),
          districtCity: input.districtCity.trim(),
          postalCode: input.postalCode.trim(),
          recipientPhone: input.recipientPhone.trim(),
        })
        return { ok: true, message: res.message ?? 'Alamat pengiriman tersimpan.' }
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : 'Gagal menyimpan alamat.' }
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
  }), [state, storageError, gasStatus, gasError])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export const useStore = () => {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
