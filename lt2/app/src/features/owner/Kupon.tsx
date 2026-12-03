import { useMemo, useState } from 'react'
import { Pencil, Plus, Ticket, Trash2, Unlock } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { eventCouponClaimError, formatDate, uid } from '../../lib/utils'
import type { EventCoupon } from '../../types'

const statusTone = (s: EventCoupon['status']): 'green' | 'amber' | 'slate' | 'red' =>
  s === 'ACTIVE' ? 'green' : s === 'LOCKED' ? 'amber' : s === 'REDEEMED' ? 'slate' : 'red'

interface CouponForm {
  id: string
  kind: EventCoupon['kind']
  code: string
  discountType: 'fixed' | 'percent'
  discountValue: number
  appliesToPackageIds: string[]
  limit: number
  expiresAt: string
}

const blankForm = (): CouponForm => ({
  id: uid('ecpn'), kind: 'Voucher', code: '', discountType: 'fixed', discountValue: 0,
  appliesToPackageIds: [], limit: 0, expiresAt: '',
})

export function Kupon() {
  const { state, saveEventCoupon, deleteEventCoupon, releaseEventCoupon, redeemEventCoupon, releaseStaleEventCouponClaims } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [form, setForm] = useState<CouponForm | null>(null)
  const [editing, setEditing] = useState<EventCoupon | null>(null)
  const [pendingDelete, setPendingDelete] = useState<EventCoupon | null>(null)

  const coupons = useMemo(
    () => (state.eventCoupons ?? []).filter((c) => c.eventId === eventId),
    [state.eventCoupons, eventId],
  )
  const packages = useMemo(
    () => (state.eventPackages ?? []).filter((p) => p.eventId === eventId),
    [state.eventPackages, eventId],
  )
  const legacy = state.coupons.filter((c) => c.issuedFromEventId === eventId)

  const openNew = () => { setEditing(null); setForm(blankForm()) }
  const openEdit = (c: EventCoupon) => {
    setEditing(c)
    setForm({
      id: c.id, kind: c.kind, code: c.code, discountType: c.discountType,
      discountValue: c.discountValue, appliesToPackageIds: [...c.appliesToPackageIds],
      limit: c.limit, expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : '',
    })
  }

  const save = () => {
    if (!form) return
    const code = form.code.trim().toUpperCase()
    if (!code) { toast('Kode kupon wajib diisi.', 'error'); return }
    if ((state.eventCoupons ?? []).some((c) => c.eventId === eventId && c.id !== form.id && c.code.toLowerCase() === code.toLowerCase())) {
      toast('Kode kupon sudah dipakai di event ini.', 'error'); return
    }
    if (form.discountValue <= 0) { toast('Nilai diskon harus lebih dari 0.', 'error'); return }
    if (form.discountType === 'percent' && form.discountValue > 100) { toast('Diskon persen maksimal 100%.', 'error'); return }
    const coupon: EventCoupon = {
      id: form.id, eventId, kind: form.kind, code,
      discountType: form.discountType, discountValue: form.discountValue,
      appliesToPackageIds: form.appliesToPackageIds, limit: Math.max(0, form.limit || 0),
      usedCount: editing?.usedCount ?? 0,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
      status: editing?.status ?? 'ACTIVE',
      lockedByRegistrationId: editing?.lockedByRegistrationId ?? null,
      lockedAt: editing?.lockedAt ?? null,
    }
    saveEventCoupon(coupon)
    setForm(null); setEditing(null)
    toast(`Kupon ${coupon.code} disimpan.`)
  }

  const release = (c: EventCoupon) => {
    const res = releaseEventCoupon(c.id)
    toast(res.message, res.ok ? 'success' : 'error')
  }
  const redeem = (c: EventCoupon) => {
    const res = redeemEventCoupon(c.id)
    toast(res.message, res.ok ? 'success' : 'error')
  }
  const releaseStale = () => {
    const n = releaseStaleEventCouponClaims()
    toast(n > 0 ? `${n} klaim kupon basi (>48 jam) dilepas.` : 'Tidak ada klaim kupon basi.', n > 0 ? 'success' : 'info')
  }

  const discountLabel = (c: EventCoupon) =>
    c.discountType === 'fixed' ? `Rp ${c.discountValue.toLocaleString('id-ID')}` : `${c.discountValue}%`

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Kupon & Voucher"
          subtitle="Golden Ticket dan Voucher Potongan per event — kupon undian pemenang (legacy) tetap berjalan seperti biasa"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button variant="ghost" onClick={releaseStale}><Unlock size={15} /> Lepas klaim basi</Button>
            <Button onClick={openNew}><Plus size={16} /> Tambah Kupon</Button>
          </div>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        <p className="mb-4 text-xs text-slate-500">Kupon undian pemenang (legacy) event ini: {legacy.length} diterbitkan · {legacy.filter((c) => c.status === 'REDEEMED').length} terpakai. Klaim yang terkunci lebih dari 48 jam dianggap basi dan bisa dilepas.</p>
        {coupons.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Belum ada kupon event. Buat Golden Ticket atau Voucher Potongan.</p>
        ) : (
          <div className="space-y-3">
            {coupons.map((c) => {
              const err = eventCouponClaimError(c, '')
              const lockedReg = c.lockedByRegistrationId ? state.registrations.find((r) => r.id === c.lockedByRegistrationId) : undefined
              return (
                <Card key={c.id} className="!p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Ticket size={16} className="shrink-0 text-brand-600" />
                        <h3 className="font-display text-base font-bold text-slate-900">{c.code}</h3>
                        <Badge tone={c.kind === 'Golden Ticket' ? 'amber' : 'blue'}>{c.kind}</Badge>
                        <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        Diskon {discountLabel(c)} · {c.appliesToPackageIds.length === 0 ? 'semua paket' : `${c.appliesToPackageIds.length} paket`} · terpakai {c.usedCount}{c.limit > 0 ? `/${c.limit}` : ' (tanpa batas)'}
                        {c.expiresAt && ` · kedaluwarsa ${formatDate(c.expiresAt)}`}
                      </p>
                      {c.appliesToPackageIds.length > 0 && (
                        <p className="mt-1 text-xs text-slate-500">Berlaku untuk: {c.appliesToPackageIds.map((id) => packages.find((p) => p.id === id)?.name ?? id).join(', ')}</p>
                      )}
                      {c.status === 'LOCKED' && (
                        <p className="mt-1 text-xs text-amber-700">Dikunci{lockedReg ? ` oleh pendaftaran ${lockedReg.childFullName}` : ''}{c.lockedAt ? ` sejak ${formatDate(c.lockedAt, true)}` : ''} — klaim basi &gt;48 jam dilepas otomatis.</p>
                      )}
                      {err && c.status !== 'ACTIVE' && <p className="mt-1 text-xs text-slate-400">{err}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {c.status === 'LOCKED' && <Button size="sm" variant="ghost" onClick={() => release(c)}><Unlock size={14} /> Lepas kupon</Button>}
                      {c.status === 'LOCKED' && <Button size="sm" variant="ghost" onClick={() => redeem(c)}>Tebus</Button>}
                      <Button size="sm" variant="ghost" onClick={() => openEdit(c)}><Pencil size={14} /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete(c)} aria-label={`Hapus ${c.code}`}><Trash2 size={14} /></Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Card>

      <Modal open={!!form} onClose={() => { setForm(null); setEditing(null) }} title={editing ? `Edit Kupon — ${editing.code}` : 'Tambah Kupon'} width="max-w-xl">
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Jenis kupon" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as EventCoupon['kind'] })}>
                <option value="Golden Ticket">Golden Ticket</option>
                <option value="Voucher">Voucher</option>
              </Select>
              <Input label="Kode kupon" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="Contoh: GT-EVENT4-001" />
              <Select label="Jenis diskon" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'fixed' | 'percent' })}>
                <option value="fixed">Nominal (Rp)</option>
                <option value="percent">Persen (%)</option>
              </Select>
              <Input label={form.discountType === 'fixed' ? 'Nilai diskon (Rp)' : 'Nilai diskon (%)'} type="number" min={0} value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })} />
              <Input label="Batas klaim total (0 = tanpa batas)" type="number" min={0} value={form.limit} onChange={(e) => setForm({ ...form, limit: Number(e.target.value) })} />
              <Input label="Kedaluarsa" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            </div>
            <div>
              <p className="label">Berlaku untuk paket (kosong = semua paket)</p>
              <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                {packages.length === 0 && <p className="text-xs text-slate-400">Belum ada paket katalog untuk event ini.</p>}
                {packages.map((p) => (
                  <Toggle
                    key={p.id}
                    checked={form.appliesToPackageIds.includes(p.id)}
                    onChange={(v) => setForm({ ...form, appliesToPackageIds: v ? [...form.appliesToPackageIds, p.id] : form.appliesToPackageIds.filter((id) => id !== p.id) })}
                    label={`${p.name} — Rp ${p.price.toLocaleString('id-ID')}`}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setForm(null); setEditing(null) }}>Batal</Button>
              <Button onClick={save}>Simpan Kupon</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus kupon?"
        message={pendingDelete ? `Kupon ${pendingDelete.code} akan dihapus.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={() => { if (pendingDelete) { deleteEventCoupon(pendingDelete.id); toast(`Kupon ${pendingDelete.code} dihapus.`); setPendingDelete(null) } }}
      />
    </div>
  )
}
