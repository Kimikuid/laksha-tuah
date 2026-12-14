import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { isGasEnabled } from '../lib/gas'
import {
  advanceAttentionWatch, attentionByRoute, computeAttention, initialAttentionWatchState,
  shouldAutoRefreshStaff, unseenAnnouncements, STAFF_AUTO_REFRESH_MS,
  type AttentionItem, type AttentionWatchState,
} from '../lib/attention'
import { computeSetupStatus, defaultSetupProgress } from '../lib/setupWizard'
import { useToast } from './ui'

const SEEN_ANNOUNCEMENTS_KEY = 'laksha-seen-announcements-v1'

function readSeenAnnouncements(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_ANNOUNCEMENTS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []
  } catch { return [] }
}

/**
 * Perhatian per menu dari state saat ini (badge navigasi). Wizard setup
 * dihitung dari fakta/progres yang sama dengan Dashboard; pengumuman
 * publik yang belum dilihat ditandai terlihat begitu Beranda dibuka.
 */
export function useAttentionItems(): AttentionItem[] {
  const { state, session, setupProgress, setupProgressLoaded, setupFacts, ownerHasRecoveryCode, refreshSetupState } = useStore()
  const location = useLocation()
  const [seenAnnouncements, setSeenAnnouncements] = useState<string[]>(readSeenAnnouncements)

  // Fakta wizard (kode pemulihan + progres) dimuat sekali per sesi Owner
  // supaya badge Setup/Akun benar di menu mana pun, bukan hanya Dashboard.
  useEffect(() => {
    if (session?.role === 'OWNER') void refreshSetupState()
  }, [session?.role, refreshSetupState])

  const unseen = useMemo(
    () => (session ? [] : unseenAnnouncements(state, seenAnnouncements)),
    [state, session, seenAnnouncements],
  )

  // Membuka Beranda = pengumuman yang tampil dianggap sudah dilihat.
  useEffect(() => {
    if (session || location.pathname !== '/public/beranda' || unseen.length === 0) return
    const next = [...new Set([...seenAnnouncements, ...unseen.map((a) => a.id)])].slice(-100)
    try { localStorage.setItem(SEEN_ANNOUNCEMENTS_KEY, JSON.stringify(next)) } catch { /* abaikan */ }
    setSeenAnnouncements(next)
  }, [session, location.pathname, unseen, seenAnnouncements])

  return useMemo(() => {
    let setupRemaining: number | null = null
    if (session?.role === 'OWNER' && setupProgressLoaded) {
      const facts = setupFacts ?? {
        hasRecoveryCode: ownerHasRecoveryCode,
        lastExportAt: state.lastExportAt ?? null,
        lastTelegramBackupAt: null,
      }
      const status = computeSetupStatus(state, facts, setupProgress ?? defaultSetupProgress())
      setupRemaining = status.steps.filter((s) => !s.done && !s.skipped).length
    }
    return computeAttention(state, {
      sessionRole: session?.role ?? null,
      setupRemaining,
      ownerHasRecoveryCode,
      unseenAnnouncementCount: unseen.length,
    })
  }, [state, session, setupProgress, setupProgressLoaded, setupFacts, ownerHasRecoveryCode, unseen.length])
}

/** Badge angka kecil menu; nol tidak dirender sama sekali. */
export function NavBadge({ count, className = '' }: { count: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span
      aria-label={`${count} perlu perhatian`}
      className={`animate-pop flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-brand-700 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white ${className}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

/**
 * Realtime dalam aplikasi (staf):
 * - Penyegaran latar berkala 60 detik selama tab terlihat (berhenti saat
 *   tersembunyi/hemat-data; kembali terlihat langsung segarkan bila sudah
 *   lewat interval). Kegagalan diam-diam: gasRefresh mempertahankan data
 *   lama, badge lama tetap.
 * - Toast sekali untuk PENAMBAHAN perhatian sejak baseline yang
 *   bertahan (advanceAttentionWatch), bisa diketuk menuju menunya.
 *   Data pertama hanya baseline (tanpa toast), kegagalan aset yang sama
 *   tidak pernah di-toast dua kali dalam satu sesi, kenaikan semu
 *   karena hidrasi parsial tidak di-toast, dan penambahan di menu yang
 *   sedang dibuka tidak di-toast (tetap tercatat sebagai sudah terlihat).
 */
export function AttentionWatcher() {
  const { session, gasStatus, gasRefreshing, gasRefresh } = useStore()
  const items = useAttentionItems()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const watchRef = useRef<AttentionWatchState>(initialAttentionWatchState())
  const sessionKey = session ? `${session.userId}:${session.role}` : null
  const sessionKeyRef = useRef(sessionKey)
  const lastRefreshRef = useRef(Date.now())

  // Baseline ulang tiap sesi berubah (login/logout/ganti akun, termasuk
  // ganti akun dengan peran yang sama).
  useEffect(() => {
    if (sessionKeyRef.current !== sessionKey) {
      sessionKeyRef.current = sessionKey
      watchRef.current = initialAttentionWatchState()
    }
  }, [sessionKey])

  useEffect(() => {
    if (!session || gasStatus !== 'ready') return
    const { state, increases: all } = advanceAttentionWatch(watchRef.current, items)
    watchRef.current = state
    const increases = all
      // Wizard setup tidak di-toast: banner Dashboard + badge menu sudah
      // mengingatkan hal yang sama — toast-nya membuat peringatan
      // cadangan basi muncul dua kali sekaligus.
      .filter((d) => d.route.split('?')[0] !== '/owner/setup')
      .filter((d) => !location.pathname.startsWith(d.route.split('?')[0] as string))
    if (increases.length === 0) return
    if (increases.length === 1) {
      const d = increases[0]
      toast(`${d.delta} ${d.toastLabel} — ketuk untuk membuka`, 'info', () => navigate(d.route))
    } else {
      const total = increases.reduce((sum, d) => sum + d.delta, 0)
      const first = increases[0]
      toast(`${total} hal baru perlu perhatian — ketuk untuk membuka`, 'info', () => navigate(first.route))
    }
  }, [items, session, gasStatus, location.pathname, toast, navigate])

  useEffect(() => {
    if (!session) return
    const tick = () => {
      const ctx = {
        sessionRole: session.role,
        gasEnabled: isGasEnabled(),
        visible: document.visibilityState === 'visible',
        saveData: Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData),
        refreshing: gasRefreshing,
      }
      if (!shouldAutoRefreshStaff(ctx)) return
      lastRefreshRef.current = Date.now()
      void gasRefresh()
    }
    const timer = setInterval(tick, STAFF_AUTO_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible'
        && Date.now() - lastRefreshRef.current >= STAFF_AUTO_REFRESH_MS) tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [session, gasRefreshing, gasRefresh])

  return null
}

export { attentionByRoute }
