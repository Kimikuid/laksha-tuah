import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Megaphone, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, Textarea, Toggle, useToast } from '../../components/ui'
import { formatDate, uid } from '../../lib/utils'
import type { Announcement } from '../../types'

// ADAPTASI PORT: live memakai react-query + api.listAnnouncements; di lt2
// (tanpa react-query) daftar dibaca dari store yang sudah terhidrasi
// (state.announcements) dan simpan/hapus memakai method sinkron lt2.
type AnnouncementRow = Announcement

const KIND_META: Record<Announcement['kind'], { label: string; tone: 'blue' | 'amber' | 'green' | 'red' }> = {
  INFO: { label: 'Info', tone: 'blue' },
  CLOSING: { label: 'Penutupan', tone: 'amber' },
  WINNER: { label: 'Pemenang', tone: 'green' },
  URGENT: { label: 'Urgent', tone: 'red' },
}

interface AnnouncementForm {
  title: string
  body: string
  kind: Announcement['kind']
  startsAt: string
  endsAt: string
  isActive: boolean
  /** OC-12: pengumuman membawa eventId — Beranda hanya menampilkan
   *  pengumuman event yang sedang dibuka. */
  eventId: number
}

const today = () => new Date().toISOString().slice(0, 10)

export function Pengumuman() {
  const { state, saveAnnouncement, deleteAnnouncement } = useStore()
  const toast = useToast()
  const rows: AnnouncementRow[] = state.announcements ?? []
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AnnouncementRow | null>(null)
  const [form, setForm] = useState<AnnouncementForm>({ title: '', body: '', kind: 'INFO', startsAt: today(), endsAt: '', isActive: true, eventId: state.events.find((e) => e.id === state.activeEventId)?.id ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0 })
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementRow | null>(null)

  const openCreate = () => {
    setEditing(null)
    setForm({ title: '', body: '', kind: 'INFO', startsAt: today(), endsAt: '', isActive: true, eventId: form.eventId })
    setFormOpen(true)
  }

  const openEdit = (a: AnnouncementRow) => {
    setEditing(a)
    setForm({
      title: a.title,
      body: a.body,
      kind: a.kind as Announcement['kind'],
      startsAt: a.startsAt,
      endsAt: a.endsAt ?? '',
      isActive: a.isActive,
      eventId: a.eventId ?? form.eventId,
    })
    setFormOpen(true)
  }

  const submit = async () => {
    if (!form.title.trim() || !form.body.trim()) { toast('Judul dan isi pengumuman wajib diisi.', 'error'); return }
    if (form.endsAt && form.endsAt < form.startsAt) { toast('Tanggal selesai tidak boleh sebelum tanggal mulai.', 'error'); return }
    const announcement: Announcement = {
      id: editing?.id ?? uid('ann'),
      title: form.title.trim(),
      body: form.body.trim(),
      kind: form.kind,
      startsAt: form.startsAt,
      endsAt: form.endsAt || undefined,
      isActive: form.isActive,
      eventId: form.eventId,
      createdAt: editing?.createdAt ?? new Date().toISOString(),
    }
    setSaving(true)
    const res = await saveAnnouncement(announcement)
    setSaving(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    setFormOpen(false)
  }

  const windowLabel = (a: AnnouncementRow) => {
    const now = today()
    if (!a.isActive) return 'Dimatikan Owner'
    if (a.startsAt > now) return `Mulai tampil ${formatDate(a.startsAt)}`
    if (a.endsAt && a.endsAt < now) return 'Sudah berakhir'
    return `Sedang tampil${a.endsAt ? ` · sampai ${formatDate(a.endsAt)}` : ''}`
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Pengumuman"
          subtitle="Pengumuman aktif tampil sebagai banner di Beranda selama jendela tanggalnya; pengumuman lain tampil di daftar tab Info"
          action={<Button size="sm" onClick={openCreate}><Plus size={14} /> Buat Pengumuman</Button>}
        />
        <p className="mb-3 text-xs font-medium text-slate-500">
          Tampilan Beranda lainnya (hero, carousel, FAQ, testimoni) diatur di{' '}
          <Link to="/owner/konten" className="font-bold text-brand-700 underline">Konten Beranda</Link>.
        </p>
        {rows.length === 0 ? (
          <EmptyState icon={<Megaphone size={26} />} title="Belum ada pengumuman" description="Buat pengumuman pertama Anda — misalnya pembukaan pendaftaran, pengingat penutupan, atau pengumuman pemenang. Beranda akan menampilkannya sebagai banner selama tanggalnya aktif." />
        ) : (
          <div className="space-y-2">
            {rows.map((a) => (
              <div key={a.id} className="flex flex-col gap-2.5 rounded-xl border border-[var(--line)] p-3 sm:flex-row sm:items-start">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span className={`icon-tile shrink-0  ${a.kind === 'URGENT' ? 'bg-brand-700 text-white' : 'bg-gold-100 text-gold-700'}`}><Megaphone size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="break-words text-sm font-bold text-slate-900">{a.title}</span>
                    <Badge tone={KIND_META[a.kind as Announcement['kind']]?.tone ?? 'slate'}>{KIND_META[a.kind as Announcement['kind']]?.label ?? a.kind}</Badge>
                    <Badge tone={a.isActive && windowLabel(a).startsWith('Sedang') ? 'green' : 'slate'}>{windowLabel(a)}</Badge>
                  </p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">{a.body}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">Tampil {formatDate(a.startsAt)}{a.endsAt ? ` – ${formatDate(a.endsAt)}` : ' – tanpa batas akhir'}</p>
                </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  <button onClick={() => openEdit(a)} aria-label={`Edit pengumuman ${a.title}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700">
                    <Pencil size={14} />
                  </button>
                  <button onClick={() => setDeleteTarget(a)} aria-label={`Hapus pengumuman ${a.title}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-400 transition hover:border-rose-200 hover:text-rose-600">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Pengumuman' : 'Buat Pengumuman'}>
        <div className="space-y-3">
          <Input label="Judul pengumuman" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Pendaftaran Event Ke-1 ditutup 1 Januari 2027" />
          <Textarea label="Isi pengumuman" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Tulis isi pengumuman untuk peserta…" rows={4} />
          <Select label="Jenis" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Announcement['kind'] })}>
            <option value="INFO">Info — kabar umum</option>
            <option value="CLOSING">Penutupan — pengingat batas pendaftaran</option>
            <option value="WINNER">Pemenang — pengumuman pemenang</option>
            <option value="URGENT">Urgent — tampil sebagai banner utama marun</option>
          </Select>
          <div className="grid grid-cols-2 gap-2.5">
            <Input label="Mulai tampil" type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Input label="Selesai tampil (opsional)" type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </div>
          <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Aktif (tampil di Beranda selama jendela tanggalnya)" />
          <Select label="Event" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: Number(e.target.value) })}>
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber} — {e.theme}</option>)}
          </Select>
          <div className="flex gap-2 pt-1">
            <Button variant="ghost" className="flex-1" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button className="flex-1" onClick={() => void submit()} disabled={saving}>{saving ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Buat pengumuman'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Hapus pengumuman ini?"
        message={`"${deleteTarget?.title ?? ''}" akan hilang dari banner dan daftar Pengumuman di Beranda.`}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteTarget) return
          const res = await deleteAnnouncement(deleteTarget.id)
          toast(res.message, res.ok ? 'success' : 'error')
          setDeleteTarget(null)
        }}
      />
    </div>
  )
}
