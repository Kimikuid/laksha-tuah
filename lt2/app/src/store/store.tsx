import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppState, AppUser, AuditEntry, ContestEvent, CouponType, EventTemplate, GeneratedDesign, RegistrationStatus, Role, Winner } from '../types'
import { createSeedState, makePackages, makeTemplates } from '../data/seed'
import { isApprovedStatus, migrateRegistrationStatus, normalizeHandle, uid } from '../lib/utils'

const STORAGE_KEY = 'laksha-tuah-studio-v1'
const SCHEMA_VERSION = 3

/** Transisi status peserta yang diizinkan (SOP 5 tahap; tolak hanya dari PENDING_VERIFY). */
const ALLOWED_STATUS_TRANSITIONS: Record<string, RegistrationStatus[]> = {
  PENDING_VERIFY: ['REGISTERED', 'REJECTED'],
  REGISTERED: ['PUBLISHED'],
  PUBLISHED: ['JUDGED'],
  JUDGED: ['FULFILLED'],
  FULFILLED: [],
  REJECTED: [],
}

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
  setEventStatus: (eventId: number, status: ContestEvent['status']) => void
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
  deleteWinner: (id: string) => void
  addUser: (user: AppUser) => void
  removeUser: (id: string) => void
  saveGeneratedDesign: (design: GeneratedDesign) => void
  removeGeneratedDesign: (id: string) => void
}

const StoreContext = createContext<StoreValue | null>(null)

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

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState)
  const [storageError, setStorageError] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      setStorageError('')
    } catch {
      setStorageError('Penyimpanan penuh. Foto/bukti besar mungkin tidak tersimpan; ekspor cadangan dari halaman Akun & Audit.')
    }
  }, [state])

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

    logout: () => setState((s) => ({ ...s, currentRole: 'PUBLIC', currentUser: null })),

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

    saveEvent: (event) => setState((s) => ({
      ...s,
      events: s.events.map((e) => (e.id === event.id ? event : e)),
      auditLog: audit(s, 'Event diperbarui', event.title),
    })),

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
      return { ...s, events: [...s.events, newEvent], activeEventId: id, auditLog: audit(s, 'Event dibuat', newEvent.title) }
    }),

    setEventStatus: (eventId, status) => setState((s) => ({
      ...s,
      events: s.events.map((e) => (e.id === eventId ? { ...e, status } : e)),
      auditLog: audit(s, 'Status event diubah', `Event #${eventId} → ${status}`),
    })),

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
            ...c, status: 'LOCKED', redeemedInRegistrationId: registration.id,
          } : c),
        }
      })
      return true
    },

    approveRegistration: (id, approverId) => setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      const usedNumber = s.registrations
        .filter((r) => r.eventId === target.eventId && typeof r.participantNumber === 'number')
        .reduce((max, r) => Math.max(max, r.participantNumber as number), 0)
      // Approve hanya memajukan PENDING_VERIFY → REGISTERED; peserta yang sudah
      // terdaftar (atau lebih jauh) tidak dimundurkan dan nomornya dipertahankan.
      const alreadyRegistered = isApprovedStatus(target.status)
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status: alreadyRegistered ? r.status : 'REGISTERED',
          participantNumber: r.participantNumber ?? usedNumber + 1,
          approvedBy: approverId, approvedAt: new Date().toISOString(), rejectionReason: undefined,
        } : r),
        coupons: s.coupons.map((c) => c.id === target.couponId ? { ...c, status: 'REDEEMED', redeemedInRegistrationId: target.id } : c),
        auditLog: audit(s, 'Pendaftar disetujui', `${target.childFullName} · #${target.participantNumber ?? usedNumber + 1}`),
      }
    }),

    rejectRegistration: (id, reason) => setState((s) => ({
      ...s,
      registrations: s.registrations.map((r) => r.id === id ? {
        ...r, status: 'REJECTED', rejectionReason: reason,
      } : r),
      coupons: s.coupons.map((c) => {
        const reg = s.registrations.find((r) => r.id === id)
        return reg?.couponId === c.id ? { ...c, status: 'ACTIVE', redeemedInRegistrationId: undefined } : c
      }),
      auditLog: audit(s, 'Pendaftar ditolak', `${s.registrations.find((r) => r.id === id)?.childFullName ?? id} · ${reason}`),
    })),

    setRegistrationStatus: (id, status) => setState((s) => {
      const target = s.registrations.find((r) => r.id === id)
      if (!target) return s
      if (!(ALLOWED_STATUS_TRANSITIONS[target.status] ?? []).includes(status)) return s
      return {
        ...s,
        registrations: s.registrations.map((r) => r.id === id ? {
          ...r, status, isPostedToIg: status === 'PUBLISHED' ? true : r.isPostedToIg,
        } : r),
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

    markPosted: (id) => setState((s) => ({
      ...s,
      registrations: s.registrations.map((r) => r.id === id ? {
        ...r,
        isPostedToIg: true,
        // REGISTERED → PUBLISHED; tahap lain tidak dimundurkan.
        status: r.status === 'REGISTERED' ? 'PUBLISHED' : r.status,
      } : r),
    })),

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

    publishWinners: (eventId, selections) => setState((s) => {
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
      const newWinners: Winner[] = allowed.map((sel) => ({
        id: uid('win'),
        eventId,
        registrationId: sel.registrationId,
        selectedPhotoId: sel.photoId,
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
      }))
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
      return {
        ...s,
        winners: [...s.winners.filter((w) => w.eventId !== eventId), ...newWinners],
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
        auditLog: audit(s, 'Pemenang diterbitkan', `${newWinners.length} pemenang · Event #${eventId}`),
      }
    }),

    updateWinner: (id, patch) => setState((s) => {
      const target = s.winners.find((w) => w.id === id)
      const next = { ...s, winners: s.winners.map((w) => w.id === id ? { ...w, ...patch } : w) }
      // Hadiah selesai dikirim (fulfillment COMPLETED) → peserta masuk tahap FULFILLED (SOP tahap 5).
      if (target && patch.fulfillmentStatus === 'COMPLETED') {
        next.registrations = s.registrations.map((r) =>
          r.id === target.registrationId && r.status === 'JUDGED' ? { ...r, status: 'FULFILLED' as const } : r)
      }
      return next
    }),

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
  }), [state, storageError])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export const useStore = () => {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
