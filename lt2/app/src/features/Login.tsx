import { Camera, Crown, ShieldCheck, UserRound, ArrowRight, LogOut, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { Button, Card, Input, useToast } from '../components/ui'
import { roleHome } from '../components/Layout'
import { hashPassword } from '../lib/hash'
import { uid } from '../lib/utils'
import type { Role, StaffUser } from '../types'

const roleLabel: Record<Exclude<Role, 'PUBLIC'>, string> = { ADMIN: 'Admin', OWNER: 'Owner' }

export function Login() {
  const { state, loginStaff, setRole, logout, saveStaffUser, verifyRecoveryCode, gasEnabled, gasLogin, gasSetupOwner, gasResetPasswordWithCode } = useStore()
  const navigate = useNavigate()
  const toast = useToast()

  const staffUsers = state.staffUsers ?? []
  const primaryOwner = staffUsers.find((u) => u.isPrimaryOwner) ?? staffUsers.find((u) => u.role === 'OWNER')
  // First-run: belum ada Owner, atau Owner utama belum punya kata sandi.
  // Tidak ada kata sandi default di mana pun — Owner mengaturnya di sini.
  // Mode GAS: GAS tidak pernah mengirim hash kata sandi, jadi "belum punya
  // kata sandi" tidak bisa dideteksi dari state — setup hanya bila belum
  // ada akun staf sama sekali; selebihnya lewat form login (server yang
  // memutuskan apakah akun sudah punya kata sandi).
  const needsSetup = gasEnabled ? staffUsers.length === 0 : (!primaryOwner || !primaryOwner.passwordHash)

  const [mode, setMode] = useState<'login' | 'forgot'>(needsSetup ? 'login' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  // Setup Owner pertama.
  const [setupName, setSetupName] = useState('')
  const [setupEmail, setSetupEmail] = useState('')
  const [setupPass, setSetupPass] = useState('')
  const [setupRetype, setSetupRetype] = useState('')

  // Lupa kata sandi (kode pemulihan diterbitkan Owner yang sedang masuk).
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotCode, setForgotCode] = useState('')
  const [forgotPass, setForgotPass] = useState('')
  const [forgotRetype, setForgotRetype] = useState('')

  const goHome = (role: Role) => navigate(roleHome[role])

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!gasEnabled) {
      const res = loginStaff(email.trim(), password)
      if (!res.ok) { setError(res.message); return }
      const user = staffUsers.find((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase())
      toast(res.message)
      goHome((user?.role ?? 'ADMIN') as Role)
      return
    }
    void (async () => {
      const res = await gasLogin(email.trim(), password)
      if (!res.ok) { setError(res.message); return }
      toast(res.message)
      goHome((res.role ?? 'ADMIN') as Role)
    })()
  }

  const handleSetup = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (setupPass.length < 8) { setError('Kata sandi minimal 8 karakter.'); return }
    if (setupPass !== setupRetype) { setError('Kata sandi baru dan ulangan tidak sama.'); return }
    if (gasEnabled) {
      // Mode GAS: Owner pertama dibuat di server (setupOwner), lalu login.
      void (async () => {
        const res = await gasSetupOwner(
          setupName.trim() || primaryOwner?.name || '',
          setupEmail.trim() || primaryOwner?.email || '',
          setupPass,
        )
        if (!res.ok) { setError(res.message); return }
        const login = await gasLogin(setupEmail.trim() || primaryOwner?.email || '', setupPass)
        if (!login.ok) { setError(login.message); return }
        toast('Kata sandi Owner berhasil diatur. Selamat datang.')
        goHome('OWNER')
      })()
      return
    }
    let owner: StaffUser
    if (primaryOwner) {
      owner = { ...primaryOwner, passwordHash: hashPassword(setupPass) }
    } else {
      if (!setupName.trim()) { setError('Nama Owner wajib diisi.'); return }
      if (!/^\S+@\S+\.\S+$/.test(setupEmail.trim())) { setError('Email Owner tidak valid.'); return }
      owner = {
        id: uid('usr'), name: setupName.trim(), email: setupEmail.trim(), role: 'OWNER',
        passwordHash: hashPassword(setupPass), active: true, isPrimaryOwner: true,
        recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
      }
    }
    saveStaffUser(owner)
    const res = loginStaff(owner.email, setupPass)
    if (!res.ok) { setError(res.message); return }
    toast('Kata sandi Owner berhasil diatur. Selamat datang.')
    goHome('OWNER')
  }

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (forgotPass.length < 8) { setError('Kata sandi baru minimal 8 karakter.'); return }
    if (forgotPass !== forgotRetype) { setError('Kata sandi baru dan ulangan tidak sama.'); return }
    if (gasEnabled) {
      // Mode GAS: kode diverifikasi + kata sandi direset di server sekaligus.
      void (async () => {
        const res = await gasResetPasswordWithCode(forgotEmail.trim(), forgotCode, forgotPass)
        if (!res.ok) { setError(res.message); return }
        setInfo('Kata sandi baru berhasil diatur. Silakan masuk dengan kata sandi baru.')
        setEmail(forgotEmail.trim())
        setPassword('')
        setMode('login')
      })()
      return
    }
    const user = staffUsers.find((u) => u.email.trim().toLowerCase() === forgotEmail.trim().toLowerCase())
    if (!user) { setError('Email tidak ditemukan di akun staf.'); return }
    const res = verifyRecoveryCode(user.id, forgotCode)
    if (!res.ok) { setError(res.message); return }
    // Kode benar dan sudah dibakar (sekali pakai) — atur kata sandi baru.
    saveStaffUser({ ...user, passwordHash: hashPassword(forgotPass) })
    setInfo('Kata sandi baru berhasil diatur. Silakan masuk dengan kata sandi baru.')
    setEmail(user.email)
    setPassword('')
    setMode('login')
  }

  const currentUser = state.currentUser

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--canvas)] p-5">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-500 text-white">
            <Camera size={32} />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">Laksha Tuah Photo Contest Studio</h1>
          <p className="mt-2 text-sm text-slate-500">Masuk staf — Owner &amp; Admin</p>
        </div>

        {currentUser && (
          <Card dense className="mb-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                {currentUser.role === 'OWNER' ? <Crown size={20} /> : <ShieldCheck size={20} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold leading-snug text-slate-900">{currentUser.name}</p>
                <p className="break-all text-xs leading-snug text-slate-500">{currentUser.email}</p>
                <p className="mt-0.5 text-xs text-slate-400">{roleLabel[currentUser.role]} · sesi aktif</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" onClick={() => goHome(currentUser.role)}>Lanjut ke ruang kerja <ArrowRight size={15} /></Button>
              <Button variant="ghost" onClick={() => { logout(); setInfo('Anda sudah keluar.') }}><LogOut size={15} /> Keluar</Button>
            </div>
          </Card>
        )}

        {needsSetup ? (
          <Card>
            <h2 className="font-display text-lg font-bold text-slate-900">Atur kata sandi Owner</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-500">
              {primaryOwner
                ? `Owner ${primaryOwner.name} belum punya kata sandi. Atur kata sandi pertama — tidak ada kata sandi bawaan.`
                : 'Belum ada akun Owner. Buat akun Owner pertama — tidak ada kata sandi bawaan.'}
            </p>
            <form onSubmit={handleSetup} className="mt-4 space-y-3">
              {!primaryOwner && (
                <>
                  <Input label="Nama Owner" value={setupName} onChange={(e) => setSetupName(e.target.value)} placeholder="Nama lengkap Owner" required />
                  <Input label="Email Owner" type="email" value={setupEmail} onChange={(e) => setSetupEmail(e.target.value)} placeholder="owner@contoh.id" required />
                </>
              )}
              {primaryOwner && (
                <div className="rounded-xl bg-[var(--canvas)] p-3">
                  <p className="break-words text-sm font-semibold text-slate-900">{primaryOwner.name}</p>
                  <p className="break-all text-xs text-slate-500">{primaryOwner.email}</p>
                </div>
              )}
              <Input label="Kata sandi baru" type="password" value={setupPass} onChange={(e) => setSetupPass(e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" required />
              <Input label="Ulangi kata sandi baru" type="password" value={setupRetype} onChange={(e) => setSetupRetype(e.target.value)} placeholder="Ketik ulang kata sandi" autoComplete="new-password" required />
              {error && <p role="alert" className="text-xs font-medium text-rose-600">{error}</p>}
              <Button type="submit" className="w-full">Simpan kata sandi &amp; masuk</Button>
            </form>
          </Card>
        ) : mode === 'login' ? (
          <Card>
            <h2 className="font-display text-lg font-bold text-slate-900">Masuk staf</h2>
            <p className="mt-1 text-sm text-slate-500">Gunakan email dan kata sandi akun staf Anda.</p>
            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@contoh.id" autoComplete="email" required />
              <Input label="Kata sandi" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Kata sandi Anda" autoComplete="current-password" required />
              {error && <p role="alert" className="text-xs font-medium text-rose-600">{error}</p>}
              {info && <p role="status" className="text-xs font-medium text-emerald-700">{info}</p>}
              <Button type="submit" className="w-full">Masuk <ArrowRight size={15} /></Button>
            </form>
            <button type="button" onClick={() => { setMode('forgot'); setError('') }} className="mt-3 flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700">
              <KeyRound size={13} /> Lupa password
            </button>
          </Card>
        ) : (
          <Card>
            <h2 className="font-display text-lg font-bold text-slate-900">Lupa password</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-500">
              Minta kode pemulihan kepada Owner yang sedang masuk (Owner menerbitkannya dari halaman Akun &amp; Audit).
              Kode berbentuk XXXX-XXXX-XXXX-XXXX dan hanya berlaku sekali.
            </p>
            <form onSubmit={handleForgot} className="mt-4 space-y-3">
              <Input label="Email akun staf" type="email" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} placeholder="nama@contoh.id" autoComplete="email" required />
              <Input label="Kode pemulihan" value={forgotCode} onChange={(e) => setForgotCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="one-time-code" required />
              <Input label="Kata sandi baru" type="password" value={forgotPass} onChange={(e) => setForgotPass(e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" required />
              <Input label="Ulangi kata sandi baru" type="password" value={forgotRetype} onChange={(e) => setForgotRetype(e.target.value)} placeholder="Ketik ulang kata sandi" autoComplete="new-password" required />
              {error && <p role="alert" className="text-xs font-medium text-rose-600">{error}</p>}
              <Button type="submit" className="w-full">Atur kata sandi baru</Button>
            </form>
            <button type="button" onClick={() => { setMode('login'); setError('') }} className="mt-3 w-full text-center text-xs font-semibold text-brand-600 hover:text-brand-700">
              Kembali masuk
            </button>
          </Card>
        )}

        <button
          type="button"
          onClick={() => { setRole('PUBLIC'); navigate('/public/daftar') }}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-700"
        >
          <UserRound size={16} /> Masuk sebagai publik
        </button>
        <p className="mt-6 text-center text-xs text-slate-400">{gasEnabled ? 'Mode online · data tersimpan di Google Sheets (backend Apps Script)' : 'Prototype interaktif · data tersimpan di browser (localStorage)'}</p>
      </div>
    </div>
  )
}
