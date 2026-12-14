import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, Crown, KeyRound, Loader2, LogIn, ShieldCheck, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../store/store'
import { roleHome } from '../components/Layout'
import { Button, Input, RecoveryCodeDisplay, useToast } from '../components/ui'
import { renderGoogleLoginButton, shouldShowGoogleLogin } from '../lib/googleLogin'

/**
 * Layar masuk staf. Tiga keadaan:
 * 1. Setup pertama kali (belum ada akun staf yang punya password): Owner
 *    mengatur nama, email, dan kata sandinya SENDIRI — tidak ada
 *    kredensial bawaan di mana pun. Setelah setup, kode pemulihan sekali
 *    tampil ditunjukkan sebelum masuk ruang kerja.
 * 2. Login biasa: email + password akun staf yang dibuat Owner.
 * 3. Lupa kata sandi (khusus Owner): email + kode pemulihan sekali pakai →
 *    atur kata sandi baru, langsung masuk, dan kode pemulihan BARU
 *    ditunjukkan sekali (kode lama gugur). Akun Admin yang lupa password
 *    minta diatur ulang oleh Owner dari menu Akun.
 * Portal publik selalu terbuka tanpa login.
 */
export function Login() {
  const { state, gasEnabled, session, signIn, signInWithGoogle, setupOwner, recoverWithCode, gasAuthStatus } = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  // OM-16/C1: di mode GAS, ada/tidaknya Owner ditanyakan langsung ke
  // server (getAuthStatus, publik) — form setup pertama DISEMBUNYIKAN
  // bila Owner sudah ada. Tanpa ini, tamu selalu melihat form setup
  // walau Owner sudah dibuat (server lalu menolak setupOwner).
  // null = pengecekan masih berjalan (form belum ditampilkan).
  const [ownerExists, setOwnerExists] = useState<boolean | null>(null)
  // Client ID login Google dari server (getAuthStatus). Kosong = Owner
  // belum mengaturnya → tombol Google tidak ditampilkan sama sekali.
  const [googleClientId, setGoogleClientId] = useState('')
  useEffect(() => {
    if (!gasEnabled) return
    let cancelled = false
    void gasAuthStatus()
      .then((r) => { if (!cancelled) { setOwnerExists(r.ownerExists); setGoogleClientId(r.googleClientId) } })
      .catch(() => { if (!cancelled) setOwnerExists(false) })
    return () => { cancelled = true }
  }, [gasEnabled, gasAuthStatus])
  const staffUsers = state.staffUsers ?? []
  const primaryOwner = staffUsers.find((u) => u.isPrimaryOwner) ?? staffUsers.find((u) => u.role === 'OWNER')
  const needsSetup = gasEnabled
    ? ownerExists === false
    : (!primaryOwner || !primaryOwner.passwordHash)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'login' | 'recover' | 'recovered' | 'setupCode'>('login')
  const [recEmail, setRecEmail] = useState('')
  const [recCode, setRecCode] = useState('')
  const [recNewPw, setRecNewPw] = useState('')
  const [recConfirm, setRecConfirm] = useState('')
  const [freshCode, setFreshCode] = useState('')

  const submitSetup = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    // OM-16: minimum kata sandi disamakan dengan server (8 karakter).
    if (password.length < 8) { setError('Kata sandi minimal 8 karakter.'); return }
    if (password !== confirm) { setError('Konfirmasi kata sandi tidak sama.'); return }
    setBusy(true)
    const res = await setupOwner(name, email, password)
    setBusy(false)
    if (!res.ok) { setError(res.message); return }
    // Kode pemulihan diterbitkan sekali saat setup — tunjukkan SEBELUM
    // masuk ruang kerja, karena sesudah ini kode tidak bisa dilihat lagi.
    if (res.recoveryCode) {
      setFreshCode(res.recoveryCode)
      setMode('setupCode')
      return
    }
    toast(res.message)
    navigate(roleHome.OWNER)
  }

  const submitLogin = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    const res = await signIn(email, password)
    setBusy(false)
    if (!res.ok) { setError(res.message); return }
    toast(res.message)
    // Sesi baru saja disimpan store ke localStorage — baca perannya untuk
    // mengarahkan ke ruang kerja yang benar (Owner atau Admin).
    let role: 'OWNER' | 'ADMIN' = 'OWNER'
    try {
      const raw = localStorage.getItem('laksha.session')
      const parsed = raw ? (JSON.parse(raw) as { role?: string }) : null
      if (parsed?.role === 'ADMIN') role = 'ADMIN'
    } catch { /* abaikan */ }
    navigate(roleHome[role])
  }

  // Login dengan Google: tombol resmi GIS dirender hanya bila Owner
  // sudah mengisi Client ID (menu Akun). Credential ID token dikirim
  // ke server untuk diverifikasi — frontend tidak memutuskan sendiri.
  const googleButtonRef = useRef<HTMLDivElement | null>(null)
  const showGoogle = shouldShowGoogleLogin(googleClientId, gasEnabled) && !needsSetup && mode === 'login' && !session
  useEffect(() => {
    if (!showGoogle || !googleButtonRef.current) return
    let cancelled = false
    let cleanup: (() => void) | undefined
    void renderGoogleLoginButton(googleButtonRef.current, googleClientId, (credential) => {
      void (async () => {
        setError('')
        setBusy(true)
        const res = await signInWithGoogle(credential)
        setBusy(false)
        if (!res.ok) { setError(res.message); return }
        toast(res.message)
        let role: 'OWNER' | 'ADMIN' = 'OWNER'
        try {
          const raw = localStorage.getItem('laksha.session')
          const parsed = raw ? (JSON.parse(raw) as { role?: string }) : null
          if (parsed?.role === 'ADMIN') role = 'ADMIN'
        } catch { /* abaikan */ }
        navigate(roleHome[role])
      })()
    }).then((fn) => { if (cancelled) fn(); else cleanup = fn })
      .catch(() => { /* GIS gagal dimuat — login kata sandi tetap jalan */ })
    return () => { cancelled = true; cleanup?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showGoogle, googleClientId])

  const submitRecover = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    // OM-16: minimum kata sandi disamakan dengan server (8 karakter).
    if (recNewPw.length < 8) { setError('Kata sandi baru minimal 8 karakter.'); return }
    if (recNewPw !== recConfirm) { setError('Konfirmasi kata sandi baru tidak sama.'); return }
    setBusy(true)
    const res = await recoverWithCode(recEmail, recCode, recNewPw)
    setBusy(false)
    if (!res.ok) { setError(res.message); return }
    // Pemulihan berhasil: kode lama sudah gugur, kode BARU ditunjukkan
    // sekali di sini sebelum lanjut ke ruang kerja.
    if (res.recoveryCode) {
      setFreshCode(res.recoveryCode)
      setMode('recovered')
      return
    }
    toast(res.message)
    navigate(roleHome.OWNER)
  }

  const startRecover = () => {
    setError('')
    setRecEmail(email)
    setMode('recover')
  }

  return (
    <div className="animate-fade flex min-h-dvh items-center justify-center bg-[var(--canvas)] p-4">
      <div className="animate-page w-full max-w-md">
        <div className="mb-5 text-center">
          <div className="rounded-2xl mx-auto mb-3 flex h-14 w-12 items-center justify-center bg-brand-700 text-white shadow-[0_16px_32px_-12px_rgba(94,20,46,0.6)]">
            <Camera size={26} />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Laksha Tuah Photo Contest</h1>
          <p className="mt-1 text-sm text-slate-500">
            {needsSetup ? 'Satu langkah lagi: atur akun Owner pertama Anda.' : 'Masuk ke ruang kerja Admin / Owner.'}
          </p>
        </div>

        {session ? (
          <div className="card text-center">
            <p className="flex min-w-0 items-start justify-center gap-2 text-sm font-semibold text-slate-800">
              {session.role === 'OWNER' ? <Crown size={16} className="mt-0.5 shrink-0 text-gold-600" /> : <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />}
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">Anda sudah masuk sebagai {session.name}</span>
            </p>
            <p className="mt-1 break-words text-xs text-slate-500 [overflow-wrap:anywhere]">{session.email} · peran {session.role === 'OWNER' ? 'Owner' : 'Admin'}</p>
            <Button className="mt-4 w-full" onClick={() => navigate(roleHome[session.role])}>
              Buka ruang kerja <LogIn size={15} />
            </Button>
            <Link to="/public/beranda" className="btn btn-ghost mt-2 w-full">Ke portal publik</Link>
          </div>
        ) : gasEnabled && ownerExists === null ? (
          <div className="card text-center">
            <Loader2 size={20} className="mx-auto animate-spin text-brand-600" />
            <p className="mt-2 text-sm text-slate-500">Memeriksa status akun…</p>
          </div>
        ) : mode === 'setupCode' ? (
          <div className="card">
            <h2 className="font-display text-base font-bold text-slate-900">Akun Owner siap — simpan kode pemulihan ini</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Akun Owner Anda sudah jadi. Kode di bawah ini adalah satu-satunya jalan masuk bila suatu hari Anda lupa kata sandi.</p>
            <div className="mt-3">
              <RecoveryCodeDisplay
                code={freshCode}
                note="Simpan kode ini di tempat yang aman (catat / tangkapan layar). Kode ini TIDAK akan ditampilkan lagi — dan setiap kali kata sandi diganti, kode baru diterbitkan menggantikannya."
                doneLabel="Saya sudah menyimpannya — lanjut ke ruang kerja"
                onDone={() => {
                  toast('Akun Owner siap. Selamat datang!')
                  navigate(roleHome.OWNER)
                }}
              />
            </div>
          </div>
        ) : mode === 'recovered' ? (
          <div className="card">
            <h2 className="font-display text-base font-bold text-slate-900">Kata sandi berhasil direset — simpan kode baru ini</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">Anda sudah masuk sebagai Owner dengan kata sandi baru. Kode pemulihan lama sudah gugur — yang berlaku sekarang adalah kode baru di bawah ini.</p>
            <div className="mt-3">
              <RecoveryCodeDisplay
                code={freshCode}
                note="Simpan kode baru ini di tempat yang aman (catat / tangkapan layar). Kode ini TIDAK akan ditampilkan lagi. Kode lama Anda sudah tidak berlaku."
                doneLabel="Saya sudah menyimpannya — lanjut ke ruang kerja"
                onDone={() => navigate(roleHome.OWNER)}
              />
            </div>
          </div>
        ) : needsSetup ? (
          <form onSubmit={(e) => void submitSetup(e)} className="card space-y-3">
            <p className="flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-xs leading-relaxed text-gold-900">
              <KeyRound size={15} className="mt-0.5 shrink-0" />
              <span>Belum ada akun staf yang memiliki kata sandi. Atur kata sandi Owner Anda sendiri di sini — kata sandi ini hanya Anda yang tahu, dan akun Admin dibuat belakangan dari menu Akun oleh Owner.</span>
            </p>
            <Input label="Nama Owner" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama Anda" autoComplete="name" />
            <Input label="Email Owner" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@anda.id" autoComplete="email" />
            <Input label="Kata sandi baru" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" />
            <Input label="Ulangi password / PIN" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Ketik ulang password" autoComplete="new-password" />
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !name.trim() || !email.trim() || !password}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Crown size={15} />} Atur kata sandi & masuk sebagai Owner
            </Button>
          </form>
        ) : mode === 'recover' ? (
          <form onSubmit={(e) => void submitRecover(e)} className="card space-y-3">
            <p className="flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-xs leading-relaxed text-gold-900">
              <KeyRound size={15} className="mt-0.5 shrink-0" />
              <span>Masukkan email akun Owner dan kode pemulihan yang dulu Anda simpan. Bila kode cocok, Anda bisa langsung mengatur kata sandi baru — kode lama langsung gugur dan diganti kode baru.</span>
            </p>
            <Input label="Email akun Owner" type="email" value={recEmail} onChange={(e) => setRecEmail(e.target.value)} placeholder="email@anda.id" autoComplete="email" />
            <Input label="Kode pemulihan" value={recCode} onChange={(e) => setRecCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="one-time-code" />
            <Input label="Kata sandi baru" type="password" value={recNewPw} onChange={(e) => setRecNewPw(e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" />
            <Input label="Ulangi password / PIN baru" type="password" value={recConfirm} onChange={(e) => setRecConfirm(e.target.value)} placeholder="Ketik ulang kata sandi baru" autoComplete="new-password" />
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !recEmail.trim() || !recCode.trim() || !recNewPw}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Atur ulang kata sandi & masuk
            </Button>
            <button type="button" onClick={() => { setError(''); setMode('login') }} className="btn btn-ghost w-full">Kembali ke login</button>
            <p className="text-center text-[11px] leading-relaxed text-slate-400">
              Pemulihan dengan kode hanya untuk akun Owner. Akun Admin yang lupa password minta diatur ulang oleh Owner dari menu Akun.
            </p>
          </form>
        ) : (
          <form onSubmit={(e) => void submitLogin(e)} className="card space-y-3">
            {showGoogle && (
              <>
                <div ref={googleButtonRef} className="flex min-h-11 justify-center" aria-label="Masuk dengan Google" />
                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                  Masuk dengan akun Google yang emailnya terdaftar sebagai staf — atau pakai email dan kata sandi di bawah.
                </p>
                <div className="flex items-center gap-3" aria-hidden="true">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-[11px] font-semibold text-slate-400">atau</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
              </>
            )}
            <Input label="Email akun staf" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@anda.id" autoComplete="email" />
            <Input label="Kata sandi" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Kata sandi akun Anda" autoComplete="current-password" />
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !email.trim() || !password}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Masuk
            </Button>
            <button type="button" onClick={startRecover} className="w-full text-center text-xs font-semibold text-brand-700 underline-offset-2 transition hover:text-brand-800 hover:underline">
              Lupa kata sandi
            </button>
            <p className="text-center text-[11px] leading-relaxed text-slate-400">
              Akun Admin dibuat dan diatur kata sandinya oleh Owner dari menu Akun &amp; Audit.
            </p>
          </form>
        )}

        <Link to="/public/beranda" className="btn btn-ghost mt-3 w-full">
          <UserRound size={15} /> Buka portal publik (tanpa login)
        </Link>
        <p className="mt-4 text-center text-[11px] text-slate-400">Area publik — Beranda, Daftar, Cek Status, Galeri, Pemenang, Testimoni — selalu terbuka tanpa login.</p>
      </div>
    </div>
  )
}
