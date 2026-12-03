import { Camera, Crown, LayoutDashboard, Megaphone, Ticket, Search, Star, ImagePlus, Award, Truck, CalendarCog, Palette, Gavel, ChartNoAxesCombined, Wallet, Users, LogOut, RotateCcw, Menu, X, Package, MoreHorizontal, Home, Images, CreditCard, LayoutGrid, Download, FlaskConical } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { Badge, Button, ConfirmDialog, Select } from './ui'
import { RoleSwitcher } from './RoleSwitcher'
import type { Role } from '../types'

export const NAV: Record<Role, { to: string; label: string; icon: ReactNode }[]> = {
  PUBLIC: [
    { to: '/public/status', label: 'Cek Status', icon: <Search size={18} /> },
    { to: '/public/daftar', label: 'Daftar', icon: <Ticket size={20} /> },
    { to: '/public/testimoni', label: 'Testimoni', icon: <Star size={18} /> },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { to: '/admin/verifikasi', label: 'Verifikasi Pendaftar', icon: <ImagePlus size={18} /> },
    { to: '/admin/manual', label: 'Input Manual WA/DM', icon: <Users size={18} /> },
    { to: '/admin/aset', label: 'Aset Peserta', icon: <Camera size={18} /> },
    { to: '/admin/pemenang', label: 'Aset Pemenang', icon: <Award size={18} /> },
    { to: '/admin/aset-semua', label: 'Generate Semua Aset', icon: <Package size={18} /> },
    { to: '/admin/publikasi', label: 'Publikasi SOP', icon: <Megaphone size={18} /> },
    { to: '/admin/pengiriman', label: 'Pengiriman Hadiah', icon: <Truck size={18} /> },
  ],
  OWNER: [
    { to: '/owner/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { to: '/owner/event', label: 'Manajemen Event', icon: <CalendarCog size={18} /> },
    { to: '/owner/template', label: 'Template Designer', icon: <Palette size={18} /> },
    { to: '/owner/penjurian', label: 'Panel Penjurian', icon: <Gavel size={18} /> },
    { to: '/owner/histori', label: 'Histori Event', icon: <ChartNoAxesCombined size={18} /> },
    { to: '/owner/keuangan', label: 'Keuangan', icon: <Wallet size={18} /> },
    { to: '/owner/akun', label: 'Akun & Audit', icon: <Users size={18} /> },
    { to: '/owner/hadiah', label: 'Daftar Hadiah', icon: <Crown size={18} /> },
    { to: '/owner/paket', label: 'Paket Pendaftaran', icon: <Package size={18} /> },
    { to: '/owner/pembayaran', label: 'Metode Pembayaran', icon: <CreditCard size={18} /> },
    { to: '/owner/kupon', label: 'Kupon & Voucher', icon: <Ticket size={18} /> },
    { to: '/owner/pengumuman', label: 'Pengumuman', icon: <Megaphone size={18} /> },
    { to: '/owner/konten', label: 'Konten Beranda', icon: <LayoutGrid size={18} /> },
    { to: '/owner/ekspor', label: 'Ekspor & Cadangan', icon: <Download size={18} /> },
    { to: '/owner/laporan-uji', label: 'Laporan Uji', icon: <FlaskConical size={18} /> },
  ],
}

export const roleHome: Record<Role, string> = {
  PUBLIC: '/public/daftar',
  ADMIN: '/admin/dashboard',
  OWNER: '/owner/dashboard',
}

const roleLabel: Record<Role, string> = { PUBLIC: 'Publik', ADMIN: 'Admin', OWNER: 'Owner' }

const shortLabel: Record<string, string> = {
  'Beranda Event': 'Beranda',
  'Daftar & Klaim Kupon': 'Daftar',
  Daftar: 'Daftar',
  'Cek Status': 'Status',
  Testimoni: 'Testimoni',
  'Galeri Peserta': 'Galeri',
  'Pemenang & Sertifikat': 'Pemenang',
  Dashboard: 'Beranda',
  'Verifikasi Pendaftar': 'Verifikasi',
  'Input Manual WA/DM': 'Manual',
  'Aset Peserta': 'Aset',
  'Aset Pemenang': 'Pemenang',
  'Generate Semua Aset': 'Generate',
  'Publikasi SOP': 'Publikasi',
  'Pengiriman Hadiah': 'Kirim',
  'Manajemen Event': 'Event',
  'Template Designer': 'Template',
  'Panel Penjurian': 'Juri',
  'Histori & Keuangan': 'Histori',
  'Akun & Audit': 'Akun',
  'Daftar Hadiah': 'Hadiah',
  'Paket Pendaftaran': 'Paket',
  'Metode Pembayaran': 'Bayar',
  'Kupon & Voucher': 'Kupon',
  Pengumuman: 'Umum',
  'Konten Beranda': 'Konten',
  'Ekspor & Cadangan': 'Ekspor',
  'Laporan Uji': 'Uji',
}

/** Menu tambahan di lembar "Lainnya" (di luar 3 tab utama nav bawah). */
const extraNav: Record<Role, { to: string; label: string; icon: ReactNode }[]> = {
  PUBLIC: [
    { to: '/public/beranda', label: 'Beranda Event', icon: <Home size={18} /> },
    { to: '/public/galeri', label: 'Galeri Peserta', icon: <Images size={18} /> },
    { to: '/public/pemenang', label: 'Pemenang & Sertifikat', icon: <Award size={18} /> },
  ],
  ADMIN: NAV.ADMIN.slice(3),
  OWNER: NAV.OWNER.slice(3),
}

export function Layout({ children }: { children: ReactNode }) {
  const { state, storageError, setRole, logout, resetData, setActiveEvent } = useStore()
  const location = useLocation()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const role = state.currentRole
  const nav = NAV[role]
  const openEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const activeLabel = nav.find((n) => location.pathname.startsWith(n.to))?.label ?? 'Dashboard'
  const signedIn = state.currentUser !== null
  const bottomNav = nav.slice(0, 3)
  const sheetNav = extraNav[role]

  const switchRole = (next: Role) => {
    setRole(next)
    setMobileOpen(false)
    setSheetOpen(false)
    navigate(roleHome[next])
  }

  const handleLogout = () => {
    logout()
    setSheetOpen(false)
    setMobileOpen(false)
    navigate('/login')
  }

  const eventPicker = (
    <Select
      aria-label="Pilih event"
      value={openEvent?.id ?? ''}
      onChange={(e) => setActiveEvent(Number(e.target.value))}
      className="w-32 sm:w-44"
    >
      {state.events.map((e) => (
        <option key={e.id} value={e.id}>Event Ke-{e.eventNumber} · {e.status.replace(/_/g, ' ')}</option>
      ))}
    </Select>
  )

  return (
    <div className="flex min-h-screen bg-[var(--canvas)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">Lewati navigasi</a>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed z-40 flex h-full w-[260px] flex-col border-r border-[var(--line)] bg-white text-slate-600 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 text-white">
              <Camera size={21} strokeWidth={2.4} />
            </div>
            <div>
              <p className="font-display text-sm font-bold leading-tight text-slate-900">Laksha Tuah</p>
              <p className="text-[10px] tracking-[0.18em] text-brand-300">Contest Studio</p>
            </div>
          </div>
          <button className="lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Tutup menu"><X size={18} /></button>
        </div>

        <div className="mx-4 mb-4 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3">
          <p className="text-[10px] font-semibold text-slate-400">Sedang dikelola</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900">{openEvent?.title ?? '-'}</p>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone={role === 'OWNER' ? 'amber' : role === 'ADMIN' ? 'blue' : 'green'}>
              {role === 'OWNER' && <Crown size={11} />}{roleLabel[role]}
            </Badge>
            <span className="text-[11px] text-slate-400">{openEvent?.status.replace(/_/g, ' ')}</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          <p className="px-3 pb-2 pt-1 text-[10px] font-semibold text-slate-500">Menu {roleLabel[role]}</p>
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
            >
              {item.icon}{item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[var(--line)] p-3">
          <p className="px-2 pb-2 text-[10px] font-semibold text-slate-500">Pindah ruang</p>
          <RoleSwitcher role={role} onChange={switchRole} />
          <button onClick={() => setResetOpen(true)} className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-900">
            <RotateCcw size={13} /> Reset data demo
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className={`sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-xl ${role === 'PUBLIC' ? 'h-14' : 'h-16 md:px-7'}`}>
          {role === 'PUBLIC' ? (
            <>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-white"><Camera size={19} strokeWidth={2.3} /></span>
                <div className="leading-tight">
                  <p className="text-[9px] font-bold tracking-[0.18em] text-brand-600">Laksha Tuah</p>
                  <h1 className="font-display text-sm font-bold text-slate-900">Photo Contest</h1>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  {openEvent?.status === 'OPEN' ? 'Pendaftaran dibuka' : 'Event'}
                </span>
                {eventPicker}
              </div>
            </>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Buka menu"><Menu size={22} /></button>
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Laksha Tuah Studio</p>
                  <h1 className="truncate font-display text-base font-bold text-slate-900 md:text-lg">{activeLabel}</h1>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {eventPicker}
                <div className="hidden max-w-40 items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600 sm:flex">
                  <span className="truncate">{state.currentUser?.name ?? 'Tamu Publik'}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={handleLogout} title="Keluar" aria-label="Keluar">
                  <LogOut size={15} />
                </Button>
              </div>
            </>
          )}
        </header>
        {storageError && (
          <div role="alert" className="mx-3 mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 lg:mx-7">
            {storageError}
          </div>
        )}
        <main id="main" className={`animate-in flex-1 ${role === 'PUBLIC' && location.pathname === '/public/daftar' ? 'p-0' : 'p-4 md:p-7'}`}>{children}</main>

        {/* Nav bawah: in-flow (shrink-0), BUKAN overlay fixed — tidak pernah menutupi konten. */}
        <nav className="nav-glass shrink-0 px-2 pb-[env(safe-area-inset-bottom,0px)] pt-1 lg:hidden" aria-label="Navigasi utama">
          <div className="mx-auto flex max-w-md items-center justify-around">
            {bottomNav.map((item) => {
              const primary = role === 'PUBLIC' && item.label === 'Daftar' && location.pathname === item.to
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="app-press flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1"
                >
                  {({ isActive }) => (
                    <>
                      <span className={`flex h-8 w-10 items-center justify-center rounded-lg transition ${primary ? 'bg-brand-500 text-white' : isActive ? 'bg-brand-50 text-brand-600' : 'text-slate-400'}`}>{item.icon}</span>
                      <span className={`max-w-full truncate text-[9px] font-semibold ${isActive || primary ? 'text-brand-600' : 'text-slate-500'}`}>{shortLabel[item.label] ?? item.label}</span>
                    </>
                  )}
                </NavLink>
              )
            })}
            <button type="button" onClick={() => setSheetOpen(true)} aria-expanded={sheetOpen} aria-label="Menu lainnya" className="app-press flex min-w-0 flex-1 flex-col items-center gap-0.5 py-1">
              <span className={`flex h-8 w-10 items-center justify-center rounded-lg transition ${sheetOpen ? 'bg-brand-50 text-brand-600' : 'text-slate-400'}`}><MoreHorizontal size={18} /></span>
              <span className={`max-w-full truncate text-[9px] font-semibold ${sheetOpen ? 'text-brand-600' : 'text-slate-500'}`}>Lainnya</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Lembar "Lainnya": ringkas, muat 390x844 tanpa scroll internal. */}
      {sheetOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu lainnya">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setSheetOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[100dvh] rounded-t-2xl border-t border-[var(--line)] bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-2 shadow-2xl">
            <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-slate-200" />
            <div className="flex items-center justify-between py-1">
              <p className="text-sm font-bold text-slate-900">Lainnya</p>
              <button onClick={() => setSheetOpen(false)} aria-label="Tutup menu lainnya" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div>
              {sheetNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSheetOpen(false)}
                  className={({ isActive }) => `flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50'}`}
                >
                  <span className="text-brand-600">{item.icon}</span>
                  {item.label}
                </NavLink>
              ))}
            </div>
            {signedIn && state.currentUser && (
              <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold leading-snug text-slate-900">{state.currentUser.name}</p>
                  <p className="break-all text-[11px] leading-snug text-slate-500">{state.currentUser.email}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{roleLabel[role]} · sesi aktif</p>
                </div>
                <div className="mt-2">
                  <p className="mb-1.5 text-[10px] font-semibold text-slate-500">Pindah ruang</p>
                  <RoleSwitcher role={role} onChange={switchRole} />
                </div>
                <button onClick={handleLogout} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-slate-600 ring-1 ring-[var(--line)] hover:text-rose-600">
                  <LogOut size={13} /> Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset data demo?"
        message="Seluruh pendaftar, pemenang, kupon, dan pengaturan akan kembali ke data awal. Tindakan ini tidak bisa dibatalkan."
        confirmLabel="Ya, reset"
        danger
        onConfirm={() => { resetData(); navigate(roleHome[role]) }}
      />
    </div>
  )
}
