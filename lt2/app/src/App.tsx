import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { Camera } from 'lucide-react'
import { StoreProvider, useStore } from './store/store'
import { isGasSessionValid } from './lib/gas'
import { ToastProvider } from './components/ui'
import { Layout, roleHome } from './components/Layout'
import { Login } from './features/Login'
import { Beranda } from './features/public/Beranda'
import { Daftar } from './features/public/Daftar'
import { Status } from './features/public/Status'
import { Galeri } from './features/public/Galeri'
import { Pemenang } from './features/public/Pemenang'
import { Testimoni } from './features/public/Testimoni'
import { Dashboard as AdminDashboard } from './features/admin/Dashboard'
import { Verifikasi } from './features/admin/Verifikasi'
import { Manual } from './features/admin/Manual'
import { AsetPeserta } from './features/admin/AsetPeserta'
import { AsetPemenang } from './features/admin/AsetPemenang'
import { AsetSemua } from './features/admin/AsetSemua'
import { Publikasi } from './features/admin/Publikasi'
import { Pengiriman } from './features/admin/Pengiriman'
import { Dashboard as OwnerDashboard } from './features/owner/Dashboard'
import { Event } from './features/owner/Event'
import { Hadiah } from './features/owner/Hadiah'
import { Paket } from './features/owner/Paket'
import { Pembayaran } from './features/owner/Pembayaran'
import { Kupon } from './features/owner/Kupon'
import { Pengumuman } from './features/owner/Pengumuman'
import { Konten } from './features/owner/Konten'
import { Template } from './features/owner/Template'
import { Font } from './features/owner/Font'
import { Penjurian } from './features/owner/Penjurian'
import { Histori } from './features/owner/Histori'
import { Keuangan } from './features/owner/Keuangan'
import { LaporanKeuangan } from './features/owner/LaporanKeuangan'
import { Ekspor } from './features/owner/Ekspor'
import { LaporanUji } from './features/owner/LaporanUji'
import { Akun } from './features/owner/Akun'
import { Setup } from './features/owner/Setup'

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
 * Gerbang hidrasi GAS level-aplikasi: dalam mode GAS, jangan pernah
 * menampilkan state lokal (seed/cache) sebelum hidrasi pertama selesai —
 * tampilkan layar loading sampai `gasStatus` menjadi `ready`/`error`.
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
  const { gasEnabled, gasStatus } = useStore()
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
  return <>{children}</>
}

function RoleRoutes() {
  const { state } = useStore()
  const role = state.currentRole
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
        <Route path="*" element={<Navigate to="beranda" replace />} />
      </Routes></Layout>} />
      <Route path="/admin/*" element={<RequireStaff role="ADMIN"><Layout><Routes>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="verifikasi" element={<Verifikasi />} />
        <Route path="manual" element={<Manual />} />
        <Route path="aset" element={<AsetPeserta />} />
        <Route path="pemenang" element={<AsetPemenang />} />
        <Route path="aset-semua" element={<AsetSemua />} />
        <Route path="publikasi" element={<Publikasi />} />
        <Route path="pengiriman" element={<Pengiriman />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></Layout></RequireStaff>} />
      <Route path="/owner/*" element={<RequireStaff role="OWNER"><Layout><Routes>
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
      </Routes></Layout></RequireStaff>} />
      <Route path="*" element={<Navigate to={roleHome[role]} replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <HashRouter>
          <GasHydrationGate>
            <RoleRoutes />
          </GasHydrationGate>
        </HashRouter>
      </ToastProvider>
    </StoreProvider>
  )
}
