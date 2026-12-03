import { useMemo, useState } from 'react'
import { Award, Pencil, Plus, Trash2 } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, Input, Modal, SectionTitle, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/ui'
import { uid, rupiah } from '../../lib/utils'
import type { CostItem, Prize, PrizeKind } from '../../types'

const KINDS: PrizeKind[] = ['Piala', 'Medali', 'Emas', 'Uang Tunai', 'Piagam/Sertifikat', 'Lainnya']
const CATEGORIES: CostItem['category'][] = ['Piala', 'Sertifikat', 'Piala Anti Zonk', 'Voucher', 'Golden Ticket', 'Operasional', 'Lainnya']

interface PrizeForm {
  id: string
  name: string
  kind: PrizeKind
  cash: number
  trophyText: string
  certificate: 'Piagam' | 'E-Piagam' | ''
  scope: Prize['scope']
  group: Prize['group']
  sortOrder: number
  medalMaterial: string
  medalFinish: string
  goldGrams: number
  pricePerGram: number
  createLinkedCost: boolean
  linkedCostName: string
  linkedCostQty: number
}

const blankForm = (sortOrder: number): PrizeForm => ({
  id: uid('prz'), name: '', kind: 'Piala', cash: 0, trophyText: '', certificate: '',
  scope: 'Semua', group: 'Utama', sortOrder,
  medalMaterial: '', medalFinish: '', goldGrams: 1, pricePerGram: 0,
  createLinkedCost: true, linkedCostName: '', linkedCostQty: 1,
})

export function Hadiah() {
  const { state, savePrize, deletePrize, saveCostItem, deleteCostItem, linkPrizeCost, unlinkPrizeCost } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [form, setForm] = useState<PrizeForm | null>(null)
  const [editing, setEditing] = useState<Prize | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Prize | null>(null)
  const [deleteChoice, setDeleteChoice] = useState<'ask' | 'delete-cost' | 'unlink'>('ask')

  const prizes = useMemo(
    () => (state.prizes ?? []).filter((p) => p.eventId === eventId).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [state.prizes, eventId],
  )
  const totalCash = prizes.reduce((s, p) => s + (p.cash || 0), 0)
  const costs = useMemo(() => (state.costItems ?? []).filter((c) => c.eventId === eventId), [state.costItems, eventId])
  const linkedCost = (p: Prize) => costs.find((c) => c.id === p.linkedCostId) ?? costs.find((c) => c.prizeId === p.id)
  const winnerUsing = (p: Prize) =>
    state.winners.find((w) => w.eventId === eventId && (w.prizeId === p.id || w.awardTitle === p.name))

  const openNew = () => {
    setEditing(null)
    setForm(blankForm(prizes.length + 1))
  }
  const openEdit = (p: Prize) => {
    const cost = linkedCost(p)
    setEditing(p)
    setForm({
      id: p.id, name: p.name, kind: p.kind, cash: p.cash, trophyText: p.trophyText ?? '',
      certificate: p.certificate ?? '', scope: p.scope, group: p.group, sortOrder: p.sortOrder,
      medalMaterial: p.medalMaterial ?? '', medalFinish: p.medalFinish ?? '',
      goldGrams: p.goldGrams ?? 1,
      pricePerGram: p.kind === 'Emas' && cost && p.goldGrams ? Math.round(cost.unitCost / p.goldGrams) : 0,
      createLinkedCost: false, linkedCostName: '', linkedCostQty: cost?.quantity ?? 1,
    })
  }

  const save = () => {
    if (!form) return
    if (!form.name.trim()) { toast('Nama hadiah wajib diisi.', 'error'); return }
    if (form.kind === 'Emas' && (!form.goldGrams || form.goldGrams <= 0)) { toast('Berat emas (gram) wajib lebih dari 0.', 'error'); return }
    const prize: Prize = {
      id: form.id, eventId, name: form.name.trim(), kind: form.kind,
      cash: Math.max(0, form.cash || 0), trophyText: form.trophyText.trim(),
      certificate: form.certificate || null, scope: form.scope, group: form.group,
      sortOrder: form.sortOrder || 1,
      medalMaterial: form.kind === 'Medali' ? form.medalMaterial.trim() || undefined : undefined,
      medalFinish: form.kind === 'Medali' ? form.medalFinish.trim() || undefined : undefined,
      goldGrams: form.kind === 'Emas' ? form.goldGrams : undefined,
      linkedCostId: editing?.linkedCostId ?? null,
    }
    savePrize(prize)
    const cost = linkedCost(prize)
    // Emas: harga terkait = jumlah × gram × harga/gram — perbarui baris biaya terkait.
    if (form.kind === 'Emas' && cost && form.pricePerGram > 0) {
      saveCostItem({ ...cost, unitCost: Math.round(form.goldGrams * form.pricePerGram), quantity: form.linkedCostQty || cost.quantity })
    }
    if (!editing && form.createLinkedCost) {
      const costItem: CostItem = {
        id: uid('cost'), eventId,
        name: form.linkedCostName.trim() || `Biaya ${prize.name}`,
        category: prize.kind === 'Emas' ? 'Lainnya' : prize.kind === 'Piagam/Sertifikat' ? 'Sertifikat' : 'Piala',
        quantity: form.kind === 'Emas' ? (form.linkedCostQty || 1) : 1,
        unitCost: form.kind === 'Emas' ? Math.round(form.goldGrams * (form.pricePerGram || 0)) : 0,
        status: 'Rencana', prizeId: prize.id,
      }
      saveCostItem(costItem)
      linkPrizeCost(prize.id, costItem.id)
    }
    setForm(null); setEditing(null)
    toast(`Hadiah "${prize.name}" disimpan.`)
  }

  const doDelete = () => {
    if (!pendingDelete) return
    if (deleteChoice === 'delete-cost' && pendingDelete.linkedCostId) deleteCostItem(pendingDelete.linkedCostId)
    if (deleteChoice === 'unlink' && pendingDelete.linkedCostId) unlinkPrizeCost(pendingDelete.id)
    deletePrize(pendingDelete.id)
    toast(`Hadiah "${pendingDelete.name}" dihapus.`)
    setPendingDelete(null); setDeleteChoice('ask')
  }

  const askDelete = (p: Prize) => {
    const w = winnerUsing(p)
    if (w) {
      const reg = state.registrations.find((r) => r.id === w.registrationId)
      toast(`Hadiah tidak bisa dihapus: sudah dipakai pemenang ${reg?.childFullName ?? ''} (${w.awardTitle}). Cabut pemenang terlebih dahulu.`, 'error')
      return
    }
    setPendingDelete(p); setDeleteChoice('ask')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          title="Daftar Hadiah"
          subtitle="Hadiah per event — tunai dihitung sebagai biaya P&L hanya bila sudah ada pemenang"
          action={<div className="flex flex-wrap items-center gap-2">
            <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-44" aria-label="Pilih event">
              {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
            </Select>
            <Button onClick={openNew}><Plus size={16} /> Tambah Hadiah</Button>
          </div>}
        />
        {state.currentRole !== 'OWNER' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Anda masuk sebagai {state.currentRole}. Halaman ini khusus Owner; aksi sensitif memerlukan sesi Owner.</p>
        )}
        <div className="mb-4 flex flex-wrap gap-3 rounded-xl bg-brand-50 px-4 py-3 text-sm">
          <span>Total hadiah tunai (dihitung dari daftar): <strong className="text-brand-800">{rupiah(totalCash)}</strong></span>
          <span className="text-slate-500">{prizes.length} hadiah · {prizes.filter((p) => p.group === 'Utama').length} utama · {prizes.filter((p) => p.group === 'Giveaway').length} giveaway</span>
        </div>
        {prizes.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">Belum ada hadiah untuk event ini. Tambah hadiah pertama.</p>
        ) : (
          <div className="space-y-3">
            {prizes.map((p) => {
              const cost = linkedCost(p)
              const w = winnerUsing(p)
              return (
                <Card key={p.id} className="!p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Award size={16} className="shrink-0 text-brand-600" />
                        <h3 className="font-display text-base font-bold text-slate-900">{p.name}</h3>
                        <Badge tone={p.group === 'Giveaway' ? 'purple' : 'amber'}>{p.group}</Badge>
                        <Badge tone="slate">{p.kind}</Badge>
                        <Badge tone="blue">{p.scope}</Badge>
                        {w && <Badge tone="green">Dipakai pemenang</Badge>}
                      </div>
                      <p className="mt-1 text-sm text-slate-600">
                        {p.cash > 0 && <span>Tunai {rupiah(p.cash)} · </span>}
                        {p.trophyText && <span>{p.trophyText} · </span>}
                        {p.certificate ? <span>{p.certificate} · </span> : <span>Tanpa sertifikat · </span>}
                        <span>Urutan {p.sortOrder}</span>
                      </p>
                      {p.kind === 'Medali' && (p.medalMaterial || p.medalFinish) && (
                        <p className="mt-1 text-xs text-slate-500">Medali: {p.medalMaterial ?? '-'} · {p.medalFinish ?? '-'}</p>
                      )}
                      {p.kind === 'Emas' && (
                        <p className="mt-1 text-xs text-slate-500">Emas {p.goldGrams ?? 0} gram{cost ? ` · biaya terkait ${rupiah(cost.unitCost)} / gram × ${cost.quantity} = ${rupiah(cost.quantity * cost.unitCost)}` : ''}</p>
                      )}
                      <p className="mt-1 text-xs text-slate-500">
                        {cost
                          ? <>Biaya terkait: <strong className="text-slate-700">{cost.name}</strong> — {cost.quantity} × {rupiah(cost.unitCost)} = <strong className="text-slate-700">{rupiah(cost.quantity * cost.unitCost)}</strong> ({cost.status}) · total modal hadiah ini {rupiah(cost.quantity * cost.unitCost)}</>
                          : 'Belum ada baris buku biaya terkait.'}
                      </p>
                      {w && <p className="mt-1 text-xs text-emerald-700">Pemenang: {state.registrations.find((r) => r.id === w.registrationId)?.childFullName} — {w.awardTitle}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(p)}><Pencil size={14} /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => askDelete(p)} aria-label={`Hapus ${p.name}`}><Trash2 size={14} /></Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Card>

      <Modal open={!!form} onClose={() => { setForm(null); setEditing(null) }} title={editing ? `Edit Hadiah — ${editing.name}` : 'Tambah Hadiah'} width="max-w-xl">
        {form && (
          <div className="space-y-4">
            <Input label="Nama hadiah" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Best of the Best" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Jenis hadiah" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PrizeKind })}>
                {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
              <Input label="Hadiah tunai (Rp)" type="number" min={0} value={form.cash} onChange={(e) => setForm({ ...form, cash: Number(e.target.value) })} />
              <Input label="Teks piala" value={form.trophyText} onChange={(e) => setForm({ ...form, trophyText: e.target.value })} placeholder="Contoh: Piala 4 Kaki" />
              <Select label="Sertifikat" value={form.certificate} onChange={(e) => setForm({ ...form, certificate: e.target.value as PrizeForm['certificate'] })}>
                <option value="">Tanpa sertifikat</option>
                <option value="Piagam">Piagam</option>
                <option value="E-Piagam">E-Piagam</option>
              </Select>
              <Select label="Cakupan" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as Prize['scope'] })}>
                <option value="Semua">Semua</option>
                <option value="Baby">Baby</option>
                <option value="Kids">Kids</option>
              </Select>
              <Select label="Kelompok" value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value as Prize['group'] })}>
                <option value="Utama">Utama</option>
                <option value="Giveaway">Giveaway</option>
              </Select>
              <Input label="Urutan tampil" type="number" min={1} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
            </div>
            {form.kind === 'Medali' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Bahan medali" value={form.medalMaterial} onChange={(e) => setForm({ ...form, medalMaterial: e.target.value })} placeholder="Contoh: Kuningan" />
                <Input label="Finishing" value={form.medalFinish} onChange={(e) => setForm({ ...form, medalFinish: e.target.value })} placeholder="Contoh: Emas" />
              </div>
            )}
            {form.kind === 'Emas' && (
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="label">Emas — biaya terkait = jumlah × gram × harga/gram</p>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input label="Berat (gram)" type="number" min={0.1} step={0.1} value={form.goldGrams} onChange={(e) => setForm({ ...form, goldGrams: Number(e.target.value) })} />
                  <Input label="Harga per gram (Rp)" type="number" min={0} value={form.pricePerGram} onChange={(e) => setForm({ ...form, pricePerGram: Number(e.target.value) })} />
                  <Input label="Jumlah hadiah" type="number" min={1} value={form.linkedCostQty} onChange={(e) => setForm({ ...form, linkedCostQty: Number(e.target.value) })} />
                </div>
                <p className="mt-2 text-xs text-slate-500">Biaya terkait per hadiah: {rupiah(form.goldGrams * (form.pricePerGram || 0))} · total {rupiah(form.goldGrams * (form.pricePerGram || 0) * (form.linkedCostQty || 1))}. Harga per gram bisa diubah kapan saja; total dihitung ulang.</p>
              </div>
            )}
            {!editing && (
              <div className="rounded-xl bg-slate-50 p-4">
                <Toggle checked={form.createLinkedCost} onChange={(v) => setForm({ ...form, createLinkedCost: v })} label="Buat baris buku biaya terkait (Rp 0 / Rencana)" />
                {form.createLinkedCost && (
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Input label="Nama baris biaya" value={form.linkedCostName} onChange={(e) => setForm({ ...form, linkedCostName: e.target.value })} placeholder={`Biaya ${form.name || 'hadiah'}`} />
                    <Select label="Kategori biaya" value={form.kind === 'Emas' ? 'Lainnya' : form.kind === 'Piagam/Sertifikat' ? 'Sertifikat' : 'Piala'} onChange={() => { /* kategori mengikuti jenis hadiah */ }}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </Select>
                  </div>
                )}
                <p className="mt-2 text-[11px] text-slate-400">Baris biaya dibuat Rp 0 / Rencana — isi harga sebenarnya di Keuangan saat belanja.</p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setForm(null); setEditing(null) }}>Batal</Button>
              <Button onClick={save}>Simpan Hadiah</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!pendingDelete} onClose={() => { setPendingDelete(null); setDeleteChoice('ask') }} title="Hapus hadiah?">
        {pendingDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Hadiah <strong>{pendingDelete.name}</strong> akan dihapus.</p>
            {pendingDelete.linkedCostId ? (
              <>
                <p className="text-sm text-slate-600">Hadiah ini punya baris buku biaya terkait ({linkedCost(pendingDelete)?.name ?? ''}). Pilih salah satu:</p>
                <div className="space-y-2">
                  <Button variant={deleteChoice === 'unlink' ? 'dark' : 'ghost'} className="w-full justify-start" onClick={() => setDeleteChoice('unlink')}>Lepas kaitan saja — baris biaya tetap ada tanpa hadiah</Button>
                  <Button variant={deleteChoice === 'delete-cost' ? 'danger' : 'ghost'} className="w-full justify-start" onClick={() => setDeleteChoice('delete-cost')}>Hapus juga baris biaya terkait</Button>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setPendingDelete(null)}>Batal</Button>
                  <Button variant="danger" disabled={deleteChoice === 'ask'} onClick={doDelete}>Ya, hapus hadiah</Button>
                </div>
              </>
            ) : (
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setPendingDelete(null)}>Batal</Button>
                <Button variant="danger" onClick={doDelete}>Ya, hapus</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
