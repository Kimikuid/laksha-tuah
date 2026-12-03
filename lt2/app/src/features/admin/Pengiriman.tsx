import { useState } from 'react'
import { Send, Truck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Modal, SectionTitle, Select, Textarea } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, getEvent, participantWaLink, winnerTrophyLabel } from '../../lib/utils'
import type { FulfillmentStatus, Winner } from '../../types'

const statuses: FulfillmentStatus[] = ['PENDING', 'TRANSFERRED', 'SHIPPED', 'COMPLETED']
const tone: Record<FulfillmentStatus, 'amber' | 'blue' | 'purple' | 'green'> = {
  PENDING: 'amber', TRANSFERRED: 'blue', SHIPPED: 'purple', COMPLETED: 'green',
}

/** Sekilas status alamat kirim pemenang agar Admin tahu siapa yang masih
 *  perlu dihubungi: kosong / diisi pemenang / diisi Admin. */
function addressState(w: Winner): { label: string; tone: 'red' | 'green' | 'blue' | 'slate' } {
  if (!w.shippingAddress.trim()) return { label: 'Alamat belum diisi', tone: 'red' }
  if (w.shippingSubmittedBy === 'WINNER') return { label: 'Diisi pemenang', tone: 'green' }
  if (w.shippingSubmittedBy === 'ADMIN') return { label: 'Diisi Admin', tone: 'blue' }
  return { label: 'Alamat terisi', tone: 'slate' }
}

/** Template pesan WA permintaan alamat — hanya membuka chat (sekali ketuk,
 *  sama seperti tombol Kirim WA di Verifikasi), tidak mengirim otomatis. */
function waAddressRequest(eventNumber: number, w: Winner, childName: string): string {
  return `Halo, selamat dari Laksha Tuah Photo Contest! ${childName} terpilih sebagai pemenang "${w.awardTitle}" pada Event Ke-${eventNumber}. Agar hadiahnya bisa kami kirim, mohon lengkapi alamat pengiriman berikut: nama penerima, alamat lengkap (jalan, nomor rumah, RT/RW, kelurahan), kecamatan & kota/kabupaten, kode pos, dan nomor HP penerima. Alamat juga bisa diisi langsung lewat menu Cek Status di aplikasi Laksha Tuah Photo Contest memakai nomor WhatsApp ini. Terima kasih!`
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
    <div className="space-y-3">
      <Card dense>
        <SectionTitle dense title="Pengiriman Hadiah" subtitle="Catat alamat, rekening, status transfer, dan nomor resi piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-40">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        {winners.length === 0 ? (
          <EmptyState icon={<Truck size={28} />} title="Belum ada pemenang" description="Data pemenang akan muncul setelah penjurian diterbitkan." />
        ) : (
          <>
            {/* HP: kartu ringkas per pemenang — tanpa tabel geser samping */}
            <div className="space-y-1.5 lg:hidden">
              {winners.map((w) => {
                const reg = state.registrations.find((r) => r.id === w.registrationId)
                const addr = addressState(w)
                // Foto kemenangan tampil di kartu pengiriman agar Admin
                // langsung mengenali pemenangnya.
                const winPhoto = w.selectedPhotoUrl ?? reg?.photos.find((p) => p.id === w.selectedPhotoId)?.rawPhotoUrl ?? reg?.photos[0]?.rawPhotoUrl
                return (
                  <article key={w.id} className="rounded-xl border border-[var(--line)] p-2.5">
                    <div className="flex items-start gap-2.5">
                      {winPhoto && <img src={winPhoto} alt={`Foto pemenang ${reg?.childFullName ?? w.childFullName ?? ''}`} className="photo-frame-sm h-14 w-11 shrink-0 object-cover" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="break-words text-[13px] font-bold leading-snug text-slate-900">{reg?.childFullName ?? w.childFullName}</p>
                          <Badge tone={tone[w.fulfillmentStatus]}>{w.fulfillmentStatus}</Badge>
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-slate-400">
                          <span className="break-words font-medium text-slate-500">{w.awardTitle}</span>
                          <span aria-hidden="true" className="text-slate-300">•</span>
                          <span className="whitespace-nowrap">{w.cashPrize > 0 ? `Tunai + ${winnerTrophyLabel(w) ? winnerTrophyLabel(w) : 'Piagam'}` : (winnerTrophyLabel(w) || 'Piagam')}</span>
                        </p>
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={addr.tone}>{addr.label}</Badge>
                      <span className="text-[11px] text-slate-400">Resi: {w.trackingNumber || '-'}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2">
                      {reg?.whatsappNumber && (
                        <a
                          className="btn bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(5,150,105,0.7)] transition hover:bg-emerald-700"
                          href={participantWaLink(reg.whatsappNumber, waAddressRequest(event?.eventNumber ?? 0, w, reg.childFullName))}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Kirim WA minta alamat ke ${reg.childFullName}`}
                        >
                          <Send size={13} /> Kirim WA
                        </a>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => open(w)}>Kelola</Button>
                    </div>
                  </article>
                )
              })}
            </div>
            {/* Desktop: tabel penuh */}
            <div className="hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr><th className="py-2">Pemenang</th><th>Hadiah</th><th>Alamat</th><th>Resi</th><th>Status</th><th></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {winners.map((w) => {
                  const reg = state.registrations.find((r) => r.id === w.registrationId)
                  const addr = addressState(w)
                  const winPhoto = w.selectedPhotoUrl ?? reg?.photos.find((p) => p.id === w.selectedPhotoId)?.rawPhotoUrl ?? reg?.photos[0]?.rawPhotoUrl
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/60">
                      <td className="py-2">
                        <div className="flex items-center gap-2.5">
                          {winPhoto && <img src={winPhoto} alt={`Foto pemenang ${reg?.childFullName ?? w.childFullName ?? ''}`} className="photo-frame-sm h-12 w-10 shrink-0 object-cover" />}
                          <div><p className="font-semibold text-slate-800">{reg?.childFullName ?? w.childFullName}</p><p className="text-xs text-slate-400">{w.awardTitle}</p></div>
                        </div>
                      </td>
                      <td className="text-xs text-slate-600">{w.cashPrize > 0 ? `Tunai + ${winnerTrophyLabel(w) ? winnerTrophyLabel(w) : 'Piagam'}` : (winnerTrophyLabel(w) || 'Piagam')}</td>
                      <td><Badge tone={addr.tone}>{addr.label}</Badge></td>
                      <td className="text-xs text-slate-500">{w.trackingNumber || '-'}</td>
                      <td><Badge tone={tone[w.fulfillmentStatus]}>{w.fulfillmentStatus}</Badge></td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {reg?.whatsappNumber && (
                            <a
                              className="btn bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(5,150,105,0.7)] transition hover:bg-emerald-700"
                              href={participantWaLink(reg.whatsappNumber, waAddressRequest(event?.eventNumber ?? 0, w, reg.childFullName))}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Kirim WA minta alamat ke ${reg.childFullName}`}
                            >
                              <Send size={13} /> Kirim WA
                            </a>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => open(w)}>Kelola</Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Pengiriman · ${edit?.awardTitle ?? ''}`}>
        <div className="space-y-3">
          <p className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5 text-xs leading-relaxed text-slate-500">
            Transfer/pengiriman dilakukan di luar aplikasi; halaman ini hanya mencatat alamat, rekening, resi, dan statusnya. Alamat bisa diisi pemenang lewat Cek Status, atau diminta lewat WA lalu diketik di sini.
          </p>
          <div>
            <Textarea label="Alamat Pengiriman" value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} placeholder="Alamat lengkap penerima" rows={4} />
            {edit && (
              <p className="mt-1 text-xs text-slate-400">
                {edit.shippingSubmittedBy === 'WINNER'
                  ? `Diisi pemenang lewat Cek Status${edit.shippingSubmittedAt ? ` pada ${formatDate(edit.shippingSubmittedAt, true)}` : ''} — sudah terisi otomatis di atas, silakan ditinjau atau diubah bila perlu.`
                  : edit.shippingSubmittedBy === 'ADMIN'
                    ? `Terakhir diisi/diubah oleh Admin${edit.shippingSubmittedAt ? ` pada ${formatDate(edit.shippingSubmittedAt, true)}` : ''}.`
                    : edit.shippingAddress.trim()
                      ? 'Alamat sudah terisi.'
                      : 'Belum diisi — pemenang bisa mengisinya lewat Cek Status, atau minta lewat tombol Kirim WA lalu ketik di sini.'}
              </p>
            )}
          </div>
          <Input label="Rekening / E-Wallet" value={form.paymentAccount} onChange={(e) => setForm({ ...form, paymentAccount: e.target.value })} placeholder="Contoh: BCA 1234567890" />
          <Input label="Nomor Resi Ekspedisi" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} placeholder="Contoh: JNE1234567890" />
          <Select label="Status" value={form.fulfillmentStatus} onChange={(e) => setForm({ ...form, fulfillmentStatus: e.target.value as FulfillmentStatus })}>
            {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <p className="text-xs text-slate-400">Event Ke-{event?.eventNumber ?? '-'} · {state.registrations.find((r) => r.id === edit?.registrationId)?.childFullName ?? edit?.childFullName ?? '-'}</p>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button><Button onClick={save}>Simpan</Button></div>
        </div>
      </Modal>
    </div>
  )
}
