import { useMemo, useState } from 'react'
import { Pencil, Plus, Power, Ticket, Trash2 } from 'lucide-react'
import { useStore, type CouponInput } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, Toggle, useToast } from '../../components/ui'
import { couponValueLabel, formatDate, rupiah } from '../../lib/utils'
import { couponViews } from '../../lib/couponView'
import type { Coupon } from '../../types'

const STATUS_TONE: Record<string, 'green' | 'amber' | 'red' | 'slate' | 'blue'> = {
  AKTIF: 'green',
  LOCKED: 'amber',
  REDEEMED: 'blue',
  HABIS: 'red',
  KEDALUWARSA: 'slate',
  NONAKTIF: 'slate',
  EXPIRED: 'slate',
}

const STATUS_LABEL: Record<string, string> = {
  AKTIF: 'Aktif',
  LOCKED: 'Terkunci (sedang diklaim)',
  REDEEMED: 'Sudah dipakai',
  HABIS: 'Habis (kuota penuh)',
  KEDALUWARSA: 'Kedaluwarsa',
  NONAKTIF: 'Nonaktif',
  EXPIRED: 'Nonaktif',
}

interface CouponForm {
  couponCode: string
  kind: 'GOLDEN_TICKET' | 'VOUCHER'
  discountKind: 'FIXED' | 'PERCENT'
  discountValue: string
  allPackages: boolean
  packageIds: number[]
  usageLimit: string
  expiresAt: string
}

const emptyForm: CouponForm = {
  couponCode: '',
  kind: 'VOUCHER',
  discountKind: 'FIXED',
  discountValue: '10000',
  allPackages: true,
  packageIds: [],
  usageLimit: '',
  expiresAt: '',
}

export function Kupon() {
  const { state, setActiveEvent, saveCoupon, setCouponDisabled, deleteCoupon, releaseCoupon, releaseEventCoupon } = useStore()
  const toast = useToast()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  // Pilihan event satu sumber global (activeEventId).
  const eventId = state.activeEventId ?? activeEvent?.id ?? 0
  const setEventId = setActiveEvent
  const event = state.events.find((e) => e.id === eventId) ?? activeEvent
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Coupon | null>(null)
  const [form, setForm] = useState<CouponForm>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const coupons = useMemo(() => {
    // Kupon server (eventCoupons: buatan Owner + hadiah Penjurian) wajib
    // ikut tampil — state.coupons saja kosong di mode GAS (bug 2026-12-12).
    const all = couponViews(state)
    const managed = all.filter((c) => c.kind !== 'LEGACY')
    const legacy = all.filter((c) => c.kind === 'LEGACY')
    return [...managed, ...legacy]
  }, [state])

  if (!event) {
    return (
      <Card>
        <SectionTitle title="Kupon & Voucher" subtitle="Belum ada event — buat event dulu di Manajemen Event, lalu kupon bisa dikelola di sini." />
      </Card>
    )
  }
  const packages = event.packages

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setFormOpen(true)
  }

  const openEdit = (c: Coupon) => {
    setEditing(c)
    setForm({
      couponCode: c.couponCode,
      kind: c.kind === 'GOLDEN_TICKET' ? 'GOLDEN_TICKET' : 'VOUCHER',
      discountKind: c.discountKind ?? 'FIXED',
      discountValue: String(c.discountValue),
      allPackages: !c.appliesToPackageIds || c.appliesToPackageIds.length === 0,
      // ADAPTASI: appliesToPackageIds lt2 (number | string)[] — formulir
      // paket legacy hanya memakai id numerik; id katalog (string)
      // disaring di sini.
      packageIds: (c.appliesToPackageIds ?? []).filter((id): id is number => typeof id === 'number'),
      usageLimit: c.usageLimit ? String(c.usageLimit) : '',
      expiresAt: c.expiresAt ?? '',
    })
    setFormOpen(true)
  }

  const submit = async () => {
    const value = Number(form.discountValue)
    const code = form.couponCode.trim().toUpperCase()
    if (!code) { toast('Kode kupon wajib diisi.', 'error'); return }
    if (form.kind === 'VOUCHER' && (!Number.isFinite(value) || value < 1)) { toast('Nilai potongan harus lebih dari 0.', 'error'); return }
    if (form.kind === 'VOUCHER' && form.discountKind === 'PERCENT' && value > 100) { toast('Potongan persen maksimal 100%.', 'error'); return }
    if (!form.allPackages && form.packageIds.length === 0) { toast('Pilih minimal satu paket, atau pilih "Semua paket".', 'error'); return }
    // OM-30: server tidak menolak kode duplikat — cegah di klien (kode
    // unik lintas event; pemakaian kode dicari global oleh server).
    const codeTaken =
      coupons.some((c) => c.couponCode === code && c.id !== editing?.id)
      || (state.eventCoupons ?? []).some((c) => c.code === code && c.id !== editing?.id)
    if (codeTaken) { toast(`Kode "${code}" sudah dipakai kupon lain — pakai kode yang berbeda.`, 'error'); return }
    // OM-33: kedaluwarsa lampau ditolak; limit 0 tidak valid (kosong =
    // tanpa limit, bukan 0).
    if (form.expiresAt && form.expiresAt.slice(0, 10) < new Date().toISOString().slice(0, 10)) { toast('Tanggal kedaluwarsa tidak boleh di masa lalu.', 'error'); return }
    if (form.usageLimit.trim() !== '' && Number(form.usageLimit) < 1) { toast('Limit pemakaian minimal 1 (atau kosongkan untuk tanpa limit).', 'error'); return }
    const input: CouponInput = {
      id: editing?.id,
      eventId: editing ? undefined : event.id,
      couponCode: code,
      kind: form.kind,
      discountKind: form.kind === 'VOUCHER' ? form.discountKind : null,
      discountValue: form.kind === 'GOLDEN_TICKET' ? 0 : value,
      packageIds: form.allPackages ? null : form.packageIds,
      usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
      expiresAt: form.expiresAt || null,
    }
    setSaving(true)
    const res = await saveCoupon(input)
    setSaving(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    setFormOpen(false)
  }

  // OM-32: lepas kunci kupon event/legacy yang terkunci (mis. pendaftaran
  // gagal/tidak jadi) — memanggil aksi pelepas server lewat store.
  const releaseLock = async (c: Coupon) => {
    setBusyId(c.id)
    const hasEventCoupon = (state.eventCoupons ?? []).some((e) => e.id === c.id)
    const res = hasEventCoupon ? await releaseEventCoupon(c.id) : await releaseCoupon(c.id)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const toggleDisabled = async (c: Coupon) => {
    setBusyId(c.id)
    const res = await setCouponDisabled(c.id, !c.isDisabled)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const kindLabel = (c: Coupon) =>
    c.kind === 'GOLDEN_TICKET' ? 'Golden Ticket' : c.kind === 'VOUCHER' ? 'Voucher Potongan' : 'Retensi (undian/publikasi)'

  const scopeLabel = (c: Coupon) => {
    if (!c.appliesToPackageIds || c.appliesToPackageIds.length === 0) return 'Semua paket'
    const names = state.events.flatMap((e) => e.packages)
      .filter((p) => c.appliesToPackageIds?.includes(p.id))
      .map((p) => p.packageName)
    return names.length > 0 ? names.join(', ') : 'Paket tertentu'
  }

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Kupon & Voucher"
          subtitle="Golden Ticket dan voucher potongan yang dikelola Owner — tervalidasi otomatis saat peserta mendaftar"
          action={<Button size="sm" onClick={openCreate}><Plus size={14} /> Buat Kupon</Button>}
        />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select label="Event acuan kupon baru" value={event.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-56">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber} — {e.theme}</option>)}
          </Select>
          <p className="max-w-xl text-[11px] leading-relaxed text-slate-500">
            Kupon hasil undian Lucky Winners, Golden Ticket, dan Voucher dari Panel Penjurian ikut tampil di sini dan tetap bisa diklaim seperti sebelumnya — kupon itu tidak dapat diedit/dihapus dari sini, hanya dinonaktifkan.
          </p>
        </div>

        {coupons.length === 0 ? (
          <EmptyState
            icon={<Ticket size={26} />}
            title="Belum ada kupon"
            description="Belum ada Golden Ticket atau Voucher Potongan untuk event ini. Buat kupon pertama Anda — peserta memasukkan kodenya saat mendaftar dan potongannya terhitung otomatis. Kupon hasil undian juga akan muncul di sini."
            action={<Button size="sm" onClick={openCreate}><Plus size={14} /> Buat kupon pertama</Button>}
          />
        ) : (
          <div className="space-y-2">
            {/* HP: kartu bertumpuk — teks lebar penuh, tombol aksi baris
                sendiri di bawah. Sebaris hanya di >=sm; sebaris di HP
                membuat teks terjepit kolom sempit dan kata patah. */}
            {coupons.map((c) => (
              <div key={c.id} className="flex flex-col gap-2.5 rounded-xl border border-[var(--line)] p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span className="icon-tile shrink-0 bg-gold-100 text-gold-700"><Ticket size={17} /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="whitespace-nowrap font-display text-sm font-extrabold tracking-wide text-slate-900">{c.couponCode}</span>
                    <Badge tone={c.kind === 'LEGACY' ? 'slate' : 'amber'}>{kindLabel(c)}</Badge>
                    <Badge tone={STATUS_TONE[c.displayStatus] ?? 'slate'}>{STATUS_LABEL[c.displayStatus] ?? c.displayStatus}</Badge>
                  </p>
                  <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-500">
                    {couponValueLabel(c)} · Berlaku: {scopeLabel(c)} · Terpakai {c.usedCount}{c.usageLimit ? ` dari ${c.usageLimit}` : ' (tanpa limit)'}
                    {c.expiresAt ? ` · Kedaluwarsa ${formatDate(c.expiresAt)}` : ' · Tanpa kedaluwarsa'}
                    {c.kind === 'LEGACY' && c.ownerChildName ? ` · Milik ${c.ownerChildName} (${c.ownerInstagram})` : ''}
                    {/* OM-32: info kunci (sejak kapan) untuk kupon LOCKED. */}
                    {c.displayStatus === 'LOCKED' && c.lockedAt ? ` · Dikunci sejak ${formatDate(c.lockedAt)}` : ''}
                  </p>
                </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  {/* OM-32: tombol pelepas kunci kupon yang terkunci. */}
                  {c.displayStatus === 'LOCKED' && (
                    <button
                      onClick={() => void releaseLock(c)}
                      disabled={busyId === c.id}
                      aria-label={`Lepas kunci kupon ${c.couponCode}`}
                      className="app-press flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 text-[11px] font-semibold text-amber-700 transition hover:border-amber-300"
                    >
                      Lepas kunci
                    </button>
                  )}
                  {c.kind !== 'LEGACY' && (
                    <button onClick={() => openEdit(c)} disabled={c.displayStatus === 'LOCKED' || c.displayStatus === 'REDEEMED' || (c.usedCount ?? 0) > 0} title={c.displayStatus === 'REDEEMED' || (c.usedCount ?? 0) > 0 ? 'Kupon sudah pernah dipakai dan tidak bisa diubah' : undefined} aria-label={`Edit kupon ${c.couponCode}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-500 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-40">
                      <Pencil size={14} />
                    </button>
                  )}
                  <button
                    onClick={() => void toggleDisabled(c)}
                    disabled={busyId === c.id || c.displayStatus === 'LOCKED' || c.displayStatus === 'REDEEMED'}
                    aria-label={`${c.isDisabled ? 'Aktifkan' : 'Nonaktifkan'} kupon ${c.couponCode}`}
                    className={`app-press flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${c.isDisabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-[var(--line)] text-slate-500 hover:border-rose-200 hover:text-rose-600'}`}
                  >
                    <Power size={13} /> {c.isDisabled ? 'Aktifkan' : 'Nonaktifkan'}
                  </button>
                  {c.kind !== 'LEGACY' && (
                    <button onClick={() => setDeleteTarget(c)} disabled={c.displayStatus === 'REDEEMED' || (c.usedCount ?? 0) > 0} title={c.displayStatus === 'REDEEMED' || (c.usedCount ?? 0) > 0 ? 'Kupon sudah pernah dipakai dan tidak bisa dihapus — nonaktifkan saja' : undefined} aria-label={`Hapus kupon ${c.couponCode}`} className="app-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] text-slate-400 transition hover:border-rose-200 hover:text-rose-600 disabled:opacity-40">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit Kupon ${editing.couponCode}` : 'Buat Kupon Baru'}>
        <div className="space-y-3">
          <Input label="Kode kupon" value={form.couponCode} onChange={(e) => setForm({ ...form, couponCode: e.target.value.toUpperCase() })} placeholder="Contoh: PROMO10 atau HEMAT25" />
          <Select label="Jenis kupon" value={form.kind} disabled={!!editing} onChange={(e) => setForm({ ...form, kind: e.target.value as CouponForm['kind'] })}>
            <option value="VOUCHER">Voucher Potongan (Rp atau %)</option>
            <option value="GOLDEN_TICKET">Golden Ticket (gratis paket Reguler 3 Foto)</option>
          </Select>
          {form.kind === 'VOUCHER' && (
            <>
              <div>
                <span className="label">Jenis potongan</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Jenis potongan">
                  <button type="button" onClick={() => setForm({ ...form, discountKind: 'FIXED' })} aria-pressed={form.discountKind === 'FIXED'} className={`app-press rounded-lg py-1.5 text-xs font-bold ${form.discountKind === 'FIXED' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Nominal (Rp)</button>
                  <button type="button" onClick={() => setForm({ ...form, discountKind: 'PERCENT' })} aria-pressed={form.discountKind === 'PERCENT'} className={`app-press rounded-lg py-1.5 text-xs font-bold ${form.discountKind === 'PERCENT' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>Persen (%)</button>
                </div>
              </div>
              <Input
                label={form.discountKind === 'PERCENT' ? 'Nilai potongan (persen dari harga paket)' : 'Nilai potongan (Rupiah)'}
                type="number"
                min={1}
                max={form.discountKind === 'PERCENT' ? 100 : undefined}
                value={form.discountValue}
                onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                hint={form.discountKind === 'PERCENT' ? 'Contoh: 25 berarti potongan 25% dari harga paket yang dipilih.' : `Contoh: 10000 berarti potongan ${rupiah(10000)}.`}
              />
            </>
          )}
          {form.kind === 'GOLDEN_TICKET' && (
            <p className="rounded-xl bg-gold-50 p-3 text-xs leading-relaxed text-gold-900">Golden Ticket membuat harga paket menjadi Rp 0 untuk paket yang dipilih di bawah — bila "Berlaku untuk semua paket" aktif, kupon ini berlaku untuk semua paket (bukan hanya Reguler 3 Foto).</p>
          )}
          <div>
            <Toggle checked={form.allPackages} onChange={(v) => setForm({ ...form, allPackages: v })} label="Berlaku untuk semua paket" />
            {!form.allPackages && (
              <div className="mt-2 space-y-1.5 rounded-xl border border-[var(--line)] p-2.5">
                {packages.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.packageIds.includes(p.id)}
                      onChange={(e) => setForm({ ...form, packageIds: e.target.checked ? [...form.packageIds, p.id] : form.packageIds.filter((id) => id !== p.id) })}
                      className="h-4 w-4 accent-[#7c1d3e]"
                    />
                    {p.packageName} — {rupiah(p.price)}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Input label="Limit pemakaian (kosong = tanpa limit)" type="number" min={1} value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="Tanpa limit" />
            <Input label="Kedaluwarsa (opsional)" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
          </div>
          <div className="flex gap-2 pt-1">
            <Button variant="ghost" className="flex-1" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button className="flex-1" onClick={() => void submit()} disabled={saving}>{saving ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Buat kupon'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={`Hapus kupon ${deleteTarget?.couponCode ?? ''}?`}
        message="Kupon yang sudah pernah diklaim/dipakai tidak dapat dihapus permanen — nonaktifkan saja agar riwayat tetap utuh."
        confirmLabel="Ya, hapus"
        danger
        onConfirm={async () => {
          if (!deleteTarget) return
          const res = await deleteCoupon(deleteTarget.id)
          toast(res.message, res.ok ? 'success' : 'error')
          setDeleteTarget(null)
        }}
      />
    </div>
  )
}
