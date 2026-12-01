import { useMemo, useState } from 'react'
import { Check, Eye, Heart, MessageCircle, Send, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, getEvent, isApprovedStatus, padNumber, rupiah, SOP_STATUS_LABELS, totalEngagement } from '../../lib/utils'
import type { Registration } from '../../types'

export function Verifikasi() {
  const { state, approveRegistration, rejectRegistration, markPosted, setRegistrationStatus, updateEngagement } = useStore()
  const toast = useToast()
  const [tab, setTab] = useState('PENDING_VERIFY')
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [detail, setDetail] = useState<Registration | null>(null)
  const [reason, setReason] = useState('')
  const [likes, setLikes] = useState(0)
  const [comments, setComments] = useState(0)

  const regs = useMemo(() => state.registrations.filter((r) => r.eventId === eventId && r.status === tab), [state.registrations, eventId, tab])
  const event = getEvent(state.events, eventId)
  const currentUser = state.currentUser?.id

  const approve = (r: Registration) => {
    approveRegistration(r.id, currentUser)
    setDetail(null)
  }

  const openDetail = (r: Registration) => {
    setDetail(r)
    setLikes(r.likes ?? 0)
    setComments(r.comments ?? 0)
  }

  const saveEngagement = () => {
    if (!detail) return
    updateEngagement(detail.id, likes, comments)
    toast(`Interaksi ${detail.childFullName} disimpan: ${likes} like, ${comments} komentar.`)
  }

  const advance = (r: Registration) => {
    if (r.status === 'REGISTERED') {
      markPosted(r.id)
      toast(`${r.childFullName} ditandai sudah diposting.`)
    } else if (r.status === 'PUBLISHED') {
      setRegistrationStatus(r.id, 'JUDGED')
      toast(`${r.childFullName} masuk tahap dinilai.`)
    } else if (r.status === 'JUDGED') {
      setRegistrationStatus(r.id, 'FULFILLED')
      toast(`${r.childFullName} ditandai selesai / hadiah terkirim.`)
    }
  }
  const reject = () => {
    if (!detail) return
    rejectRegistration(detail.id, reason.trim() || 'Tidak memenuhi ketentuan lomba.')
    setDetail(null); setReason('')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Antrean Verifikasi" subtitle="Periksa foto, bukti transfer, dan klaim kupon sebelum menyetujui" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={[
            { id: 'PENDING_VERIFY', label: 'Menunggu' },
            { id: 'REGISTERED', label: 'Terdaftar' },
            { id: 'PUBLISHED', label: 'Diposting' },
            { id: 'JUDGED', label: 'Dinilai' },
            { id: 'FULFILLED', label: 'Selesai' },
            { id: 'REJECTED', label: 'Ditolak' },
          ]}
          active={tab}
          onChange={setTab}
        />
        {regs.length === 0 ? (
          <EmptyState title="Tidak ada pendaftar" description="Antrean pada status ini kosong untuk event yang dipilih." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="py-3">Anak</th><th>Kategori</th><th>Paket</th><th>Total</th><th>Kupon</th><th>Masuk</th><th></th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {regs.map((r) => {
                  const pkg = event?.packages.find((p) => p.id === r.packageId)
                  const coupon = state.coupons.find((c) => c.id === r.couponId)
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-3"><p className="font-semibold text-slate-800">{r.childFullName}</p><p className="text-xs text-slate-400">{r.instagramHandle} · {r.domicile}</p></td>
                      <td><Badge tone={r.category === 'BABY' ? 'purple' : 'blue'}>{r.category}</Badge></td>
                      <td className="text-xs text-slate-600">{pkg?.packageName ?? '-'}<br /><span className="text-slate-400">{r.photos.length} foto · {r.intakeSource === 'ADMIN_MANUAL' ? 'Manual' : 'Portal'}</span></td>
                      <td className="font-semibold text-slate-700">{rupiah(r.finalAmount)}</td>
                      <td>{coupon ? <Badge tone="amber">{coupon.couponCode}</Badge> : <span className="text-slate-300">-</span>}</td>
                      <td className="text-xs text-slate-500">{formatDate(r.createdAt)}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={() => openDetail(r)}><Eye size={14} /> Detail</Button>
                          {tab === 'PENDING_VERIFY' && <>
                            <Button size="sm" variant="danger" onClick={() => { openDetail(r); setReason('') }}><X size={14} /></Button>
                            <Button size="sm" onClick={() => approve(r)}><Check size={14} /> Approve</Button>
                          </>}
                          {r.status === 'REGISTERED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}><Send size={14} /> Tandai Diposting</Button>}
                          {r.status === 'PUBLISHED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}>Masuk Penjurian</Button>}
                          {r.status === 'JUDGED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}>Tandai Selesai</Button>}
                          {isApprovedStatus(r.status) && <Badge tone="green">#{padNumber(r.participantNumber ?? 0)}</Badge>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={`Detail Pendaftar · ${detail?.childFullName ?? ''}`} width="max-w-2xl">
        {detail && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <p><span className="text-slate-500">Tanggal lahir:</span> {detail.birthDate} ({detail.ageDisplay})</p>
              <p><span className="text-slate-500">Kategori:</span> {detail.category}</p>
              <p><span className="text-slate-500">Domisili:</span> {detail.domicile}</p>
              <p><span className="text-slate-500">Instagram:</span> {detail.instagramHandle}</p>
              <p><span className="text-slate-500">WhatsApp:</span> {detail.whatsappNumber}</p>
              <p><span className="text-slate-500">Status:</span> {SOP_STATUS_LABELS[detail.status] ?? detail.status.replace(/_/g, ' ')}</p>
              <p><span className="text-slate-500">Interaksi IG:</span> {detail.likes ?? 0} like · {detail.comments ?? 0} komentar (total {totalEngagement(detail)})</p>
            </div>
            <div>
              <p className="label">Foto Peserta ({detail.photos.length})</p>
              <div className="flex flex-wrap gap-2">
                {detail.photos.map((p) => <img key={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-24 w-20 rounded-lg border border-slate-200 object-cover" />)}
              </div>
            </div>
            {isApprovedStatus(detail.status) && (
              <div className="rounded-xl border border-slate-100 p-3">
                <p className="label">Interaksi Instagram (Best Popular)</p>
                <div className="flex flex-wrap items-end gap-3">
                  <Input label="Like" type="number" min={0} value={likes} onChange={(e) => setLikes(Number(e.target.value))} className="w-28" />
                  <Input label="Komentar" type="number" min={0} value={comments} onChange={(e) => setComments(Number(e.target.value))} className="w-28" />
                  <Button size="sm" onClick={saveEngagement}><Heart size={14} /> Simpan Interaksi</Button>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {likes + comments}</span>
                </div>
              </div>
            )}
            {detail.paymentProofUrl && (
              <div><p className="label">Bukti Transfer</p><img src={detail.paymentProofUrl} alt="Bukti transfer" className="h-40 rounded-lg border border-slate-200" /></div>
            )}
            {detail.status === 'PENDING_VERIFY' && (
              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
                <Input className="flex-1" label="Alasan Penolakan" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Isi jika menolak pendaftar" />
                <div className="flex gap-2"><Button variant="ghost" onClick={() => setDetail(null)}>Batal</Button><Button variant="danger" onClick={reject}>Tolak</Button><Button onClick={() => approve(detail)}><Check size={14} /> Approve</Button></div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
