import { useState } from 'react'
import { Truck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Modal, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { getEvent } from '../../lib/utils'
import type { FulfillmentStatus, Winner } from '../../types'

const statuses: FulfillmentStatus[] = ['PENDING', 'TRANSFERRED', 'SHIPPED', 'COMPLETED']
const tone: Record<FulfillmentStatus, 'amber' | 'blue' | 'purple' | 'green'> = {
  PENDING: 'amber', TRANSFERRED: 'blue', SHIPPED: 'purple', COMPLETED: 'green',
}

export function Pengiriman() {
  const { state, updateWinner } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [edit, setEdit] = useState<Winner | null>(null)
  const [form, setForm] = useState({ shippingAddress: '', paymentAccount: '', trackingNumber: '', fulfillmentStatus: 'PENDING' as FulfillmentStatus })
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const event = getEvent(state.events, eventId)

  const open = (w: Winner) => {
    setEdit(w)
    setForm({
      shippingAddress: w.shippingAddress, paymentAccount: w.paymentAccount,
      trackingNumber: w.trackingNumber, fulfillmentStatus: w.fulfillmentStatus,
    })
  }
  const save = () => {
    if (!edit) return
    updateWinner(edit.id, form)
    setEdit(null)
    toast('Data pengiriman diperbarui.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Pengiriman Hadiah" subtitle="Catat alamat, rekening, status transfer, dan nomor resi piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        {winners.length === 0 ? (
          <EmptyState icon={<Truck size={28} />} title="Belum ada pemenang" description="Data pemenang akan muncul setelah penjurian diterbitkan." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="py-3">Pemenang</th><th>Hadiah</th><th>Resi</th><th>Status</th><th></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {winners.map((w) => {
                  const reg = state.registrations.find((r) => r.id === w.registrationId)
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/60">
                      <td className="py-3"><p className="font-semibold text-slate-800">{reg?.childFullName}</p><p className="text-xs text-slate-400">{w.awardTitle}</p></td>
                      <td className="text-xs text-slate-600">{w.cashPrize > 0 ? `Tunai + ${w.trophyType ? `Piala ${w.trophyType.replace(/_/g, ' ')}` : 'Piagam'}` : (w.trophyType ? `Piala ${w.trophyType.replace(/_/g, ' ')}` : 'Piagam')}</td>
                      <td className="text-xs text-slate-500">{w.trackingNumber || '-'}</td>
                      <td><Badge tone={tone[w.fulfillmentStatus]}>{w.fulfillmentStatus}</Badge></td>
                      <td className="text-right"><Button size="sm" variant="ghost" onClick={() => open(w)}>Kelola</Button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Pengiriman · ${edit?.awardTitle ?? ''}`}>
        <div className="space-y-4">
          <Input label="Alamat Pengiriman" value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} placeholder="Alamat lengkap penerima" />
          <Input label="Rekening / E-Wallet" value={form.paymentAccount} onChange={(e) => setForm({ ...form, paymentAccount: e.target.value })} placeholder="Contoh: BCA 1234567890" />
          <Input label="Nomor Resi Ekspedisi" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} placeholder="Contoh: JNE1234567890" />
          <Select label="Status" value={form.fulfillmentStatus} onChange={(e) => setForm({ ...form, fulfillmentStatus: e.target.value as FulfillmentStatus })}>
            {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <p className="text-xs text-slate-400">Event Ke-{event?.eventNumber ?? '-'} · {state.registrations.find((r) => r.id === edit?.registrationId)?.childFullName ?? '-'}</p>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button><Button onClick={save}>Simpan</Button></div>
        </div>
      </Modal>
    </div>
  )
}
