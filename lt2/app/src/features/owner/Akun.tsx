import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { AlertTriangle, Crown, History, KeyRound, LogOut, Pencil, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { useStore, type RecoveryResult, type StaffUserInput } from '../../store/store'
import { resolveHasRecoveryCode } from '../../lib/setupWizard'
import { getGasSessionExpiry } from '../../lib/gas'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, PanelTabs, RecoveryCodeDisplay, SectionTitle, Select, useFokusSorot, useToast, useTabDariUrl } from '../../components/ui'
import { auditActionLabel, auditCategoryOf, formatDate } from '../../lib/utils'
import type { AppUser, Role } from '../../types'

/**
 * Akun staf & audit (Owner): akun tersimpan di server dengan kata sandi
 * hash. Owner membuat/mengedit/mengaktifkan/menonaktifkan/menghapus akun,
 * mengatur ulang password staf, mengganti passwordnya sendiri, dan melihat
 * siapa yang sedang login. Tidak ada kredensial bawaan.
 *
 * Pemulihan password ada dua lapis:
 * 1. Kode pemulihan sekali pakai per akun Owner — diterbitkan saat Owner
 *    mengatur/mengganti passwordnya (atau lewat "Buat kode baru" di sini),
 *    ditampilkan SEKALI lalu tidak bisa dilihat lagi; dipakai lewat
 *    "Lupa password" di layar login. Akun Admin tidak punya kode — password
 *    Admin yang lupa diatur ulang Owner dari menu ini.
 * 2. Akun Owner cadangan — Owner boleh punya lebih dari satu akun Owner;
 *    akun Owner pertama adalah "Utama", sisanya "Cadangan", haknya sama
 *    persis (termasuk mengatur ulang kata sandi Owner lain). Akun Owner
 *    terakhir tidak dapat dihapus (ditegakkan server).
 */
export function Akun() {
  const { state, session, saveUser, setUserActive, removeUser, changeOwnPassword, generateRecoveryCode, gasEnabled, gasChangePassword, listSessions, revokeSession, gasLogout, ownerHasRecoveryCode, refreshSetupState, gasAuthStatus, setGoogleClientId } = useStore()
  const toast = useToast()
  const location = useLocation()
  const [tab, setTab] = useTabDariUrl(['staf', 'keamanan', 'audit'] as const, 'staf')
  useFokusSorot(parseDeepLink(location.search).fokus)
  const [editing, setEditing] = useState<AppUser | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Exclude<Role, 'PUBLIC'>>('ADMIN')
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<AppUser | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [showCode, setShowCode] = useState<{ code: string; note: string } | null>(null)
  const [confirmRegen, setConfirmRegen] = useState(false)
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeMade, setCodeMade] = useState(false)
  // Login dengan Google: Client ID tersimpan di server (AppMeta),
  // diisi Owner di kartu di bawah — tanpa deploy ulang kode.
  const [googleClientIdInput, setGoogleClientIdInput] = useState('')
  const [googleClientIdSaved, setGoogleClientIdSaved] = useState<string | null>(null)
  const [googleBusy, setGoogleBusy] = useState(false)
  useEffect(() => {
    if (!gasEnabled) return
    let cancelled = false
    void gasAuthStatus()
      .then((r) => { if (!cancelled) { setGoogleClientIdSaved(r.googleClientId); setGoogleClientIdInput(r.googleClientId) } })
      .catch(() => { if (!cancelled) setGoogleClientIdSaved('') })
    return () => { cancelled = true }
  }, [gasEnabled]) // eslint-disable-line react-hooks/exhaustive-deps
  const submitGoogleClientId = async (value: string) => {
    setGoogleBusy(true)
    const res = await setGoogleClientId(value)
    setGoogleBusy(false)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) {
      setGoogleClientIdSaved(value.trim())
      setGoogleClientIdInput(value.trim())
    }
  }

  // OC-2: di mode GAS, daftar sesi diambil dari server (listSessions,
  // OWNER-only, tanpa token) — bukan dari cache lokal. Sesi bisa dicabut
  // satu per satu (revokeSession). Di mode lokal, daftar berasal dari
  // state.sessions dan pencabutan hanya menghapusnya secara lokal.
  type ServerSession = { id: string; userId: string; email: string; name: string; role: string; expiresAt: string; expired: boolean; createdAt: string; isCurrent?: boolean }
  const [serverSessions, setServerSessions] = useState<ServerSession[] | null>(null)
  const [sessionsLoading, setSessionsLoading] = useState(false)
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null)
  const refreshSessions = async () => {
    if (!gasEnabled) { setServerSessions(null); return }
    setSessionsLoading(true)
    try {
      setServerSessions(await listSessions())
    } catch {
      setServerSessions(null)
    } finally {
      setSessionsLoading(false)
    }
  }
  useEffect(() => { void refreshSessions() }, [gasEnabled])
  // Muat fakta setup dari server sekali saat halaman dibuka (pola yang sama
  // dengan Dashboard/Setup): tanpa ini, `ownerHasRecoveryCode` tetap null
  // di load baru dan status kode hanya mengandalkan cermin lokal.
  useEffect(() => { void refreshSetupState() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const revoke = async (s: ServerSession | { id: string; userId: string }) => {
    setRevokeBusyId(s.id)
    const res = await revokeSession(s.id)
    setRevokeBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
    if (!res.ok) return
    if ((s as ServerSession).isCurrent) {
      // Mencabut sesi INI (bukan sesi lain akun yang sama) = keluar sekarang.
      gasLogout()
      toast('Sesi Anda dicabut — Anda sudah keluar.')
      return
    }
    void refreshSessions()
  }

  // ADAPTASI PORT: tanpa server actions (`api.listActiveSessions`) —
  // sesi aktif diturunkan dari state lokal. Sesi lt2 (`state.sessions`)
  // hanya menyimpan userId + stempel waktu; nama/email/peran diambil dari
  // `state.users`.
  //
  // Status kode pemulihan memakai fakta server (`ownerHasRecoveryCode`,
  // dari aksi `getRecoveryStatus`) bila sudah dimuat — benar di semua
  // browser, termasuk bila kode dibuat di HP. Fallback lokal
  // (`staffUsers[].recoveryCodeHash` di mode lokal, atau `codeMade` untuk
  // kode yang baru dibuat di sesi ini) hanya dipakai bila fakta server
  // belum diketahui (null). Jangan kembalikan ke `codeMade`-saja: itulah
  // bug live 2026-12-11 09:23 (browser lain salah menampilkan "belum punya").
  const activeSessions = (state.sessions ?? []).map((ses) => {
    const u = state.users.find((x) => x.id === ses.userId)
    return {
      userId: ses.userId,
      name: u?.name ?? '-',
      email: u?.email ?? '-',
      role: (u?.role ?? 'ADMIN') as Exclude<Role, 'PUBLIC'>,
      signedInAt: ses.lastActiveAt ?? ses.createdAt,
    }
  })
  const myStaff = (state.staffUsers ?? []).find((u) => u.id === session?.userId)
  const hasRecoveryCode = resolveHasRecoveryCode(ownerHasRecoveryCode, !!myStaff?.recoveryCodeHash, codeMade)
  // Tab Keamanan tidak boleh menampilkan "belum diatur" sebelum fakta
  // server termuat: status kode pemulihan (ownerHasRecoveryCode null)
  // dan Client ID Google (googleClientIdSaved null) sama-sama berarti
  // "belum diketahui", bukan "belum ada" — tampilkan penanda memuat.
  const recoveryKnown = !gasEnabled || ownerHasRecoveryCode !== null || codeMade || !!myStaff?.recoveryCodeHash
  const googleKnown = !gasEnabled || googleClientIdSaved !== null
  const googleActive = !!googleClientIdSaved
  const myAccount = state.users.find((u) => u.id === session?.userId)
  // Sesi server: yang kedaluwarsa diringkas satu baris, tidak memenuhi
  // daftar (riwayat login lama bukan sesi aktif).
  const liveServerSessions = (serverSessions ?? []).filter((s) => !s.expired)
  const expiredServerSessions = (serverSessions ?? []).filter((s) => s.expired)
  // Masa sesi sesuai kenyataan: token GAS berlaku 24 jam sejak login
  // (lihat lib/gas.ts) — bukan 30 hari. Bila kedaluwarsa sesi ini
  // tercatat, tampilkan tanggal pastinya.
  const sessionExpiry = gasEnabled ? getGasSessionExpiry() : null
  const sessionLifetimeText = sessionExpiry
    ? `sesi ini berlaku s.d. ${formatDate(sessionExpiry, true)}`
    : 'sesi berlaku 24 jam sejak login'
  const [auditFilter, setAuditFilter] = useState('SEMUA')
  const audit = (() => {
    const seen = new Set<string>()
    return [...state.auditLog]
      .sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
      .filter((a) => auditFilter === 'SEMUA' || auditCategoryOf(a.action) === auditFilter)
      .filter((a) => {
        // Dedupe tampilan: baris sama persis (aksi+detail+pelaku+menit)
        // dari catatan lokal + server tampil sekali.
        const key = `${a.action}|${a.detail}|${a.actor}|${String(a.at ?? '').slice(0, 16)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 50)
  })()

  // Akun Owner diurutkan server berdasarkan waktu dibuat — yang pertama
  // adalah Owner utama, sisanya cadangan. Bila Owner utama dihapus dan
  // tinggal satu, yang tersisa menjadi Owner utama.
  const owners = state.users.filter((u) => u.role === 'OWNER')
  const mainOwnerId = (state.staffUsers ?? []).find((u) => u.isPrimaryOwner)?.id ?? owners[0]?.id
  const iAmMainOwner = session?.userId === mainOwnerId
  const myHasPassword = myAccount?.hasPassword ?? true

  const startEdit = (u: AppUser) => {
    setEditing(u)
    setName(u.name)
    setEmail(u.email)
    setRole(u.role)
    setPassword('')
  }

  const resetForm = () => {
    setEditing(null)
    setName('')
    setEmail('')
    setRole('ADMIN')
    setPassword('')
  }

  const startBackupOwner = () => {
    resetForm()
    setRole('OWNER')
    toast('Isi nama dan email akun Owner cadangan — kata sandi boleh dikosongkan bila ia masuk lewat Google. Haknya sama persis dengan Owner utama, kecuali tidak bisa menghapus/menonaktifkan Owner utama.')
  }

  const submit = async () => {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) { toast('Nama dan email valid wajib diisi.', 'error'); return }
    if (!editing && !password && !googleActive) { toast('Akun baru wajib punya kata sandi (minimal 8 karakter) selama login Google belum aktif.', 'error'); return }
    if (password && password.length < 8) { toast('Kata sandi minimal 8 karakter.', 'error'); return }
    const dupe = state.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.id !== editing?.id)
    if (dupe) { toast('Email sudah dipakai akun lain.', 'error'); return }
    const input: StaffUserInput = {
      id: editing?.id,
      name: name.trim(),
      email: email.trim(),
      role,
      ...(password ? { password } : {}),
    }
    setSaving(true)
    const res = await saveUser(input)
    setSaving(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    // Bila password baru diatur untuk akun Owner, server menerbitkan kode
    // pemulihan sekali tampil untuk akun itu — teruskan ke pemilik akun.
    if (res.recoveryCode) {
      setCodeMade(true)
      // Segarkan fakta server supaya wizard/langkah lain langsung melihat
      // kode sudah ada tanpa muat ulang (pola yang sama di Setup.tsx).
      void refreshSetupState(true)
      setShowCode({
        code: res.recoveryCode,
        note: `Ini kode pemulihan untuk akun Owner ${email.trim()} (dibuat/diatur barusan). Teruskan kode ini ke pemilik akun dan minta ia menyimpannya di tempat aman — kode ini TIDAK akan ditampilkan lagi, dan pemilik akun bisa membuat kode baru sendiri dari menu ini saat sudah masuk.`,
      })
    }
    resetForm()
  }

  const toggleActive = async (u: AppUser) => {
    setBusyId(u.id)
    const res = await setUserActive(u.id, !u.isActive)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const submitOwnPassword = async () => {
    if (newPw.length < 8) { toast('Kata sandi baru minimal 8 karakter.', 'error'); return }
    setPwBusy(true)
    // ADAPTASI PORT: `changeOwnPassword` live 2 argumen (server); shim lt2
    // 3 argumen sinkron `(userId, lama, baru)` dan TIDAK menerbitkan kode
    // pemulihan baru saat ganti password (lihat laporan). Mode GAS memakai
    // `gasChangePassword` (server memegang hash; lookup lokal akan gagal
    // karena passwordHash null hasil hydrate).
    const res: RecoveryResult = gasEnabled
      ? await gasChangePassword(curPw, newPw)
      : changeOwnPassword(session?.userId ?? '', curPw, newPw)
    setPwBusy(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    setCurPw('')
    setNewPw('')
    // Ganti password menerbitkan kode pemulihan BARU (kode lama gugur) —
    // tunjukkan sekali di sini.
    if (res.recoveryCode) {
      setCodeMade(true)
      void refreshSetupState(true)
      setShowCode({
        code: res.recoveryCode,
        note: 'Password Anda sudah diganti, jadi kode pemulihan lama sudah tidak berlaku. Simpan kode baru ini di tempat yang aman (catat / tangkapan layar) — kode ini TIDAK akan ditampilkan lagi.',
      })
    }
  }

  const submitGenerateCode = async () => {
    setConfirmRegen(false)
    setCodeBusy(true)
    const res = await generateRecoveryCode()
    setCodeBusy(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    if (res.recoveryCode) {
      setCodeMade(true)
      void refreshSetupState(true)
      setShowCode({
        code: res.recoveryCode,
        note: 'Ini kode pemulihan baru Anda. Kode lama sudah tidak berlaku. Simpan kode ini di tempat yang aman (catat / tangkapan layar) — kode ini TIDAK akan ditampilkan lagi.',
      })
    }
  }

  return (
    <div className="space-y-3">
      <PanelTabs ariaLabel="Bagian akun" active={tab} onChange={(id) => setTab(id as typeof tab)} tabs={[
        { id: 'staf', label: 'Staf', icon: Users, badge: state.users.length ? String(state.users.length) : undefined, hint: 'Akun Owner & Admin' },
        { id: 'keamanan', label: 'Keamanan', icon: ShieldCheck, hint: 'Sesi, kode, Google' },
        { id: 'audit', label: 'Audit', icon: History, hint: 'Catatan aktivitas' },
      ]} />
      <div className={tab === 'keamanan' ? 'space-y-3' : 'hidden'}>
      <Card>
        <SectionTitle title="Sesi Login" subtitle="Siapa yang sedang masuk ke area staf saat ini" />
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-brand-100 bg-brand-50/60 p-3.5">
            <p className="flex min-w-0 items-start gap-2 text-sm font-bold text-slate-900">
              {session?.role === 'OWNER' ? <Crown size={16} className="mt-0.5 shrink-0 text-gold-600" /> : <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" />}
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">Anda: {session?.name ?? '-'}</span>
            </p>
            <p className="mt-0.5 break-words text-xs text-slate-500 [overflow-wrap:anywhere]">{session?.email} · peran {session?.role === 'OWNER' ? 'Owner' : 'Admin'} · {sessionLifetimeText}</p>
            {googleActive && myAccount && !myAccount.hasPassword && (
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-900 ring-1 ring-emerald-200">
                Akun Anda masuk lewat <strong>login Google</strong> dan belum punya kata sandi — itu beres, bukan kekurangan. Kata sandi hanya cadangan: atur lewat tombol Edit akun Anda di tab Staf bila ingin punya jalan masuk kedua.
              </p>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {myHasPassword && (
                <Input label="Kata sandi saat ini" type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} autoComplete="current-password" />
              )}
              <Input label={myHasPassword ? 'Kata sandi baru (minimal 8 karakter)' : 'Atur kata sandi (minimal 8 karakter)'} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
            </div>
            <Button size="sm" className="mt-2" onClick={() => void submitOwnPassword()} disabled={pwBusy || (myHasPassword && !curPw) || newPw.length < 8}>
              <KeyRound size={13} /> {pwBusy ? 'Menyimpan…' : myHasPassword ? 'Ganti kata sandi saya' : 'Atur kata sandi saya'}
            </Button>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{myHasPassword
              ? 'Mengganti kata sandi menerbitkan kode pemulihan baru — kode lama langsung gugur dan kode baru ditampilkan sekali di sini.'
              : 'Akun Anda belum punya kata sandi, jadi tidak perlu kata sandi saat ini. Kata sandi ini jadi jalan masuk cadangan selain Google, dan kode pemulihan baru ditampilkan sekali di sini.'}</p>
          </div>
          <div className="min-w-0">
            <p className="label">Sesi aktif di server</p>
            {gasEnabled ? (
              sessionsLoading ? (
                <p className="text-sm text-slate-500">Memuat daftar sesi…</p>
              ) : serverSessions === null ? (
                <p className="text-sm text-slate-500">Daftar sesi tidak dapat dimuat — periksa koneksi lalu muat ulang.</p>
              ) : liveServerSessions.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Tidak ada sesi aktif tercatat.
                  {expiredServerSessions.length > 0 && <span className="text-slate-400"> ({expiredServerSessions.length} sesi lama sudah kedaluwarsa.)</span>}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {liveServerSessions.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                      <span className="min-w-0 flex-1 basis-36 break-words text-slate-700 [overflow-wrap:anywhere]"><strong>{s.name}</strong> · {s.email}</span>
                      <Badge tone={s.role === 'OWNER' ? 'amber' : 'blue'}>{s.role === 'OWNER' ? 'Owner' : 'Admin'}</Badge>
                      <span className="shrink-0 text-[11px] text-slate-400">masuk {formatDate(s.createdAt, true)}{s.expiresAt ? ` · s.d. ${formatDate(s.expiresAt, true)}` : ''}</span>
                      <Button size="sm" variant="ghost" disabled={revokeBusyId === s.id} onClick={() => void revoke(s)}>
                        <LogOut size={12} /> {revokeBusyId === s.id ? 'Mencabut…' : s.isCurrent ? 'Cabut (sesi ini)' : 'Cabut'}
                      </Button>
                    </div>
                  ))}
                  {expiredServerSessions.length > 0 && (
                    <p className="px-1 pt-0.5 text-[11px] text-slate-400">{expiredServerSessions.length} sesi lama sudah kedaluwarsa — tidak ditampilkan, tidak bisa dipakai lagi.</p>
                  )}
                </div>
              )
            ) : activeSessions.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada sesi aktif tercatat.</p>
            ) : (
              <div className="space-y-1.5">
                {activeSessions.map((s, i) => (
                  <div key={`${s.userId}-${s.signedInAt}-${i}`} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <span className="min-w-0 flex-1 basis-36 break-words text-slate-700 [overflow-wrap:anywhere]"><strong>{s.name}</strong> · {s.email}</span>
                    <Badge tone={s.role === 'OWNER' ? 'amber' : 'blue'}>{s.role === 'OWNER' ? 'Owner' : 'Admin'}</Badge>
                    <span className="shrink-0 text-[11px] text-slate-400">{formatDate(s.signedInAt, true)}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Menonaktifkan akun memutus akses loginnya; sesi yang sudah berjalan berhenti berlaku pada pemeriksaan berikutnya. Di mode GAS, sesi dapat dicabut langsung dari sini (mencabut sesi sendiri membuat Anda keluar).</p>
          </div>
        </div>
      </Card>

      <Card>
        <div data-fokus="kode-pemulihan" />
        <SectionTitle title="Kode Pemulihan (Lupa Kata Sandi)" subtitle="Jalan masuk cadangan bila Anda lupa kata sandi — hanya untuk akun Owner" />
        {!recoveryKnown ? (
          <div className="space-y-2" role="status" aria-label="Memuat status kode pemulihan">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <p className="text-xs text-slate-400">Memuat status kode pemulihan…</p>
          </div>
        ) : !hasRecoveryCode ? (
          <div className="space-y-3">
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span><strong>Anda belum punya kode pemulihan.</strong> Bila lupa kata sandi, Anda tidak bisa masuk lagi dan tidak ada jalan kembali. Buat kodenya sekarang dan simpan di tempat yang aman.</span>
            </p>
            <Button size="sm" onClick={() => void submitGenerateCode()} disabled={codeBusy}>
              <KeyRound size={13} /> {codeBusy ? 'Membuat…' : 'Buat kode pemulihan'}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900 ring-1 ring-emerald-200">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" />
              <span><strong>Kode pemulihan sudah dibuat.</strong> Kode itu hanya Anda yang tahu — tidak tersimpan sebagai teks di mana pun dan tidak bisa dilihat lagi di sini. Bila lupa di mana menyimpannya, buat kode baru (kode lama langsung gugur).</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmRegen(true)} disabled={codeBusy}>
                <KeyRound size={13} /> {codeBusy ? 'Membuat…' : 'Buat kode baru'}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">Dipakai lewat “Lupa kata sandi” di layar login: email akun Owner + kode ini → atur kata sandi baru dan langsung masuk. Setelah 5 kode salah, pemulihan akun ini dikunci 30 menit dan setiap percobaan tercatat di audit log.</p>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Login dengan Google" subtitle="Staf masuk dengan akun Google yang emailnya terdaftar — kata sandi tetap jadi cadangan" />
        {!gasEnabled ? (
          <p className="text-sm text-slate-500">Login dengan Google hanya tersedia di mode server.</p>
        ) : !googleKnown ? (
          <div className="space-y-2" role="status" aria-label="Memuat status login Google">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <p className="text-xs text-slate-400">Memuat status login Google…</p>
          </div>
        ) : (
          <div className="space-y-3">
            {googleClientIdSaved ? (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900 ring-1 ring-emerald-200">
                <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                <span><strong>Login dengan Google aktif.</strong> Tombolnya tampil di halaman login; hanya akun Google yang emailnya sama persis dengan email akun staf aktif yang bisa masuk.</span>
              </p>
            ) : (
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span><strong>Login dengan Google belum diatur.</strong> Buat OAuth Client ID sekali di Google Cloud Console (panduan di bawah), tempel di sini, dan tombolnya langsung tampil di halaman login — tanpa deploy ulang.</span>
              </p>
            )}
            <Input
              label="OAuth Client ID"
              value={googleClientIdInput}
              onChange={(e) => setGoogleClientIdInput(e.target.value)}
              placeholder="123456789012-xxxx.apps.googleusercontent.com"
              autoComplete="off"
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void submitGoogleClientId(googleClientIdInput)} disabled={googleBusy || !googleClientIdInput.trim() || googleClientIdInput.trim() === (googleClientIdSaved ?? '')}>
                <ShieldCheck size={13} /> {googleBusy ? 'Menyimpan…' : 'Simpan Client ID'}
              </Button>
              {!!googleClientIdSaved && (
                <Button size="sm" variant="ghost" onClick={() => void submitGoogleClientId('')} disabled={googleBusy}>
                  Matikan login Google
                </Button>
              )}
            </div>
            <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-slate-600">
              <li>Buka <strong>console.cloud.google.com</strong> dengan akun Google Owner, buat/pilih proyek (mis. “Laksha Tuah”).</li>
              <li>Menu <strong>APIs &amp; Services → OAuth consent screen</strong>: pilih <strong>External</strong>, nama aplikasi <strong>Laksha Tuah</strong>, isi email dukungan, simpan. Bila statusnya masih “Testing”, tambahkan email staf sebagai <strong>Test users</strong> — atau tekan <strong>Publish app</strong> supaya semua staf bisa masuk.</li>
              <li>Menu <strong>APIs &amp; Services → Credentials → Create credentials → OAuth client ID</strong>: tipe <strong>Web application</strong>, nama bebas (mis. “Laksha Tuah Web”).</li>
              <li>Di <strong>Authorized JavaScript origins</strong> tambahkan persis: <strong>https://kimikuid.github.io</strong> — lalu <strong>Create</strong>.</li>
              <li>Salin <strong>Client ID</strong> yang muncul (berakhiran .apps.googleusercontent.com) dan tempel di kolom di atas, lalu Simpan. Client Secret tidak dibutuhkan dan jangan ditempel di mana pun.</li>
            </ol>
            <p className="text-[11px] leading-relaxed text-slate-400">Email akun Google staf harus sama persis dengan email di daftar Akun Staf di bawah. Keamanan login ikut verifikasi dua langkah akun Google masing-masing staf.</p>
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Pengingat Keamanan" subtitle="Empat hal di luar aplikasi yang menjaga data peserta tetap aman" />
        <ul className="space-y-2 text-xs leading-relaxed text-slate-600">
          <li className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-700" />
            <span><strong className="text-slate-800">Kode pemulihan tersimpan aman.</strong> {!recoveryKnown ? 'Status kode pemulihan sedang dimuat — lihat kartu di atas.' : hasRecoveryCode ? 'Kode Anda sudah dibuat — pastikan Anda tahu di mana menyimpannya; bila ragu, buat kode baru di atas.' : 'Anda belum punya kode pemulihan — buat sekarang di kartu di atas dan simpan di tempat aman.'}</span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-700" />
            <span><strong className="text-slate-800">Password Owner unik.</strong> Jangan memakai password yang sama dengan akun lain; percobaan login salah berulang dikunci otomatis, tapi kata sandi yang bocor dari layanan lain tetap bisa dicoba sekali dan langsung masuk.</span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-700" />
            <span><strong className="text-slate-800">Verifikasi dua langkah akun Google.</strong> Database lomba tersimpan di Google Sheets akun Anda — aktifkan verifikasi dua langkah di akun Google itu supaya database tidak bisa dibuka hanya dengan kata sandi Google.</span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand-700" />
            <span><strong className="text-slate-800">Grup Telegram hanya staf.</strong> Foto peserta dan bukti transfer tersimpan di grup Telegram privat — semua anggota grup bisa melihatnya, jadi jangan undang orang di luar staf.</span>
          </li>
        </ul>
      </Card>

      </div>
      <div className={tab === 'staf' ? '' : 'hidden'}>
      <Card>
        <SectionTitle title="Akun Staf" subtitle="Akun Owner/Admin tersimpan di server — kata sandi tidak pernah ditampilkan, hanya statusnya" />
        {owners.length <= 1 && (
          <p className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span><strong>Hanya ada {owners.length} akun Owner.</strong> Buat akun Owner cadangan supaya tidak terkunci bila lupa kata sandi — akun cadangan punya hak yang sama persis, termasuk mengatur ulang kata sandi Owner lain.</span>
            <button type="button" onClick={startBackupOwner} className="app-press ml-auto shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700">
              Tambah Owner cadangan
            </button>
          </p>
        )}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <p className="label break-words [overflow-wrap:anywhere]">{editing ? `Edit akun ${editing.name}` : 'Tambah Akun'}</p>
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <Input label="Nama" value={name} onChange={(e) => setName(e.target.value)} />
              <Input label="Email (untuk login)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Select label="Peran" value={role} onChange={(e) => setRole(e.target.value as Exclude<Role, 'PUBLIC'>)}>
                <option value="ADMIN">Admin — operasional (verifikasi, aset, pengiriman)</option>
                <option value="OWNER">Owner — kendali penuh</option>
              </Select>
              {role === 'OWNER' && !editing && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800 ring-1 ring-amber-200">
                  Akun Owner baru berfungsi sebagai <strong>Owner cadangan</strong>: haknya sama persis dengan Owner utama, termasuk mengatur ulang kata sandi Owner lain dari menu ini. Setelah dibuat, teruskan kode pemulihannya ke pemilik akun.
                </p>
              )}
              <Input
                label={editing ? 'Kata sandi baru (kosongkan bila tidak diganti)' : googleActive ? 'Kata sandi (opsional bila masuk lewat Google, minimal 8 karakter)' : 'Kata sandi (wajib, minimal 8 karakter)'}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
              <div className="flex gap-2">
                {editing && <Button variant="ghost" className="flex-1" onClick={resetForm}>Batal edit</Button>}
                <Button className="flex-1" onClick={() => void submit()} disabled={saving}>
                  {editing ? <Pencil size={15} /> : <UserPlus size={15} />} {saving ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Tambah Akun'}
                </Button>
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <p className="label">Daftar Akun</p>
            <div className="space-y-2">
              {state.users.map((u) => (
                <div key={u.id} data-fokus={`akun-${u.id}`} className={`rounded-xl border p-3 ${u.isActive ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500"><ShieldCheck size={18} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold leading-snug text-slate-800 [overflow-wrap:anywhere]">{u.name}</p>
                      <p className="mt-0.5 break-words text-xs leading-snug text-slate-400 [overflow-wrap:anywhere]">{u.email} · {u.isActive ? 'Aktif' : 'Nonaktif'}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <Badge tone={u.role === 'OWNER' ? 'amber' : 'blue'}>{u.role === 'OWNER' ? 'Owner' : 'Admin'}</Badge>
                        {u.role === 'OWNER' && (
                          u.id === mainOwnerId
                            ? <Badge tone="amber">Utama</Badge>
                            : <Badge tone="purple">Cadangan</Badge>
                        )}
                        {session?.userId === u.id && <Badge tone="amber">Anda</Badge>}
                        {u.hasPassword
                          ? <Badge tone="green">Kata sandi diatur</Badge>
                          : googleActive
                            ? <Badge tone="green">Tanpa kata sandi · bisa login Google</Badge>
                            : googleKnown
                              ? <Badge tone="red">Belum ada kata sandi — belum bisa login</Badge>
                              : <Badge tone="amber">Belum ada kata sandi</Badge>}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                    <button aria-label={`Edit ${u.name}`} onClick={() => startEdit(u)} className="app-press inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition hover:bg-brand-50 hover:text-brand-700">
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      aria-label={`${u.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${u.name}`}
                      title={u.id === mainOwnerId && !iAmMainOwner && u.isActive ? 'Owner utama tidak bisa dinonaktifkan oleh Owner cadangan' : undefined}
                      onClick={() => void toggleActive(u)}
                      disabled={busyId === u.id || session?.userId === u.id || (u.id === mainOwnerId && !iAmMainOwner && u.isActive)}
                      className={`app-press rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition disabled:opacity-40 ${u.isActive ? 'bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}
                    >
                      {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    {session?.userId !== u.id && !(u.id === mainOwnerId && !iAmMainOwner) && (
                      <button aria-label={`Hapus ${u.name}`} onClick={() => setPendingDelete(u)} className="app-press ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-400 transition hover:bg-rose-50 hover:text-rose-600">
                        <Trash2 size={13} /> Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {state.users.length === 0 && <p className="text-sm text-slate-500">Belum ada akun staf.</p>}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              {googleActive
                ? 'Akun tanpa kata sandi tetap bisa login dengan akun Google beremail sama — kata sandi hanya cadangan, atur lewat tombol Edit bila diinginkan.'
                : 'Akun tanpa kata sandi belum bisa login selama login Google belum aktif — atur kata sandi lewat tombol Edit, atau aktifkan login Google di tab Keamanan.'}
              {' '}Akun Owner terakhir tidak dapat dihapus, dan Owner cadangan tidak bisa menghapus/menonaktifkan Owner utama (ditegakkan server).
            </p>
          </div>
        </div>
      </Card>

      </div>
      <div className={tab === 'audit' ? '' : 'hidden'}>
      <Card>
        <SectionTitle title="Audit Log" subtitle="Aktivitas tercatat dari aksi nyata di aplikasi — terbaru di atas" />
        <div className="mb-2 flex flex-wrap gap-1.5">
          {['SEMUA', 'LOGIN', 'EVENT', 'HADIAH', 'KEUANGAN', 'GENERATE'].map((f) => (
            <button key={f} type="button" onClick={() => setAuditFilter(f)} aria-pressed={auditFilter === f}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${auditFilter === f ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>
              {f === 'SEMUA' ? 'Semua' : f === 'LOGIN' ? 'Login & akun' : f === 'EVENT' ? 'Event' : f === 'HADIAH' ? 'Hadiah' : f === 'KEUANGAN' ? 'Keuangan' : 'Generate'}
            </button>
          ))}
        </div>
        {audit.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{auditFilter === 'SEMUA' ? 'Belum ada aktivitas tercatat. Kejadian penting (login, event, hadiah, keuangan) akan muncul di sini.' : 'Tidak ada aktivitas pada filter ini. Coba filter lain.'}</p> : (
          <div className="space-y-2">
            {audit.map((a) => (
              <div key={a.id} className="flex items-start gap-3 rounded-lg bg-slate-50 px-4 py-2.5 text-sm">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400" />
                <span className="min-w-0 flex-1 break-words text-slate-700 [overflow-wrap:anywhere]"><strong>{auditActionLabel(a.action)}</strong> · {a.detail} <span className="text-xs text-slate-400">oleh {a.actor}</span></span>
                <span className="shrink-0 text-xs text-slate-400">{formatDate(a.at, true)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      </div>
      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title={`Hapus akun ${pendingDelete?.name ?? ''}?`}
        message="Akun yang dihapus tidak dapat dikembalikan dan sesi loginnya langsung tidak berlaku. Aktivitas ini tercatat di audit log."
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!pendingDelete) return
          const res = await removeUser(pendingDelete.id)
          toast(res.message, res.ok ? 'success' : 'error')
          setPendingDelete(null)
        }}
      />

      <ConfirmDialog
        open={confirmRegen}
        onClose={() => setConfirmRegen(false)}
        title="Buat kode pemulihan baru?"
        message="Kode pemulihan Anda yang sekarang langsung tidak berlaku dan diganti kode baru yang ditampilkan sekali di sini. Lanjutkan hanya bila Anda siap menyimpan kode barunya."
        confirmLabel="Ya, buat kode baru"
        onConfirm={() => void submitGenerateCode()}
      />

      <Modal open={!!showCode} onClose={() => setShowCode(null)} title="Simpan kode pemulihan ini">
        {showCode && (
          <RecoveryCodeDisplay
            code={showCode.code}
            note={showCode.note}
            onDone={() => setShowCode(null)}
          />
        )}
      </Modal>
    </div>
  )
}
