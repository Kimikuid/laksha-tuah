import { useState } from 'react'
import { KeyRound, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, formatDate, uid } from '../../lib/utils'
import type { StaffUser } from '../../types'

export function Akun() {
  const { state, saveStaffUser, deleteStaffUser, setPassword, changeOwnPassword, issueRecoveryCode, gasEnabled, gasCreateRecoveryCode, gasChangePassword, gasCreateStaffUser, gasSetStaffPassword } = useStore()
  const toast = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'OWNER' | 'ADMIN'>('ADMIN')
  // Kata sandi akun baru — hanya dipakai dalam mode GAS (backend wajib
  // menerima kata sandi saat membuat akun; mode lokal tetap tanpa sandi).
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pendingDelete, setPendingDelete] = useState<StaffUser | null>(null)
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editRole, setEditRole] = useState<'OWNER' | 'ADMIN'>('ADMIN')
  const [editActive, setEditActive] = useState(true)
  const [pwTarget, setPwTarget] = useState<StaffUser | null>(null)
  const [newPw, setNewPw] = useState('')
  const [newPw2, setNewPw2] = useState('')
  const [recoveryShown, setRecoveryShown] = useState<Record<string, string>>({})
  const [oldPw, setOldPw] = useState('')
  const [ownPw, setOwnPw] = useState('')
  const [ownPw2, setOwnPw2] = useState('')

  const staff = state.staffUsers ?? []
  const owners = staff.filter((u) => u.role === 'OWNER')
  const primaryOwner = staff.find((u) => u.isPrimaryOwner) ?? owners[0]
  const withoutPassword = staff.filter((u) => !u.passwordHash)
  const currentStaff = staff.find((u) => u.id === state.currentUser?.id)
  const audit = state.auditLog.slice(-12).reverse()

  const create = () => {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) { toast('Nama dan email valid wajib diisi.', 'error'); return }
    if (staff.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) { toast('Email sudah terdaftar.', 'error'); return }
    if (gasEnabled) {
      // Mode GAS: akun dibuat di server (createStaffUser) — kata sandi
      // wajib diisi karena backend tidak menerima akun tanpa sandi.
      if (pw.length < 8) { toast('Kata sandi minimal 8 karakter.', 'error'); return }
      if (pw !== pw2) { toast('Ulangi kata sandi tidak cocok.', 'error'); return }
      void (async () => {
        const res = await gasCreateStaffUser(name.trim(), email.trim(), pw, role)
        toast(res.message, res.ok ? 'success' : 'error')
        if (res.ok) { setName(''); setEmail(''); setPw(''); setPw2('') }
      })()
      return
    }
    saveStaffUser({
      id: uid('usr'), name: name.trim(), email: email.trim(), role,
      passwordHash: null, active: true, isPrimaryOwner: false,
      recoveryCodeHash: null, recoverySalt: null, recoveryAttempts: 0, recoveryLockedUntil: null,
    })
    setName(''); setEmail('')
    toast(`Akun ${role === 'OWNER' ? 'Owner' : 'Admin'} baru ditambahkan. Atur kata sandinya sebelum dipakai login (first-run setup).`)
  }

  const saveEdit = () => {
    if (!editing) return
    if (!editName.trim() || !/^\S+@\S+\.\S+$/.test(editEmail.trim())) { toast('Nama dan email valid wajib diisi.', 'error'); return }
    if (staff.some((u) => u.id !== editing.id && u.email.toLowerCase() === editEmail.trim().toLowerCase())) { toast('Email sudah dipakai akun lain.', 'error'); return }
    saveStaffUser({ ...editing, name: editName.trim(), email: editEmail.trim(), role: editRole, active: editActive })
    setEditing(null)
    toast('Akun diperbarui.')
  }

  const doDelete = () => {
    if (!pendingDelete) return
    const res = deleteStaffUser(pendingDelete.id)
    toast(res.message, res.ok ? 'success' : 'error')
    setPendingDelete(null)
  }

  const doSetPassword = () => {
    if (!pwTarget) return
    if (newPw.length < 8) { toast('Kata sandi minimal 8 karakter.', 'error'); return }
    if (newPw !== newPw2) { toast('Ulangi kata sandi tidak cocok.', 'error'); return }
    if (gasEnabled) {
      // Mode GAS: kata sandi diatur di server (setStaffPassword) — hash
      // tidak pernah disimpan lokal.
      void (async () => {
        const res = await gasSetStaffPassword(pwTarget.id, newPw)
        toast(res.message, res.ok ? 'success' : 'error')
        if (res.ok) { setPwTarget(null); setNewPw(''); setNewPw2('') }
      })()
      return
    }
    const res = setPassword(pwTarget.id, newPw)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) { setPwTarget(null); setNewPw(''); setNewPw2('') }
  }

  const doIssueRecovery = (u: StaffUser) => {
    if (gasEnabled) {
      // Mode GAS: kode diterbitkan di server (tampil sekali).
      void (async () => {
        const res = await gasCreateRecoveryCode()
        if (!res.ok || !res.code) { toast(res.message, 'error'); return }
        setRecoveryShown((prev) => ({ ...prev, [u.id]: res.code as string }))
        toast('Kode pemulihan diterbitkan — hanya tampil sekali.')
      })()
      return
    }
    const res = issueRecoveryCode(u.id)
    if (!res.ok || !res.code) { toast(res.message, 'error'); return }
    setRecoveryShown((prev) => ({ ...prev, [u.id]: res.code as string }))
    toast('Kode pemulihan diterbitkan — hanya tampil sekali.')
  }

  const doChangeOwn = () => {
    if (!currentStaff) { toast('Tidak ada sesi staf aktif.', 'error'); return }
    if (ownPw.length < 8) { toast('Kata sandi baru minimal 8 karakter.', 'error'); return }
    if (ownPw !== ownPw2) { toast('Ulangi kata sandi baru tidak cocok.', 'error'); return }
    if (gasEnabled) {
      // Mode GAS: kata sandi lama diverifikasi di server (hash lokal null).
      void (async () => {
        const res = await gasChangePassword(oldPw, ownPw)
        toast(res.message, res.ok ? 'success' : 'error')
        if (res.ok) { setOldPw(''); setOwnPw(''); setOwnPw2('') }
      })()
      return
    }
    const res = changeOwnPassword(currentStaff.id, oldPw, ownPw)
    toast(res.message, res.ok ? 'success' : 'error')
    if (res.ok) { setOldPw(''); setOwnPw(''); setOwnPw2('') }
  }

  const backup = () => {
    downloadDataUrl(`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(state, null, 2))}`, `cadangan-laksha-${new Date().toISOString().slice(0, 10)}.json`)
    toast('Cadangan data diunduh.')
  }

  return (
    <div className="space-y-6">
      {primaryOwner && !primaryOwner.passwordHash && !gasEnabled && (
        <Card className="!border-amber-300 !bg-amber-50">
          <SectionTitle title="Pengaturan Awal Owner" subtitle="Tidak ada kata sandi default di mana pun — Owner utama belum punya kata sandi. Atur sekarang sebelum akun dipakai." />
          <p className="mb-3 text-sm text-amber-800">Owner utama: <strong>{primaryOwner.name}</strong> ({primaryOwner.email}). Pengaturan kata sandi memerlukan peran Owner aktif — bila Anda belum masuk sebagai Owner, ganti peran lewat pengalih peran di sidebar terlebih dahulu.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setPwTarget(primaryOwner)}><KeyRound size={15} /> Atur Kata Sandi Owner</Button>
          </div>
        </Card>
      )}

      {owners.length === 1 && (
        <Card className="!border-amber-300 !bg-amber-50">
          <SectionTitle title="Owner Cadangan" subtitle="Hanya ada 1 akun Owner. Bila Owner utama kehilangan akses, tidak ada yang bisa memulihkan akun." />
          <Button onClick={() => { setRole('OWNER'); document.getElementById('field-nama')?.focus() }}>Tambah Owner Cadangan</Button>
        </Card>
      )}

      <Card>
        <SectionTitle title="Akun & Audit" subtitle="Kelola akun staf Owner/Admin, kata sandi, sesi aktif, dan kode pemulihan" action={<Button size="sm" variant="ghost" onClick={backup}><ShieldCheck size={14} /> Ekspor Cadangan</Button>} />
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <p className="label">Tambah Akun</p>
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <Input label="Nama" value={name} onChange={(e) => setName(e.target.value)} />
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Select label="Peran" value={role} onChange={(e) => setRole(e.target.value as 'OWNER' | 'ADMIN')}><option value="ADMIN">Admin</option><option value="OWNER">Owner</option></Select>
              {gasEnabled && (
                <>
                  <Input label="Kata sandi (min. 8 karakter)" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
                  <Input label="Ulangi kata sandi" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
                </>
              )}
              <Button className="w-full" onClick={create}><UserPlus size={16} /> Tambah Akun</Button>
              {gasEnabled ? (
                <p className="text-[11px] text-slate-400">Mode GAS: akun langsung dibuat di Google Sheets dan bisa dipakai login setelah dibuat.</p>
              ) : (
                <p className="text-[11px] text-slate-400">Akun baru dibuat tanpa kata sandi (first-run setup). Owner mengatur kata sandi lewat tombol "Atur sandi" di daftar akun.</p>
              )}
            </div>
            {currentStaff && (
              <div className="mt-4">
                <p className="label">Ubah Kata Sandi Saya ({currentStaff.name})</p>
                <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <Input label="Kata sandi lama" type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
                  <Input label="Kata sandi baru (min. 8 karakter)" type="password" value={ownPw} onChange={(e) => setOwnPw(e.target.value)} />
                  <Input label="Ulangi kata sandi baru" type="password" value={ownPw2} onChange={(e) => setOwnPw2(e.target.value)} />
                  <Button className="w-full" variant="dark" onClick={doChangeOwn}>Ubah Kata Sandi</Button>
                </div>
              </div>
            )}
          </div>
          <div>
            <p className="label">Daftar Akun Staf</p>
            <div className="space-y-2">
              {staff.map((u) => (
                <div key={u.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500"><ShieldCheck size={18} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{u.name} {state.currentUser?.id === u.id && <Badge tone="amber">Anda</Badge>}</p>
                      <p className="truncate text-xs text-slate-400">{u.email}</p>
                    </div>
                    <Badge tone={u.role === 'OWNER' ? 'purple' : 'blue'}>{u.role}</Badge>
                    {u.role === 'OWNER' && <Badge tone={u.isPrimaryOwner ? 'amber' : 'slate'}>{u.isPrimaryOwner ? 'Utama' : 'Cadangan'}</Badge>}
                    {!u.active && <Badge tone="slate">Nonaktif</Badge>}
                    {!u.passwordHash && <Badge tone="red">Belum ada sandi</Badge>}
                  </div>
                  {recoveryShown[u.id] && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                      <p className="text-xs font-semibold text-amber-900">Kode pemulihan {u.name} — hanya tampil sekali</p>
                      <code className="mt-1 block font-mono text-sm font-bold tracking-wider text-slate-900">{recoveryShown[u.id]}</code>
                      <p className="mt-1 text-[11px] text-amber-800">Simpan di tempat aman. Kode dipakai sekali di alur "Lupa password" (email + kode + kata sandi baru).</p>
                      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setRecoveryShown((prev) => { const next = { ...prev }; delete next[u.id]; return next })}>Saya sudah menyimpan</Button>
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(u); setEditName(u.name); setEditEmail(u.email); setEditRole(u.role); setEditActive(u.active) }}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setPwTarget(u); setNewPw(''); setNewPw2('') }}><KeyRound size={13} /> Atur sandi</Button>
                    <Button size="sm" variant="ghost" onClick={() => doIssueRecovery(u)}>Buat kode pemulihan</Button>
                    {u.recoveryCodeHash && <Button size="sm" variant="ghost" onClick={() => doIssueRecovery(u)}>Buat kode baru</Button>}
                    {state.currentUser?.id !== u.id && <Button size="sm" variant="ghost" onClick={() => setPendingDelete(u)} aria-label={`Hapus ${u.name}`}><Trash2 size={13} /> Hapus</Button>}
                  </div>
                </div>
              ))}
              {staff.length === 0 && <p className="text-sm text-slate-500">Belum ada akun staf.</p>}
            </div>
            {!gasEnabled && withoutPassword.length > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{withoutPassword.length} akun belum punya kata sandi: {withoutPassword.map((u) => u.name).join(', ')}. Akun tanpa kata sandi tidak bisa login.</p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <SectionTitle title="Sesi Aktif" subtitle="Sesi login staf yang tercatat" />
        {(state.sessions ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada sesi staf tercatat. Sesi dibuat saat login staf berhasil.</p>
        ) : (
          <div className="space-y-2">
            {[...(state.sessions ?? [])].reverse().slice(0, 20).map((s) => {
              const u = staff.find((x) => x.id === s.userId)
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-2.5 text-sm">
                  <span className="text-slate-700"><strong>{u?.name ?? s.userId}</strong> <span className="text-xs text-slate-400">({u?.role ?? '-'})</span></span>
                  <span className="text-xs text-slate-400">Masuk {formatDate(s.createdAt, true)} · aktif terakhir {formatDate(s.lastActiveAt, true)}</span>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle title="Audit Log" subtitle="Aktivitas tercatat dari aksi nyata di aplikasi" />
        {audit.length === 0 ? <p className="text-sm text-slate-500">Belum ada aktivitas tercatat.</p> : (
          <div className="space-y-2">
            {audit.map((a) => (
              <div key={a.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-2.5 text-sm">
                <span className="h-2 w-2 shrink-0 rounded-full bg-brand-400" />
                <span className="flex-1 text-slate-700"><strong>{a.action}</strong> · {a.detail} <span className="text-xs text-slate-400">oleh {a.actor}</span></span>
                <span className="text-xs text-slate-400">{formatDate(a.at, true)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit Akun — ${editing.name}` : 'Edit Akun'}>
        {editing && (
          <div className="space-y-4">
            <Input label="Nama" value={editName} onChange={(e) => setEditName(e.target.value)} />
            <Input label="Email" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            <Select label="Peran" value={editRole} onChange={(e) => setEditRole(e.target.value as 'OWNER' | 'ADMIN')}><option value="ADMIN">Admin</option><option value="OWNER">Owner</option></Select>
            <Toggle checked={editActive} onChange={setEditActive} label="Akun aktif" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Batal</Button>
              <Button onClick={saveEdit}>Simpan Perubahan</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!pwTarget} onClose={() => setPwTarget(null)} title={pwTarget ? `Atur Kata Sandi — ${pwTarget.name}` : 'Atur Kata Sandi'}>
        {pwTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Hanya Owner yang boleh mengatur kata sandi staf. Minimal 8 karakter.</p>
            <Input label="Kata sandi baru" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <Input label="Ulangi kata sandi baru" type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPwTarget(null)}>Batal</Button>
              <Button onClick={doSetPassword}>Simpan Kata Sandi</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus akun staf?"
        message={pendingDelete ? `Akun ${pendingDelete.name} (${pendingDelete.role}) akan dihapus. Owner utama dan Owner aktif terakhir tidak bisa dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={doDelete}
      />
    </div>
  )
}
