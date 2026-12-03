import { useMemo, useState } from 'react'
import { Baby, Camera, Crown, Gem, Gift, Heart, Medal, Pencil, Plus, Rocket, Sparkles, Star, Ticket, Trash2, Trophy } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, Input, Modal, SectionTitle, Select, Textarea, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { uid, rupiah } from '../../lib/utils'
import type { CatalogPackage } from '../../types'

/** 12 ikon paket Owner + 'Otomatis' (null). */
export const PACKAGE_ICONS = [
  { id: 'kamera', label: 'Kamera', Icon: Camera },
  { id: 'kilau', label: 'Kilau', Icon: Sparkles },
  { id: 'mahkota', label: 'Mahkota', Icon: Crown },
  { id: 'piala', label: 'Piala', Icon: Trophy },
  { id: 'medali', label: 'Medali', Icon: Medal },
  { id: 'hadiah', label: 'Hadiah', Icon: Gift },
  { id: 'bintang', label: 'Bintang', Icon: Star },
  { id: 'hati', label: 'Hati', Icon: Heart },
  { id: 'permata', label: 'Permata', Icon: Gem },
  { id: 'tiket', label: 'Tiket', Icon: Ticket },
  { id: 'bayi', label: 'Bayi', Icon: Baby },
  { id: 'roket', label: 'Roket', Icon: Rocket },
] as const

export const packageIconLabel = (icon: string | null): string =>
  icon ? (PACKAGE_ICONS.find((i) => i.id === icon)?.label ?? icon) : 'Otomatis'

const iconFor = (pkg: CatalogPackage) => {
  if (pkg.icon) return PACKAGE_ICONS.find((i) => i.id === pkg.icon)?.Icon ?? Camera
  if (pkg.group === 'Promo Anti Zonk') return Trophy
  return Camera
}

interface PkgForm {
  id: string
  name: string
  price: number
  photoQuota: number
  group: string
  customGroup: string
  trophyText: string
  benefitsText: string
  sortOrder: number
  featured: boolean
  active: boolean
  icon: string | null
}

const blankForm = (sortOrder: number): PkgForm => ({
  id: uid('cat'), name: '', price: 0, photoQuota: 1, group: 'Reguler', customGroup: '',
  trophyText: '', benefitsText: '', sortOrder, featured: false, active: true, icon: null,
})

export function Paket() {
  const { state, saveCatalogPackage, deleteCatalogPackage, setCatalogPackageActive } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [form, setForm] = useState<PkgForm | null>(null)
  const [editing, setEditing] = useState<CatalogPackage | null>(null)
  const [pendingDelete, setPendingDelete] = useState<CatalogPackage | null>(null)

  const packages = useMemo(
    () => (state.eventPackages ?? []).filter((p) => p.eventId === eventId).sort((a, b) => a.sortOrder - b.sortOrder),
    [state.eventPackages, eventId],
  )

  const openNew = () => { setEditing(null); setForm(blankForm(packages.length + 1)) }
  const openEdit = (p: CatalogPackage) => {
    setEditing(p)
    setForm({
      id: p.id, name: p.name, price: p.price, photoQuota: p.photoQuota,
      group: p.group === 'Reguler' || p.group === 'Promo Anti Zonk' ? p.group : 'custom',
      customGroup: p.group === 'Reguler' || p.group === 'Promo Anti Zonk' ? '' : p.group,
      trophyText: p.trophyText ?? '', benefitsText: (p.benefits ?? []).join('\n'),
      sortOrder: p.sortOrder, featured: !!p.featured, active: p.active, icon: p.icon,
    })
  }

  const save = () => {
    if (!form) return
    if (!form.name.trim()) { toast('Nama paket wajib diisi.', 'error'); return }
    if (form.photoQuota < 1) { toast('Kuota foto minimal 1.', 'error'); return }
    const group = form.group === 'custom' ? (form.customGroup.trim() || 'Reguler') : form.group
    const pkg: CatalogPackage = {
      id: form.id, eventId, name: form.name.trim(), price: Math.max(0, form.price || 0),
      photoQuota: form.photoQuota, group, trophyText: form.trophyText.trim() || undefined,
      benefits: form.benefitsText.split('\n').map((b) => b.trim()).filter(Boolean),
      sortOrder: form.sortOrder || 1, featured: form.featured, active: form.active, icon: form.icon,
    }
    saveCatalogPackage(pkg)
    setForm(null); setEditing(null)
    toast(`Paket "${pkg.name}" disimpan.`)
  }

  const toggleActive = (p: CatalogPackage) => {
    const res = setCatalogPackageActive(p.id, !p.active)
    toast(res.message, res.ok ? 'success' : 'error')
  }

  const doDelete = () => {
    if (!pendingDelete) return
    const res = deleteCatalogPackage(pendingDelete.id)
    toast(res.message, res.ok ? 'success' : 'error')
    setPendingDelete(null)
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Paket Pendaftaran"
          subtitle="Katalog paket per event — harga, kuota foto, benefit, dan ikon"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={openNew}><Plus size={16} /> Tambah Paket</Button>
          </div>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        {packages.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Belum ada paket untuk event ini.</p>
        ) : (
          <div className="space-y-3">
            {packages.map((p) => {
              const Icon = iconFor(p)
              return (
                <Card key={p.id} className="!p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon size={20} /></span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-bold text-slate-900">{p.name}</h3>
                          {p.featured && <Badge tone="amber">Paling dipilih</Badge>}
                          {!p.active && <Badge tone="slate">Nonaktif</Badge>}
                          <Badge tone={p.group === 'Promo Anti Zonk' ? 'green' : 'blue'}>{p.group}</Badge>
                        </div>
                        <p className="mt-1 text-sm text-slate-600">{rupiah(p.price)} · {p.photoQuota} foto{p.trophyText ? ` · ${p.trophyText}` : ''} · ikon {packageIconLabel(p.icon)}</p>
                        {p.benefits.length > 0 && <p className="mt-1 text-xs text-slate-500">{p.benefits.join(' · ')}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Toggle checked={p.active} onChange={() => toggleActive(p)} label={p.active ? 'Aktif' : 'Nonaktif'} />
                      <Button size="sm" variant="ghost" onClick={() => openEdit(p)}><Pencil size={14} /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete(p)} aria-label={`Hapus ${p.name}`}><Trash2 size={14} /></Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
        <p className="mt-4 text-xs text-slate-400">Paket yang sudah dipakai pendaftar tidak bisa dihapus — nonaktifkan saja. Paket aktif terakhir tidak bisa dinonaktifkan atau dihapus.</p>
      </Card>

      <Modal open={!!form} onClose={() => { setForm(null); setEditing(null) }} title={editing ? `Edit Paket — ${editing.name}` : 'Tambah Paket'} width="max-w-xl">
        {form && (
          <div className="space-y-4">
            <Input label="Nama paket" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Reguler 3 Foto" />
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Harga (Rp)" type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
              <Input label="Kuota foto" type="number" min={1} value={form.photoQuota} onChange={(e) => setForm({ ...form, photoQuota: Number(e.target.value) })} />
              <Input label="Urutan tampil" type="number" min={1} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Kelompok" value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value })}>
                <option value="Reguler">Reguler</option>
                <option value="Promo Anti Zonk">Promo Anti Zonk</option>
                <option value="custom">Label lain…</option>
              </Select>
              {form.group === 'custom' && <Input label="Label kelompok" value={form.customGroup} onChange={(e) => setForm({ ...form, customGroup: e.target.value })} placeholder="Contoh: Promo Ramadan" />}
              <Input label="Deskripsi piala gratis" value={form.trophyText} onChange={(e) => setForm({ ...form, trophyText: e.target.value })} placeholder="Contoh: Piala 1 Kaki (opsional)" />
            </div>
            <Textarea label="Benefit (satu per baris)" value={form.benefitsText} onChange={(e) => setForm({ ...form, benefitsText: e.target.value })} placeholder={'3 foto peserta\nDinilai juri\nE-sertifikat'} />
            <div>
              <p className="label">Ikon paket</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                <button type="button" onClick={() => setForm({ ...form, icon: null })} className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] ${form.icon === null ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'}`}>
                  <Camera size={18} /> Otomatis
                </button>
                {PACKAGE_ICONS.map(({ id, label, Icon }) => (
                  <button key={id} type="button" onClick={() => setForm({ ...form, icon: id })} className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] ${form.icon === id ? 'border-brand-400 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'}`}>
                    <Icon size={18} /> {label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Otomatis: ikon mengikuti kelompok (Anti Zonk memakai piala).</p>
            </div>
            <div className="flex flex-wrap gap-6 rounded-xl bg-slate-50 p-4">
              <Toggle checked={form.featured} onChange={(v) => setForm({ ...form, featured: v })} label="Paling dipilih" />
              <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Aktif" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setForm(null); setEditing(null) }}>Batal</Button>
              <Button onClick={save}>Simpan Paket</Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Hapus paket?"
        message={pendingDelete ? `Paket "${pendingDelete.name}" akan dihapus. Paket yang sudah dipakai pendaftar tidak bisa dihapus — gunakan nonaktifkan bila ditolak.` : ''}
        confirmLabel="Ya, hapus"
        danger
        onConfirm={doDelete}
      />
    </div>
  )
}
