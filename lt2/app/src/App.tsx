import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { lazy, Suspense, useEffect } from 'react'
import { Camera } from 'lucide-react'
import { StoreProvider, useStore } from './store/store'
import { isGasSessionValid } from './lib/gas'
import { prefetchContextFromNavigator, scheduleHeavyChunkPrefetch } from './lib/prefetch'
import { ToastProvider } from './components/ui'
import { RefreshingPill } from './components/StatSkeleton'
import { Layout, roleHome } from './components/Layout'
import { AttentionWatcher } from './components/attention'
import { Login } from './features/Login'
import { Beranda } from './features/public/Beranda'
import { Daftar } from './features/public/Daftar'
import { Status } from './features/public/Status'
import { Galeri } from './features/public/Galeri'
import { Pemenang } from './features/public/Pemenang'
import { Testimoni } from './features/public/Testimoni'
import { Privasi, Syarat } from './features/public/Legal'

// Rute Admin/Owner dimuat lazy (percepatan muat 2026-12-11): pengunjung
// publik tidak lagi mengunduh halaman staf + mesin desain
// (Fabric/ag-psd/JSZip) di bundle utama.
const AdminDashboard = lazy(() => import('./features/admin/Dashboard').then((m) => ({ default: m.Dashboard })))
const Verifikasi = lazy(() => import('./features/admin/Verifikasi').then((m) => ({ default: m.Verifikasi })))
const Manual = lazy(() => import('./features/admin/Manual').then((m) => ({ default: m.Manual })))
const AsetPeserta = lazy(() => import('./features/admin/AsetPeserta').then((m) => ({ default: m.AsetPeserta })))
const AsetPemenang = lazy(() => import('./features/admin/AsetPemenang').then((m) => ({ default: m.AsetPemenang })))
const AsetSemua = lazy(() => import('./features/admin/AsetSemua').then((m) => ({ default: m.AsetSemua })))
const Publikasi = lazy(() => import('./features/admin/Publikasi').then((m) => ({ default: m.Publikasi })))
const Pengiriman = lazy(() => import('./features/admin/Pengiriman').then((m) => ({ default: m.Pengiriman })))
const OwnerDashboard = lazy(() => import('./features/owner/Dashboard').then((m) => ({ default: m.Dashboard })))
const Event = lazy(() => import('./features/owner/Event').then((m) => ({ default: m.Event })))
const Hadiah = lazy(() => import('./features/owner/Hadiah').then((m) => ({ default: m.Hadiah })))
const Paket = lazy(() => import('./features/owner/Paket').then((m) => ({ default: m.Paket })))
const Pembayaran = lazy(() => import('./features/owner/Pembayaran').then((m) => ({ default: m.Pembayaran })))
const Kupon = lazy(() => import('./features/owner/Kupon').then((m) => ({ default: m.Kupon })))
const Pengumuman = lazy(() => import('./features/owner/Pengumuman').then((m) => ({ default: m.Pengumuman })))
const Konten = lazy(() => import('./features/owner/Konten').then((m) => ({ default: m.Konten })))
const Template = lazy(() => import('./features/owner/Template').then((m) => ({ default: m.Template })))
const Font = lazy(() => import('./features/owner/Font').then((m) => ({ default: m.Font })))
const Penjurian = lazy(() => import('./features/owner/Penjurian').then((m) => ({ default: m.Penjurian })))
const Histori = lazy(() => import('./features/owner/Histori').then((m) => ({ default: m.Histori })))
const Keuangan = lazy(() => import('./features/owner/Keuangan').then((m) => ({ default: m.Keuangan })))
const LaporanKeuangan = lazy(() => import('./features/owner/LaporanKeuangan').then((m) => ({ default: m.LaporanKeuangan })))
const Ekspor = lazy(() => import('./features/owner/Ekspor').then((m) => ({ default: m.Ekspor })))
const LaporanUji = lazy(() => import('./features/owner/LaporanUji').then((m) => ({ default: m.LaporanUji })))
const Akun = lazy(() => import('./features/owner/Akun').then((m) => ({ default: m.Akun })))
const Setup = lazy(() => import('./features/owner/Setup').then((m) => ({ default: m.Setup })))

/**
 * Gerbang rute staf (perilaku ASLI live): area Admin/Owner hanya terbuka
 * dengan sesi login. Tanpa sesi → layar login; Admin yang membuka area
 * Owner diarahkan ke area Admin. Di Pages tidak ada penegakan server —
 * gerbang ini client-side saja (catatan ccab4ea).
 *
 * Bentuk sesi mengikuti store lt2 (bukan token live): pengguna staf yang
 * masuk lewat login tercatat di state.currentUser dan punya entri di
 * state.sessions — lokal lewat loginStaff (kata sandi terverifikasi),
 * mode GAS lewat gasLogin (server). Pindah peran demo (setRole /
 * RoleSwitcher) TIDAK membuat sesi, jadi tamu yang membuka /admin/* atau
 * /owner/* langsung — lewat URL maupun pengalih peran — dilempar ke
 * /login dan tidak melihat konten staf. Berlaku di kedua mode karena
 * kedua jalur login sama-sama mencatat sesi.
 */
export function RequireStaff({ role, children }: { role: 'ADMIN' | 'OWNER'; children: ReactNode }) {
  const { state, gasEnabled, gasLogout } = useStore()
  const user = state.currentUser
  const hasSession = user !== null && (state.sessions ?? []).some((s) => s.userId === user.id)
  // MA-3: di mode GAS, token sesi 24 jam juga harus belum kedaluwarsa —
  // layar staf tidak boleh dirender dari cache bila token sudah mati.
  // Sesi kedaluwarsa dibersihkan supaya Login tidak menampilkan
  // "Anda sudah masuk" dari state lokal yang basi.
  const gasSessionOk = !gasEnabled || isGasSessionValid()
  useEffect(() => {
    if (gasEnabled && !gasSessionOk && hasSession) gasLogout()
  }, [gasEnabled, gasSessionOk, hasSession, gasLogout])
  if (!hasSession || !gasSessionOk) return <Navigate to="/login" replace />
  if (role === 'OWNER' && user?.role !== 'OWNER') return <Navigate to="/admin/dashboard" replace />
  return <>{children}</>
}

/**
 * Gerbang hidrasi GAS level-aplikasi: dalam mode GAS, state lokal hanya
 * boleh tampil sebelum hidrasi selesai bila cache-first layak (penanda
 * hidrasi sukses cocok dengan sesi — lihat store); selain itu tampilkan
 * layar loading sampai `gasStatus` menjadi `ready`/`error`.
 * Tanpa ini, Beranda dan halaman publik lain sempat menampilkan data seed
 * lokal sekilas saat load pertama (dulu Event Ke-3 demo; kini seed lokal
 * Event Ke-1 yang bisa berbeda dari data Sheets). Bila hidrasi gagal,
 * rute tetap dirender (halaman masing-masing menampilkan layar error +
 * tombol coba lagi, mis. Daftar).
 *
 * Ini SATU-SATUNYA layar loading aplikasi — layar loading awal live
 * ("Memuat data dari server…", berbasis react-query `loading`) TIDAK
 * dipakai di Pages: seed server & react-query tidak ada; hidrasi dari
 * GAS/localStorage sudah ditangani StoreProvider.
 */
export function GasHydrationGate({ children }: { children: ReactNode }) {
  const { gasEnabled, gasStatus, gasRefreshing } = useStore()
  if (gasEnabled && gasStatus === 'loading') {
    // Layar loading PERSIS artefak webapp (client/src/App.tsx):
    // ubin kamera marun + judul + "Memuat data dari server…".
    // (w-13 artefak = 52px; Tailwind v3 di sini memakai w-[52px].)
    return (
      <div className="animate-fade flex h-dvh flex-col items-center justify-center gap-3 bg-[var(--canvas)] p-6 text-center">
        <span className="rounded-2xl flex h-16 w-[52px] items-center justify-center bg-brand-700 text-white shadow-[0_14px_28px_-10px_rgba(94,20,46,0.6)]">
          <Camera size={26} />
        </span>
        <p className="font-display text-base font-bold text-slate-900">Laksha Tuah Photo Contest</p>
        <p className="text-sm text-slate-500">Memuat data dari server…</p>
      </div>
    )
  }
  // Cache-first / hidrasi ulang: halaman tetap tampil, penanda kecil
  // melayang di bawah (di atas nav bawah) selama data disegarkan di latar.
  return (
    <>
      {children}
      {gasEnabled && gasRefreshing && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center">
          <RefreshingPill />
        </div>
      )}
    </>
  )
}

/** Penanda muat chunk rute staf (lazy) — tile kamera yang sama dengan splash. */
function RouteLoading() {
  return (
    <div className="animate-fade flex min-h-[50dvh] flex-col items-center justify-center gap-3 p-6 text-center">
      <span className="rounded-2xl flex h-16 w-[52px] items-center justify-center bg-brand-700 text-white shadow-[0_14px_28px_-10px_rgba(94,20,46,0.6)]">
        <Camera size={26} />
      </span>
      <p className="text-sm text-slate-500">Memuat halaman…</p>
    </div>
  )
}

function RoleRoutes() {
  const { state, gasStatus } = useStore()
  const role = state.currentRole
  // Prefetch chunk berat (Template Designer + Aset + mesin desain) saat
  // idle, hanya staf dan hanya setelah aplikasi tampil (hidrasi tidak
  // lagi memblokir) — klik pertama ke halaman itu jadi seketika.
  // Publik/hemat-data/2g tidak prefetch (lihat lib/prefetch.ts).
  useEffect(() => {
    if (gasStatus === 'loading') return
    return scheduleHeavyChunkPrefetch(prefetchContextFromNavigator(role), {
      loaders: [
        () => import('./features/owner/Template'),
        () => import('./features/admin/AsetSemua'),
        () => import('./lib/assetGenerator'),
      ],
    })
  }, [role, gasStatus])
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Navigate to={roleHome[role]} replace />} />
      <Route path="/public/*" element={<Layout><Routes>
        <Route path="beranda" element={<Beranda />} />
        <Route path="daftar" element={<Daftar />} />
        <Route path="status" element={<Status />} />
        <Route path="galeri" element={<Galeri />} />
        <Route path="pemenang" element={<Pemenang />} />
        <Route path="testimoni" element={<Testimoni />} />
        <Route path="privasi" element={<Privasi />} />
        <Route path="syarat" element={<Syarat />} />
        <Route path="*" element={<Navigate to="beranda" replace />} />
      </Routes></Layout>} />
      <Route path="/admin/*" element={<RequireStaff role="ADMIN"><Layout><Suspense fallback={<RouteLoading />}><Routes>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="verifikasi" element={<Verifikasi />} />
        <Route path="manual" element={<Manual />} />
        <Route path="aset" element={<AsetPeserta />} />
        <Route path="pemenang" element={<AsetPemenang />} />
        <Route path="aset-semua" element={<AsetSemua />} />
        <Route path="publikasi" element={<Publikasi />} />
        <Route path="pengiriman" element={<Pengiriman />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></Suspense></Layout></RequireStaff>} />
      <Route path="/owner/*" element={<RequireStaff role="OWNER"><Layout><Suspense fallback={<RouteLoading />}><Routes>
        <Route path="dashboard" element={<OwnerDashboard />} />
        <Route path="event" element={<Event />} />
        <Route path="hadiah" element={<Hadiah />} />
        <Route path="paket" element={<Paket />} />
        <Route path="pembayaran" element={<Pembayaran />} />
        <Route path="kupon" element={<Kupon />} />
        <Route path="pengumuman" element={<Pengumuman />} />
        <Route path="konten" element={<Konten />} />
        <Route path="template" element={<Template />} />
        <Route path="font" element={<Font />} />
        <Route path="penjurian" element={<Penjurian />} />
        <Route path="histori" element={<Histori />} />
        <Route path="keuangan" element={<Keuangan />} />
        <Route path="laporan-keuangan" element={<LaporanKeuangan />} />
        <Route path="ekspor" element={<Ekspor />} />
        <Route path="laporan-uji" element={<LaporanUji />} />
        <Route path="akun" element={<Akun />} />
        <Route path="setup" element={<Setup />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></Suspense></Layout></RequireStaff>} />
      <Route path="*" element={<Navigate to={roleHome[role]} replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <HashRouter>
          <AttentionWatcher />
          <GasHydrationGate>
            <RoleRoutes />
          </GasHydrationGate>
        </HashRouter>
      </ToastProvider>
    </StoreProvider>
  )
}
