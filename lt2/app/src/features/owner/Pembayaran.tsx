import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ArrowDown, ArrowUp, CreditCard, ImagePlus, Landmark, Pencil, Plus, QrCode, Trash2, Wallet } from 'lucide-react'
import { useStore, type PaymentMethodInput } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Toggle, useFokusSorot, useToast } from '../../components/ui'
import { qrisImageSrc, saveArtwork } from '../../lib/assetStore'
import { useLocation } from 'react-router-dom'
import { parseDeepLink } from '../../lib/deepLink'
import { dataUrlToBase64, gasUploadQrisImage, isGasEnabled } from '../../lib/gas'
import { readFileAsDataURL } from '../../lib/utils'
import { normalizePaymentMethodType } from '../../lib/paymentMethod'
import type { PaymentMethodItem, PaymentMethodType } from '../../types'

export const METHOD_META: Record<PaymentMethodType, { label: string; desc: string; icon: typeof QrCode }> = {
  QRIS: { label: 'QRIS', desc: 'Scan kode QRIS panitia', icon: QrCode },
  TRANSFER: { label: 'Transfer Bank', desc: 'Transfer ke rekening bank', icon: Landmark },
  EWALLET: { label: 'E-Wallet', desc: 'DANA, OVO, GoPay, ShopeePay', icon: Wallet },
}

interface MethodForm {
  methodType: PaymentMethodType
  label: string
  detail: string
  accountName: string
  qrisKey: string | null
  qrisPreview: string
  isActive: boolean
}

const emptyForm: MethodForm = {
  methodType: 'QRIS', label: '', detail: '', accountName: '', qrisKey: null, qrisPreview: '', isActive: true,
}

export function Pembayaran() {
  const { state, setActiveEvent, createPaymentMethod, updatePaymentMethod, setPaymentMethodActive, deletePaymentMethod, movePaymentMethod } = useStore()
  const toast = useToast()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? activeEvent?.id ?? 0
  const setEventId = setActiveEvent
  const event = state.events.find((e) => e.id === eventId) ?? activeEvent
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PaymentMethodItem | null>(null)
  const [form, setForm] = useState<MethodForm>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<PaymentMethodItem | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const qrisRef = useRef<HTMLInputElement>(null)

  const methods = event
    ? state.paymentMethods.filter((m) => m.eventId === event.id)
      .map((m) => ({ ...m, methodType: normalizePaymentMethodType(m.methodType, m.label) }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    : []
  const activeCount = methods.filter((m) => m.isActive).length

  useEffect(() => {
    if (!formOpen || !editing?.qrisImageKey) return
    let alive = true
    void qrisImageSrc(editing.qrisImageKey).then((url) => {
      if (alive && url) setForm((f) => ({ ...f, qrisPreview: f.qrisPreview || url }))
    })
    return () => { alive = false }
  }, [formOpen, editing])

  // Thumbnail QRIS daftar: selesaikan qrisImageKey (URL Pages bentuk baru,
  // kunci artwork lama sebagai cadangan). Label daftar memakai keberadaan
  // qrisImageKey — bukan qrisUrl yang tidak pernah terhidrasi.
  const [qrisThumbs, setQrisThumbs] = useState<Record<number, string>>({})
  const qrisKeys = methods.filter((m) => m.methodType === 'QRIS' && m.qrisImageKey).map((m) => `${m.id}:${m.qrisImageKey}`).join('|')
  useEffect(() => {
    let alive = true
    void Promise.all(methods.filter((m) => m.methodType === 'QRIS' && m.qrisImageKey).map(async (m) => {
      const url = await qrisImageSrc(m.qrisImageKey)
      return url ? [m.id, url] as const : null
    })).then((pairs) => {
      if (alive) setQrisThumbs(Object.fromEntries(pairs.filter(Boolean) as [number, string][]))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrisKeys])

  if (!event) {
    return (
      <Card>
        <SectionTitle title="Metode Pembayaran" subtitle="Belum ada event — buat event dulu di Manajemen Event, lalu metode pembayaran bisa diatur di sini." />
      </Card>
    )
  }

  const location = useLocation()
  const deep = parseDeepLink(location.search)
  useFokusSorot(deep.fokus)
  const deepDone = useRef(false)
  const openCreate = (type: PaymentMethodType = 'QRIS') => {
    setEditing(null)
    setForm({ ...emptyForm, methodType: type })
    setFormOpen(true)
  }

  useEffect(() => { if (!deepDone.current && deep.aksi === 'tambah-metode') { deepDone.current = true; openCreate() } })

  const openEdit = (m: PaymentMethodItem) => {
    setEditing(m)
    setForm({
      methodType: m.methodType,
      label: m.label,
      detail: m.detail ?? '',
      accountName: m.accountName ?? '',
      qrisKey: m.qrisImageKey ?? null,
      qrisPreview: '',
      isActive: m.isActive,
    })
    setFormOpen(true)
  }

  const onQrisFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast('Gambar QRIS harus PNG, JPG, atau WEBP.', 'error')
      return
    }
    const dataUrl = await readFileAsDataURL(file)
    if (isGasEnabled()) {
      // Unggah ke repo lewat GAS supaya peserta di perangkat lain ikut
      // melihat gambarnya; URL Pages-nya yang disimpan sebagai kunci.
      try {
        const up = await gasUploadQrisImage(file.name, dataUrlToBase64(dataUrl))
        setForm((f) => ({ ...f, qrisKey: up.pagesUrl, qrisPreview: dataUrl }))
        toast('Gambar QRIS terunggah — jangan lupa simpan. Gambar tampil ke peserta sesudah deploy Pages (±2 menit).')
        return
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Unggah gambar QRIS gagal.', 'error')
        return
      }
    }
    const key = await saveArtwork(file, dataUrl)
    setForm((f) => ({ ...f, qrisKey: key, qrisPreview: dataUrl }))
    toast('Gambar QRIS terunggah — jangan lupa simpan.')
  }

  const save = async () => {
    if (!form.label.trim()) { toast('Label metode wajib diisi, misalnya "QRIS Laksha" atau "BCA 1234567890".', 'error'); return }
    setSaving(true)
    const input: PaymentMethodInput = {
      eventId: event.id,
      methodType: form.methodType,
      label: form.label.trim(),
      detail: form.detail.trim(),
      accountName: form.accountName.trim(),
      qrisKey: form.methodType === 'QRIS' ? form.qrisKey : null,
      isActive: form.isActive,
    }
    const res = editing
      ? await updatePaymentMethod({ ...input, id: editing.id })
      : await createPaymentMethod(input)
    setSaving(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    // Metode baru yang dibuat nonaktif, atau edit yang mengubah status lewat
    // form, diselaraskan lewat aksi aktif/nonaktif agar aturan metode aktif
    // terakhir tetap ditegakkan server.
    toast(res.message)
    setFormOpen(false)
    setEditing(null)
  }

  const toggleActive = async (m: PaymentMethodItem) => {
    setBusyId(m.id)
    // ADAPTASI: setPaymentMethodActive lt2 bertipe (id: string, …) sementara
    // PaymentMethodItem.id live bertipe number.
    const res = await setPaymentMethodActive(String(m.id), !m.isActive)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    setBusyId(target.id)
    // ADAPTASI: deletePaymentMethod lt2 bertipe (id: string); lihat catatan
    // di atas (id numerik → String).
    const res = await deletePaymentMethod(String(target.id))
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Metode Pembayaran"
          subtitle="Metode aktif tampil di langkah Pembayaran saat peserta mendaftar — termasuk gambar QRIS"
          action={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Select value={event.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-40" aria-label="Pilih event">
                {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
              </Select>
              <span data-fokus="tambah-metode"><Button onClick={() => openCreate()}><Plus size={15} /> Tambah Metode</Button></span>
            </div>
          }
        />
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone={activeCount > 0 ? 'green' : 'amber'}>{activeCount} metode aktif</Badge>
          <span>Urutan di daftar ini = urutan tampil ke peserta (tombol naik/turun). Minimal satu metode harus tetap aktif. Metode yang sudah dipakai pendaftaran tidak bisa dihapus permanen — hanya dinonaktifkan agar riwayat pembayaran tetap utuh.</span>
        </div>

        {methods.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-brand-200 bg-brand-50/50 px-4 py-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white"><QrCode size={22} /></span>
            <p className="mt-3 font-display text-base font-bold text-slate-900">Belum ada metode pembayaran untuk Event Ke-{event.eventNumber}</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Tambahkan metode pertama agar peserta bisa membayar. Paling cepat: unggah gambar QRIS panitia — setelah aktif, QRIS langsung tampil di halaman pendaftaran.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={() => openCreate('QRIS')}><QrCode size={15} /> Tambah QRIS & Unggah Gambar</Button>
              <Button variant="ghost" onClick={() => openCreate('TRANSFER')}><Landmark size={15} /> Transfer Bank</Button>
              <Button variant="ghost" onClick={() => openCreate('EWALLET')}><Wallet size={15} /> E-Wallet</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {methods.map((m, mi) => {
              const Meta = METHOD_META[m.methodType]
              return (
                <div key={m.id} className={`rounded-2xl border p-3 transition-colors duration-200 sm:p-4 ${m.isActive ? 'border-[var(--line)] bg-white' : 'border-[var(--line)] bg-slate-50/70 opacity-80'}`}>
                  <div className="flex items-start gap-3">
                    {m.methodType === 'QRIS' && qrisThumbs[m.id]
                      ? <img src={qrisThumbs[m.id]} alt={`QRIS ${m.label}`} className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" />
                      : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100"><Meta.icon size={19} /></span>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="break-words text-sm font-bold text-slate-900">{m.label}</p>
                        <Badge tone="slate">{Meta.label}</Badge>
                        <Badge tone={m.isActive ? 'green' : 'slate'}>{m.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                        {m.usageCount > 0 && <Badge tone="amber">Dipakai {m.usageCount} pendaftaran</Badge>}
                      </div>
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                        {m.detail || (m.methodType === 'QRIS' ? (m.qrisImageKey ? 'Gambar QRIS terunggah' : 'Gambar QRIS belum diunggah') : 'Detail belum diisi')}
                        {m.accountName ? ` · a.n. ${m.accountName}` : ''}
                      </p>
                      {m.usageCount > 0 && (
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-700">Sudah dipakai pendaftaran — metode ini hanya bisa dinonaktifkan, tidak dihapus, supaya riwayat pembayaran tetap utuh.</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-2.5">
                    <Toggle checked={m.isActive} onChange={() => void toggleActive(m)} label={m.isActive ? 'Aktif' : 'Nonaktif'} />
                    <Button size="sm" variant="ghost" aria-label={`Naikkan urutan ${m.label}`} disabled={mi === 0 || busyId === m.id} onClick={() => void movePaymentMethod(String(m.id), -1).then((r) => toast(r.message, r.ok ? 'success' : 'error'))}><ArrowUp size={13} /></Button>
                    <Button size="sm" variant="ghost" aria-label={`Turunkan urutan ${m.label}`} disabled={mi === methods.length - 1 || busyId === m.id} onClick={() => void movePaymentMethod(String(m.id), 1).then((r) => toast(r.message, r.ok ? 'success' : 'error'))}><ArrowDown size={13} /></Button>
                    <span className="flex-1" />
                    <Button size="sm" variant="ghost" onClick={() => openEdit(m)} disabled={busyId === m.id}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(m)} disabled={busyId === m.id} className="text-rose-600 hover:text-rose-700">
                      <Trash2 size={13} /> Hapus
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Modal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null) }} title={editing ? 'Edit Metode Pembayaran' : 'Tambah Metode Pembayaran'}>
        <div className="space-y-3">
          <div>
            <span className="label">Jenis metode</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Jenis metode pembayaran">
              {(Object.keys(METHOD_META) as PaymentMethodType[]).map((t) => {
                const Meta = METHOD_META[t]
                const active = form.methodType === t
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!!editing}
                    onClick={() => setForm((f) => ({ ...f, methodType: t }))}
                    className={`app-press flex flex-col items-center gap-1 rounded-xl border-2 px-2 py-2.5 text-center transition-colors duration-200 disabled:opacity-60 ${active ? 'border-brand-700 bg-brand-50' : 'border-[var(--line)] hover:border-brand-200'}`}
                  >
                    <Meta.icon size={17} className={active ? 'text-brand-700' : 'text-slate-400'} />
                    <span className="text-[11px] font-bold leading-tight text-slate-800">{Meta.label}</span>
                  </button>
                )
              })}
            </div>
            {editing && <p className="mt-1 text-[11px] text-slate-400">Jenis metode tidak bisa diubah setelah dibuat — buat metode baru bila jenisnya berbeda.</p>}
          </div>

          <Input
            label="Label / nama metode *"
            value={form.label}
            onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
            placeholder={form.methodType === 'QRIS' ? 'Contoh: QRIS Laksha Tuah' : form.methodType === 'TRANSFER' ? 'Contoh: BCA Laksha Tuah' : 'Contoh: DANA Panitia'}
          />
          <Input
            label={form.methodType === 'QRIS' ? 'Keterangan (opsional)' : form.methodType === 'TRANSFER' ? 'Nomor rekening' : 'Nomor e-wallet'}
            value={form.detail}
            onChange={(e) => setForm((f) => ({ ...f, detail: e.target.value }))}
            placeholder={form.methodType === 'QRIS' ? 'Contoh: QRIS semua e-wallet & m-banking' : form.methodType === 'TRANSFER' ? 'Contoh: 1234567890' : 'Contoh: 085113742889'}
          />
          <Input
            label="Nama pemilik (a.n.)"
            value={form.accountName}
            onChange={(e) => setForm((f) => ({ ...f, accountName: e.target.value }))}
            placeholder="Contoh: Laksha Tuah Photo Contest"
          />

          {form.methodType === 'QRIS' && (
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="label">Gambar QRIS</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="ghost" onClick={() => qrisRef.current?.click()}><ImagePlus size={14} /> {form.qrisPreview ? 'Ganti Gambar QRIS' : 'Unggah Gambar QRIS'}</Button>
                <input ref={qrisRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onQrisFile} aria-label="Unggah gambar QRIS" />
                {form.qrisPreview && <img src={form.qrisPreview} alt="Pratinjau QRIS" className="h-20 w-20 rounded-lg border border-slate-200 bg-white object-contain" />}
                {form.qrisPreview && (
                  <button type="button" onClick={() => setForm((f) => ({ ...f, qrisKey: null, qrisPreview: '' }))} className="text-xs font-semibold text-rose-500 hover:text-rose-700">
                    <Trash2 size={13} className="inline" /> Hapus gambar
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Gambar QRIS asli milik panitia. Gambar ini yang akan di-scan peserta pada langkah Pembayaran.</p>
            </div>
          )}

          {!editing && (
            <Toggle checked={form.isActive} onChange={(v) => setForm((f) => ({ ...f, isActive: v }))} label="Langsung aktifkan metode ini" />
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => { setFormOpen(false); setEditing(null) }}>Batal</Button>
            <Button onClick={save} disabled={saving}><CreditCard size={15} /> {saving ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : 'Tambah Metode'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Hapus metode pembayaran?"
        message={
          deleteTarget
            ? deleteTarget.usageCount > 0
              ? `Metode "${deleteTarget.label}" sudah dipakai oleh ${deleteTarget.usageCount} pendaftaran, jadi tidak bisa dihapus permanen. Nonaktifkan saja agar riwayat pembayaran tetap utuh.`
              : `Metode "${deleteTarget.label}" akan dihapus permanen dari Event Ke-${event.eventNumber}. Metode yang terhapus tidak tampil lagi di pendaftaran.`
            : ''
        }
        confirmLabel={deleteTarget && deleteTarget.usageCount > 0 ? 'Tetap coba hapus' : 'Ya, hapus'}
        danger
        onConfirm={confirmDelete}
      />
    </div>
  )
}
