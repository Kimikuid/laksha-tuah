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
  const push = (route: string, count: number, toastLabel: string) => {
    if (count > 0) items.push({ route, count, toastLabel })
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
  const failedJobs = Object.values(state.autoGenerateJobs ?? {}).filter((j) => j.status === 'failed')
  // Menu aset gabungan: kegagalan frame peserta menaut ke tab Peserta,
  // kegagalan jenis lain ke tab Semua Jenis (hasil semua jenis di sana).
  push(
    '/admin/aset-semua?tab=peserta',
    failedDesigns.filter((d) => d.templateType === 'PARTICIPANT_FRAME').length
      + failedJobs.filter((j) => j.templateType === 'PARTICIPANT_FRAME').length,
    'aset peserta gagal dibuat',
  )
  push(
    '/admin/aset-semua?tab=semua',
    failedDesigns.filter((d) => d.templateType !== 'PARTICIPANT_FRAME').length
      + failedJobs.filter((j) => j.templateType !== 'PARTICIPANT_FRAME').length,
    'aset gagal dibuat',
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
 */
export function diffAttention(prev: AttentionItem[], next: AttentionItem[]): AttentionIncrease[] {
  const before = attentionByRoute(prev)
  const out: AttentionIncrease[] = []
  for (const item of next) {
    const delta = item.count - (before[item.route]?.count ?? 0)
    if (delta > 0) out.push({ route: item.route, delta, toastLabel: item.toastLabel })
  }
  return out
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
