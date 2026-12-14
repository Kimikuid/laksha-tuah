import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { parseDeepLink, wizardTaskUrl } from '../../lib/deepLink'
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleAlert, CircleCheck, Download, KeyRound, Rocket, Send, ShieldCheck, Wand2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Modal, RecoveryCodeDisplay, SectionTitle, useToast } from '../../components/ui'
import { computeSetupStatus, defaultSetupProgress, SETUP_STEPS, type SetupServerFacts, type SetupStepId } from '../../lib/setupWizard'
import { downloadDataUrl } from '../../lib/utils'

/**
 * Wizard Setup Owner — 7 langkah menuju peluncuran, dihitung dari state
 * asli (bukan centang manual). Editor/form TIDAK diduplikasi di sini:
 * langkah 2–6 menampilkan status live + deep-link ke editor yang sudah
 * ada; hanya langkah 1 yang bisa diselesaikan di dalam wizard (buat kode
 * pemulihan + atur password staf memakai aksi store yang sudah ada).
 * "Siap diluncurkan" hanya menandai state — tidak mengubah status event
 * atau mempublikasikan apa pun. Wizard tidak pernah memaksa saat login.
 */
export function Setup() {
  const {
    state, setupProgress, setupProgressLoaded, setupFacts, ownerHasRecoveryCode,
    refreshSetupState, saveSetupProgress, generateRecoveryCode, saveUser,
    gasEnabled, gasExportBackup, gasBackupToTelegram, recordExport, exportBackup, gasAuthStatus,
  } = useStore()
  const toast = useToast()
  const navigate = useNavigate()
  const progress = setupProgress ?? defaultSetupProgress()
  const location = useLocation()
  const langkahAwal = SETUP_STEPS.findIndex((s) => s.id === parseDeepLink(location.search).langkah)
  const [step, setStep] = useState(langkahAwal >= 0 ? langkahAwal : (progress.currentStep ?? 0))
  const [busy, setBusy] = useState('')
  const [showCode, setShowCode] = useState<{ code: string; note: string } | null>(null)
  const [codeBusy, setCodeBusy] = useState(false)
  const [pwByUser, setPwByUser] = useState<Record<string, string>>({})
  const [pwBusyId, setPwBusyId] = useState<string | null>(null)

  // Muat progres + status akun sekali saat halaman dibuka (guard di store:
  // refresh kedua kalinya no-op kecuali dipaksa).
  useEffect(() => { void refreshSetupState() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Status login Google untuk langkah Akun: akun tanpa password yang
  // bisa masuk lewat Google tidak boleh menahan wizard. null = belum
  // diketahui (mode lokal / belum termuat) — wizard memperlakukannya
  // sebagai saran, bukan penghalang.
  const [googleLoginActive, setGoogleLoginActive] = useState<boolean | null>(null)
  useEffect(() => {
    if (!gasEnabled) { setGoogleLoginActive(false); return }
    let cancelled = false
    void gasAuthStatus()
      .then((r) => { if (!cancelled) setGoogleLoginActive(!!r.googleClientId) })
      .catch(() => { if (!cancelled) setGoogleLoginActive(null) })
    return () => { cancelled = true }
  }, [gasEnabled]) // eslint-disable-line react-hooks/exhaustive-deps

  const facts: SetupServerFacts = useMemo(
    () => ({ ...(setupFacts ?? { hasRecoveryCode: ownerHasRecoveryCode, lastExportAt: state.lastExportAt ?? null, lastTelegramBackupAt: null }), googleLoginActive }),
    [setupFacts, ownerHasRecoveryCode, state.lastExportAt, googleLoginActive],
  )
  const status = useMemo(() => computeSetupStatus(state, facts, progress), [state, facts, progress])
  const [stepTouched, setStepTouched] = useState(false)
  useEffect(() => {
    if (stepTouched || langkahAwal >= 0) return
    const firstOpen = status.steps.findIndex((s) => !s.done)
    setStep(firstOpen >= 0 ? firstOpen : SETUP_STEPS.length - 1)
  }, [status.doneCount]) // eslint-disable-line react-hooks/exhaustive-deps
  const current = SETUP_STEPS[step]
  const currentStatus = status.steps[step]
  const passwordless = state.users.filter((u) => u.isActive && !u.hasPassword)

  const goTo = (i: number) => { setStepTouched(true)
    const next = Math.min(SETUP_STEPS.length - 1, Math.max(0, i))
    setStep(next)
    void saveSetupProgress({ currentStep: next })
  }

  const skipCurrent = async () => {
    const id = current.id
    if (progress.skipped.includes(id)) { goTo(step + 1); return }
    const res = await saveSetupProgress({ skipped: [...progress.skipped, id], currentStep: Math.min(step + 1, SETUP_STEPS.length - 1) })
    toast(res.ok ? `Langkah "${current.title}" dilewati — bisa kembali kapan saja.` : res.message, res.ok ? 'success' : 'error')
    setStep((s) => Math.min(s + 1, SETUP_STEPS.length - 1))
  }

  const unskip = async (id: SetupStepId) => {
    const res = await saveSetupProgress({ skipped: progress.skipped.filter((s) => s !== id) })
    toast(res.ok ? 'Langkah dikembalikan ke daftar.' : res.message, res.ok ? 'success' : 'error')
  }

  const makeCode = async () => {
    setCodeBusy(true)
    const res = await generateRecoveryCode()
    setCodeBusy(false)
    if (!res.ok || !res.recoveryCode) { toast(res.message, 'error'); return }
    setShowCode({
      code: res.recoveryCode,
      note: 'Ini kode pemulihan Anda. Simpan di tempat yang aman (catat / tangkapan layar) — kode ini TIDAK akan ditampilkan lagi.',
    })
    void refreshSetupState(true)
  }

  const setPasswordFor = async (userId: string) => {
    const user = state.users.find((u) => u.id === userId)
    const pw = (pwByUser[userId] ?? '').trim()
    if (!user) return
    if (pw.length < 8) { toast('Kata sandi minimal 8 karakter.', 'error'); return }
    setPwBusyId(userId)
    const res = await saveUser({ id: user.id, name: user.name, email: user.email, role: user.role, password: pw })
    setPwBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
    if (!res.ok) return
    setPwByUser((m) => ({ ...m, [userId]: '' }))
    void refreshSetupState(true)
  }

  const downloadBackup = async () => {
    setBusy('backup-file')
    try {
      const { filename, content } = gasEnabled ? await gasExportBackup() : exportBackup()
      downloadDataUrl(`data:application/json;charset=utf-8,${encodeURIComponent(content)}`, filename)
      const res = await recordExport('CADANGAN_PENUH')
      setBusy('')
      toast(res.ok ? 'Cadangan penuh diunduh & tercatat.' : 'File terunduh, tetapi pencatatan gagal — unduh ulang bila perlu.')
      void refreshSetupState(true)
    } catch (e) {
      setBusy('')
      toast(`Gagal mengunduh cadangan: ${e instanceof Error ? e.message : 'error tak dikenal'}`, 'error')
    }
  }

  const sendTelegramBackup = async () => {
    setBusy('backup-telegram')
    const res = await gasBackupToTelegram()
    setBusy('')
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) void refreshSetupState(true)
  }

  const markReady = async () => {
    if (!status.ready) return
    const res = await saveSetupProgress({ launchReadyAt: new Date().toISOString() })
    toast(res.ok ? (status.eventOpen ? 'Kelengkapan ditandai beres. Event yang sudah dibuka tetap berjalan seperti semula.' : 'Ditandai siap diluncurkan. Status event tidak berubah — peluncuran tetap keputusan Anda di Manajemen Event.') : res.message, res.ok ? 'success' : 'error')
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Wizard Setup Owner"
          subtitle={status.eventOpen ? 'Tujuh langkah cek kelengkapan — event sudah dibuka, dihitung dari data asli' : 'Tujuh langkah menuju peluncuran — dihitung dari data asli, bukan centang manual'}
          action={<Badge tone={status.launchReady ? 'green' : status.ready ? 'blue' : 'amber'}>{status.launchReady ? (status.eventOpen ? 'Kelengkapan beres' : 'Siap diluncurkan') : `${status.doneCount} dari ${status.total} beres`}</Badge>}
        />
        <div className="flex items-center gap-3">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={status.doneCount} aria-valuemin={0} aria-valuemax={status.total} aria-label={`Progres setup ${status.doneCount} dari ${status.total}`}>
            <div className="h-full rounded-full bg-brand-600 transition-all duration-500" style={{ width: `${Math.round((status.doneCount / status.total) * 100)}%` }} />
          </div>
          <span className="shrink-0 text-xs font-bold text-slate-600">{status.doneCount}/{status.total}</span>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
          Menyiapkan <strong className="text-slate-700">{status.eventLabel}</strong>. Langkah yang sudah beres terisi otomatis dari data yang ada — Anda tinggal konfirmasi.
          Tiap langkah boleh dilewati dan dilanjutkan kapan saja; progres tersimpan {gasEnabled ? 'di server' : 'di perangkat ini'}.
        </p>
        {!setupProgressLoaded && (
          <p className="mt-2 text-[12px] font-medium text-slate-400">Memuat progres setup…</p>
        )}
      </Card>

      {/* Penunjuk langkah — ringkas, muat di HP. */}
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" role="tablist" aria-label="Langkah setup">
        {SETUP_STEPS.map((s, i) => {
          const st = status.steps[i]
          const active = i === step
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => goTo(i)}
              className={`app-press flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center transition-colors duration-200 ${active ? 'border-brand-700 bg-brand-50' : 'border-[var(--line)] bg-white hover:border-brand-200'}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${st.done ? 'bg-emerald-600 text-white' : st.skipped ? 'bg-amber-500 text-white' : active ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-500'}`}>
                {st.done ? <Check size={13} strokeWidth={3} /> : i + 1}
              </span>
              <span className={`text-[10px] font-bold leading-tight ${active ? 'text-brand-800' : 'text-slate-600'}`}>{s.title}</span>
            </button>
          )
        })}
      </div>

      <Card>
        <SectionTitle
          dense
          title={`Langkah ${step + 1} dari ${SETUP_STEPS.length}: ${current.title}`}
          subtitle={current.desc}
          action={<Badge tone={currentStatus.done ? 'green' : currentStatus.skipped ? 'amber' : 'slate'}>{currentStatus.done ? 'Beres' : currentStatus.skipped ? 'Dilewati' : 'Belum beres'}</Badge>}
        />
        <p className="text-[13px] leading-relaxed text-slate-700">{currentStatus.summary}</p>

        {currentStatus.tasks.length > 0 ? (
          <ul className="mt-2.5 space-y-1.5" aria-label="Tugas yang perlu diselesaikan">
            {currentStatus.tasks.map((t) => (
              <li key={t.id}>
                <Link to={t.ke} className="app-press flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-[12px] leading-relaxed text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100">
                  <CircleAlert size={15} className="shrink-0 text-amber-600" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t.label}</span>
                    <span className="block text-[11px] font-bold text-brand-700">{t.tujuanLabel} — ketuk untuk langsung ke sana</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-brand-700" />
                </Link>
              </li>
            ))}
            {currentStatus.skipped && (
              <li className="px-1 pt-0.5 text-[12px] text-slate-500">
                Langkah ini dilewati. <button type="button" onClick={() => void unskip(current.id)} className="font-bold text-brand-700 underline underline-offset-2">Kembalikan ke daftar</button>
              </li>
            )}
          </ul>
        ) : currentStatus.missing.length > 0 && (
          <ul className="mt-2.5 space-y-1.5">
            {currentStatus.missing.map((m) => (
              <li key={m} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
                <CircleAlert size={15} className="mt-0.5 shrink-0 text-amber-600" />
                <span className="min-w-0 flex-1">{m}</span>
                {currentStatus.skipped && <button type="button" onClick={() => void unskip(current.id)} className="shrink-0 text-[11px] font-bold text-brand-700 underline underline-offset-2">Kembalikan</button>}
              </li>
            ))}
          </ul>
        )}
        {currentStatus.detail.length > 0 && (
          <ul className="mt-2.5 space-y-1">
            {currentStatus.detail.map((d) => (
              <li key={d} className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-500">
                <CircleCheck size={14} className="mt-0.5 shrink-0 text-slate-300" />
                <span className="min-w-0 flex-1 break-words">{d}</span>
              </li>
            ))}
          </ul>
        )}

        {/* --- Aksi dalam langkah 1: buat kode + atur password staf --- */}
        {current.id === 'akun' && (
          <div className="mt-3 space-y-3 border-t border-[var(--line)] pt-3">
            {facts.hasRecoveryCode !== true && (
              <div>
                <Button size="sm" onClick={() => void makeCode()} disabled={codeBusy}>
                  <KeyRound size={13} /> {codeBusy ? 'Membuat…' : 'Buat kode pemulihan saya'}
                </Button>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">Kode ditampilkan sekali saja — simpan di tempat aman. Tanpa kode ini, lupa kata sandi berarti tidak bisa masuk lagi.</p>
              </div>
            )}
            {passwordless.length > 0 && (
              <div className="space-y-2">
                <p className="label">{googleLoginActive === false ? 'Atur kata sandi staf di sini (tanpa pindah menu)' : 'Kata sandi cadangan untuk akun tanpa kata sandi (disarankan, tidak wajib)'}</p>
                {googleLoginActive !== false && (
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Akun di bawah belum punya kata sandi. {googleLoginActive === true
                      ? 'Login Google aktif, jadi akun ini tetap bisa masuk dengan akun Google beremail sama — langkah ini tidak tertahan. Kata sandi di sini hanya cadangan.'
                      : 'Bila emailnya akun Google dan login Google aktif, akun ini tetap bisa masuk — kata sandi di sini hanya cadangan.'}
                  </p>
                )}
                {passwordless.map((u) => (
                  <div key={u.id} className="flex flex-col gap-2 rounded-xl border border-[var(--line)] p-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-[13px] font-bold text-slate-800">{u.name}</p>
                      <p className="break-all text-[11px] text-slate-400">{u.email} · {u.role === 'OWNER' ? 'Owner' : 'Admin'}</p>
                    </div>
                    <Input
                      type="password"
                      aria-label={`Kata sandi baru untuk ${u.name}`}
                      placeholder="Min. 8 karakter"
                      value={pwByUser[u.id] ?? ''}
                      onChange={(e) => setPwByUser((m) => ({ ...m, [u.id]: e.target.value }))}
                      className="w-full sm:w-56"
                      autoComplete="new-password"
                    />
                    <Button size="sm" onClick={() => void setPasswordFor(u.id)} disabled={pwBusyId === u.id || (pwByUser[u.id] ?? '').trim().length < 8}>
                      {pwBusyId === u.id ? 'Menyimpan…' : 'Atur kata sandi'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div>
              <Link to="/owner/akun?tab=staf&dari=wizard&langkah=akun" className="btn btn-primary px-4 py-2 text-sm">
                Tambah akun staf <ArrowRight size={15} />
              </Link>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                Akun staf baru (mis. Dina) harus dibuat dulu di menu Akun sebelum kata sandinya bisa diatur di sini — wizard tidak bisa mendeteksi staf yang belum punya akun.
              </p>
            </div>
            <p className="text-[12px] leading-relaxed text-slate-500">
              Akun Owner cadangan dan detail sesi ada di <Link to="/owner/akun" className="font-bold text-brand-700 underline underline-offset-2">Akun &amp; Audit</Link>.
            </p>
          </div>
        )}

        {/* --- Aksi dalam langkah 7: checklist + cadangan + siap --- */}
        {current.id === 'peluncuran' && (
          <div className="mt-3 space-y-3 border-t border-[var(--line)] pt-3">
            <div className="space-y-1.5">
              {status.steps.map((s) => (
                <button key={s.id} type="button" onClick={() => goTo(SETUP_STEPS.findIndex((x) => x.id === s.id))} className="app-press flex w-full items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-left text-[13px] transition hover:bg-brand-50">
                  {s.done ? <CircleCheck size={16} className="shrink-0 text-emerald-600" /> : <CircleAlert size={16} className="shrink-0 text-amber-600" />}
                  <span className="min-w-0 flex-1 font-semibold text-slate-800">{s.title}</span>
                  <span className="shrink-0 text-[11px] text-slate-500">{s.done ? 'Beres' : s.skipped ? 'Dilewati' : 'Belum beres'}</span>
                  <ChevronRight size={14} className="shrink-0 text-slate-400" />
                </button>
              ))}
              <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[13px]">
                {status.backupDone ? <CircleCheck size={16} className="shrink-0 text-emerald-600" /> : <CircleAlert size={16} className="shrink-0 text-amber-600" />}
                <span className="min-w-0 flex-1 font-semibold text-slate-800">{status.backupStale ? 'Cadangan terakhir (sudah basi)' : 'Cadangan pertama'}</span>
                <span className="shrink-0 text-[11px] text-slate-500">{status.backupDetail}</span>
              </div>
            </div>
            {status.launchStale && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
                <CircleAlert size={15} className="mt-0.5 shrink-0" />
                <span><strong>Ada yang berubah sejak ditandai siap.</strong> Perbaiki pemeriksaan di atas, lalu tandai siap lagi.</span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => void downloadBackup()} disabled={busy === 'backup-file'}>
                <Download size={13} /> {busy === 'backup-file' ? 'Menyiapkan…' : 'Unduh cadangan penuh (JSON)'}
              </Button>
              {gasEnabled && (
                <Button size="sm" variant="ghost" onClick={() => void sendTelegramBackup()} disabled={busy === 'backup-telegram'}>
                  <Send size={13} /> {busy === 'backup-telegram' ? 'Mengirim…' : 'Kirim cadangan ke Telegram'}
                </Button>
              )}
              <Link to="/public/daftar" className="btn btn-ghost px-3 py-1.5 text-xs">Coba daftar sebagai peserta</Link>
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-brand-900"><Rocket size={15} /> {status.eventOpen ? 'Kelengkapan operasional beres?' : 'Siap diluncurkan?'}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-brand-800">
                  {status.eventOpen
                    ? status.launchReady
                      ? 'Sudah ditandai beres. Event sudah dibuka — penanda ini hanya catatan kelengkapan, tidak mengubah apa pun.'
                      : status.ready
                        ? 'Semua pemeriksaan lolos untuk event yang sedang berjalan. Menandai beres tidak mengubah status event.'
                        : 'Event sudah dibuka; selesaikan pemeriksaan di atas supaya operasionalnya lengkap.'
                    : status.launchReady
                      ? 'Sudah ditandai siap. Tombol ini hanya penanda — status event tidak berubah; peluncuran tetap Anda kendalikan di Manajemen Event.'
                      : status.ready
                        ? 'Semua pemeriksaan lolos. Menandai siap tidak mengubah status event atau mempublikasikan apa pun.'
                        : status.backupStale ? 'Tombol aktif setelah semua pemeriksaan di atas lolos dan cadangan baru dibuat (cadangan terakhir sudah basi).' : 'Tombol aktif setelah semua pemeriksaan di atas lolos dan cadangan pertama ada.'}
                </p>
              </div>
              <Button onClick={() => void markReady()} disabled={!status.ready || status.launchReady}>
                <ShieldCheck size={15} /> {status.launchReady ? 'Sudah ditandai beres' : status.eventOpen ? 'Tandai kelengkapan beres' : 'Siap diluncurkan'}
              </Button>
            </div>
          </div>
        )}

        {/* Deep-link ke editor yang sudah ada (langkah 2–6). */}
        {current.id !== 'akun' && current.id !== 'peluncuran' && (
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <Link to={wizardTaskUrl(current.to, current.id, { tab: current.tab })} className="btn btn-primary px-4 py-2 text-sm">
              Buka {current.title} <ArrowRight size={15} />
            </Link>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">Ketuk tugas di atas untuk langsung ke tempatnya. Di halaman tujuan ada tombol Kembali ke Wizard Setup, dan statusnya terhitung ulang otomatis.</p>
          </div>
        )}
      </Card>

      {/* Footer navigasi wizard — in-flow (bukan fixed) supaya tidak pernah menutupi konten di HP. */}
      <div className="flex items-center justify-between gap-2 pb-[env(safe-area-inset-bottom,0px)]">
        <Button variant="ghost" onClick={() => goTo(step - 1)} disabled={step === 0}>
          <ArrowLeft size={15} /> Sebelumnya
        </Button>
        {current.id !== 'peluncuran' && (
          <button type="button" onClick={() => void skipCurrent()} className="app-press rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 underline underline-offset-2 transition hover:text-brand-700">
            {currentStatus.skipped ? 'Sudah dilewati — lanjut' : 'Lewati langkah ini'}
          </button>
        )}
        {step < SETUP_STEPS.length - 1 ? (
          <Button onClick={() => goTo(step + 1)}>
            Lanjut <ArrowRight size={15} />
          </Button>
        ) : (
          <Button onClick={() => navigate('/owner/dashboard')}>
            <Wand2 size={15} /> Selesai — ke Dashboard
          </Button>
        )}
      </div>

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
