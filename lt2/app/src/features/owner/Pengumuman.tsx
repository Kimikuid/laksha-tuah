import { useMemo, useState } from 'react'
import { Megaphone, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Textarea } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, uid } from '../../lib/utils'
import type { Announcement } from '../../types'

const kindTone = (k: Announcement['kind']): 'blue' | 'amber' | 'green' | 'red' =>
  k === 'info' ? 'blue' : k === 'penutupan' ? 'amber' : k === 'pemenang' ? 'green' : 'red'

const kindLabel = (k: Announcement['kind']) =>
  k === 'info' ? 'Info' : k === 'penutupan' ? 'Penutupan' : k === 'pemenang' ? 'Pemenang' : 'Urgent'

interface AnnForm {
  id: string
  title: string
  body: string
  kind: Announcement['kind']
  startAt: string
  endAt: string
}

const blankForm = (): AnnForm => ({
  id: uid('ann'), title: '', body: '', kind: 'info', startAt: '', endAt: '',
})

export function Pengumuman() {
  const { state, saveAnnouncement, deleteAnnouncement } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [form, setForm] = useState<AnnForm | null>(null)
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Announcement | null>(null)

  const items = useMemo(
    () => (state.announcements ?? []).filter((a) => a.eventId === eventId),
    [state.announcements, eventId],
  )
  const now = Date.now()
  const isActive = (a: Announcement) => {
    const start = a.startAt ? new Date(a.startAt).getTime() : -Infinity
    const end = a.endAt ? new Date(a.endAt).getTime() : Infinity
    return now >= start && now <= end
  }

  const openNew = () => { setEditing(null); setForm(blankForm()) }
  const openEdit = (a: Announcement) => {
    setEditing(a)
    setForm({
      id: a.id, title: a.title, body: a.body, kind: a.kind,
      startAt: a.startAt ? a.startAt.slice(0, 10) : '', endAt: a.endAt ? a.endAt.slice(0, 10) : '',
    })
  }

  const save = () => {
    if (!form) return
    if (!form.title.trim() || !form.body.trim()) { toast('Judul dan isi pengumuman wajib diisi.', 'error'); return }
    if (form.startAt && form.endAt && form.endAt < form.startAt) { toast('Tanggal akhir tidak boleh sebelum tanggal awal.', 'error'); return }
    const a: Announcement = {
      id: form.id, eventId, title: form.title.trim(), body: form.body.trim(), kind: form.kind,
      startAt: form.startAt ? new Date(form.startAt).toISOString() : undefined,
      endAt: form.endAt ? new Date(form.endAt).toISOString() : undefined,
    }
    saveAnnouncement(a)
    setForm(null); setEditing(null)
    toast('Pengumuman disimpan.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Pengumuman"
          subtitle="Pengumuman per event dengan jendela tanggal tayang"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={openNew}><Plus size={16} /> Tambah Pengumuman</Button>
          </div>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Belum ada pengumuman untuk event ini.</p>
        ) : (
          <div className="space-y-3">
            {items.map((a) => (
              <Card key={a.id} className="!p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Megaphone size={16} className="shrink-0 text-brand-600" />
                      <h3 className="font-display text-base font-bold text-slate-900">{a.title}</h3>
                      <Badge tone={kindTone(a.kind)}>{kindLabel(a.kind)}</Badge>
                      <Badge tone={isActive(a) ? 'green' : 'slate'}>{isActive(a) ? 'Tayang' : 'Tidak tayang'}</Badge>
                    </div>
                    <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{a.body}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {a.startAt ? `Mulai ${formatDate(a.startAt)}` : 'Tanpa tanggal mulai'}
                      {a.endAt ? ` · sampai ${formatDate(a.endAt)}` : ' · tanpa tanggal akhir'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(a)}><Pencil size={14} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setPendingDelete(a)} aria-label={`Hapus ${a.title}`}><Trash2 size={14} /></Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>

      <Modal open={!!form} onClose={() => { setForm(null); setEditing(null) }} title={editing ? `Edit Pengumuman — ${editing.title}` : 'Tambah Pengumuman'} width="max-w-xl">
        {form && (
          <div className="space-y-4">
            <Input label="Judul" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Contoh: Pendaftaran ditutup 1 Januari" />
            <Textarea label="Isi pengumuman" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Tulis isi pengumuman…" />
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="Jenis" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Announcement['kind'] })}>
                <option value="info">Info</option>
                <option value="penutupan">Penutupan</option>
                <option value="pemenang">Pemenang</option>
                <option value="urgent">Urgent</option>
              </Select>
              <Input label="Tayang mulai" type="date" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />
              <Input label="Tayang sampai" type="date" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setForm(null); setEditing(null) }}>Batal</Button>
              <Button onClick={save}>Simpan Pengumuman</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus pengumuman?"
        message={pendingDelete ? `Pengumuman "${pendingDelete.title}" akan dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDelete) { deleteAnnouncement(pendingDelete.id); toast('Pengumuman dihapus.'); setPendingDelete(null) } }}
      />
    </div>
  )
}
