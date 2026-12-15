import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarCog, Award, Ticket, ChartNoAxesCombined, Users, Gavel, Palette, Wallet, Package, RefreshCw, Wand2, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, SectionTitle, StatCard } from '../../components/ui'
import { RefreshingPill, StatCardSkeleton } from '../../components/StatSkeleton'
import { computeSetupStatus, defaultSetupProgress } from '../../lib/setupWizard'
import { formatDate, isApprovedStatus, rupiah, eventStatusLabel } from '../../lib/utils'
import { couponViews } from '../../lib/couponView'
import type { AppState } from '../../types'

/** Hitungan "sudah terverifikasi" SATU definisi untuk semua dashboard
 *  (temuan review 2026-12-10 #7e — kontradiksi 0 vs 3): ringkasan server
 *  per event (`approvedCount` dari getEvent: REGISTERED ke atas) adalah
 *  sumber kebenaran, SAMA seperti angka "Sudah terverifikasi" di Beranda.
 *  Hitungan lokal dari state.registrations hanya fallback bila ringkasan
 *  tidak ada (mode lokal/seed) — potongan lokal di mode GAS (galeri
 *  baseline: hanya PUBLISHED ke atas, atau tabel staf yang gagal dimuat)
 *  TIDAK BOLEH dipakai sebagai angka final karena mengecilkan hitungan
 *  (REGISTERED yang belum diposting hilang → 0 padahal server bilang 3). */
export const eventApprovedCount = (state: AppState, eventId: number | undefined): number => {
  if (eventId === undefined) return 0
  const event = state.events.find((e) => e.id === eventId)
  if (event?.approvedCount !== undefined) return event.approvedCount
  return state.registrations.filter((r) => r.eventId === eventId && isApprovedStatus(r.status)).length
}

/** Apakah potongan pendaftaran lokal sudah LENGKAP untuk menghitung angka
 *  turunan (omzet, foto terdaftar, rincian tahap)? Di mode GAS, ringkasan
 *  server (totalRegistrations per event) adalah patokannya: bila jumlah
 *  pendaftaran lokal kurang dari total server, potongan itu belum lengkap
 *  (mis. hidrasi baseline galeri tertahan karena listRegistrations gagal)
 *  dan angka turunan harus ditahan (skeleton), bukan ditampilkan sebagai
 *  angka final. Mode lokal / tanpa ringkasan: potongan lokal adalah
 *  satu-satunya data → lengkap. */
export const isDashboardDataComplete = (state: AppState, gasEnabled: boolean): boolean => {
  if (!gasEnabled) return true
  const withStats = state.events.filter((e) => e.totalRegistrations !== undefined)
  if (withStats.length === 0) return true
  if (withStats.length !== state.events.length) return false
  const total = state.events.reduce((s, e) => s + (e.totalRegistrations ?? 0), 0)
  return state.registrations.length >= total
}

/** Kelengkapan potongan pendaftaran SATU event (Dashboard Admin menghitung
 *  event aktif saja — satu sumber): potongan lokal event itu harus
 *  mencapai totalRegistrations server event itu. Pemeriksaan global
 *  (isDashboardDataComplete) bisa lolos oleh pendaftaran event lain
 *  sementara event aktifnya sendiri belum lengkap, atau sebaliknya
 *  menahan angka event aktif gara-gara event lain. Tanpa ringkasan
 *  server untuk event ini: mode lokal/tanpa ringkasan = lengkap. */
export const isEventDataComplete = (state: AppState, gasEnabled: boolean, eventId: number | undefined): boolean => {
  if (!gasEnabled || eventId === undefined) return true
  const event = state.events.find((e) => e.id === eventId)
  if (!event || event.totalRegistrations === undefined) return true
  return state.registrations.filter((r) => r.eventId === eventId).length >= event.totalRegistrations
}

/** Kalimat penutup banner Wizard Setup menyesuaikan status event
 *  (temuan audit: event sudah OPEN tapi banner bilang "Selesaikan setup
 *  supaya event siap dibuka ke publik"). */
export const wizardBannerHint = (state: AppState): string => {
  if (state.events.some((e) => e.status === 'OPEN')) {
    return 'Event sudah dibuka ke publik — selesaikan sisa langkah ini supaya operasionalnya rapi.'
  }
  if (state.events.some((e) => e.status === 'CLOSED_JUDGING' || e.status === 'ANNOUNCED')) {
    return 'Event sudah berjalan — selesaikan sisa langkah ini supaya operasionalnya rapi.'
  }
  if (state.events.some((e) => e.status === 'DRAFT')) {
    return 'Selesaikan setup supaya event siap dibuka ke publik.'
  }
  return 'Buat event dan selesaikan setup supaya siap dibuka ke publik.'
}

/** Hitungan Dashboard (temuan B, uji live 2026-12-05): Total Pendaftar dan
 *  Pemenang dihitung dari ringkasan server per event (totalRegistrations /
 *  winnerCount dari getEvent, ditempel ke event saat hidrasi) — BUKAN dari
 *  panjang state lokal, yang di mode GAS hanya berisi potongan yang
 *  terakhir dimuat (galeri baseline satu event / tabel staf bila sesi ada),
 *  sehingga Dashboard menampilkan 3 pendaftar + 0 pemenang sementara
 *  Manajemen Event menampilkan 11 pendaftar dan Penjurian 2 pemenang.
 *  Bila tidak ada event yang membawa ringkasan (mode lokal/seed), fallback
 *  ke panjang state lokal seperti sebelumnya. */
export const dashboardTotals = (state: AppState): { totalRegistrations: number; winnerCount: number } => {
  const hasStats = state.events.some((e) => e.totalRegistrations !== undefined || e.winnerCount !== undefined)
  if (!hasStats) return { totalRegistrations: state.registrations.length, winnerCount: state.winners.length }
  return {
    totalRegistrations: state.events.reduce((s, e) => s + (e.totalRegistrations ?? 0), 0),
    winnerCount: state.events.reduce((s, e) => s + (e.winnerCount ?? 0), 0),
  }
}

export function Dashboard() {
  const { state, gasEnabled, gasStatus, gasRefreshing, gasRefresh, setupProgress, setupProgressLoaded, setupFacts, ownerHasRecoveryCode, refreshSetupState, saveSetupProgress } = useStore()
  const totals = dashboardTotals(state)
  const totalRegs = totals.totalRegistrations
  const winnerTotal = totals.winnerCount
  // Omzet dihitung dari potongan lokal — HANYA final bila potongan itu
  // lengkap (lihat isDashboardDataComplete). Bila belum lengkap (mis.
  // hidrasi staf tertahan di baseline galeri), angka parsial pernah
  // tampil sebagai omzet final (Rp 351.304 → Rp 850.000 saat refresh
  // berikutnya tiba) — sekarang ditahan di balik skeleton + tombol muat
  // ulang. Total Pendaftar/Pemenang tidak kena ini: keduanya sudah dari
  // ringkasan server (dashboardTotals).
  const dataComplete = isDashboardDataComplete(state, gasEnabled)
  // Anti-berkedip (temuan audit angka lama->baru): selama hidrasi belum
  // selesai (gasStatus bukan 'ready') TIDAK ada angka yang dirender —
  // skeleton semua, bukan 0/seed. Selama Memperbarui (refresh latar),
  // angka ringkasan server (Total Pendaftar/Pemenang) tetap tampil dari
  // cache secara konsisten + pil Memperbarui, sedangkan angka turunan
  // potongan lokal (Omzet, Kupon Aktif, antrean pending) ditahan di
  // skeleton sampai hidrasi baru tiba — angka lama yang mungkin sudah
  // berubah di server tidak tampil sebagai angka final.
  const hydrationPending = gasEnabled && gasStatus !== 'ready'
  const sliceReady = !hydrationPending && dataComplete && !gasRefreshing
  const skeletonSub = gasRefreshing ? 'Memperbarui…' : 'Memuat…'
  const omzet = state.registrations.filter((r) => isApprovedStatus(r.status)).reduce((s, r) => s + r.finalAmount, 0)
  const activeCoupons = couponViews(state).filter((c) => c.displayStatus === 'AKTIF').length
  const openEvent = state.events.find((e) => e.status === 'OPEN')
  const pending = state.registrations.filter((r) => r.eventId === openEvent?.id && r.status === 'PENDING_VERIFY').length

  // Wizard Setup Owner (2026-12-11): muat progres + status akun sekali saat
  // dashboard dibuka (guard di store membuat refresh lanjutan no-op kecuali
  // dipaksa). Fakta server dipakai bila ada; sebelum itu status kode
  // pemulihan diambil dari refresh lokal (null = belum diketahui).
  useEffect(() => { void refreshSetupState() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const wizardProgress = setupProgress ?? defaultSetupProgress()
  const wizardFacts = useMemo(
    () => setupFacts ?? { hasRecoveryCode: ownerHasRecoveryCode, lastExportAt: state.lastExportAt ?? null, lastTelegramBackupAt: null },
    [setupFacts, ownerHasRecoveryCode, state.lastExportAt],
  )
  const wizardStatus = useMemo(() => computeSetupStatus(state, wizardFacts, wizardProgress), [state, wizardFacts, wizardProgress])
  const showWizardBanner = setupProgressLoaded && !wizardStatus.ready && !wizardProgress.bannerDismissed

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle dense title="Pusat Kendali Owner" subtitle="Ringkasan seluruh siklus lomba Laksha Tuah" action={<span className="flex flex-wrap items-center gap-2">{gasRefreshing && <RefreshingPill />}<Badge tone="amber">{state.events.length} seri event</Badge></span>} />
        {!hydrationPending && (pending > 0 || openEvent?.status === 'CLOSED_JUDGING') && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 sm:mb-5 sm:px-4 sm:py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-brand-900">
              <Gavel size={17} />
              {openEvent?.status === 'CLOSED_JUDGING'
                ? 'Event siap dinilai — tentukan pemenang'
                : sliceReady
                  ? `${pending} pendaftar baru pada event berjalan`
                  : 'Pendaftar baru pada event berjalan — data diperbarui…'}
            </span>
            <Link to={openEvent?.status === 'CLOSED_JUDGING' ? '/owner/penjurian' : '/owner/event'} className="inline-flex items-center gap-1 text-xs font-bold text-brand-700">
              Kelola sekarang <ArrowRight size={14} />
            </Link>
          </div>
        )}
        {/* Tanpa `animate`: AnimatedNumber menghitung naik dari 0 tiap
            kartu mount (termasuk sesudah skeleton), yang terlihat sebagai
            angka 0/salah berkedip sebelum angka final. */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {hydrationPending ? (
            <StatCardSkeleton label="Total Pendaftar" />
          ) : (
            <StatCard label="Total Pendaftar" value={totalRegs} sub="Semua event" icon={<Users size={20} />} />
          )}
          {sliceReady ? (
            <StatCard label="Omzet Disetujui" value={rupiah(omzet)} sub="Kumulatif" icon={<ChartNoAxesCombined size={20} />} />
          ) : (
            <StatCardSkeleton label="Omzet Disetujui" sub={skeletonSub} />
          )}
          {sliceReady ? (
            <StatCard label="Kupon Aktif" value={activeCoupons} sub="Siap dipakai" icon={<Ticket size={20} />} />
          ) : (
            <StatCardSkeleton label="Kupon Aktif" sub={skeletonSub} />
          )}
          {hydrationPending ? (
            <StatCardSkeleton label="Pemenang" />
          ) : (
            <StatCard label="Pemenang" value={winnerTotal} sub="Semua event" icon={<Award size={20} />} />
          )}
        </div>
        {(!dataComplete || hydrationPending) && !gasRefreshing && (
          <p role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-relaxed text-amber-900 sm:text-[13px]">
            <span className="flex-1">Data pendaftaran belum lengkap — omzet ditahan sampai data server lengkap, supaya angka parsial tidak tampil sebagai angka final.</span>
            <Button size="sm" variant="ghost" onClick={() => void gasRefresh()} disabled={gasRefreshing}>
              <RefreshCw size={13} className={gasRefreshing ? 'animate-spin' : undefined} /> {gasRefreshing ? 'Memuat…' : 'Muat ulang'}
            </Button>
          </p>
        )}
      </Card>

      {/* Wizard Setup Owner (2026-12-11): pengingat sekali-sekali yang bisa
          ditutup — TIDAK pernah memaksa, tidak memblokir aplikasi. */}
      {showWizardBanner && (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-3">
          <span className="flex min-w-0 flex-1 items-start gap-2 text-sm">
            <Wand2 size={17} className="mt-0.5 shrink-0 text-amber-700" />
            <span className="min-w-0">
              <strong className="text-amber-900">Wizard Setup: {wizardStatus.doneCount} dari {wizardStatus.total} langkah beres.</strong>{' '}
              <span className="text-amber-900/80">
                Sisa {wizardStatus.steps.filter((st) => !st.done && !st.skipped).length} langkah
                {wizardStatus.steps.some((st) => !st.done && !st.skipped)
                  ? `: ${wizardStatus.steps.filter((st) => !st.done && !st.skipped).map((st) => st.title).join(', ')}.`
                  : '.'}{' '}
                {wizardBannerHint(state)}
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2 self-end sm:self-auto">
            <Link to="/owner/setup" className="app-press inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-800">
              Lanjutkan Wizard Setup <ArrowRight size={13} />
            </Link>
            <button type="button" aria-label="Tutup pengingat setup" onClick={() => void saveSetupProgress({ bannerDismissed: true })} className="app-press rounded-lg p-2 text-amber-800 transition hover:bg-amber-100">
              <X size={16} />
            </button>
          </span>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <SectionTitle dense title="Event Berjalan" subtitle={openEvent ? `${openEvent.title} · ${openEvent.theme}` : 'Tidak ada event yang sedang dibuka'} />
          {!hydrationPending && state.events.length === 0 && (
            <div className="space-y-2 text-[13px] sm:text-sm">
              <p className="text-slate-600">Belum ada event yang dibuka. Buat event pertama supaya halaman publik dan pendaftaran bisa dibuka.</p>
              <Link to="/owner/event" className="inline-flex items-center gap-1 rounded-xl bg-brand-700 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-brand-800">Buat event pertama <ArrowRight size={13} /></Link>
            </div>
          )}
          {openEvent && (
            <div className="space-y-2 text-[13px] sm:space-y-3 sm:text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Tutup</span><span className="font-semibold">{formatDate(openEvent.closeDate)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Pengumuman</span><span className="font-semibold">{formatDate(openEvent.announcementDate)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Status</span><Badge tone="green">{eventStatusLabel(openEvent.status)}</Badge></div>
              <Link to="/owner/event" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 sm:mt-3">Kelola event <ArrowRight size={13} /></Link>
            </div>
          )}
        </Card>
        <Card>
          <SectionTitle dense title="Aksi Cepat" />
          {/* HP: grid ubin ikon ringkas agar dashboard muat selayar; desktop: daftar baris. */}
          <div className="grid grid-cols-4 gap-2 md:hidden">
            {[
              { to: '/owner/event', label: 'Event', icon: CalendarCog },
              { to: '/owner/template', label: 'Template', icon: Palette },
              { to: '/admin/aset-semua', label: 'Aset & Generate', icon: Package },
              { to: '/owner/penjurian', label: 'Juri', icon: Gavel },
              { to: '/owner/histori', label: 'Histori', icon: ChartNoAxesCombined },
              { to: '/owner/keuangan', label: 'Keuangan', icon: Wallet },
              { to: '/owner/akun', label: 'Akun', icon: Users },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="app-press flex flex-col items-center gap-1 rounded-xl border border-[var(--line)] bg-white px-1 py-2 text-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><a.icon size={15} /></span>
                <span className="text-[10px] font-bold leading-tight text-slate-700">{a.label}</span>
              </Link>
            ))}
          </div>
          <div className="hidden divide-y divide-[var(--line)] md:block">
            {[
              { to: '/owner/event', label: 'Manajemen seri event', desc: 'Buat, duplikat, ubah status', icon: CalendarCog },
              { to: '/owner/template', label: 'Visual template designer', desc: 'Upload master PSD & petakan layer', icon: Palette },
              { to: '/admin/aset-semua', label: 'Aset & Generate', desc: 'Tab Peserta, Pemenang, dan Semua Jenis aset', icon: Package },
              { to: '/owner/penjurian', label: 'Panel penjurian', desc: 'Tetapkan pemenang & terbitkan', icon: Gavel },
              { to: '/owner/histori', label: 'Histori event', desc: 'Arsip & riwayat peserta', icon: ChartNoAxesCombined },
              { to: '/owner/keuangan', label: 'Pusat keuangan', desc: 'Omzet, laba, metode bayar', icon: Wallet },
              { to: '/owner/akun', label: 'Akun & audit', desc: 'Akses, cadangan, aktivitas', icon: Users },
            ].map((a) => (
              <Link key={a.to} to={a.to} className="flex items-center justify-between gap-3 px-1 py-2.5 transition hover:text-brand-600">
                <div className="flex items-center gap-3"><a.icon size={18} className="text-brand-500" /><div><p className="text-sm font-semibold text-slate-700">{a.label}</p><p className="text-xs text-slate-400">{a.desc}</p></div></div>
                <ArrowRight size={16} className="text-brand-500" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
