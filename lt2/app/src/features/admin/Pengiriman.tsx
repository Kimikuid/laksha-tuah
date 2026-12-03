import { useState } from 'react'
import { Check, MessageCircle, Truck, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Modal, SectionTitle, Select } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, formatWinnerAddress, getEvent, resolveWinnerPhoto, validateWinnerAddress, type WinnerAddressInput } from '../../lib/utils'
import type { FulfillmentStatus, Registration, Winner } from '../../types'
import { waLink } from './Verifikasi'

const statuses: { id: FulfillmentStatus; label: string }[] = [
  { id: 'PENDING', label: 'Menunggu' },
  { id: 'TRANSFERRED', label: 'Sudah ditransfer' },
  { id: 'SHIPPED', label: 'Sudah dikirim' },
  { id: 'COMPLETED', label: 'Selesai' },
]
const tone: Record<FulfillmentStatus, 'amber' | 'blue' | 'purple' | 'green'> = {
  PENDING: 'amber', TRANSFERRED: 'blue', SHIPPED: 'purple', COMPLETED: 'green',
}

/** Foto pemenang dalam bingkai resmi Laksha: rim marun + pita emas. */
export const FramedPhoto = ({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) => (
  <span className={`inline-block shrink-0 rounded-xl border-[3px] border-[#7C1D3E] bg-[#BD8A24] p-[2px] ${className}`}>
    {src
      ? <img src={src} alt={alt} className="block h-full w-full rounded-[9px] object-cover" />
      : <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-slate-100 text-[10px] text-slate-400">Tanpa foto</span>}
  </span>
)

export const addressRequestMessage = (reg: Registration, winner: Winner, eventNumber: number): string =>
  `Halo, selamat! ${reg.childFullName} memenangkan ${winner.awardTitle} pada Laksha Tuah Photo Contest Event Ke-${eventNumber}. Untuk pengiriman hadiah, mohon kirimkan alamat lengkap: nama penerima, alamat, kecamatan/kota, kode pos, dan nomor HP penerima. Bisa juga diisi sendiri lewat menu Cek Status di aplikasi. Terima kasih.`

const ADDRESS_FIELDS: { key: keyof WinnerAddressInput; label: string; placeholder: string }[] = [
  { key: 'recipientName', label: 'Nama penerima', placeholder: 'Nama penerima hadiah' },
  { key: 'addressLine', label: 'Alamat lengkap', placeholder: 'Jalan, RT/RW, kelurahan/desa' },
  { key: 'districtCity', label: 'Kecamatan / Kota', placeholder: 'Kecamatan, Kota/Kabupaten' },
  { key: 'postalCode', label: 'Kode pos', placeholder: '5 digit' },
  { key: 'recipientPhone', label: 'No. HP penerima', placeholder: '08xxxxxxxxxx' },
]

export function Pengiriman() {
  const { state, updateWinner, updateFulfillment } = useStore()
  const toast = useToast()
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [edit, setEdit] = useState<Winner | null>(null)
  const [form, setForm] = useState<WinnerAddressInput & { paymentAccount: string; trackingNumber: string; fulfillmentStatus: FulfillmentStatus }>({
    recipientName: '', addressLine: '', districtCity: '', postalCode: '', recipientPhone: '',
    paymentAccount: '', trackingNumber: '', fulfillmentStatus: 'PENDING',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof WinnerAddressInput, string>>>({})
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const event = getEvent(state.events, eventId)

  const regOf = (w: Winner) => state.registrations.find((r) => r.id === w.registrationId)

  const open = (w: Winner) => {
    setEdit(w)
    setErrors({})
    setForm({
      recipientName: w.recipientName ?? '',
      addressLine: w.addressLine ?? (w.shippingAddress && !w.recipientName ? w.shippingAddress : ''),
      districtCity: w.districtCity ?? '',
      postalCode: w.postalCode ?? '',
      recipientPhone: w.recipientPhone ?? '',
      paymentAccount: w.paymentAccount,
      trackingNumber: w.trackingNumber,
      fulfillmentStatus: w.fulfillmentStatus,
    })
  }

  const save = () => {
    if (!edit) return
    const input: WinnerAddressInput = {
      recipientName: form.recipientName.trim(),
      addressLine: form.addressLine.trim(),
      districtCity: form.districtCity.trim(),
      postalCode: form.postalCode.trim(),
      recipientPhone: form.recipientPhone.trim(),
    }
    const filled = Object.values(input).some((v) => v)
    const patch: Partial<Winner> = { paymentAccount: form.paymentAccount.trim() }
    if (filled) {
      const check = validateWinnerAddress(input)
      if (!check.ok) { setErrors(check.errors); toast('Periksa alamat pengiriman.', 'error'); return }
      Object.assign(patch, {
        ...input,
        shippingAddress: formatWinnerAddress(input),
        shippingSubmittedBy: 'ADMIN' as const,
        shippingSubmittedAt: new Date().toISOString(),
      })
    }
    updateWinner(edit.id, patch)
    updateFulfillment(edit.id, form.fulfillmentStatus, form.trackingNumber.trim() || undefined)
    setEdit(null)
    toast(form.fulfillmentStatus === 'COMPLETED'
      ? 'Disimpan — status Selesai, pendaftaran pemenang pindah ke tahap Selesai.'
      : 'Data pengiriman diperbarui.')
  }

  const addressFilled = (w: Winner) =>
    [w.recipientName, w.addressLine, w.districtCity, w.postalCode, w.recipientPhone].filter((v) => v?.trim()).length

  const winnerCard = (w: Winner) => {
    const reg = regOf(w)
    const photo = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId ?? undefined)
    return (
      <div key={w.id} className="rounded-xl border border-[var(--line)] bg-white p-3">
        <div className="flex items-start gap-3">
          <FramedPhoto src={photo || undefined} alt={reg?.childFullName ?? w.awardTitle} className="h-20 w-16" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-snug text-slate-800">{w.awardTitle}</p>
            <p className="font-medium leading-snug text-slate-700">{reg?.childFullName ?? '-'}</p>
            <p className="mt-1 text-xs text-slate-500">
              <Badge tone={tone[w.fulfillmentStatus]}>{statuses.find((s) => s.id === w.fulfillmentStatus)?.label}</Badge>
              {w.trackingNumber ? <span className="ml-2">Resi: {w.trackingNumber}</span> : <span className="ml-2 text-slate-400">Belum ada resi</span>}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
              {w.shippingSubmittedBy === 'WINNER'
                ? <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><Check size={12} /> Diisi pemenang{ w.shippingSubmittedAt ? ` · ${formatDate(w.shippingSubmittedAt, true)}` : ''}</span>
                : <span className="inline-flex items-center gap-1 text-slate-400"><X size={12} /> Alamat belum diisi</span>}
              <span className="text-slate-400">· Alamat {addressFilled(w)}/5 terisi</span>
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => open(w)}>Kelola</Button>
          {reg && (
            <a className="btn btn-ghost !px-3 !py-1.5 !text-xs" href={waLink(reg.whatsappNumber, addressRequestMessage(reg, w, event?.eventNumber ?? 0))} target="_blank" rel="noreferrer">
              <MessageCircle size={14} /> Kirim WA
            </a>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Pengiriman Hadiah" subtitle="Catat alamat, rekening, status transfer, dan nomor resi piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
          Transfer/pengiriman dilakukan di luar aplikasi; halaman ini hanya mencatat alamat, rekening, resi, dan statusnya.
          Alamat bisa diisi pemenang lewat Cek Status, atau diminta lewat WA lalu diketik di sini.
        </p>
        {winners.length === 0 ? (
          <EmptyState icon={<Truck size={28} />} title="Belum ada pemenang" description="Data pemenang akan muncul setelah penjurian diterbitkan." />
        ) : (
          <>
            <div className="space-y-3 md:hidden">{winners.map(winnerCard)}</div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="py-3">Pemenang</th><th>Hadiah</th><th>Alamat</th><th>Resi</th><th>Status</th><th></th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {winners.map((w) => {
                    const reg = regOf(w)
                    const photo = resolveWinnerPhoto(state.registrations, w.registrationId, w.selectedPhotoId ?? undefined)
                    return (
                      <tr key={w.id} className="hover:bg-slate-50/60">
                        <td className="py-3">
                          <div className="flex items-center gap-3">
                            <FramedPhoto src={photo || undefined} alt={reg?.childFullName ?? w.awardTitle} className="h-16 w-14" />
                            <div className="min-w-0">
                              <p className="font-semibold leading-snug text-slate-800">{w.awardTitle}</p>
                              <p className="font-medium leading-snug text-slate-700">{reg?.childFullName ?? '-'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="text-xs text-slate-600">{w.cashPrize > 0 ? `Tunai + ${w.trophyType ? `Piala ${w.trophyType.replace(/_/g, ' ')}` : 'Piagam'}` : (w.trophyType ? `Piala ${w.trophyType.replace(/_/g, ' ')}` : 'Piagam')}</td>
                        <td className="text-xs text-slate-500">
                          {w.shippingSubmittedBy === 'WINNER'
                            ? <span className="font-medium text-emerald-700">Diisi pemenang · {addressFilled(w)}/5</span>
                            : <span className="text-slate-400">Belum diisi · {addressFilled(w)}/5</span>}
                        </td>
                        <td className="text-xs text-slate-500">{w.trackingNumber || '-'}</td>
                        <td><Badge tone={tone[w.fulfillmentStatus]}>{statuses.find((s) => s.id === w.fulfillmentStatus)?.label}</Badge></td>
                        <td className="text-right">
                          <div className="flex justify-end gap-2">
                            {reg && (
                              <a className="btn btn-ghost !px-3 !py-1.5 !text-xs" href={waLink(reg.whatsappNumber, addressRequestMessage(reg, w, event?.eventNumber ?? 0))} target="_blank" rel="noreferrer">
                                <MessageCircle size={14} /> Kirim WA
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
        {edit && (
          <div className="space-y-4">
            {edit.shippingSubmittedBy === 'WINNER' && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Diisi pemenang{edit.shippingSubmittedAt ? ` · ${formatDate(edit.shippingSubmittedAt, true)}` : ''} — alamat di bawah sudah terisi dari kiriman pemenang, periksa sebelum mengubah.
              </p>
            )}
            <div>
              <p className="label">Alamat Pengiriman</p>
              <div className="space-y-3 rounded-xl border border-slate-100 p-3">
                {ADDRESS_FIELDS.map((f) => (
                  <div key={f.key}>
                    <Input
                      label={f.label}
                      value={form[f.key]}
                      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                      placeholder={f.placeholder}
                      error={errors[f.key]}
                    />
                    {form[f.key].trim() && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-700"><Check size={11} /> Terisi</p>}
                  </div>
                ))}
              </div>
            </div>
            <Input label="Rekening / E-Wallet" value={form.paymentAccount} onChange={(e) => setForm({ ...form, paymentAccount: e.target.value })} placeholder="Contoh: BCA 1234567890 a.n. Nama" />
            <Input label="Nomor Resi Ekspedisi" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} placeholder="Contoh: JNE1234567890" />
            <Select label="Status" value={form.fulfillmentStatus} onChange={(e) => setForm({ ...form, fulfillmentStatus: e.target.value as FulfillmentStatus })}>
              {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
            <p className="text-xs leading-relaxed text-slate-400">
              Transfer/pengiriman dilakukan di luar aplikasi; halaman ini hanya mencatat alamat, rekening, resi, dan statusnya.
              Status Selesai memindahkan pendaftaran pemenang ke tahap Selesai / Hadiah Terkirim.
            </p>
            <p className="text-xs text-slate-400">Event Ke-{event?.eventNumber ?? '-'} · {state.registrations.find((r) => r.id === edit?.registrationId)?.childFullName ?? '-'}</p>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button><Button onClick={save}>Simpan</Button></div>
          </div>
        )}
      </Modal>
    </div>
  )
}
