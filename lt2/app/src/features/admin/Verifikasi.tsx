import { useMemo, useState } from 'react'
import { Bell, Check, Eye, Heart, MessageCircle, Search, Send, TicketX, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Lightbox, type LightboxPhoto } from '../../components/Lightbox'
import { Badge, Button, Card, EmptyState, Input, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { useToast } from '../../components/ui'
import { formatDate, getEvent, isApprovedStatus, nextParticipantNumber, normalizeWa, padNumber, rupiah, SOP_STATUS_LABELS, totalEngagement } from '../../lib/utils'
import type { Registration, RegistrationStatus } from '../../types'

const STATUS_TABS: { id: RegistrationStatus; label: string }[] = [
  { id: 'PENDING_VERIFY', label: 'Menunggu' },
  { id: 'REGISTERED', label: 'Terdaftar' },
  { id: 'PUBLISHED', label: 'Diposting' },
  { id: 'JUDGED', label: 'Dinilai' },
  { id: 'FULFILLED', label: 'Selesai' },
  { id: 'REJECTED', label: 'Ditolak' },
]

/** Tautan wa.me — hanya membuka chat, tidak mengirim otomatis. */
export const waLink = (wa: string, message: string) =>
  `https://wa.me/${normalizeWa(wa)}?text=${encodeURIComponent(message)}`

export const statusWaMessage = (reg: Registration, eventNumber: number): string => {
  const num = reg.participantNumber != null ? ` #${padNumber(reg.participantNumber)}` : ''
  switch (reg.status) {
    case 'PENDING_VERIFY':
      return `Halo, pendaftaran ${reg.childFullName} untuk Laksha Tuah Photo Contest Event Ke-${eventNumber} sedang kami verifikasi. Kami kabari lagi setelah foto dan bukti pembayaran diperiksa. Terima kasih.`
    case 'REGISTERED':
      return `Halo, selamat! Pendaftaran ${reg.childFullName} sudah disetujui. Nomor peserta:${num}. Foto akan segera kami posting ke Instagram @lakshaphotocontest. Terima kasih.`
    case 'PUBLISHED':
      return `Halo, foto ${reg.childFullName} (${num.trim()}) sudah diposting ke Instagram @lakshaphotocontest. Ajak keluarga untuk like dan komentar — pemenang Best Popular ditentukan dari interaksi terbanyak. Terima kasih.`
    case 'JUDGED':
      return `Halo, foto ${reg.childFullName} sudah masuk tahap penjurian Laksha Tuah Photo Contest Event Ke-${eventNumber}. Pengumuman pemenang akan kami kabari. Terima kasih.`
    case 'FULFILLED':
      return `Halo, hadiah ${reg.childFullName} sudah selesai dikirim. Terima kasih sudah ikut Laksha Tuah Photo Contest Event Ke-${eventNumber}.`
    case 'REJECTED':
      return `Halo, mohon maaf pendaftaran ${reg.childFullName} belum bisa kami setujui${reg.rejectionReason ? `: ${reg.rejectionReason}` : ''}. Silakan daftar ulang dengan berkas yang sudah diperbaiki. Terima kasih.`
    default:
      return `Halo, ada kabar tentang pendaftaran ${reg.childFullName} di Laksha Tuah Photo Contest Event Ke-${eventNumber}.`
  }
}

export function Verifikasi() {
  const { state, approveRegistration, rejectRegistration, markPosted, setRegistrationStatus, updateEngagement, releaseEventCoupon, releaseCoupon: releaseLegacyCoupon, markNotificationRead } = useStore()
  const toast = useToast()
  const [tab, setTab] = useState<RegistrationStatus>('PENDING_VERIFY')
  const [eventId, setEventId] = useState<number>(state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'old' | 'new'>('old')
  const [detail, setDetail] = useState<Registration | null>(null)
  const [reason, setReason] = useState('')
  const [likes, setLikes] = useState(0)
  const [comments, setComments] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)

  const event = getEvent(state.events, eventId)
  const currentUser = state.currentUser?.id

  const counts = useMemo(() => {
    const map = {} as Record<RegistrationStatus, number>
    for (const t of STATUS_TABS) map[t.id] = 0
    for (const r of state.registrations) {
      if (r.eventId === eventId) map[r.status] = (map[r.status] ?? 0) + 1
    }
    return map
  }, [state.registrations, eventId])

  const regs = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = state.registrations.filter((r) => r.eventId === eventId && r.status === tab)
      .filter((r) => !q || r.childFullName.toLowerCase().includes(q) || r.instagramHandle.toLowerCase().includes(q) || r.domicile.toLowerCase().includes(q))
    return list.sort((a, b) => sort === 'old'
      ? a.createdAt.localeCompare(b.createdAt)
      : b.createdAt.localeCompare(a.createdAt))
  }, [state.registrations, eventId, tab, query, sort])

  const approve = (r: Registration) => {
    const number = r.participantNumber ?? nextParticipantNumber(state.registrations, eventId)
    approveRegistration(r.id, currentUser)
    toast(`Disetujui — nomor peserta #${padNumber(number)}. Kupon ditebus.`)
    setDetail(null)
  }

  const openDetail = (r: Registration) => {
    setDetail(r)
    setLikes(r.likes ?? 0)
    setComments(r.comments ?? 0)
  }

  const saveEngagement = () => {
    if (!detail) return
    updateEngagement(detail.id, Math.max(0, likes), Math.max(0, comments))
    toast(`Interaksi ${detail.childFullName} disimpan: ${Math.max(0, likes)} like, ${Math.max(0, comments)} komentar.`)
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
    const hadCoupon = !!detail.couponId
    rejectRegistration(detail.id, reason.trim() || 'Tidak memenuhi ketentuan lomba.')
    toast(`Pendaftar ditolak.${hadCoupon ? ' Kupon dikembalikan ke ACTIVE.' : ''}`)
    setDetail(null); setReason('')
  }

  const releaseCoupon = (couponId: string) => {
    const result = releaseEventCoupon(couponId)
    toast(result.message, result.ok ? 'success' : 'error')
  }

  const releaseLegacy = (couponId: string) => {
    const result = releaseLegacyCoupon(couponId)
    toast(result.message, result.ok ? 'success' : 'error')
  }

  const lightboxPhotos = (r: Registration): LightboxPhoto[] => [
    ...r.photos.map((p, i) => ({ src: p.rawPhotoUrl, alt: `Foto ${i + 1} — ${r.childFullName}`, caption: `Foto ${i + 1} dari ${r.photos.length}` })),
    ...(r.paymentProofUrl ? [{ src: r.paymentProofUrl, alt: 'Bukti transfer', caption: 'Bukti transfer' }] : []),
  ]

  const detailCoupon = detail ? state.coupons.find((c) => c.id === detail.couponId) : undefined
  const detailLockedEventCoupons = detail
    ? state.eventCoupons.filter((c) => c.id === detail.eventCouponId && c.status === 'LOCKED')
    : []
  const detailNotes = detail
    ? state.notifications.filter((n) => n.registrationId === detail.id).slice(-5).reverse()
    : []

  const cardActions = (r: Registration) => (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" onClick={() => openDetail(r)}><Eye size={14} /> Detail</Button>
      {r.status === 'PENDING_VERIFY' && <>
        <Button size="sm" variant="danger" onClick={() => { openDetail(r); setReason('') }}><X size={14} /> Tolak</Button>
        <Button size="sm" onClick={() => approve(r)}><Check size={14} /> Approve</Button>
      </>}
      {r.status === 'REGISTERED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}><Send size={14} /> Tandai Diposting</Button>}
      {r.status === 'PUBLISHED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}>Masuk Penjurian</Button>}
      {r.status === 'JUDGED' && <Button size="sm" variant="ghost" onClick={() => advance(r)}>Tandai Selesai</Button>}
    </div>
  )

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle title="Antrean Verifikasi" subtitle="Periksa foto, bukti transfer, dan klaim kupon sebelum menyetujui" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={STATUS_TABS.map((t) => ({ id: t.id, label: `${t.label} (${counts[t.id] ?? 0})` }))}
          active={tab}
          onChange={(id) => setTab(id as RegistrationStatus)}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, IG, atau domisili..."
              className="input w-full !pl-9"
              aria-label="Cari pendaftar"
            />
          </div>
          <Select value={sort} onChange={(e) => setSort(e.target.value as 'old' | 'new')} className="w-36">
            <option value="old">Terlama dulu</option>
            <option value="new">Terbaru dulu</option>
          </Select>
        </div>
        {regs.length === 0 ? (
          <EmptyState title="Tidak ada pendaftar" description="Antrean pada status ini kosong untuk event yang dipilih." />
        ) : (
          <>
            {/* Kartu ringkas — mobile */}
            <div className="mt-4 space-y-3 md:hidden">
              {regs.map((r) => {
                const pkg = event?.packages.find((p) => p.id === r.packageId)
                const coupon = state.coupons.find((c) => c.id === r.couponId)
                return (
                  <div key={r.id} className="rounded-xl border border-[var(--line)] bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">{r.childFullName}</p>
                        <p className="truncate text-xs text-slate-400">{r.instagramHandle} · {r.domicile}</p>
                      </div>
                      {isApprovedStatus(r.status) && <Badge tone="green">#{padNumber(r.participantNumber ?? 0)}</Badge>}
                    </div>
                    <p className="mt-2 text-xs text-slate-600">{pkg?.packageName ?? '-'} · {r.photos.length} foto · {rupiah(r.finalAmount)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{formatDate(r.createdAt)}{coupon ? ` · Kupon ${coupon.couponCode}` : ''}{r.isTwin ? ' · Kembar (1 entri)' : ''}</p>
                    <div className="mt-3">{cardActions(r)}</div>
                  </div>
                )
              })}
            </div>
            {/* Tabel — desktop */}
            <div className="mt-4 hidden overflow-x-auto md:block">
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
                        <td className="text-xs text-slate-600">{pkg?.packageName ?? '-'}<br /><span className="text-slate-400">{r.photos.length} foto · {r.intakeSource === 'ADMIN_MANUAL' ? 'Manual' : 'Portal'}{r.isTwin ? ' · Kembar' : ''}</span></td>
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
          </>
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
              {detail.isTwin && <p><span className="text-slate-500">Kembar:</span> satu entri dengan {detail.twinName ?? 'saudara kembar'}</p>}
              {detailCoupon && (
                <p>
                  <span className="text-slate-500">Kupon:</span> {detailCoupon.couponCode} · {detailCoupon.status}
                  {detailCoupon.status === 'LOCKED' && (
                    <> (dilepas otomatis bila ditolak){' '}
                      <button type="button" onClick={() => releaseLegacy(detailCoupon.id)} className="ml-1 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 hover:bg-amber-100">
                        <TicketX size={12} /> Lepas kupon
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>

            <div>
              <p className="label">Foto Peserta ({detail.photos.length}) — ketuk untuk layar penuh</p>
              <div className="flex flex-wrap gap-2">
                {detail.photos.map((p, i) => (
                  <button key={p.id} onClick={() => setLightboxIndex(i)} className="overflow-hidden rounded-xl border-2 border-brand-500 outline outline-2 outline-gold-500/70">
                    <img src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-24 w-20 object-cover" />
                  </button>
                ))}
              </div>
            </div>

            {detailLockedEventCoupons.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="label">Kupon event terkunci oleh pendaftar ini</p>
                {detailLockedEventCoupons.map((c) => (
                  <div key={c.id} className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-700">{c.code} · {c.kind} (LOCKED)</span>
                    <Button size="sm" variant="ghost" onClick={() => releaseCoupon(c.id)}><TicketX size={14} /> Lepas kupon</Button>
                  </div>
                ))}
              </div>
            )}

            {isApprovedStatus(detail.status) && (
              <div className="rounded-xl border border-slate-100 p-3">
                <p className="label">Interaksi Instagram (Best Popular)</p>
                <div className="flex flex-wrap items-end gap-3">
                  <Input label="Like" type="number" min={0} value={likes} onChange={(e) => setLikes(Math.max(0, Number(e.target.value) || 0))} className="w-28" />
                  <Input label="Komentar" type="number" min={0} value={comments} onChange={(e) => setComments(Math.max(0, Number(e.target.value) || 0))} className="w-28" />
                  <Button size="sm" onClick={saveEngagement}><Heart size={14} /> Simpan Interaksi</Button>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {Math.max(0, likes) + Math.max(0, comments)}</span>
                </div>
              </div>
            )}

            {detail.paymentProofUrl && (
              <div>
                <p className="label">Bukti Transfer — ketuk untuk layar penuh</p>
                <button onClick={() => setLightboxIndex(detail.photos.length)} className="overflow-hidden rounded-xl border border-slate-200">
                  <img src={detail.paymentProofUrl} alt="Bukti transfer" className="h-40 object-contain" />
                </button>
              </div>
            )}

            {detailNotes.length > 0 && (
              <div className="rounded-xl border border-slate-100 p-3">
                <p className="label flex items-center gap-1"><Bell size={13} /> Notifikasi peserta</p>
                <ul className="space-y-2">
                  {detailNotes.map((n) => (
                    <li key={n.id} className="flex items-start justify-between gap-2 text-sm">
                      <span className={n.read ? 'text-slate-500' : 'font-medium text-slate-800'}>
                        {!n.read && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-brand-500" />}
                        {n.message}
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">{formatDate(n.createdAt, true)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 text-right">
                  <button className="text-xs font-semibold text-brand-600 underline" onClick={() => detailNotes.filter((n) => !n.read).forEach((n) => markNotificationRead(n.id))}>
                    Tandai semua dibaca
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <a
                className="btn btn-ghost"
                href={waLink(detail.whatsappNumber, statusWaMessage(detail, event?.eventNumber ?? 0))}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={14} /> Kirim WA
              </a>
              <span className="self-center text-xs text-slate-400">Membuka chat WhatsApp dengan pesan status — tidak mengirim otomatis.</span>
            </div>

            {detail.status === 'PENDING_VERIFY' && (
              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end">
                <Input className="flex-1" label="Alasan Penolakan" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Isi jika menolak pendaftar" />
                <div className="flex gap-2"><Button variant="ghost" onClick={() => setDetail(null)}>Batal</Button><Button variant="danger" onClick={reject}>Tolak</Button><Button onClick={() => approve(detail)}><Check size={14} /> Approve</Button></div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Penampil foto layar penuh (komponen Lightbox bersama) — swipe / tombol / keyboard. */}
      {detail && lightboxIndex !== null && (
        <Lightbox photos={lightboxPhotos(detail)} index={lightboxIndex} onClose={() => setLightboxIndex(null)} onIndexChange={setLightboxIndex} />
      )}
    </div>
  )
}
