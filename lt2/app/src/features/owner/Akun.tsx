import { useState } from 'react'
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { downloadDataUrl, formatDate, uid } from '../../lib/utils'
import type { Role } from '../../types'

export function Akun() {
  const { state, addUser, removeUser } = useStore()
  const toast = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Exclude<Role, 'PUBLIC'>>('ADMIN')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  const audit = state.auditLog.slice(-12).reverse()

  const create = () => {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) { toast('Nama dan email valid wajib diisi.', 'error'); return }
    if (state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) { toast('Email sudah terdaftar.', 'error'); return }
    addUser({ id: uid('usr'), name: name.trim(), email: email.trim(), role, isActive: true })
    setName(''); setEmail(''); toast('Akun baru ditambahkan.')
  }

  const backup = () => {
    downloadDataUrl(`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(state, null, 2))}`, `cadangan-laksha-${new Date().toISOString().slice(0, 10)}.json`)
    toast('Cadangan data diunduh.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Akun & Audit" subtitle="Kelola akun admin/owner dan tinjau aktivitas terbaru" action={<Button size="sm" variant="ghost" onClick={backup}><ShieldCheck size={14} /> Ekspor Cadangan</Button>} />
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <p className="label">Tambah Akun</p>
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <Input label="Nama" value={name} onChange={(e) => setName(e.target.value)} />
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Select label="Peran" value={role} onChange={(e) => setRole(e.target.value as Exclude<Role, 'PUBLIC'>)}><option value="ADMIN">Admin</option><option value="OWNER">Owner</option></Select>
              <Button className="w-full" onClick={create}><UserPlus size={16} /> Tambah Akun</Button>
            </div>
          </div>
          <div>
            <p className="label">Daftar Akun</p>
            <div className="space-y-2">
              {state.users.map((u) => (
                <div key={u.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500"><ShieldCheck size={18} /></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{u.name} {state.currentUser?.id === u.id && <Badge tone="amber">Anda</Badge>}</p><p className="truncate text-xs text-slate-400">{u.email}</p></div>
                  <Badge tone={u.role === 'OWNER' ? 'purple' : 'blue'}>{u.role}</Badge>
                  {state.currentUser?.id !== u.id && <button aria-label={`Hapus ${u.name}`} onClick={() => setPendingDelete(u.id)} className="text-slate-300 hover:text-rose-500"><Trash2 size={15} /></button>}
                </div>
              ))}
            </div>
          </div>
        </div>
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

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus akun?"
        message="Akun yang dihapus tidak dapat dikembalikan. Aktivitas ini akan tercatat di audit log."
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => {
          const target = state.users.find((u) => u.id === pendingDelete)
          removeUser(pendingDelete ?? '')
          if (target) toast(`${target.name} dihapus.`)
        }}
      />
    </div>
  )
}
