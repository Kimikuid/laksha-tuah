import type { Announcement, AppState } from '../types'
import { isTestEventTitle } from './utils'

/**
 * Notifikasi perhatian per menu (permintaan user 2026-12-11): badge angka
 * di SETIAP menu yang punya hal menunggu tindakan untuk peran yang
 * berwenang — bukan hanya Verifikasi admin. Semua hitungan murni dari
 * state yang sudah terhidrasi (tanpa panggilan server per menu); kesegaran
 * realtime datang dari penyegaran latar berkala staf (App.tsx) yang
 * menukar state, lalu badge + toast mengikuti.
 *
 * Keputusan:
 * - Event TEST (judul mengandung kata TEST) tidak dihitung sebagai
 *   perhatian nyata — dummy tidak boleh membunyikan badge/toast.
 * - Badge hanya untuk peran yang bisa menindaklanjuti: moderasi
 *   testimoni, keuangan, akun, pembayaran, wizard = Owner saja.
 * - Publik hanya pengumuman baru yang belum dilihat; tidak ada data staf.
 * - Jumlah nol tidak menghasilkan item (badge tidak tampil).
 */

export interface AttentionItem {
  /** Rute menu tujuan badge/toast, mis. '/admin/verifikasi'. */
  route: string
  count: number
  /** Frasa untuk toast penambahan: "3 {toastLabel}". */
  toastLabel: string
  /**
   * Identitas stabil tiap hal yang dihitung, bila tersedia (kegagalan
   * aset: `design:<id>:<createdAt>` / `job:<key>:<updatedAt>`). Toast
   * kegagalan dihitung per identitas BARU, bukan per selisih angka:
   * kegagalan basi yang sama tidak boleh di-toast berulang tiap
   * refresh/hidrasi parsial membuat angkanya turun-naik.
   */
  keys?: string[]
}

export interface AttentionOptions {
  /** Peran sesi login; null = publik/tamu. */
  sessionRole: 'ADMIN' | 'OWNER' | null
  /** Langkah wizard setup belum selesai (Owner); null/undefined = belum diketahui. */
  setupRemaining?: number | null
  /** Kode pemulihan Owner sudah ada? null/undefined = belum diketahui. */
  ownerHasRecoveryCode?: boolean | null
  /** Pengumuman aktif yang belum dilihat pengunjung publik ini. */
  unseenAnnouncementCount?: number
}

/** Interval penyegaran latar berkala staf: 60 detik. Bootstrap staf satu
 *  panggilan GAS (~3–7 dtk); semenit sekali per staf yang membuka aplikasi
 *  jauh di bawah kuota Apps Script, dan cukup realtime untuk pendaftaran
 *  masuk. Berhenti saat tab tersembunyi / hemat-data (shouldAutoRefreshStaff). */
export const STAFF_AUTO_REFRESH_MS = 60_000

export function computeAttention(state: AppState, opts: AttentionOptions): AttentionItem[] {
  const items: AttentionItem[] = []
  const push = (route: string, count: number, toastLabel: string, keys?: string[]) => {
    if (count > 0) items.push(keys ? { route, count, toastLabel, keys } : { route, count, toastLabel })
  }

  if (!opts.sessionRole) {
    push('/public/beranda', opts.unseenAnnouncementCount ?? 0, 'pengumuman baru')
    return items
  }

  const testEventIds = new Set(
    state.events.filter((e) => isTestEventTitle(e.title)).map((e) => e.id),
  )
  const real = (eventId: number) => !testEventIds.has(eventId)

  // --- Ruang Admin (Admin + Owner yang bekerja sebagai Admin) ---
  push(
    '/admin/verifikasi',
    state.registrations.filter((r) => r.status === 'PENDING_VERIFY' && real(r.eventId)).length
      + (state.packageUpgrades ?? []).filter((u) => u.status === 'PENDING' && real(u.eventId)).length,
    'pendaftaran/upgrade menunggu verifikasi',
  )
  push(
    '/admin/pengiriman',
    state.winners.filter((w) => w.fulfillmentStatus !== 'COMPLETED' && real(w.eventId)).length,
    'hadiah pemenang belum selesai dikirim',
  )
  const failedDesigns = (state.generatedDesigns ?? []).filter(
    (d) => d.psdStatus === 'failed' && real(d.eventId),
  )
  // Job auto-generate hanya ada di state lokal dan tidak pernah dibersihkan
  // hidrasi — job basi menempel selamanya (badge + toast berulang). Job
  // dianggap selesai/basi dan tidak dihitung bila: targetnya (peserta/
  // pemenang) sudah tidak ada di state yang terisi, atau frame peserta
  // ternyata sudah berhasil dibuat manual sesudahnya (desain frame peserta
  // itu ada dan tidak gagal). Potongan state yang masih kosong (hidrasi
  // parsial) TIDAK dipakai untuk menyatakan target hilang.
  const regIds = new Set(state.registrations.map((r) => r.id))
  const winnerIds = new Set(state.winners.map((w) => w.id))
  const resolvedFrameRegIds = new Set(
    (state.generatedDesigns ?? [])
      .filter((d) => d.templateType === 'PARTICIPANT_FRAME' && d.psdStatus !== 'failed' && d.pngKey && d.registrationId)
      .map((d) => d.registrationId as string),
  )
  const failedJobs = Object.values(state.autoGenerateJobs ?? {}).filter((j) => {
    if (j.status !== 'failed') return false
    const targetId = j.key.slice(j.key.indexOf(':') + 1)
    if (j.key.startsWith('frame:')) {
      if (resolvedFrameRegIds.has(targetId)) return false
      if (regIds.size > 0 && !regIds.has(targetId)) return false
    } else if (j.key.startsWith('poster:')) {
      if (winnerIds.size > 0 && !winnerIds.has(targetId)) return false
    }
    return true
  })
  const designKey = (d: (typeof failedDesigns)[number]) => `design:${d.id}:${d.createdAt ?? ''}`
  const jobKey = (j: (typeof failedJobs)[number]) => `job:${j.key}:${j.updatedAt ?? ''}`
  const frameDesigns = failedDesigns.filter((d) => d.templateType === 'PARTICIPANT_FRAME')
  const frameJobs = failedJobs.filter((j) => j.templateType === 'PARTICIPANT_FRAME')
  const otherDesigns = failedDesigns.filter((d) => d.templateType !== 'PARTICIPANT_FRAME')
  const otherJobs = failedJobs.filter((j) => j.templateType !== 'PARTICIPANT_FRAME')
  // Menu aset gabungan: kegagalan frame peserta menaut ke tab Peserta,
  // kegagalan jenis lain ke tab Semua Jenis (hasil semua jenis di sana).
  push(
    '/admin/aset-semua?tab=peserta',
    frameDesigns.length + frameJobs.length,
    'aset peserta gagal dibuat',
    [...frameDesigns.map(designKey), ...frameJobs.map(jobKey)],
  )
  push(
    '/admin/aset-semua?tab=semua',
    otherDesigns.length + otherJobs.length,
    'aset gagal dibuat',
    [...otherDesigns.map(designKey), ...otherJobs.map(jobKey)],
  )

  if (opts.sessionRole !== 'OWNER') return items

  // --- Ruang Owner ---
  push('/owner/setup', opts.setupRemaining ?? 0, 'langkah setup belum selesai')
  push(
    '/owner/konten',
    state.testimonials.filter((t) => t.status === 'PENDING').length,
    'testimoni menunggu moderasi',
  )
  push(
    '/owner/keuangan',
    state.costItems.filter((c) => c.unitCost <= 0 && real(c.eventId)).length,
    'harga modal belum diisi',
  )
  // Metode pembayaran: event nyata yang sedang/akan dibuka (OPEN/DRAFT)
  // tanpa satu pun metode aktif = peserta tidak bisa membayar.
  const payableEvents = state.events.filter(
    (e) => real(e.id) && (e.status === 'OPEN' || e.status === 'DRAFT'),
  )
  push(
    '/owner/pembayaran',
    payableEvents.filter(
      (e) => !state.paymentMethods.some((m) => m.eventId === e.id && m.isActive),
    ).length,
    'event belum punya metode pembayaran aktif',
  )
  // Akun: hanya fakta yang pasti dari server (kode pemulihan). Status
  // password staf tidak ada di state hidrasi GAS (hash tidak pernah
  // dikirim; halaman Akun mengambilnya terpisah) — tidak ditebak di sini.
  push('/owner/akun', opts.ownerHasRecoveryCode === false ? 1 : 0, 'kode pemulihan Owner belum dibuat')

  return items
}

export function attentionByRoute(items: AttentionItem[]): Record<string, AttentionItem> {
  // Badge menu dihitung per pathname: item bertab (?tab=...) digabung ke
  // menu gabungannya supaya badge "Aset & Generate" menjumlah keduanya.
  const out: Record<string, AttentionItem> = {}
  for (const item of items) {
    const route = item.route.split('?')[0] as string
    const prev = out[route]
    out[route] = prev
      ? { ...prev, count: prev.count + item.count }
      : { ...item, route }
  }
  return out
}

export interface AttentionIncrease {
  route: string
  delta: number
  toastLabel: string
}

/**
 * Penambahan perhatian sejak data terakhir — dasar toast realtime.
 * Tetap/berkurang tidak menghasilkan toast; menu yang baru muncul
 * dihitung penambahan penuh. Pemanggil bertanggung jawab tidak
 * memanggil ini untuk data pertama (baseline), supaya membuka aplikasi
 * tidak membanjiri toast untuk hal lama.
 *
 * Route dibandingkan UTUH termasuk query tab (`?tab=peserta`): versi lama
 * menggabung prev per pathname (attentionByRoute) lalu mencari route
 * utuh di peta itu — selalu meleset untuk item bertab, sehingga
 * kegagalan aset yang sama terhitung "penambahan baru" di SETIAP
 * refresh dan toast-nya menumpuk 5–6 salinan. Item ber-`keys` dihitung
 * per identitas baru, bukan selisih angka.
 */
export function diffAttention(prev: AttentionItem[], next: AttentionItem[]): AttentionIncrease[] {
  const before = new Map(prev.map((i) => [i.route, i]))
  const out: AttentionIncrease[] = []
  for (const item of next) {
    const prevItem = before.get(item.route)
    let delta: number
    if (item.keys && prevItem?.keys) {
      const seen = new Set(prevItem.keys)
      delta = item.keys.filter((k) => !seen.has(k)).length
    } else {
      delta = item.count - (prevItem?.count ?? 0)
    }
    if (delta > 0) out.push({ route: item.route, delta, toastLabel: item.toastLabel })
  }
  return out
}

/**
 * Baseline toast yang BERTAHAN antar-refresh (temuan audit: toast
 * kegagalan yang sama berulang tiap refresh).
 *
 * - Item ber-`keys` (kegagalan aset): tiap identitas hanya pernah
 *   di-toast SEKALI per sesi. Identitas yang sudah ada di data pertama
 *   adalah baseline (tanpa toast); identitas basi yang hilang lalu
 *   muncul lagi karena hidrasi parsial tetap tidak di-toast ulang.
 *   Kegagalan yang benar-benar baru (identitas/`updatedAt` baru) tetap
 *   di-toast sekali — itu jalan keluarnya, toast bisa diketuk ke menu.
 * - Item tanpa keys: baseline adalah puncak (high-water mark) yang
 *   tidak langsung turun saat angka menyusut. Kenaikan semu karena
 *   hidrasi parsial (angka turun sesaat lalu pulih) tidak di-toast.
 *   Penurunan yang menetap lebih lama dari ATTENTION_BASELINE_HOLD_MS
 *   diterima sebagai baseline baru, supaya penambahan nyata sesudah
 *   antrean ditangani tetap di-toast.
 */
export const ATTENTION_BASELINE_HOLD_MS = 2 * STAFF_AUTO_REFRESH_MS

export interface AttentionWatchState {
  started: boolean
  /** Identitas kegagalan yang sudah pernah di-toast/baseline sesi ini. */
  seenKeys: string[]
  peaks: Record<string, { peak: number; actual: number; droppedSince: number | null }>
}

export function initialAttentionWatchState(): AttentionWatchState {
  return { started: false, seenKeys: [], peaks: {} }
}

export function advanceAttentionWatch(
  prev: AttentionWatchState,
  next: AttentionItem[],
  now: number = Date.now(),
): { state: AttentionWatchState; increases: AttentionIncrease[] } {
  if (!prev.started) {
    const peaks: AttentionWatchState['peaks'] = {}
    const seenKeys: string[] = []
    for (const item of next) {
      peaks[item.route] = { peak: item.count, actual: item.count, droppedSince: null }
      if (item.keys) seenKeys.push(...item.keys)
    }
    return { state: { started: true, seenKeys: seenKeys.slice(-300), peaks }, increases: [] }
  }

  const seen = new Set(prev.seenKeys)
  const peaks: AttentionWatchState['peaks'] = { ...prev.peaks }
  const increases: AttentionIncrease[] = []
  const nextRoutes = new Set(next.map((i) => i.route))

  for (const item of next) {
    if (item.keys) {
      const fresh = item.keys.filter((k) => !seen.has(k))
      for (const k of item.keys) seen.add(k)
      if (fresh.length > 0) {
        increases.push({ route: item.route, delta: fresh.length, toastLabel: item.toastLabel })
      }
      peaks[item.route] = { peak: item.count, actual: item.count, droppedSince: null }
      continue
    }
    const entry = peaks[item.route]
    if (!entry) {
      // Menu baru muncul sesudah baseline = penambahan penuh.
      if (item.count > 0) increases.push({ route: item.route, delta: item.count, toastLabel: item.toastLabel })
      peaks[item.route] = { peak: item.count, actual: item.count, droppedSince: null }
    } else if (item.count > entry.peak) {
      increases.push({ route: item.route, delta: item.count - entry.peak, toastLabel: item.toastLabel })
      peaks[item.route] = { peak: item.count, actual: item.count, droppedSince: null }
    } else if (item.count === entry.peak) {
      peaks[item.route] = { peak: entry.peak, actual: item.count, droppedSince: null }
    } else if (entry.droppedSince !== null && now - entry.droppedSince >= ATTENTION_BASELINE_HOLD_MS) {
      // Penurunan sudah menetap melewati masa tahan: baseline baru
      // diterima; kenaikan dari angka terakhir yang menetap adalah nyata.
      if (item.count > entry.actual) {
        increases.push({ route: item.route, delta: item.count - entry.actual, toastLabel: item.toastLabel })
      }
      peaks[item.route] = { peak: item.count, actual: item.count, droppedSince: null }
    } else {
      // Turun sesaat (hidrasi parsial?): puncak dipertahankan.
      peaks[item.route] = { peak: entry.peak, actual: item.count, droppedSince: entry.droppedSince ?? now }
    }
  }

  // Route yang hilang dari data terbaru = angkanya 0 untuk baseline.
  for (const route of Object.keys(peaks)) {
    if (nextRoutes.has(route)) continue
    const entry = peaks[route] as { peak: number; actual: number; droppedSince: number | null }
    if (entry.droppedSince !== null && now - entry.droppedSince >= ATTENTION_BASELINE_HOLD_MS) {
      delete peaks[route]
    } else {
      peaks[route] = { peak: entry.peak, actual: 0, droppedSince: entry.droppedSince ?? now }
    }
  }

  return {
    state: { started: true, seenKeys: [...seen].slice(-300), peaks },
    increases,
  }
}

/** Pengumuman yang sedang tampil (aktif + dalam jendela waktu) dan belum
 *  dilihat pengunjung ini — badge publik di Beranda. */
export function unseenAnnouncements(
  state: AppState,
  seenIds: readonly string[],
  now: Date = new Date(),
): Announcement[] {
  const seen = new Set(seenIds)
  const t = now.getTime()
  return state.announcements.filter((a) => {
    if (!a.isActive || seen.has(a.id)) return false
    const start = new Date(a.startsAt).getTime()
    if (!Number.isNaN(start) && start > t) return false
    if (a.endsAt) {
      const end = new Date(a.endsAt).getTime()
      if (!Number.isNaN(end) && end < t) return false
    }
    return true
  })
}

export interface AutoRefreshContext {
  sessionRole: 'ADMIN' | 'OWNER' | null
  gasEnabled: boolean
  visible: boolean
  saveData: boolean
  refreshing: boolean
}

/** Penyegaran berkala hanya untuk staf di mode GAS, tab terlihat, bukan
 *  hemat-data, dan tidak menumpuk panggilan yang sedang berjalan.
 *  Publik tidak refresh berkala (badge pengumuman mengikuti hidrasi biasa). */
export function shouldAutoRefreshStaff(ctx: AutoRefreshContext): boolean {
  return ctx.sessionRole !== null && ctx.gasEnabled && ctx.visible && !ctx.saveData && !ctx.refreshing
}
