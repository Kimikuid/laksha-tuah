import { useEffect, useState } from 'react'
import { Camera, Link2, Printer, RefreshCw, Send, Tags, Trash2, Trophy, Truck } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PanelTabs, SectionTitle, Select, useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { isGasEnabled } from '../../lib/gas'
import { formatDate, getEvent, padNumber, participantWaLink, validateWinnerAddress, winnerTrophyLabel } from '../../lib/utils'
import { archiveTelegramFile, blobToBase64 } from '../../lib/telegramArchive'
import { canWaPrizeShipped, canWaWinnerCongrats, waPrizeShipped, waWinnerCongrats } from '../../lib/waMessages'
import { buildShippingLabels, SHIPPING_SENDER } from '../../lib/shippingLabels'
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
 *  perlu dihubungi: kosong / diisi pemenang / diisi Admin. Alamat terisi
 *  bila string terkomposisi ada ATAU kelima field terstruktur lengkap —
 *  field adalah data kanonis, string hanya turunannya, jadi badge tidak
 *  boleh salah hanya karena stringnya basi/kosong. */
function addressState(w: Winner): { label: string; tone: 'red' | 'green' | 'blue' | 'slate' } {
  const fields = [w.recipientName, w.addressLine, w.districtCity, w.postalCode, w.recipientPhone]
  const hasAddress = w.shippingAddress.trim() !== '' || fields.every((v) => (v ?? '').trim() !== '')
  if (!hasAddress) return { label: 'Alamat belum diisi', tone: 'red' }
  if (w.shippingSubmittedBy === 'WINNER') return { label: 'Diisi pemenang', tone: 'green' }
  if (w.shippingSubmittedBy === 'ADMIN') return { label: 'Diisi Admin', tone: 'blue' }
  return { label: 'Alamat terisi', tone: 'slate' }
}

/** Template pesan WA permintaan alamat — hanya membuka chat (sekali ketuk,
 *  sama seperti tombol Kirim WA di Verifikasi), tidak mengirim otomatis. */
function waAddressRequest(eventNumber: number, w: Winner, childName: string): string {
  return `Halo, selamat dari Laksha Tuah Photo Contest! ${childName} terpilih sebagai pemenang "${w.awardTitle}" pada Event Ke-${eventNumber}. Agar hadiahnya bisa kami kirim, mohon lengkapi alamat pengiriman berikut: nama penerima, alamat lengkap (jalan, nomor rumah, RT/RW, kelurahan), kecamatan & kota/kabupaten, kode pos, dan nomor HP penerima. Alamat juga bisa diisi langsung lewat menu Cek Status di aplikasi Laksha Tuah Photo Contest memakai nomor WhatsApp ini. Terima kasih!`
}

/** Template pesan WA berisi link magic testimoni — hanya membuka chat
 *  (sekali ketuk), tidak mengirim otomatis. Linknya rahasia per pemenang. */
export function waTestimonialRequest(eventNumber: number, w: Winner, childName: string, link: string): string {
  return `Halo, selamat dari Laksha Tuah Photo Contest! ${childName} terpilih sebagai pemenang "${w.awardTitle}" pada Event Ke-${eventNumber}, dan hadiahnya sudah kami kirim. Bila berkenan, kirim testimoni Anda (foto/video + cerita + link postingan Instagram) lewat link khusus ini: ${link} Link ini hanya untuk pemenang, jangan dibagikan. Terima kasih!`
}

/** Tombol WA tambahan per pemenang (2026-12-12): ucapan selamat
 *  (selama belum COMPLETED) dan hadiah dikirim + resi (SHIPPED +
 *  resi terisi). Satu-ketuk wa.me prefilled — Admin yang menekan
 *  kirim. Tombol minta alamat + testimoni tetap seperti sebelumnya. */
function WinnerWaButtons({ w, whatsappNumber, childName, eventNumber, addressSubmitted }: {
  w: Winner
  whatsappNumber: string
  childName: string
  eventNumber: number
  addressSubmitted: boolean
}) {
  const cls = 'btn border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100'
  return (
    <>
      {canWaWinnerCongrats(w.fulfillmentStatus) && (
        <a
          className={cls}
          href={participantWaLink(whatsappNumber, waWinnerCongrats({ eventNumber, childName, awardTitle: w.awardTitle, addressSubmitted }))}
          target="_blank"
          rel="noreferrer"
          aria-label={`Kirim WA ucapan selamat ke ${childName}`}
        >
          <Send size={13} /> WA Selamat
        </a>
      )}
      {canWaPrizeShipped(w.fulfillmentStatus, w.trackingNumber) && (
        <a
          className={cls}
          href={participantWaLink(whatsappNumber, waPrizeShipped({ eventNumber, childName, awardTitle: w.awardTitle, trackingNumber: w.trackingNumber }))}
          target="_blank"
          rel="noreferrer"
          aria-label={`Kirim WA nomor resi ke ${childName}`}
        >
          <Truck size={13} /> WA Resi
        </a>
      )}
    </>
  )
}

/** Unggah foto bukti pengiriman (resi/paket) per pemenang -> arsip
 *  Telegram topik Bukti Pengiriman berkode event. Hanya staf; peserta
 *  tidak pernah melihat foto resi orang lain. Caption tanpa alamat. */
function ShippingProofButton({ w, childName, participantNumber }: {
  w: Winner
  childName: string
  participantNumber?: number
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const onPick = async (file: File | null) => {
    if (!file || busy) return
    if (!file.type.startsWith('image/')) { toast('Bukti pengiriman harus foto.', 'error'); return }
    if (file.size > 20 * 1024 * 1024) { toast('Foto bukti maksimal 20 MB.', 'error'); return }
    setBusy(true)
    try {
      const res = await archiveTelegramFile({
        kind: 'SHIPPING',
        eventId: w.eventId,
        registrationId: w.registrationId,
        winnerId: w.id,
        fileName: `bukti-kirim-${participantNumber ? padNumber(participantNumber) : 'pemenang'}-${file.name}`,
        subject: `${participantNumber ? `#${padNumber(participantNumber)} ` : ''}${childName} — ${w.awardTitle}${w.trackingNumber ? ` · resi ${w.trackingNumber}` : ''}`,
        mimeType: file.type,
        base64: await blobToBase64(file),
      })
      setDone(res.status === 'SENT')
      toast(res.message, res.status === 'SENT' ? 'success' : 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <label className="btn cursor-pointer border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50">
      <Camera size={13} /> {busy ? 'Mengarsipkan…' : done ? 'Bukti terarsip' : 'Bukti kirim'}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        disabled={busy}
        aria-label={`Unggah bukti pengiriman ${childName}`}
        onChange={(e) => { void onPick(e.target.files?.[0] ?? null); e.target.value = '' }}
      />
    </label>
  )
}

export function Pengiriman() {
  const { state, setActiveEvent, gasError, gasRefresh, updateWinner, deleteWinner, getTestimonialLink, regenerateTestimonialToken } = useStore()
  const toast = useToast()
  const isOwner = state.currentRole === 'OWNER'
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'ANNOUNCED')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [edit, setEdit] = useState<Winner | null>(null)
  // Magic link testimoni: peta winnerId → link (di-prefetch untuk pemenang
  // COMPLETED agar tombol Salin + Kirim WA siap sebelum diketuk).
  const [testimonialLinks, setTestimonialLinks] = useState<Record<string, string>>({})
  const [linkBusy, setLinkBusy] = useState('')
  const [copiedLinkId, setCopiedLinkId] = useState('')
  // MA-6: alamat terstruktur (bukan satu textarea) — sama seperti yang
  // diisi pemenang lewat Cek Status.
  const [form, setForm] = useState({
    recipientName: '', addressLine: '', districtCity: '', postalCode: '', recipientPhone: '',
    paymentAccount: '', paymentMethod: '', trackingNumber: '', fulfillmentStatus: 'PENDING' as FulfillmentStatus,
    prizeChoice: 'CASH' as 'CASH' | 'TROPHY',
  })
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // Label pengiriman (2026-12-12): pemenang terpilih untuk dicetak.
  const [labelSelected, setLabelSelected] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<'pemenang' | 'antizonk' | 'label'>('pemenang')
  // Catatan kirim piala Anti Zonk peserta berbayar (bukan pemenang):
  // resi + terkirim per pendaftaran, tersimpan di perangkat staf ini.
  const [azShip, setAzShip] = useState<Record<string, { resi: string; sent: boolean }>>(() => {
    try { return JSON.parse(localStorage.getItem('laksha-az-shipping') ?? '{}') } catch { return {} }
  })
  const saveAzShip = (regId: string, patch: Partial<{ resi: string; sent: boolean }>) => {
    setAzShip((prev) => {
      const next = { ...prev, [regId]: { ...prev[regId], ...patch } }
      try { localStorage.setItem('laksha-az-shipping', JSON.stringify(next)) } catch { /* abaikan */ }
      return next
    })
  }
  const winners = state.winners.filter((w) => w.eventId === eventId)
  const event = getEvent(state.events, eventId)
  // Label hanya dari alamat terstruktur lengkap; yang belum lengkap
  // dilaporkan alasannya dan tidak bisa dipilih.
  const labelData = buildShippingLabels(winners, state.registrations, event?.eventNumber ?? 0)
  const printableLabels = labelData.labels.filter((l) => labelSelected.has(l.winnerId))
  const toggleLabel = (winnerId: string) => setLabelSelected((prev) => {
    const next = new Set(prev)
    if (next.has(winnerId)) next.delete(winnerId)
    else next.add(winnerId)
    return next
  })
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

  // Prefetch link magic testimoni untuk pemenang COMPLETED di event ini —
  // tombol Salin + Kirim WA butuh linknya siap sebelum diketuk (tautan WA
  // yang dibuka setelah await bisa diblokir popup blocker). Mode lokal:
  // tidak ada server, lewati.
  const completedKey = winners.filter((w) => w.fulfillmentStatus === 'COMPLETED').map((w) => w.id).join(',')
  useEffect(() => {
    if (!isGasEnabled() || !completedKey) return
    let cancelled = false
    const ids = completedKey.split(',').filter(Boolean)
    void Promise.all(ids.map(async (id) => {
      if (testimonialLinks[id]) return null
      const res = await getTestimonialLink(id)
      return res.ok && res.link ? { id, link: res.link } : null
    })).then((rows) => {
      if (cancelled) return
      const next: Record<string, string> = {}
      for (const row of rows) if (row) next[row.id] = row.link
      if (Object.keys(next).length > 0) setTestimonialLinks((prev) => ({ ...prev, ...next }))
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, completedKey])

  /** Ambil link testimoni (pakai prefetch bila ada, bila tidak panggil server). */
  const fetchTestimonialLink = async (w: Winner): Promise<string | null> => {
    const cached = testimonialLinks[w.id]
    if (cached) return cached
    const res = await getTestimonialLink(w.id)
    if (!res.ok || !res.link) { toast(res.message || 'Gagal mengambil link testimoni.', 'error'); return null }
    setTestimonialLinks((prev) => ({ ...prev, [w.id]: res.link as string }))
    return res.link
  }

  const copyTestimonialLink = async (w: Winner) => {
    if (linkBusy) return
    setLinkBusy(w.id)
    try {
      const link = await fetchTestimonialLink(w)
      if (!link) return
      try {
        await navigator.clipboard.writeText(link)
        setCopiedLinkId(w.id)
        setTimeout(() => setCopiedLinkId(''), 2000)
        toast('Link testimoni tersalin. Kirim ke pemenang lewat WA.')
      } catch {
        toast('Tidak bisa menyalin otomatis di perangkat ini.', 'error')
      }
    } finally {
      setLinkBusy('')
    }
  }

  const sendTestimonialWa = async (w: Winner, whatsappNumber: string, childName: string) => {
    if (linkBusy) return
    setLinkBusy(w.id)
    try {
      const link = await fetchTestimonialLink(w)
      if (!link) return
      window.open(participantWaLink(whatsappNumber, waTestimonialRequest(event?.eventNumber ?? 0, w, childName, link)), '_blank', 'noopener')
    } finally {
      setLinkBusy('')
    }
  }

  const regenerateTestimonialLink = async (w: Winner) => {
    if (linkBusy) return
    setLinkBusy(w.id)
    try {
      const res = await regenerateTestimonialToken(w.id)
      if (!res.ok || !res.link) { toast(res.message || 'Gagal membuat link baru.', 'error'); return }
      setTestimonialLinks((prev) => ({ ...prev, [w.id]: res.link as string }))
      try {
        await navigator.clipboard.writeText(res.link)
        toast('Link testimoni baru dibuat dan tersalin. Link lama tidak berlaku.')
      } catch {
        toast('Link testimoni baru dibuat. Link lama tidak berlaku.')
      }
    } finally {
      setLinkBusy('')
    }
  }

  const open = (w: Winner) => {
    setEdit(w)
    setSaveError('')
    setForm({
      recipientName: w.recipientName ?? '', addressLine: w.addressLine ?? '', districtCity: w.districtCity ?? '',
      postalCode: w.postalCode ?? '', recipientPhone: w.recipientPhone ?? '',
      paymentAccount: w.paymentAccount ?? '', paymentMethod: w.paymentMethod ?? '',
      trackingNumber: w.trackingNumber ?? '', fulfillmentStatus: w.fulfillmentStatus,
      prizeChoice: w.prizeChoice ?? 'CASH',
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
      prizeChoice: form.prizeChoice,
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
        <Card className="border-rose-200 bg-rose-50 p-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-rose-800"><strong>Gagal sinkron ke server:</strong> {gasError}</p>
            <Button size="sm" variant="ghost" onClick={() => void gasRefresh()}><RefreshCw size={13} /> Muat ulang data</Button>
          </div>
        </Card>
      )}
      <div className="print:hidden">
      <PanelTabs ariaLabel="Bagian pengiriman" active={tab} onChange={(id) => setTab(id as typeof tab)} tabs={[
        { id: 'pemenang', label: 'Pemenang', icon: Trophy, badge: winners.length ? String(winners.length) : undefined, hint: 'Alamat, transfer, resi' },
        { id: 'antizonk', label: 'Piala Anti Zonk', icon: Trophy, hint: 'Kirim piala peserta berbayar' },
        { id: 'label', label: 'Label', icon: Tags, badge: labelData.labels.length ? String(labelData.labels.length) : undefined, hint: 'Cetak label A4' },
      ]} />
      </div>
      <div className={tab === 'pemenang' ? '' : 'hidden'}>
      <Card dense className="print:hidden">
        <SectionTitle dense title="Pengiriman Hadiah" subtitle="Catat alamat, rekening, status transfer, dan nomor resi piala" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-40">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        {winners.length === 0 ? (
          <EmptyState icon={<Truck size={28} />} title="Belum ada pemenang untuk event ini" description="Pemenang akan muncul di sini setelah ditetapkan di menu Penjurian. Sesudah itu alamat pengiriman, transfer hadiah, dan nomor resi bisa dicatat di halaman ini." />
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
                    <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--line)] pt-2">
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
                      {reg?.whatsappNumber && (
                        <WinnerWaButtons w={w} whatsappNumber={reg.whatsappNumber} childName={reg.childFullName} eventNumber={event?.eventNumber ?? 0} addressSubmitted={addr.label !== 'Alamat belum diisi'} />
                      )}
                      {/* Magic link testimoni: hanya untuk pemenang COMPLETED. */}
                      {w.fulfillmentStatus === 'COMPLETED' && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => void copyTestimonialLink(w)} disabled={linkBusy === w.id} aria-label={`Salin link testimoni ${reg?.childFullName ?? w.childFullName ?? ''}`}>
                            <Link2 size={13} /> {copiedLinkId === w.id ? 'Tersalin' : 'Salin link testimoni'}
                          </Button>
                          {reg?.whatsappNumber && (
                            <Button size="sm" variant="ghost" onClick={() => void sendTestimonialWa(w, reg.whatsappNumber, reg.childFullName)} disabled={linkBusy === w.id} aria-label={`Kirim WA link testimoni ke ${reg.childFullName}`}>
                              <Send size={13} /> Kirim WA
                            </Button>
                          )}
                        </>
                      )}
                      <ShippingProofButton w={w} childName={reg?.childFullName ?? w.childFullName ?? ''} participantNumber={reg?.participantNumber} />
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
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                          {reg?.whatsappNumber && (
                            <WinnerWaButtons w={w} whatsappNumber={reg.whatsappNumber} childName={reg.childFullName} eventNumber={event?.eventNumber ?? 0} addressSubmitted={addr.label !== 'Alamat belum diisi'} />
                          )}
                          {/* Magic link testimoni: hanya untuk pemenang COMPLETED. */}
                          {w.fulfillmentStatus === 'COMPLETED' && (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => void copyTestimonialLink(w)} disabled={linkBusy === w.id} aria-label={`Salin link testimoni ${reg?.childFullName ?? w.childFullName ?? ''}`}>
                                <Link2 size={13} /> {copiedLinkId === w.id ? 'Tersalin' : 'Salin link testimoni'}
                              </Button>
                              {reg?.whatsappNumber && (
                                <Button size="sm" variant="ghost" onClick={() => void sendTestimonialWa(w, reg.whatsappNumber, reg.childFullName)} disabled={linkBusy === w.id} aria-label={`Kirim WA link testimoni ke ${reg.childFullName}`}>
                                  <Send size={13} /> Kirim WA
                                </Button>
                              )}
                            </>
                          )}
                          <ShippingProofButton w={w} childName={reg?.childFullName ?? w.childFullName ?? ''} participantNumber={reg?.participantNumber} />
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

      {/* Label Pengiriman (2026-12-12): pilih pemenang beralamat lengkap,
          cetak lembar label grid A4 lewat jendela print browser (di HP
          bisa disimpan sebagai PDF dari menu cetak). Yang alamatnya
          belum lengkap tidak bisa dipilih dan ditandai alasannya. */}
      </div>
      <div className={tab === 'antizonk' ? '' : 'hidden'}>
      <Card dense className="print:hidden">
        <SectionTitle dense title="Pengiriman Piala Anti Zonk" subtitle="Peserta berbayar paket berpiala yang berhak menerima piala — catat resi dan status terkirimnya di sini" />
        {(() => {
          const azRegs = state.registrations.filter((r) => r.eventId === eventId && r.status !== 'REJECTED' && r.status !== 'PENDING_VERIFY'
            && (event?.packages.find((pk) => pk.id === r.packageId)?.includesTrophy))
          if (!azRegs.length) return <EmptyState icon={<Trophy size={28} />} title="Belum ada peserta Anti Zonk terverifikasi" description="Peserta paket berpiala yang sudah terverifikasi akan muncul di sini untuk dicatat pengiriman pialanya." />
          return (
            <div className="space-y-2">
              {azRegs.map((r) => {
                const pkg = event?.packages.find((pk) => pk.id === r.packageId)
                const rec = azShip[r.id] ?? { resi: '', sent: false }
                return (
                  <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] p-2.5">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate text-sm font-bold text-slate-900">#{padNumber(r.participantNumber ?? 0)} {r.childFullName}</p>
                      <p className="text-[11px] text-slate-500">{pkg?.packageName}{pkg?.trophyText ? ` · ${pkg.trophyText}` : ''}</p>
                    </div>
                    <Input aria-label={`Nomor resi piala ${r.childFullName}`} placeholder="Nomor resi" value={rec.resi}
                      onChange={(e) => saveAzShip(r.id, { resi: e.target.value })} className="w-36" />
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                      <input type="checkbox" className="h-4 w-4 accent-[#7c1d3e]" checked={rec.sent}
                        onChange={(e) => saveAzShip(r.id, { sent: e.target.checked })} />
                      Terkirim
                    </label>
                    <Badge tone={rec.sent ? 'green' : 'amber'}>{rec.sent ? 'Terkirim' : 'Belum dikirim'}</Badge>
                  </div>
                )
              })}
            </div>
          )
        })()}
      </Card>
      </div>
      <div className={tab === 'label' ? '' : 'hidden'}>
      {winners.length === 0 && (
        <Card dense className="print:hidden">
          <EmptyState icon={<Tags size={28} />} title="Belum ada label untuk dicetak" description="Label muncul setelah pemenang ditetapkan dan alamatnya lengkap. Selesaikan penjurian dulu, lalu isi alamat di tab Pemenang." />
        </Card>
      )}
      {winners.length > 0 && (
        <Card dense>
          <div className="print:hidden">
            <SectionTitle dense title="Label Pengiriman" subtitle="Cetak label alamat pemenang — grid 2 kolom di kertas A4, potong mengikuti garis putus-putus" action={
              <Button size="sm" disabled={printableLabels.length === 0} onClick={() => window.print()}>
                <Printer size={14} /> Cetak Label{printableLabels.length > 0 ? ` (${printableLabels.length})` : ''}
              </Button>
            } />
            <p className="mb-2 text-xs text-slate-500">
              {labelData.labels.length} pemenang beralamat lengkap · {printableLabels.length} terpilih
              {labelData.skipped.length > 0 ? ` · ${labelData.skipped.length} belum bisa dicetak` : ''}
            </p>
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" disabled={labelData.labels.length === 0} onClick={() => setLabelSelected(new Set(labelData.labels.map((l) => l.winnerId)))}>
                Pilih semua beralamat lengkap
              </Button>
              {labelSelected.size > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setLabelSelected(new Set())}>Batal pilih</Button>
              )}
            </div>
            <div className="space-y-1.5">
              {labelData.labels.map((l) => (
                <label key={l.winnerId} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 ${labelSelected.has(l.winnerId) ? 'border-brand-300 bg-brand-50/60' : 'border-[var(--line)] bg-white'}`}>
                  <input
                    type="checkbox"
                    checked={labelSelected.has(l.winnerId)}
                    onChange={() => toggleLabel(l.winnerId)}
                    aria-label={`Pilih label ${l.childName}`}
                    className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#7c1d3e]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-slate-900">{l.childName} · {l.awardTitle}</span>
                    <span className="block truncate text-[11px] text-slate-500">Kepada: {l.recipientName} — {l.districtCity} {l.postalCode}</span>
                  </span>
                </label>
              ))}
              {labelData.skipped.map((s) => (
                <div key={s.winnerId} className="flex items-start gap-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 opacity-80">
                  <input type="checkbox" disabled aria-label={`Label ${s.childName} belum bisa dipilih`} className="mt-0.5 h-5 w-5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold text-slate-500">{s.childName} · {s.awardTitle}</span>
                    <span className="block text-[11px] leading-snug text-rose-600">{s.reason}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Lembar label: pratinjau di layar = yang tercetak. */}
          {printableLabels.length > 0 && (
            <div className="shipping-label-sheet mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 print:mt-0">
              {printableLabels.map((l) => (
                <div key={l.winnerId} className="shipping-label rounded-lg border border-dashed border-slate-400 bg-white p-3.5 text-slate-900">
                  <p className="text-[10px] leading-snug text-slate-500">
                    Pengirim: <span className="font-bold text-brand-800">{SHIPPING_SENDER.name}</span> · WA {SHIPPING_SENDER.wa}
                  </p>
                  <p className="mt-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Kepada</p>
                  <p className="text-base font-extrabold leading-tight">{l.recipientName}</p>
                  <p className="mt-0.5 text-[13px] leading-snug">{l.addressLine}</p>
                  <p className="text-[13px] font-bold leading-snug">{l.districtCity} {l.postalCode}</p>
                  <p className="mt-0.5 text-[13px] leading-snug">HP: {l.recipientPhone}</p>
                  <p className="mt-2 border-t border-dashed border-slate-200 pt-1.5 text-[10px] leading-snug text-slate-500">
                    Hadiah {l.awardTitle} — {l.childName}{l.participantNumber ? ` (#${String(l.participantNumber).padStart(3, '0')})` : ''} · Event Ke-{l.eventNumber}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Pengiriman · ${edit?.awardTitle ?? ''}`}>
        <div className="space-y-3">
          <p className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5 text-xs leading-relaxed text-slate-500">
            Transfer/pengiriman dilakukan di luar aplikasi; halaman ini hanya mencatat alamat, rekening, resi, dan statusnya. Alamat bisa diisi pemenang lewat Cek Status, atau diminta lewat WA lalu diketik di sini.
          </p>
          {/* MA-11: status kirim per predikat — alamat di bawah ini berlaku
              untuk semua predikat peserta yang sama. */}
          {edit && (() => {
            const prize = state.prizes.find((p) => Number(p.id) === Number(edit.prizeId))
            if (!prize?.swapTrophyText?.trim()) return null
            return (
              <Select label="Pilihan pemenang — uang tunai atau piala" value={form.prizeChoice}
                onChange={(e) => setForm({ ...form, prizeChoice: e.target.value as 'CASH' | 'TROPHY' })}>
                <option value="CASH">Uang tunai {prize.cashAmount.toLocaleString('id-ID')}</option>
                <option value="TROPHY">Ditukar {prize.swapTrophyText.trim()} (tanpa uang tunai)</option>
              </Select>
            )
          })()}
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
          {edit && edit.fulfillmentStatus === 'COMPLETED' && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2.5">
              <p className="label">Link Testimoni</p>
              <p className="text-xs leading-relaxed text-slate-500">Link rahasia untuk pemenang mengirim testimoni — form hanya bisa dibuka lewat link ini. Buat link baru bila link lama bocor atau hilang.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" onClick={() => void copyTestimonialLink(edit)} disabled={linkBusy === edit.id}><Link2 size={13} /> {copiedLinkId === edit.id ? 'Tersalin' : 'Salin link testimoni'}</Button>
                <Button size="sm" variant="ghost" onClick={() => void regenerateTestimonialLink(edit)} disabled={linkBusy === edit.id} title="Buat link baru — link lama tidak berlaku"><RefreshCw size={13} /> Buat link baru</Button>
              </div>
            </div>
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
