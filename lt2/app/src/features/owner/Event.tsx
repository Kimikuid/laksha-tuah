import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Copy, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Modal, SectionTitle, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { deleteArtwork, resolveArtwork, saveArtwork } from '../../lib/assetStore'
import { formatDate, getEvent, readFileAsDataURL, rupiah } from '../../lib/utils'
import type { ContestEvent, EventStatus } from '../../types'

const statuses: EventStatus[] = ['DRAFT', 'OPEN', 'CLOSED_JUDGING', 'ANNOUNCED', 'ARCHIVED']
const tone: Record<EventStatus, 'slate' | 'green' | 'amber' | 'blue' | 'purple'> = {
  DRAFT: 'slate', OPEN: 'green', CLOSED_JUDGING: 'amber', ANNOUNCED: 'blue', ARCHIVED: 'purple',
}

export function Event() {
  const { state, saveEvent, createEvent, setEventStatus } = useStore()
  const toast = useToast()
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState<ContestEvent | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [newNumber, setNewNumber] = useState(state.events.length + 1)
  const [newTheme, setNewTheme] = useState('Bebas')
  const [duplicateFrom, setDuplicateFrom] = useState<number | undefined>(undefined)
  const [qrisUrl, setQrisUrl] = useState('')
  const qrisRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    void resolveArtwork(form?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [form?.qrisImageKey])

  const onQris = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !form) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('Gunakan PNG, JPG, atau WEBP.', 'error'); return }
    const dataUrl = await readFileAsDataURL(file)
    const previous = form.qrisImageKey
    const key = await saveArtwork(file, dataUrl)
    setForm({ ...form, qrisImageKey: key })
    setQrisUrl(dataUrl)
    if (previous && previous !== key) void deleteArtwork(previous)
  }

  const removeQris = () => {
    if (!form) return
    if (form.qrisImageKey) void deleteArtwork(form.qrisImageKey)
    setForm({ ...form, qrisImageKey: undefined })
    setQrisUrl('')
  }

  const openEdit = (e: ContestEvent) => { setEditId(e.id); setForm(JSON.parse(JSON.stringify(e)) as ContestEvent) }
  const save = () => {
    if (!form) return
    saveEvent(form); setEditId(null); setForm(null); toast('Event diperbarui.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Manajemen Seri Event" subtitle="Buat, duplikat, edit konfigurasi, dan kendalikan status event" action={<Button onClick={() => setCreateOpen(true)}><Plus size={16} /> Event Baru</Button>} />
        <div className="space-y-3">
          {[...state.events].reverse().map((e) => (
            <Card key={e.id} className="!p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2"><h3 className="font-display text-lg font-bold text-slate-900">Event Ke-{e.eventNumber}</h3><Badge tone={tone[e.status]}>{e.status.replace(/_/g, ' ')}</Badge></div>
                  <p className="mt-1 text-sm text-slate-500">Tema: <strong className="text-slate-700">{e.theme}</strong> · Buka {formatDate(e.openDate)} · Tutup {formatDate(e.closeDate)} · Pengumuman {formatDate(e.announcementDate)}</p>
                  <p className="mt-1 text-xs text-slate-400">{e.packages.length} paket · {e.templates.length} template · {state.registrations.filter((r) => r.eventId === e.id).length} pendaftar</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={e.status} onChange={(ev) => { setEventStatus(e.id, ev.target.value as EventStatus); toast('Status event diperbarui.') }} className="w-44">
                    {statuses.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </Select>
                  <Button size="sm" variant="ghost" onClick={() => openEdit(e)}><Pencil size={14} /> Edit</Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Buat Event Baru">
        <div className="space-y-4">
          <Input label="Nomor Event" type="number" min={1} value={newNumber} onChange={(e) => setNewNumber(Number(e.target.value))} />
          <Input label="Tema" value={newTheme} onChange={(e) => setNewTheme(e.target.value)} />
          <Select label="Duplikat konfigurasi dari" value={duplicateFrom ?? ''} onChange={(e) => setDuplicateFrom(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Tidak ada (template default)</option>
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button onClick={() => { createEvent(newNumber, newTheme || 'Bebas', duplicateFrom); setCreateOpen(false); toast(`Event Ke-${newNumber} dibuat.`) }}><Copy size={15} /> Buat Event</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editId} onClose={() => { setEditId(null); setForm(null) }} title={`Edit Event Ke-${getEvent(state.events, editId ?? 0)?.eventNumber ?? ''}`} width="max-w-2xl">
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Judul" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <Input label="Tema" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} />
              <Input label="Tanggal Buka" type="date" value={form.openDate.slice(0, 10)} onChange={(e) => setForm({ ...form, openDate: new Date(e.target.value).toISOString() })} />
              <Input label="Tanggal Tutup" type="date" value={form.closeDate.slice(0, 10)} onChange={(e) => setForm({ ...form, closeDate: new Date(e.target.value).toISOString() })} />
              <Input label="Tanggal Pengumuman" type="date" value={form.announcementDate.slice(0, 10)} onChange={(e) => setForm({ ...form, announcementDate: new Date(e.target.value).toISOString() })} />
            </div>
            <label className="block"><span className="label">Deskripsi</span><textarea className="input min-h-[80px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <div className="flex flex-wrap gap-6 rounded-xl bg-slate-50 p-4">
              <Toggle checked={form.isAntiZonkActive} onChange={(v) => setForm({ ...form, isAntiZonkActive: v })} label="Promo Anti Zonk aktif" />
              <Toggle checked={form.isGiveawayActive} onChange={(v) => setForm({ ...form, isGiveawayActive: v })} label="Giveaway aktif" />
            </div>
            {form.isGiveawayActive && <Input label="Label Giveaway" value={form.giveawayTitle} onChange={(e) => setForm({ ...form, giveawayTitle: e.target.value })} />}
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="label">QRIS Panitia (opsional)</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="ghost" onClick={() => qrisRef.current?.click()}><ImagePlus size={14} /> Upload QRIS</Button>
                <input ref={qrisRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onQris} />
                {qrisUrl && <img src={qrisUrl} alt="QRIS panitia" className="h-20 w-20 rounded-lg border border-slate-200 object-contain" />}
                {qrisUrl && <button onClick={removeQris} className="text-xs font-semibold text-rose-500 hover:text-rose-700"><Trash2 size={13} className="inline" /> Hapus</button>}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Gambar QRIS asli milik panitia. Jika kosong, pendaftar tetap bisa memilih transfer/e-wallet.</p>
            </div>
            <label className="block"><span className="label">Instruksi Pembayaran</span><textarea className="input min-h-[72px]" value={form.paymentInfo ?? ''} onChange={(e) => setForm({ ...form, paymentInfo: e.target.value })} placeholder="Contoh: Transfer BCA 123... a.n. Panitia" /></label>
            <div>
              <p className="label">Harga Paket</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {form.packages.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3">
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700">{p.packageName}</p><p className="text-[11px] text-slate-400">{p.photoQuota} foto</p></div>
                    <Input type="number" className="w-28" value={p.price} onChange={(e) => {
                      const packages = [...form.packages]; packages[i] = { ...p, price: Number(e.target.value) }; setForm({ ...form, packages })
                    }} />
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">Harga saat ini: {form.packages.map((p) => `${p.packageCode} ${rupiah(p.price)}`).join(' · ')}</p>
            </div>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { setEditId(null); setForm(null) }}>Batal</Button><Button onClick={save}>Simpan Perubahan</Button></div>
          </div>
        )}
      </Modal>
    </div>
  )
}
