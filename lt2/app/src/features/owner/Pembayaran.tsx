import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { CreditCard, ImagePlus, Pencil, Plus, QrCode, Trash2, Wallet } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { deleteArtwork, resolveArtwork, saveArtwork } from '../../lib/assetStore'
import { readFileAsDataURL, uid } from '../../lib/utils'
import type { PaymentMethod } from '../../types'

const kindIcon = (kind: PaymentMethod['kind']) =>
  kind === 'QRIS' ? QrCode : kind === 'Bank' ? CreditCard : Wallet

interface MethodForm {
  id: string
  kind: PaymentMethod['kind']
  label: string
  accountNumber: string
  accountName: string
  qrisImageKey?: string
  active: boolean
}

const blankForm = (): MethodForm => ({
  id: uid('pay'), kind: 'QRIS', label: '', accountNumber: '', accountName: '', qrisImageKey: undefined, active: true,
})

export function Pembayaran() {
  const { state, savePaymentMethod, deletePaymentMethod, setPaymentMethodActive } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [form, setForm] = useState<MethodForm | null>(null)
  const [editing, setEditing] = useState<PaymentMethod | null>(null)
  const [pendingDelete, setPendingDelete] = useState<PaymentMethod | null>(null)
  const [qrisUrl, setQrisUrl] = useState('')
  const qrisRef = useRef<HTMLInputElement>(null)
  const [previews, setPreviews] = useState<Record<string, string>>({})

  const methods = (state.paymentMethods ?? []).filter((m) => m.eventId === eventId)
  const event = state.events.find((e) => e.id === eventId)

  useEffect(() => {
    let alive = true
    void resolveArtwork(form?.qrisImageKey).then((url) => { if (alive) setQrisUrl(url ?? '') })
    return () => { alive = false }
  }, [form?.qrisImageKey])

  useEffect(() => {
    let alive = true
    const load = async () => {
      const next: Record<string, string> = {}
      for (const m of methods.filter((x) => x.qrisImageKey)) {
        const url = await resolveArtwork(m.qrisImageKey)
        if (url) next[m.id] = url
      }
      if (alive) setPreviews(next)
    }
    void load()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.paymentMethods, eventId])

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

  const openNew = () => { setEditing(null); setForm(blankForm()); setQrisUrl('') }
  const openEdit = (m: PaymentMethod) => {
    setEditing(m)
    setForm({ id: m.id, kind: m.kind, label: m.label, accountNumber: m.accountNumber ?? '', accountName: m.accountName ?? '', qrisImageKey: m.qrisImageKey, active: m.active })
  }

  const save = () => {
    if (!form) return
    if (!form.label.trim()) { toast('Label metode wajib diisi.', 'error'); return }
    if (form.kind !== 'QRIS' && !form.accountNumber.trim()) { toast('Nomor rekening / akun wajib diisi untuk bank & e-wallet.', 'error'); return }
    const method: PaymentMethod = {
      id: form.id, eventId, kind: form.kind, label: form.label.trim(),
      accountNumber: form.accountNumber.trim() || undefined,
      accountName: form.accountName.trim() || undefined,
      qrisImageKey: form.qrisImageKey, active: form.active,
    }
    savePaymentMethod(method)
    setForm(null); setEditing(null); setQrisUrl('')
    toast(`Metode bayar "${method.label}" disimpan.`)
  }

  const toggleActive = (m: PaymentMethod) => {
    const res = setPaymentMethodActive(m.id, !m.active)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const doDelete = () => {
    if (!pendingDelete) return
    const res = deletePaymentMethod(pendingDelete.id)
    toast(res.message, res.ok ? 'success' : 'error')
    setPendingDelete(null)
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Metode Pembayaran"
          subtitle="QRIS, transfer bank, dan e-wallet per event — tampil di langkah pembayaran pendaftar"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={openNew}><Plus size={16} /> Tambah Metode</Button>
          </div>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        {methods.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center">
            <p className="font-semibold text-slate-700">Belum ada metode pembayaran untuk {event ? `Event Ke-${event.eventNumber}` : 'event ini'}</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Daftar sengaja dibiarkan kosong — jangan isi data palsu. Tambah QRIS, rekening bank, atau e-wallet asli panitia agar pendaftar bisa membayar.</p>
            <Button className="mt-4" onClick={openNew}><Plus size={16} /> Tambah Metode Bayar</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {methods.map((m) => {
              const Icon = kindIcon(m.kind)
              const used = state.registrations.some((r) => r.eventId === eventId && r.paymentMethodId === m.id)
              return (
                <Card key={m.id} className="!p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon size={20} /></span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-slate-900">{m.label}</h3>
                          <Badge tone={m.kind === 'QRIS' ? 'purple' : m.kind === 'Bank' ? 'blue' : 'green'}>{m.kind}</Badge>
                          {!m.active && <Badge tone="slate">Nonaktif</Badge>}
                          {used && <Badge tone="amber">Dipakai pendaftar</Badge>}
                        </div>
                        {m.accountNumber && <p className="mt-1 text-sm text-slate-600">{m.accountNumber}{m.accountName ? ` · a.n. ${m.accountName}` : ''}</p>}
                        {m.qrisImageKey && previews[m.id] && <img src={previews[m.id]} alt={`QRIS ${m.label}`} className="mt-2 h-20 w-20 rounded-lg border border-slate-200 object-contain" />}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Toggle checked={m.active} onChange={() => toggleActive(m)} label={m.active ? 'Aktif' : 'Nonaktif'} />
                      <Button size="sm" variant="ghost" onClick={() => openEdit(m)}><Pencil size={14} /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete(m)} aria-label={`Hapus ${m.label}`}><Trash2 size={14} /></Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
        <p className="mt-4 text-xs text-slate-400">Metode yang sudah dipakai pendaftar tidak bisa dihapus — nonaktifkan saja. Metode aktif terakhir tidak bisa dinonaktifkan atau dihapus.</p>
      </Card>

      <Modal open={!!form} onClose={() => { setForm(null); setEditing(null); setQrisUrl('') }} title={editing ? `Edit Metode — ${editing.label}` : 'Tambah Metode Bayar'} width="max-w-lg">
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Jenis" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PaymentMethod['kind'] })}>
                <option value="QRIS">QRIS</option>
                <option value="Bank">Bank</option>
                <option value="E-Wallet">E-Wallet</option>
              </Select>
              <Input label="Label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={form.kind === 'QRIS' ? 'QRIS Laksha Tuah' : form.kind === 'Bank' ? 'Transfer BCA' : 'DANA / GoPay'} />
            </div>
            {form.kind !== 'QRIS' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Nomor rekening / akun" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder="Nomor asli panitia" />
                <Input label="Atas nama" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} placeholder="Nama pemilik rekening" />
              </div>
            )}
            {form.kind === 'QRIS' && (
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="label">Gambar QRIS</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="ghost" onClick={() => qrisRef.current?.click()}><ImagePlus size={14} /> Upload QRIS</Button>
                  <input ref={qrisRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onQris} />
                  {qrisUrl && <img src={qrisUrl} alt="QRIS" className="h-20 w-20 rounded-lg border border-slate-200 object-contain" />}
                  {qrisUrl && <button onClick={() => { if (form.qrisImageKey) void deleteArtwork(form.qrisImageKey); setForm({ ...form, qrisImageKey: undefined }); setQrisUrl('') }} className="text-xs font-semibold text-rose-500 hover:text-rose-700"><Trash2 size={13} className="inline" /> Hapus</button>}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">Unggah gambar QRIS asli panitia. Disimpan di penyimpanan aset perangkat, bukan di localStorage.</p>
              </div>
            )}
            <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Aktif — tampil di langkah pembayaran" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setForm(null); setEditing(null); setQrisUrl('') }}>Batal</Button>
              <Button onClick={save}>Simpan Metode</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus metode bayar?"
        message={pendingDelete ? `Metode "${pendingDelete.label}" akan dihapus. Metode yang sudah dipakai pendaftar tidak bisa dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={doDelete}
      />
    </div>
  )
}
