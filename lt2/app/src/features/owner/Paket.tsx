import { useState } from 'react'
import { Package, Pencil, Plus, Trash2, Trophy } from 'lucide-react'
import { useStore, type PackageInput } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Textarea, Toggle, useToast } from '../../components/ui'
import { isAntiZonkPackage, packageTrophyText, pricePerPhoto } from '../../components/PackageDetail'
import { PACKAGE_ICON_OPTIONS, packageIconFor } from '../../lib/packageIcons'
import { rupiah } from '../../lib/utils'
import type { EventPackage } from '../../types'

const GROUP_PRESETS = ['Paket Reguler', 'Promo Anti Zonk']

interface PackageForm {
  packageName: string
  price: number
  photoQuota: number
  groupLabel: string
  icon: string | null
  trophyText: string
  benefitsText: string
  sortOrder: number
  isFeatured: boolean
  isActive: boolean
}

const emptyForm = (sortOrder: number): PackageForm => ({
  packageName: '', price: 0, photoQuota: 1, groupLabel: 'Paket Reguler', icon: null, trophyText: '',
  benefitsText: '', sortOrder, isFeatured: false, isActive: true,
})

export function Paket() {
  const { state, savePackage, setPackageActive, deletePackage } = useStore()
  const toast = useToast()
  const activeEvent = state.events.find((e) => e.id === state.activeEventId)
    ?? state.events.find((e) => e.status === 'OPEN')
    ?? state.events[state.events.length - 1]
  const [eventId, setEventId] = useState(0)
  const event = state.events.find((e) => e.id === eventId) ?? activeEvent
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<EventPackage | null>(null)
  const [form, setForm] = useState<PackageForm>(emptyForm(1))
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<EventPackage | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  if (!event) return null

  const packages = event.packages
  const activeCount = packages.filter((p) => p.isActive).length
  const groupOptions = [...new Set([...GROUP_PRESETS, ...packages.map((p) => p.groupLabel)])]

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm(packages.length + 1))
    setFormOpen(true)
  }

  const openEdit = (p: EventPackage) => {
    setEditing(p)
    setForm({
      packageName: p.packageName,
      price: p.price,
      photoQuota: p.photoQuota,
      groupLabel: p.groupLabel,
      icon: p.icon ?? null,
      trophyText: p.trophyText ?? '',
      benefitsText: (p.benefits ?? []).join('\n'),
      sortOrder: p.sortOrder,
      isFeatured: p.isFeatured,
      isActive: p.isActive,
    })
    setFormOpen(true)
  }

  const save = async () => {
    if (!form.packageName.trim()) { toast('Nama paket wajib diisi, misalnya "Reguler 4 Foto".', 'error'); return }
    if (!Number.isFinite(form.price) || form.price < 0) { toast('Harga paket tidak boleh negatif.', 'error'); return }
    if (!Number.isInteger(form.photoQuota) || form.photoQuota < 1 || form.photoQuota > 20) { toast('Kuota foto harus antara 1 dan 20.', 'error'); return }
    if (!form.groupLabel.trim()) { toast('Kelompok paket wajib diisi.', 'error'); return }
    setSaving(true)
    const input: PackageInput = {
      ...(editing ? { id: editing.id } : {}),
      eventId: event.id,
      packageName: form.packageName.trim(),
      price: Math.round(form.price),
      photoQuota: Math.round(form.photoQuota),
      groupLabel: form.groupLabel.trim(),
      icon: form.icon,
      trophyText: form.trophyText.trim(),
      benefits: form.benefitsText.split('\n').map((b) => b.trim()).filter(Boolean),
      sortOrder: Math.round(form.sortOrder) || 1,
      isFeatured: form.isFeatured,
      isActive: form.isActive,
    }
    const res = await savePackage(input)
    setSaving(false)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(res.message)
    setFormOpen(false)
    setEditing(null)
  }

  const toggleActive = async (p: EventPackage) => {
    setBusyId(p.id)
    const res = await setPackageActive(p.id, !p.isActive)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const isLastActivePkg = (p: EventPackage) => p.isActive && activeCount <= 1
  const deleteBlocked = !!deleteTarget && (deleteTarget.usageCount > 0 || isLastActivePkg(deleteTarget))

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    if (target.usageCount > 0 || isLastActivePkg(target)) return
    setBusyId(target.id)
    const res = await deletePackage(target.id)
    setBusyId(null)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const isLastActive = isLastActivePkg

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle
          title="Paket Pendaftaran"
          subtitle="Paket yang tampil di Beranda, wizard Daftar, popup Detail Paket, dan rekap Keuangan — semua membaca daftar ini"
          action={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Select value={event.id} onChange={(e) => setEventId(Number(e.target.value))} className="w-40" aria-label="Pilih event">
                {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
              </Select>
              <Button onClick={openCreate}><Plus size={15} /> Tambah Paket</Button>
            </div>
          }
        />
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge tone="green">{activeCount} paket aktif</Badge>
          <Badge tone="slate">{packages.length} paket total</Badge>
          <span>Paket yang sudah dipakai pendaftaran tidak bisa dihapus permanen — nonaktifkan saja agar riwayat tetap utuh. Minimal satu paket harus tetap aktif.</span>
        </div>

        {packages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-brand-200 bg-brand-50/50 px-4 py-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white"><Package size={22} /></span>
            <p className="mt-3 font-display text-base font-bold text-slate-900">Belum ada paket untuk Event Ke-{event.eventNumber}</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Tambahkan paket pertama — misalnya &quot;Reguler 1 Foto&quot; Rp 20.000 untuk 1 foto.
            </p>
            <div className="mt-4 flex justify-center">
              <Button onClick={openCreate}><Plus size={15} /> Tambah Paket</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {packages.map((p) => {
              const Icon = packageIconFor(p)
              const trophy = packageTrophyText(p)
              const gold = isAntiZonkPackage(p)
              return (
                <div key={p.id} className={`rounded-2xl border bg-white p-3 sm:p-4 ${p.isActive ? 'border-[var(--line)]' : 'border-[var(--line)] opacity-70'}`}>
                  <div className="flex items-start gap-3">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${gold ? 'bg-gold-500 text-white ring-gold-300' : 'bg-brand-50 text-brand-600 ring-brand-100'}`}>
                      <Icon size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="break-words text-sm font-bold leading-snug text-slate-900">{p.packageName}</p>
                        <Badge tone={gold ? 'amber' : 'slate'}>{p.groupLabel}</Badge>
                        {p.isActive ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Nonaktif</Badge>}
                        {p.isFeatured && <Badge tone="amber">Paling dipilih</Badge>}
                        {p.usageCount > 0 && <Badge tone="amber">Dipakai {p.usageCount} pendaftaran</Badge>}
                      </div>
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
                        <strong className="font-display text-[13px] font-extrabold text-brand-700">{rupiah(p.price)}</strong>
                        {` · ≈ ${rupiah(pricePerPhoto(p))} per foto · ${p.photoQuota} foto`}
                        {p.includesTrophy ? ` · termasuk ${trophy || 'piala'}` : ' · tanpa piala'}
                        {` · urutan ${p.sortOrder}`}
                        {p.icon ? ` · ikon ${PACKAGE_ICON_OPTIONS.find((o) => o.key === p.icon)?.label ?? p.icon}` : ' · ikon otomatis'}
                      </p>
                      {p.benefits.length > 0 && (
                        <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">Benefit: {p.benefits.join(' · ')}</p>
                      )}
                      {p.usageCount > 0 && (
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-700">Sudah dipakai pendaftaran — paket ini tidak bisa dihapus permanen, hanya dinonaktifkan.</p>
                      )}
                      {isLastActive(p) && (
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-700">Ini satu-satunya paket aktif — aktifkan paket lain dulu sebelum menonaktifkan atau menghapusnya.</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
                    <Toggle checked={p.isActive} onChange={() => void toggleActive(p)} label={p.isActive ? 'Aktif' : 'Nonaktif'} />
                    <span className="flex-1" />
                    <Button size="sm" variant="ghost" disabled={busyId === p.id} onClick={() => openEdit(p)}><Pencil size={13} /> Edit</Button>
                    <Button size="sm" variant="ghost" disabled={busyId === p.id} onClick={() => setDeleteTarget(p)} className="text-rose-600 hover:text-rose-700"><Trash2 size={13} /> Hapus</Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Modal open={formOpen} onClose={() => { setFormOpen(false); setEditing(null) }} title={editing ? `Edit Paket — ${editing.packageName}` : 'Tambah Paket Pendaftaran'} width="max-w-xl">
        <div className="space-y-3">
          <Input label="Nama paket *" value={form.packageName} onChange={(e) => setForm({ ...form, packageName: e.target.value })} placeholder="Contoh: Reguler 4 Foto" hint="Nama tampil utuh di Beranda dan wizard Daftar — tulis selengkap yang dibutuhkan." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Harga (Rp) *" type="number" min={0} step={1000} value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} hint={`≈ ${rupiah(form.photoQuota > 0 ? Math.round(form.price / form.photoQuota) : form.price)} per foto`} />
            <Input label="Kuota foto *" type="number" min={1} max={20} value={form.photoQuota} onChange={(e) => setForm({ ...form, photoQuota: Number(e.target.value) })} hint="Jumlah foto yang wajib diunggah pendaftar paket ini." />
          </div>
          <div>
            <Input label="Kelompok / jenis paket *" value={form.groupLabel} onChange={(e) => setForm({ ...form, groupLabel: e.target.value })} placeholder="Paket Reguler" hint="Paket dikelompokkan dengan label ini di Beranda dan wizard Daftar. Pilih preset atau ketik label kustom." />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {groupOptions.map((g) => (
                <button key={g} type="button" onClick={() => setForm({ ...form, groupLabel: g })} className={`chip app-press ${form.groupLabel === g ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'}`}>{g}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Ikon paket</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Pilih ikon paket">
              <button
                type="button"
                role="radio"
                aria-checked={form.icon === null}
                onClick={() => setForm({ ...form, icon: null })}
                className={`chip app-press ${form.icon === null ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'}`}
              >
                Otomatis
              </button>
              {PACKAGE_ICON_OPTIONS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={form.icon === key}
                  aria-label={`Ikon ${label}`}
                  title={label}
                  onClick={() => setForm({ ...form, icon: key })}
                  className={`app-press flex h-9 w-9 items-center justify-center rounded-lg ${form.icon === key ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-600 ring-1 ring-brand-100'}`}
                >
                  <Icon size={16} />
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
              {form.icon
                ? `Ikon "${PACKAGE_ICON_OPTIONS.find((o) => o.key === form.icon)?.label}" tampil untuk paket ini di Beranda, wizard Daftar, dan popup Detail Paket.`
                : 'Otomatis: ikon mengikuti paketnya — kilau untuk "Paling dipilih", mahkota untuk piala 2 kaki, hadiah untuk paket berpiala, kamera untuk lainnya.'}
            </p>
          </div>
          <Input label="Piala yang termasuk (opsional)" value={form.trophyText} onChange={(e) => setForm({ ...form, trophyText: e.target.value })} placeholder="Contoh: Piala 1 Kaki" hint="Isi bila paket sudah termasuk piala — misalnya paket Promo Anti Zonk. Kosongkan bila paket tanpa piala." />
          <Textarea label="Benefit tambahan (opsional, satu per baris)" value={form.benefitsText} onChange={(e) => setForm({ ...form, benefitsText: e.target.value })} placeholder={'Free Ongkir Pulau Jawa'} className="min-h-[64px]" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Urutan tampil" type="number" min={0} max={999} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} hint="Angka kecil tampil lebih dulu." />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-5">
              <Toggle checked={form.isFeatured} onChange={(v) => setForm({ ...form, isFeatured: v })} label="Lencana “Paling dipilih”" />
              <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Aktif" />
            </div>
          </div>
          {form.trophyText.trim() && form.groupLabel.trim() === 'Promo Anti Zonk' && (
            <p className="flex items-start gap-2 rounded-xl bg-gold-50 p-3 text-xs leading-relaxed text-gold-900">
              <Trophy size={14} className="mt-px shrink-0" />
              <span>Paket ini masuk Promo Anti Zonk: piala <strong>{form.trophyText.trim()}</strong> pasti didapat peserta. Benefit seperti gratis ongkir tulis di kolom benefit di atas.</span>
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => { setFormOpen(false); setEditing(null) }}>Batal</Button>
            <Button disabled={saving} onClick={() => void save()}>{saving ? 'Menyimpan…' : editing ? 'Simpan Perubahan' : 'Tambah Paket'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        danger={!deleteBlocked}
        title={deleteBlocked ? 'Paket belum bisa dihapus' : 'Hapus paket ini?'}
        confirmLabel={deleteBlocked ? 'Mengerti' : 'Ya, hapus permanen'}
        message={
          deleteTarget
            ? deleteTarget.usageCount > 0
              ? `Paket "${deleteTarget.packageName}" sudah dipakai oleh ${deleteTarget.usageCount} pendaftaran, jadi tidak bisa dihapus permanen — riwayat pendaftaran harus tetap utuh. Tutup dialog ini lalu nonaktifkan paketnya: paket nonaktif tidak tampil lagi di Beranda dan wizard Daftar.`
              : isLastActive(deleteTarget)
                ? `Paket "${deleteTarget.packageName}" adalah satu-satunya paket aktif di event ini, jadi tidak bisa dihapus — pendaftar harus tetap punya pilihan paket. Aktifkan paket lain dulu.`
                : `Paket "${deleteTarget.packageName}" (${rupiah(deleteTarget.price)} · ${deleteTarget.photoQuota} foto) akan dihapus permanen dari Event Ke-${event.eventNumber} dan tidak tampil lagi di mana pun. Paket yang belum pernah dipakai pendaftaran aman dihapus.`
            : ''
        }
      />
    </div>
  )
}
