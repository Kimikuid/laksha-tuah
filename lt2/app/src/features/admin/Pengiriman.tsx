import { useState } from 'react'
import { RefreshCw, Send, Trash2, Truck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, SectionTitle, Select, useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { formatDate, getEvent, participantWaLink, validateWinnerAddress, winnerTrophyLabel } from '../../lib/utils'
import type { FulfillmentStatus, Winner } from '../../types'

const statuses: FulfillmentStatus[] = ['PENDING', 'TRANSFERRED', 'SHIPPED', 'COMPLETED']
const tone: Record<FulfillmentStatus, 'amber' | 'blue' | 'purple' | 'green'> = {
  PENDING: 'amber', TRANSFERRED: 'blue', SHIPPED: 'purple', COMPLETED: 'green',
}
/** Urutan maju status pengiriman (MA-4): hanya boleh maju satu langkah. */
const nextStatus: Record<FulfillmentStatus, FulfillmentStatus | null> = {
  PENDING: 'TRANSFERRED', TRANSFERRED: 'SHIPPED', SHIPPED: 'COMPLETED', COMPLETED: null,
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
  const { state, gasError, gasRefresh, updateWinner, deleteWinner } = useStore()
  const toast = useToast()
  const isOwner = state.currentRole === 'OWNER'
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0)
  const [edit, setEdit] = useState<Winner | null>(null)
  // MA-6: alamat terstruktur (bukan satu textarea) — sama seperti yang
  // diisi pemenang lewat Cek Status.
  const [form, setForm] = useState({
    recipientName: '', addressLine: '', districtCity: '', postalCode: '', recipientPhone: '',
    paymentAccount: '', paymentMethod: '', trackingNumber: '', fulfillmentStatus: 'PENDING' as FulfillmentStatus,
  })
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const event = getEvent(state.events, eventId)
  // MA-11: peserta dengan >1 baris Winner (satu predikat = satu baris).
  // Alamat yang diisi pemenang berlaku untuk SEMUA baris Winner peserta
  // itu (server: submitWinnerAddress memperbarui semua baris
  // non-COMPLETED) — jadi Admin harus melihat status kirim per predikat.
  const winnersByRegistration = new Map<string, Winner[]>()
  for (const w of winners) {
    const list = winnersByRegistration.get(w.registrationId) ?? []
    list.push(w)
    winnersByRegistration.set(w.registrationId, list)
  }
  const multiWinnerGroups = [...winnersByRegistration.values()].filter((g) => g.length > 1)
  const siblingWinners = edit ? (winnersByRegistration.get(edit.registrationId) ?? []).filter((w) => w.id !== edit.id) : []
  // MA-8: alamat terkunci bila COMPLETED — untuk staf juga.
  const locked = edit?.fulfillmentStatus === 'COMPLETED'
  // MA-4: pilihan status hanya status sekarang + langkah berikutnya.
  const allowedStatuses: FulfillmentStatus[] = edit
    ? [edit.fulfillmentStatus, nextStatus[edit.fulfillmentStatus]].filter((s): s is FulfillmentStatus => !!s)
    : statuses

  const open = (w: Winner) => {
    setEdit(w)
    setSaveError('')
    setForm({
      recipientName: w.recipientName ?? '', addressLine: w.addressLine ?? '', districtCity: w.districtCity ?? '',
      postalCode: w.postalCode ?? '', recipientPhone: w.recipientPhone ?? '',
      paymentAccount: w.paymentAccount ?? '', paymentMethod: w.paymentMethod ?? '',
      trackingNumber: w.trackingNumber ?? '', fulfillmentStatus: w.fulfillmentStatus,
    })
  }
  const save = async () => {
    if (!edit || saving) return
    const target = form.fulfillmentStatus
    const current = edit.fulfillmentStatus
    // MA-4: hanya boleh maju (status sekarang atau langkah berikutnya).
    const allowed = [current, nextStatus[current]].filter((s): s is FulfillmentStatus => !!s)
    if (!allowed.includes(target)) {
      setSaveError('Status pengiriman hanya bisa maju satu langkah dan tidak bisa mundur.')
      return
    }
    // MA-5/MA-7: syarat sebelum maju — TRANSFERRED butuh alamat lengkap
    // (+ rekening bila ada hadiah tunai), SHIPPED butuh nomor resi.
    if (target === 'TRANSFERRED') {
      const check = validateWinnerAddress({
        recipientName: form.recipientName, addressLine: form.addressLine,
        districtCity: form.districtCity, postalCode: form.postalCode, recipientPhone: form.recipientPhone,
      })
      if (!check.ok) {
        setSaveError('Alamat belum lengkap/valid: ' + Object.values(check.errors ?? {}).join(' '))
        return
      }
      if (edit.cashPrize > 0 && !form.paymentAccount.trim()) {
        setSaveError('Rekening / e-wallet wajib diisi sebelum transfer hadiah tunai.')
        return
      }
    }
    if (target === 'SHIPPED' && !form.trackingNumber.trim()) {
      setSaveError('Nomor resi wajib diisi sebelum status Dikirim.')
      return
    }
    setSaveError('')
    setSaving(true)
    // CA-3: simpan async — lokal baru berubah setelah server menjawab ok.
    // Hanya field yang ada di patch yang dikirim (alamat lengkap dikirim
    // apa adanya dari form; resi/rekening/metode kosong = tidak berubah).
    const res = await updateWinner(edit.id, {
      recipientName: form.recipientName.trim(),
      addressLine: form.addressLine.trim(),
      districtCity: form.districtCity.trim(),
      postalCode: form.postalCode.trim(),
      recipientPhone: form.recipientPhone.trim(),
      paymentAccount: form.paymentAccount.trim(),
      paymentMethod: form.paymentMethod,
      trackingNumber: form.trackingNumber.trim(),
      fulfillmentStatus: target,
    })
    setSaving(false)
    if (!res.ok) { setSaveError(res.message); toast(res.message, 'error'); return }
    setEdit(null)
    toast('Data pengiriman diperbarui.')
  }

  return (
    <div className="space-y-3">
      {/* CA-2: banner error server + tombol muat ulang. */}
      {gasError && (
        <Card className="border-rose-200 bg-rose-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-rose-800"><strong>Gagal sinkron ke server:</strong> {gasError}</p>
            <Button size="sm" variant="ghost" onClick={() => void gasRefresh()}><RefreshCw size={13} /> Muat ulang data</Button>
          </div>
        </Card>
      )}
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
            {/* MA-11: peringatan bila ada peserta dengan >1 predikat —
                alamat yang diisi berlaku untuk semua predikatnya. */}
            {multiWinnerGroups.length > 0 && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 sm:text-xs">
                <strong>Peserta dengan lebih dari satu predikat:</strong>{' '}
                {multiWinnerGroups.map((g) => {
                  const name = state.registrations.find((r) => r.id === g[0].registrationId)?.childFullName ?? g[0].childFullName ?? ''
                  return `${name} (${g.map((w) => w.awardTitle).join(', ')})`
                }).join('; ')}.
                Alamat yang diisi berlaku untuk <strong>semua predikat</strong> peserta itu — periksa status kirim tiap predikat sebelum menandai selesai.
              </div>
            )}
            {/* HP: kartu ringkas per pemenang — tanpa tabel geser samping */}
            <div className="space-y-1.5 lg:hidden">
              {winners.map((w) => {
                const reg = state.registrations.find((r) => r.id === w.registrationId)
                const addr = addressState(w)
                // Foto kemenangan tampil di kartu pengiriman agar Admin
                // langsung mengenali pemenangnya.
                const winPhotoObj = reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
                const winPhoto = winPhotoObj?.rawPhotoUrl ?? w.selectedPhotoUrl
                return (
                  <article key={w.id} className="rounded-xl border border-[var(--line)] p-2.5">
                    <div className="flex items-start gap-2.5">
                      {winPhoto && <PhotoImg photoId={winPhotoObj?.id} src={winPhoto} alt={`Foto pemenang ${reg?.childFullName ?? w.childFullName ?? ''}`} className="photo-frame-sm h-14 w-11 shrink-0 object-cover" />}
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
                      {/* MA-11: penanda peserta multi-predikat di kartu. */}
                      {(winnersByRegistration.get(w.registrationId) ?? []).length > 1 && (
                        <Badge tone="amber">{(winnersByRegistration.get(w.registrationId) ?? []).length} predikat</Badge>
                      )}
                      <span className="text-[11px] text-slate-400">Resi: {w.trackingNumber || '-'}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2">
                      {/* mA-14: tombol WA minta alamat disembunyikan bila
                          pengiriman sudah COMPLETED. */}
                      {reg?.whatsappNumber && w.fulfillmentStatus !== 'COMPLETED' && (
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
                  const winPhotoObj = reg?.photos.find((p) => p.id === w.selectedPhotoId) ?? reg?.photos[0]
                  const winPhoto = winPhotoObj?.rawPhotoUrl ?? w.selectedPhotoUrl
                  return (
                    <tr key={w.id} className="hover:bg-slate-50/60">
                      <td className="py-2">
                        <div className="flex items-center gap-2.5">
                          {winPhoto && <PhotoImg photoId={winPhotoObj?.id} src={winPhoto} alt={`Foto pemenang ${reg?.childFullName ?? w.childFullName ?? ''}`} className="photo-frame-sm h-12 w-10 shrink-0 object-cover" />}
                          <div><p className="font-semibold text-slate-800">{reg?.childFullName ?? w.childFullName}</p><p className="text-xs text-slate-400">{w.awardTitle}</p></div>
                        </div>
                      </td>
                      <td className="text-xs text-slate-600">{w.cashPrize > 0 ? `Tunai + ${winnerTrophyLabel(w) ? winnerTrophyLabel(w) : 'Piagam'}` : (winnerTrophyLabel(w) || 'Piagam')}</td>
                      <td><Badge tone={addr.tone}>{addr.label}</Badge>{(winnersByRegistration.get(w.registrationId) ?? []).length > 1 && (<> <Badge tone="amber">{(winnersByRegistration.get(w.registrationId) ?? []).length} predikat</Badge></>)}</td>
                      <td className="text-xs text-slate-500">{w.trackingNumber || '-'}</td>
                      <td><Badge tone={tone[w.fulfillmentStatus]}>{w.fulfillmentStatus}</Badge></td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* mA-14: tombol WA minta alamat disembunyikan bila
                              pengiriman sudah COMPLETED. */}
                          {reg?.whatsappNumber && w.fulfillmentStatus !== 'COMPLETED' && (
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
          {/* MA-11: status kirim per predikat — alamat di bawah ini berlaku
              untuk semua predikat peserta yang sama. */}
          {edit && siblingWinners.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
              <strong>Peserta ini punya {siblingWinners.length + 1} predikat.</strong> Alamat di bawah berlaku untuk semua predikatnya. Status kirim per predikat:
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>{edit.awardTitle}: {edit.fulfillmentStatus}{edit.trackingNumber ? ` · resi ${edit.trackingNumber}` : ''} (predikat ini)</li>
                {siblingWinners.map((o) => (
                  <li key={o.id}>{o.awardTitle}: {o.fulfillmentStatus}{o.trackingNumber ? ` · resi ${o.trackingNumber}` : ''}</li>
                ))}
              </ul>
            </div>
          )}
          {locked && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
              Hadiah sudah selesai dikirim (COMPLETED) — alamat pengiriman terkunci dan tidak bisa diubah lagi, termasuk oleh staf.
            </p>
          )}
          <div className="space-y-2.5">
            <p className="label">Alamat Pengiriman</p>
            <Input label="Nama penerima" value={form.recipientName} disabled={locked} onChange={(e) => setForm({ ...form, recipientName: e.target.value })} placeholder="Nama penerima hadiah" />
            <Input label="Alamat lengkap" value={form.addressLine} disabled={locked} onChange={(e) => setForm({ ...form, addressLine: e.target.value })} placeholder="Jalan, nomor rumah, RT/RW, kelurahan" />
            <div className="grid grid-cols-2 gap-2">
              <Input label="Kecamatan & kota" value={form.districtCity} disabled={locked} onChange={(e) => setForm({ ...form, districtCity: e.target.value })} placeholder="Kecamatan, Kota/Kab." />
              <Input label="Kode pos" value={form.postalCode} disabled={locked} inputMode="numeric" onChange={(e) => setForm({ ...form, postalCode: e.target.value })} placeholder="5 digit" />
            </div>
            <Input label="HP penerima" value={form.recipientPhone} disabled={locked} onChange={(e) => setForm({ ...form, recipientPhone: e.target.value })} placeholder="08…" />
            {edit && (
              <p className="text-xs text-slate-400">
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
          <div className="grid grid-cols-2 gap-2">
            <Select label="Metode bayar hadiah" value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
              <option value="">Belum diatur</option>
              <option value="QRIS">QRIS</option>
              <option value="Transfer">Transfer Bank</option>
              <option value="E-Wallet">E-Wallet</option>
            </Select>
            <Input label="Rekening / E-Wallet" value={form.paymentAccount} onChange={(e) => setForm({ ...form, paymentAccount: e.target.value })} placeholder="Contoh: BCA 1234567890" />
          </div>
          <Input label="Nomor Resi Ekspedisi" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} placeholder="Contoh: JNE1234567890" />
          <Select label="Status" value={form.fulfillmentStatus} onChange={(e) => setForm({ ...form, fulfillmentStatus: e.target.value as FulfillmentStatus })}>
            {allowedStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <p className="text-xs text-slate-400">Status hanya bisa maju satu langkah{edit && nextStatus[edit.fulfillmentStatus] ? `: ${edit.fulfillmentStatus} → ${nextStatus[edit.fulfillmentStatus]}` : ' — sudah di tahap akhir'}. TRANSFERRED butuh alamat lengkap{edit && edit.cashPrize > 0 ? ' + rekening (hadiah tunai)' : ''}; SHIPPED butuh nomor resi.</p>
          {saveError && <p className="text-xs font-medium text-rose-600" role="alert">{saveError}</p>}
          <p className="text-xs text-slate-400">Event Ke-{event?.eventNumber ?? '-'} · {state.registrations.find((r) => r.id === edit?.registrationId)?.childFullName ?? edit?.childFullName ?? '-'}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* MA-2/OC-3: hapus pemenang hanya untuk Owner (server juga
                menolak bila SHIPPED/COMPLETED). */}
            {isOwner && edit ? (
              <Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)}><Trash2 size={14} /> Hapus pemenang</Button>
            ) : <span />}
            <div className="flex gap-2"><Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button><Button disabled={saving} onClick={() => void save()}>{saving ? 'Menyimpan…' : 'Simpan'}</Button></div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen && !!edit}
        title="Hapus penetapan pemenang ini?"
        message={edit ? `${edit.childFullName ?? ''} (${edit.awardTitle}) tidak lagi tercatat sebagai pemenang. Pendaftarannya kembali ke status Terdaftar bila tidak ada pemenang lain. Tindakan ini tidak bisa dibatalkan.` : ''}
        confirmLabel={deleting ? 'Menghapus…' : 'Ya, hapus pemenang'}
        danger
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          if (!edit || deleting) return
          setDeleting(true)
          const res = await deleteWinner(edit.id)
          setDeleting(false)
          setDeleteOpen(false)
          if (res.ok) { toast(res.message); setEdit(null) }
          else toast(res.message, 'error')
        }}
      />
    </div>
  )
}
