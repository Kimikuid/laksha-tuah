import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDownWideNarrow, ArrowUpCircle, Check, Eye, Heart, MessageCircle, RefreshCw, Search, Send, TicketX, Trash2, Undo2, X } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Lightbox, Modal, SectionTitle, Select, Tabs } from '../../components/ui'
import { useToast } from '../../components/ui'
import { PhotoImg } from '../../components/PhotoImg'
import { fetchPhotoDataUrl, resolvePhotoUrls } from '../../lib/gasPhoto'
import { autoGenerateJobBadge, frameJobKey } from '../../lib/autoGenerate'
import { formatDate, getEvent, isApprovedStatus, normalizeHandle, padNumber, participantWaLink, rupiah, SOP_STATUS_LABELS, totalEngagement } from '../../lib/utils'
import { canWaPaymentReminder, waPackageUpgradeApproved, waPackageUpgradeRejected, waPaymentReminder } from '../../lib/waMessages'
import { summarizeBatchVerify, type BatchVerifySummary } from '../../lib/batchVerify'
import type { PackageUpgrade, Registration } from '../../types'

const STATUS_TABS = [
  { id: 'PENDING_VERIFY', label: 'Menunggu' },
  { id: 'REGISTERED', label: 'Terdaftar' },
  { id: 'PUBLISHED', label: 'Diposting' },
  { id: 'JUDGED', label: 'Dinilai' },
  { id: 'FULFILLED', label: 'Selesai' },
  { id: 'REJECTED', label: 'Ditolak' },
] as const

/** Teks WhatsApp siap kirim mengikuti status terakhir peserta. */
function waMessageFor(r: Registration): string {
  const nama = r.childFullName
  const nomor = r.participantNumber ? ` Nomor peserta: #${padNumber(r.participantNumber)}.` : ''
  switch (r.status) {
    case 'PENDING_VERIFY':
      return `Halo, kami dari Laksha Tuah Photo Contest. Pendaftaran ${nama} sudah kami terima dan sedang menunggu verifikasi admin. Mohon ditunggu ya — statusnya juga bisa dicek kapan saja di halaman Cek Status aplikasi kami. Terima kasih!`
    case 'REGISTERED':
      return `Halo, kabar baik dari Laksha Tuah Photo Contest! Pendaftaran ${nama} sudah TERVERIFIKASI dan resmi terdaftar.${nomor} Foto akan diposting di Instagram @lakshaphotocontest sesuai jadwal. Terima kasih sudah ikut!`
    case 'PUBLISHED':
      return `Halo, foto ${nama} sudah DIPOSTING di Instagram @lakshaphotocontest.${nomor} Ajak keluarga memberi like & komentar ya — like + komentar terbanyak berpeluang jadi Best Popular!`
    case 'JUDGED':
      return `Halo, foto ${nama} sudah selesai DINILAI juri Laksha Tuah Photo Contest.${nomor} Pemenang diumumkan sesuai jadwal pengumuman event. Pantau halaman Pemenang di aplikasi kami ya!`
    case 'FULFILLED':
      return `Halo, selamat! Proses untuk ${nama} di Laksha Tuah Photo Contest sudah SELESAI dan hadiah sudah terkirim.${nomor} Terima kasih sudah berpartisipasi!`
    case 'REJECTED':
      return `Halo, kami dari Laksha Tuah Photo Contest. Mohon maaf, pendaftaran ${nama} belum dapat kami setujui${r.rejectionReason ? ` — alasan: ${r.rejectionReason}` : ''}. Silakan perbaiki dan daftar kembali, atau balas pesan ini bila butuh bantuan. Terima kasih.`
    default:
      return `Halo, ini kabar dari Laksha Tuah Photo Contest tentang pendaftaran ${nama}.${nomor}`
  }
}

/**
 * Panel Upgrade Paket (2026-12-13) di atas antrean verifikasi:
 * pengajuan menunggu (bukti transfer sisa + pratinjau foto tambahan
 * yang menunggu terlihat bersama, setujui/tolak dengan alasan) +
 * keputusan terakhir dengan tombol WA satu ketuk. Foto tambahan
 * belum resmi — tidak masuk galeri/penjurian/topik peserta sebelum
 * disetujui; ditolak = foto dibuang.
 * Sisa = harga paket tujuan - nilai paket awal penuh (diskon kupon/
 * promo awal tetap berlaku). Sesudah disetujui paket + kuota peserta
 * berubah, nomor peserta tetap, keuangan tidak dobel.
 */
function UpgradePanel({ eventId }: { eventId: number }) {
  const { state, verifyPackageUpgrade } = useStore()
  const toast = useToast()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectId, setRejectId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [proofLb, setProofLb] = useState<string | null>(null)
  const event = getEvent(state.events, eventId)
  const upgrades = (state.packageUpgrades ?? []).filter((u) => u.eventId === eventId)
  const pending = upgrades.filter((u) => u.status === 'PENDING')
  const decided = upgrades.filter((u) => u.status !== 'PENDING').slice(-5).reverse()
  if (pending.length === 0 && decided.length === 0) return null

  const regOf = (u: PackageUpgrade) => state.registrations.find((r) => r.id === u.registrationId)
  const decide = async (u: PackageUpgrade, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(u.id)
    const res = await verifyPackageUpgrade(u.id, decision, rejectReason)
    setBusyId(null)
    if (res.ok) { toast(res.message); setRejectId(null); setRejectReason('') }
    else toast(res.message)
  }
  const waLink = (u: PackageUpgrade): string | null => {
    const r = regOf(u)
    if (!r || !event) return null
    const text = u.status === 'APPROVED'
      ? waPackageUpgradeApproved({
        eventNumber: event.eventNumber, childName: r.childFullName,
        toPackageName: u.toPackageName,
        photoQuota: event.packages.find((p) => p.id === u.toPackageId)?.photoQuota ?? r.photos.length,
        photoCount: r.photos.length,
      })
      : waPackageUpgradeRejected({
        eventNumber: event.eventNumber, childName: r.childFullName,
        toPackageName: u.toPackageName, rejectionReason: u.rejectionReason ?? '',
      })
    return participantWaLink(r.whatsappNumber, text)
  }

  return (
    <Card>
      <SectionTitle
        title={`Upgrade Paket${pending.length > 0 ? ` (${pending.length} menunggu)` : ''}`}
        subtitle="Peserta naik paket dengan membayar selisihnya — periksa bukti transfer sisa dan foto tambahan yang menunggu sebelum menyetujui"
      />
      <div className="space-y-2">
        {pending.map((u) => {
          const r = regOf(u)
          return (
            <article key={u.id} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
              <div className="flex items-start gap-2.5">
                {u.proofPhotoId && (
                  <PhotoImg
                    photoId={u.proofPhotoId.startsWith('data:') ? undefined : u.proofPhotoId}
                    src={u.proofPhotoId.startsWith('data:') ? u.proofPhotoId : undefined}
                    alt={`Bukti transfer upgrade ${r?.childFullName ?? ''}`}
                    className="h-16 w-16 shrink-0 cursor-pointer rounded-xl object-cover"
                    onClick={() => {
                      if (u.proofPhotoId!.startsWith('data:')) setProofLb(u.proofPhotoId!)
                      else void fetchPhotoDataUrl(u.proofPhotoId!).then((url) => url && setProofLb(url))
                    }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-800">
                    <ArrowUpCircle size={15} className="text-brand-700" />
                    <span className="break-words">{r?.childFullName ?? 'Peserta'}</span>
                    {r?.participantNumber ? <Badge tone="amber">#{padNumber(r.participantNumber)}</Badge> : null}
                    <Badge tone="amber">Menunggu</Badge>
                  </p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
                    {u.fromPackageName} ({rupiah(u.fromAmount)}) → <strong>{u.toPackageName}</strong> ({rupiah(u.toAmount)})
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Sisa ditransfer: <strong className="text-brand-800">{rupiah(u.amountDue)}</strong>
                    {u.discountKept > 0 ? ` · sudah dibayar ${rupiah(u.paidBefore)} + diskon ${rupiah(u.discountKept)} tetap berlaku` : ` · sudah dibayar ${rupiah(u.paidBefore)}`}
                    {u.paymentMethodLabel ? ` · via ${u.paymentMethodLabel}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400">Diajukan {formatDate(u.createdAt)} · ketuk bukti untuk memperbesar</p>
                </div>
              </div>
              {(u.pendingPhotoIds?.length ?? 0) > 0 && (
                <div className="mt-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    {u.pendingPhotoIds!.length} foto tambahan menunggu — belum resmi masuk lomba/galeri, resmi masuk bila upgrade disetujui, dibuang bila ditolak. Ketuk untuk memperbesar.
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {u.pendingPhotoIds!.map((pid, idx) => (
                      <PhotoImg
                        key={pid}
                        photoId={pid.startsWith('data:') ? undefined : pid}
                        src={pid.startsWith('data:') ? pid : undefined}
                        alt={`Foto tambahan menunggu ${idx + 1} ${r?.childFullName ?? ''}`}
                        className="h-16 w-16 cursor-pointer rounded-xl object-cover"
                        onClick={() => {
                          if (pid.startsWith('data:')) setProofLb(pid)
                          else void fetchPhotoDataUrl(pid).then((url) => url && setProofLb(url))
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
              {rejectId === u.id ? (
                <div className="mt-2.5 space-y-2">
                  <Input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Alasan penolakan (wajib) — peserta melihat alasan ini"
                    aria-label="Alasan penolakan upgrade"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="danger" disabled={busyId === u.id || !rejectReason.trim()} onClick={() => void decide(u, 'REJECT')}>
                      <X size={14} /> Tolak Upgrade
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRejectId(null); setRejectReason('') }}>Batal</Button>
                  </div>
                </div>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button size="sm" disabled={busyId === u.id} onClick={() => void decide(u, 'APPROVE')}>
                    <Check size={14} /> Setujui Upgrade
                  </Button>
                  <Button size="sm" variant="danger" disabled={busyId === u.id} onClick={() => setRejectId(u.id)}>
                    <X size={14} /> Tolak
                  </Button>
                </div>
              )}
            </article>
          )
        })}
        {decided.map((u) => {
          const r = regOf(u)
          const link = waLink(u)
          return (
            <article key={u.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--line)] bg-white p-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-800">
                  <span className="break-words">{r?.childFullName ?? 'Peserta'}</span>
                  {r?.participantNumber ? <Badge tone="amber">#{padNumber(r.participantNumber)}</Badge> : null}
                  <Badge tone={u.status === 'APPROVED' ? 'green' : 'red'}>{u.status === 'APPROVED' ? 'Disetujui' : 'Ditolak'}</Badge>
                </p>
                <p className="mt-0.5 break-words text-xs text-slate-500">
                  {u.fromPackageName} → {u.toPackageName} · sisa {rupiah(u.amountDue)}
                  {u.status === 'REJECTED' && u.rejectionReason ? ` · alasan: ${u.rejectionReason}` : ''}
                </p>
              </div>
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  className="app-press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle size={14} /> WA Kabari Peserta
                </a>
              )}
            </article>
          )
        })}
      </div>
      {proofLb && (
        <Lightbox
          images={[{ src: proofLb, alt: 'Bukti transfer sisa upgrade paket' }]}
          index={0}
          onClose={() => setProofLb(null)}
          onIndex={() => undefined}
        />
      )}
    </Card>
  )
}

export function Verifikasi() {
  const { state, setActiveEvent, gasError, gasRefresh, approveRegistration, rejectRegistration, batchVerifyRegistrations, markPosted, unpublishRegistration, setRegistrationStatus, updateEngagement, releaseCoupon, deleteRegistration } = useStore()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  // mA-5: tab awal bisa dibuka lewat ?tab= (dipakai chip SOP Dashboard).
  const initialTab = STATUS_TABS.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab')! : 'PENDING_VERIFY'
  const [tab, setTab] = useState(initialTab)
  // Pilihan event satu sumber global (activeEventId) — pemilih halaman
  // ini dan pemilih header selalu sinkron, tidak reset sendiri.
  const eventId = state.activeEventId ?? state.events.find((e) => e.status === 'OPEN')?.id ?? state.events[0]?.id ?? 0
  const setEventId = setActiveEvent
  const [detail, setDetail] = useState<Registration | null>(null)
  const [reason, setReason] = useState('')
  const [likes, setLikes] = useState(0)
  const [comments, setComments] = useState(0)
  const [query, setQuery] = useState('')
  const [sortNewest, setSortNewest] = useState(false)
  const [photoIdx, setPhotoIdx] = useState<number | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // MA-17: konfirmasi sebelum Approve / Reject (Reject menghapus foto +
  // topik Telegram secara permanen, jadi alasan wajib diisi di dialog).
  const [approveTarget, setApproveTarget] = useState<Registration | null>(null)
  const [rejectTarget, setRejectTarget] = useState<Registration | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  // MA-18: konfirmasi sebelum membatalkan posting (PUBLISHED → REGISTERED).
  const [unpublishTarget, setUnpublishTarget] = useState<Registration | null>(null)
  // mA-3: kunci aksi per pendaftaran selama aksi async berjalan (cegah klik ganda).
  const [busyId, setBusyId] = useState<string | null>(null)
  // C3: salinan foto detail yang URL-nya sudah di-resolve via getPhoto
  // (dipakai Lightbox); null = pakai URL lokal apa adanya.
  const [lbPhotos, setLbPhotos] = useState<Registration['photos'] | null>(null)
  const [lbProof, setLbProof] = useState<string | null>(null)
  // Verifikasi massal (2026-12-12): mode pilih di tab Menunggu.
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchApproveOpen, setBatchApproveOpen] = useState(false)
  const [batchRejectOpen, setBatchRejectOpen] = useState(false)
  const [batchReason, setBatchReason] = useState('')
  const [batchSummary, setBatchSummary] = useState<{ decision: 'APPROVE' | 'REJECT'; summary: BatchVerifySummary } | null>(null)

  const eventRegs = useMemo(() => state.registrations.filter((r) => r.eventId === eventId), [state.registrations, eventId])
  const counts = useMemo(() => {
    const map: Record<string, number> = {}
    for (const t of STATUS_TABS) map[t.id] = eventRegs.filter((r) => r.status === t.id).length
    return map
  }, [eventRegs])

  const regs = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = eventRegs
      .filter((r) => r.status === tab)
      .filter((r) => !q || r.childFullName.toLowerCase().includes(q) || r.instagramHandle.toLowerCase().includes(q) || r.domicile.toLowerCase().includes(q))
    return [...filtered].sort((a, b) => (sortNewest
      ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()))
  }, [eventRegs, tab, query, sortNewest])

  const event = getEvent(state.events, eventId)
  const currentUser = state.currentUser?.id

  // CA-1/CA-2: SEMUA aksi tulis staf async — sukses lokal hanya setelah
  // server menjawab ok; gagal → toast berisi pesan server + gasError.
  const approve = async (r: Registration) => {
    if (busyId) return
    setBusyId(r.id)
    const res = await approveRegistration(r.id, currentUser)
    setBusyId(null)
    if (!res.ok) { toast(res.message, 'error'); return }
    setDetail(null)
    toast(`${r.childFullName} disetujui dan mendapat nomor peserta.`)
  }

  const openDetail = (r: Registration) => {
    setDetail(r)
    setLikes(r.likes ?? 0)
    setComments(r.comments ?? 0)
    setPhotoIdx(null)
    setLbPhotos(null)
    setLbProof(null)
    // C3: resolve URL foto + bukti bayar lewat getPhoto (mode GAS).
    void resolvePhotoUrls(r.photos).then(setLbPhotos)
    if (r.paymentProofPhotoId) void fetchPhotoDataUrl(r.paymentProofPhotoId).then((u) => setLbProof(u))
    else if (r.paymentProofUrl) setLbProof(r.paymentProofUrl)
  }

  const saveEngagement = async () => {
    if (!detail || busyId) return
    // CA-1: clamp 0–1.000.000 (sama seperti server) sebelum dikirim.
    const l = Math.min(1000000, Math.max(0, Math.floor(likes) || 0))
    const c = Math.min(1000000, Math.max(0, Math.floor(comments) || 0))
    setLikes(l); setComments(c)
    setBusyId(detail.id)
    const res = await updateEngagement(detail.id, l, c)
    setBusyId(null)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(`Interaksi ${detail.childFullName} disimpan: ${l} like, ${c} komentar.`)
  }

  const advance = async (r: Registration) => {
    if (busyId) return
    setBusyId(r.id)
    let res
    if (r.status === 'REGISTERED') {
      res = await markPosted(r.id)
      setBusyId(null)
      if (!res.ok) { toast(res.message, 'error'); return }
      toast(`${r.childFullName} ditandai sudah diposting.`)
    } else if (r.status === 'PUBLISHED') {
      res = await setRegistrationStatus(r.id, 'JUDGED')
      setBusyId(null)
      if (!res.ok) { toast(res.message, 'error'); return }
      toast(`${r.childFullName} masuk tahap dinilai.`)
    } else if (r.status === 'JUDGED') {
      res = await setRegistrationStatus(r.id, 'FULFILLED')
      setBusyId(null)
      if (!res.ok) { toast(res.message, 'error'); return }
      toast(`${r.childFullName} ditandai selesai / hadiah terkirim.`)
    } else {
      setBusyId(null)
    }
  }
  const reject = async (r: Registration, reasonText: string) => {
    if (busyId) return
    setBusyId(r.id)
    const res = await rejectRegistration(r.id, reasonText.trim())
    setBusyId(null)
    if (!res.ok) { toast(res.message, 'error'); return }
    setDetail(null); setReason(''); setRejectTarget(null); setRejectReason('')
    toast('Pendaftaran ditolak.')
  }

  // ---- Verifikasi massal ----
  const pendingVisible = tab === 'PENDING_VERIFY' ? regs : []
  const selectedRegs = useMemo(
    () => eventRegs.filter((r) => selectedIds.has(r.id) && r.status === 'PENDING_VERIFY'),
    [eventRegs, selectedIds],
  )
  const toggleSelected = (id: string) => setSelectedIds((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()) }
  const runBatch = async (decision: 'APPROVE' | 'REJECT') => {
    if (batchBusy || selectedRegs.length === 0) return
    setBatchBusy(true)
    const res = await batchVerifyRegistrations(
      selectedRegs.map((r) => r.id),
      decision,
      decision === 'REJECT' ? batchReason.trim() : '',
      currentUser,
    )
    setBatchBusy(false)
    setBatchApproveOpen(false)
    setBatchRejectOpen(false)
    setBatchReason('')
    if (res.results.length === 0) { toast(res.message, 'error'); return }
    setBatchSummary({ decision, summary: summarizeBatchVerify(res.results, state.registrations) })
    // Yang gagal tetap terpilih agar bisa dicoba lagi; yang berhasil lepas.
    const failedIds = new Set(res.results.filter((r) => !r.ok).map((r) => r.registrationId))
    setSelectedIds(failedIds)
    if (failedIds.size === 0) setSelectMode(false)
  }
  const selectCheckbox = (r: Registration) => (
    <input
      type="checkbox"
      checked={selectedIds.has(r.id)}
      onChange={() => toggleSelected(r.id)}
      aria-label={`Pilih ${r.childFullName} untuk verifikasi massal`}
      className="h-5 w-5 shrink-0 cursor-pointer accent-[#7c1d3e]"
    />
  )

  // MA-18: batalkan posting — PUBLISHED → REGISTERED, hanya setelah
  // konfirmasi; foto di Telegram tetap tersimpan (bukan penolakan).
  const unpublish = async (r: Registration) => {
    if (busyId) return
    setBusyId(r.id)
    const res = await unpublishRegistration(r.id)
    setBusyId(null)
    if (!res.ok) { toast(res.message, 'error'); return }
    toast(`${r.childFullName} kembali Terdaftar — posting dibatalkan.`)
  }

  // MA-19: peringatan duplikat nama+IG di event yang sama (server juga
  // menolak duplikat saat daftar; ini pengingat saat verifikasi manual).
  const detailDupes = detail
    ? state.registrations.filter((x) => x.id !== detail.id && x.eventId === detail.eventId && x.status !== 'REJECTED'
      && x.childFullName.trim().toLowerCase() === detail.childFullName.trim().toLowerCase()
      && normalizeHandle(x.instagramHandle) === normalizeHandle(detail.instagramHandle))
    : []

  const rowActions = (r: Registration) => (
    <>
      <Button size="sm" variant="ghost" onClick={() => openDetail(r)}><Eye size={14} /> Detail</Button>
      {tab === 'PENDING_VERIFY' && <>
        <Button size="sm" variant="danger" disabled={busyId === r.id} onClick={() => { setRejectTarget(r); setRejectReason('') }} aria-label={`Tolak ${r.childFullName}`}><X size={14} /></Button>
        <Button size="sm" disabled={busyId === r.id} onClick={() => setApproveTarget(r)}><Check size={14} /> {busyId === r.id ? 'Memproses…' : 'Approve'}</Button>
      </>}
      {r.status === 'REGISTERED' && <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => void advance(r)}><Send size={14} /> Tandai Diposting</Button>}
      {r.status === 'PUBLISHED' && <>
        <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => setUnpublishTarget(r)}><Undo2 size={14} /> Batalkan posting</Button>
        <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => void advance(r)}>Masuk Penjurian</Button>
      </>}
      {r.status === 'JUDGED' && <Button size="sm" variant="ghost" disabled={busyId === r.id} onClick={() => void advance(r)}>Tandai Selesai</Button>}
      {isApprovedStatus(r.status) && <Badge tone="green">#{padNumber(r.participantNumber ?? 0)}</Badge>}
    </>
  )

  return (
    <div className={`space-y-3 ${selectMode && selectedRegs.length > 0 ? 'pb-24' : ''}`}>
      {/* CA-2: banner error server + tombol muat ulang — aksi staf yang
          gagal tidak lagi diam-diam sukses lokal. */}
      {gasError && (
        <Card className="border-rose-200 bg-rose-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-rose-800"><strong>Gagal sinkron ke server:</strong> {gasError}</p>
            <Button size="sm" variant="ghost" onClick={() => void gasRefresh()}><RefreshCw size={13} /> Muat ulang data</Button>
          </div>
        </Card>
      )}
      <UpgradePanel eventId={eventId} />
      <Card>
        <SectionTitle title="Antrean Verifikasi" subtitle="Periksa foto, bukti transfer, dan klaim kupon sebelum menyetujui" action={
          <Select value={eventId} onChange={(e) => setEventId(Number(e.target.value))} className="w-48" aria-label="Pilih event verifikasi">
            {state.events.map((e) => <option key={e.id} value={e.id}>Event Ke-{e.eventNumber}</option>)}
          </Select>
        } />
        <Tabs
          tabs={STATUS_TABS.map((t) => ({ ...t, count: counts[t.id] ?? 0 }))}
          active={tab}
          onChange={setTab}
        />
        <div className="mb-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, Instagram, atau domisili…" aria-label="Cari pendaftar" />
          </div>
          <button
            type="button"
            onClick={() => setSortNewest((v) => !v)}
            aria-pressed={sortNewest}
            className={`app-press flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${sortNewest ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-[var(--line)] bg-white text-slate-500 hover:border-brand-200 hover:text-brand-700'}`}
          >
            <ArrowDownWideNarrow size={14} /> {sortNewest ? 'Terbaru' : 'Terlama'}
          </button>
        </div>
        {/* Verifikasi massal: mode pilih hanya di tab Menunggu. */}
        {tab === 'PENDING_VERIFY' && regs.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 py-2">
            {!selectMode ? (
              <>
                <p className="min-w-0 flex-1 text-xs text-slate-500">{regs.length} pendaftaran menunggu verifikasi di event ini.</p>
                <Button size="sm" variant="ghost" onClick={() => setSelectMode(true)}>Pilih beberapa</Button>
              </>
            ) : (
              <>
                <p className="min-w-0 flex-1 text-xs font-semibold text-slate-700">{selectedRegs.length} terpilih</p>
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set(pendingVisible.map((r) => r.id)))}>
                  Pilih semua yang menunggu ({pendingVisible.length})
                </Button>
                <Button size="sm" variant="ghost" onClick={exitSelectMode}>Batal pilih</Button>
              </>
            )}
          </div>
        )}
        {regs.length === 0 ? (
          <EmptyState title="Tidak ada pendaftar" description={query ? `Tidak ada pendaftar yang cocok dengan “${query}” pada status ini.` : 'Antrean pada status ini kosong untuk event yang dipilih.'} />
        ) : (
          <>
            {/* HP: kartu ringkas — tidak ada lagi tabel yang meluber ke samping */}
            <div key={`${tab}-${query}-${sortNewest}`} className="space-y-2 lg:hidden">
              {regs.map((r) => {
                const pkg = event?.packages.find((p) => p.id === r.packageId)
                const coupon = state.coupons.find((c) => c.id === r.couponId)
                // Auto-generate: penanda frame otomatis untuk baris ini.
                const frameJob = state.autoGenerateJobs?.[frameJobKey(r.id)]
                const frameBadge = autoGenerateJobBadge(frameJob, 'Frame')
                return (
                  <article key={r.id} className={`rounded-2xl border bg-white p-3 ${selectMode && selectedIds.has(r.id) ? 'border-brand-400 ring-1 ring-brand-200' : 'border-[var(--line)]'}`}>
                    <div className="flex items-start gap-2.5">
                      {selectMode && <span className="pt-3">{selectCheckbox(r)}</span>}
                      {r.photos[0]
                        ? <button onClick={() => openDetail(r)} aria-label={`Lihat detail ${r.childFullName}`} className="shrink-0 overflow-hidden rounded-xl border border-slate-200"><PhotoImg photoId={r.photos[0].id} src={r.photos[0].rawPhotoUrl} alt={`Foto pertama ${r.childFullName}`} className="h-12 w-10 object-cover" /></button>
                        : <span className="flex h-12 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 font-display text-base font-bold text-brand-700">{r.childFullName.charAt(0)}</span>}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900">{r.childFullName}</p>
                        <p className="truncate text-[11px] text-slate-500">{r.instagramHandle} · {r.domicile} · {formatDate(r.createdAt)}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone={r.category === 'BABY' ? 'purple' : r.category === 'OPEN' ? 'amber' : 'blue'}>{r.category}</Badge>
                          {coupon && <Badge tone="amber">{coupon.couponCode}</Badge>}
                          <span className="text-[11px] font-semibold text-slate-600">{rupiah(r.finalAmount)}</span>
                          {frameBadge && <span title={frameJob?.message}><Badge tone={frameBadge.tone}>{frameBadge.label}</Badge></span>}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] leading-snug text-slate-500">{pkg?.packageName ?? '-'} · {r.photos.length} foto · {r.intakeSource === 'ADMIN_MANUAL' ? 'Input manual' : 'Portal'}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-2.5">
                      {rowActions(r)}
                    </div>
                  </article>
                )
              })}
            </div>
            {/* Desktop: tabel penuh */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <tr>{selectMode && <th className="py-2 pr-2"><span className="sr-only">Pilih</span></th>}<th className="py-2">Foto</th><th>Anak</th><th>Kategori</th><th>Paket</th><th>Total</th><th>Kupon</th><th>Masuk</th><th></th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regs.map((r) => {
                    const pkg = event?.packages.find((p) => p.id === r.packageId)
                    const coupon = state.coupons.find((c) => c.id === r.couponId)
                    const frameJob = state.autoGenerateJobs?.[frameJobKey(r.id)]
                    const frameBadge = autoGenerateJobBadge(frameJob, 'Frame')
                    return (
                      <tr key={r.id} className={`transition-colors hover:bg-brand-50/50 ${selectMode && selectedIds.has(r.id) ? 'bg-brand-50' : ''}`}>
                        {selectMode && <td className="py-2 pr-2">{selectCheckbox(r)}</td>}
                        {/* Thumbnail foto pertama — pola yang sama dengan
                            kartu HP (PhotoImg via proksi getPhoto); tanpa
                            kolom ini Admin desktop tidak bisa membedakan
                            pendaftar sekilas dari fotonya. */}
                        <td className="py-2 pr-2">
                          {r.photos[0]
                            ? <button onClick={() => openDetail(r)} aria-label={`Lihat detail ${r.childFullName}`} className="shrink-0 overflow-hidden rounded-xl border border-slate-200"><PhotoImg photoId={r.photos[0].id} src={r.photos[0].rawPhotoUrl} alt={`Foto pertama ${r.childFullName}`} className="h-12 w-10 object-cover" /></button>
                            : <span className="flex h-12 w-10 items-center justify-center rounded-xl bg-brand-50 font-display text-base font-bold text-brand-700">{r.childFullName.charAt(0)}</span>}
                        </td>
                        <td className="py-2"><p className="font-semibold text-slate-800">{r.childFullName}</p><p className="text-xs text-slate-500">{r.instagramHandle} · {r.domicile}</p>{frameBadge && <p className="mt-1"><span title={frameJob?.message}><Badge tone={frameBadge.tone}>{frameBadge.label}</Badge></span></p>}</td>
                        <td><Badge tone={r.category === 'BABY' ? 'purple' : r.category === 'OPEN' ? 'amber' : 'blue'}>{r.category}</Badge></td>
                        <td className="text-xs text-slate-600">{pkg?.packageName ?? '-'}<br /><span className="text-slate-500">{r.photos.length} foto · {r.intakeSource === 'ADMIN_MANUAL' ? 'Manual' : 'Portal'}</span></td>
                        <td className="font-semibold text-slate-700">{rupiah(r.finalAmount)}</td>
                        <td>{coupon ? <Badge tone="amber">{coupon.couponCode}</Badge> : <span className="text-slate-300">-</span>}</td>
                        <td className="text-xs text-slate-500">{formatDate(r.createdAt)}</td>
                        <td className="text-right">
                          <div className="flex justify-end gap-2">{rowActions(r)}</div>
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
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs leading-snug sm:text-[13px]">
              <p><span className="text-slate-500">Tanggal lahir:</span> {detail.birthDate} ({detail.ageDisplay})</p>
              <p><span className="text-slate-500">Kategori:</span> {detail.category}</p>
              <p><span className="text-slate-500">Domisili:</span> {detail.domicile}</p>
              <p><span className="text-slate-500">Instagram:</span> {detail.instagramHandle}</p>
              <p><span className="text-slate-500">WhatsApp:</span> {detail.whatsappNumber}</p>
              <p><span className="text-slate-500">Status:</span> {SOP_STATUS_LABELS[detail.status] ?? detail.status.replace(/_/g, ' ')}</p>
              {/* MA-12: rincian pembayaran — paket, metode, dan jumlah. */}
              <p><span className="text-slate-500">Paket:</span> {event?.packages.find((p) => p.id === detail.packageId)?.packageName ?? '-'}</p>
              <p><span className="text-slate-500">Metode bayar:</span> {detail.paymentMethodLabel ?? detail.paymentMethod ?? '-'}</p>
              <p><span className="text-slate-500">Tagihan:</span> {rupiah(detail.originalAmount)}{detail.discountAmount > 0 ? ` − diskon ${rupiah(detail.discountAmount)}` : ''} = <strong>{rupiah(detail.finalAmount)}</strong></p>
              {detail.specialOfferId && (
                <p className="col-span-2">
                  <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-brand-800 px-2.5 py-1 text-[11px] font-bold text-gold-300">
                    Special Offer: {detail.specialOfferTitle || 'Promo'}
                    <span className="font-semibold text-brand-100">hemat {rupiah(detail.promoDiscountAmount ?? detail.discountAmount)}</span>
                  </span>
                </p>
              )}
              <p className="col-span-2"><span className="text-slate-500">Interaksi IG:</span> {detail.likes ?? 0} like · {detail.comments ?? 0} komentar (total {totalEngagement(detail)})</p>
            </div>
            {/* MA-19: peringatan bila nama+IG sama sudah terdaftar di event ini. */}
            {detailDupes.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 sm:text-xs">
                <strong>Kemungkinan duplikat:</strong> {detailDupes.map((d) => `${d.childFullName} (#${padNumber(d.participantNumber ?? 0)} · ${SOP_STATUS_LABELS[d.status] ?? d.status})`).join(', ')} sudah terdaftar di event ini dengan nama dan Instagram yang sama. Periksa sebelum menyetujui.
              </div>
            )}
            {/* Kabari peserta lewat WhatsApp: pesan sudah terisi sesuai
                status terakhirnya — Admin tinggal ketuk & kirim. Tidak ada
                pengiriman otomatis. */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 p-2.5 sm:p-3">
              <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-emerald-900 sm:text-xs">
                <span className="font-bold">Kabari peserta via WhatsApp</span> — pesan terisi otomatis sesuai status terakhir ({SOP_STATUS_LABELS[detail.status] ?? detail.status.replace(/_/g, ' ')}). Notifikasi yang sama juga tercatat di halaman Cek Status peserta.
              </p>
              <a
                className="btn bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(5,150,105,0.7)] transition hover:bg-emerald-700"
                href={participantWaLink(detail.whatsappNumber, waMessageFor(detail))}
                target="_blank"
                rel="noreferrer"
                aria-label={`Kirim WhatsApp ke ${detail.childFullName}`}
              >
                <Send size={13} /> Kirim WA
              </a>
              {/* Pengingat pembayaran (2026-12-12): hanya menunggu
                  verifikasi yang belum punya bukti bayar. */}
              {canWaPaymentReminder(detail.status, detail.paymentProofPhotoId) && (
                <a
                  className="btn border border-emerald-300 bg-white px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                  href={participantWaLink(detail.whatsappNumber, waPaymentReminder({
                    eventNumber: event?.eventNumber ?? 0,
                    childName: detail.childFullName,
                    packageName: event?.packages.find((p) => p.id === detail.packageId)?.packageName ?? detail.packageName ?? '',
                    amount: detail.finalAmount,
                  }))}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Kirim WA pengingat pembayaran ke ${detail.childFullName}`}
                >
                  <Send size={13} /> WA Ingatkan Bayar
                </a>
              )}
            </div>
            <div>
              <p className="label">Foto Peserta ({detail.photos.length}) — ketuk untuk melihat besar</p>
              <div className="flex flex-wrap gap-1.5">
                {detail.photos.map((p, i) => (
                  <button key={p.id} onClick={() => setPhotoIdx(i)} aria-label={`Lihat besar foto ${p.photoIndex}`} className="app-press overflow-hidden rounded-lg border border-slate-200">
                    {/* C3: foto lewat proksi getPhoto (PhotoImg). */}
                    <PhotoImg photoId={p.id} src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-16 w-[52px] object-cover sm:h-20 sm:w-16" />
                  </button>
                ))}
              </div>
            </div>
            {isApprovedStatus(detail.status) && (
              <div className="rounded-xl border border-slate-100 p-2.5 sm:p-3">
                <p className="label">Interaksi Instagram (Best Popular)</p>
                <div className="flex flex-wrap items-end gap-2 sm:gap-3">
                  <Input label="Like" type="number" min={0} value={likes} onChange={(e) => setLikes(Number(e.target.value))} className="w-24" />
                  <Input label="Komentar" type="number" min={0} value={comments} onChange={(e) => setComments(Number(e.target.value))} className="w-24" />
                  <Button size="sm" onClick={saveEngagement}><Heart size={14} /> Simpan Interaksi</Button>
                  <span className="flex items-center gap-1 text-xs text-slate-500"><MessageCircle size={13} /> Total {likes + comments}</span>
                </div>
              </div>
            )}
            {(detail.paymentProofUrl || detail.paymentProofPhotoId) ? (
              <div>
                <p className="label">Bukti Transfer — ketuk untuk memperbesar</p>
                <button onClick={() => setPhotoIdx(detail.photos.length)} aria-label="Lihat besar bukti transfer" className="app-press overflow-hidden rounded-lg border border-slate-200">
                  {/* C3: bukti bayar lewat proksi getPhoto (paymentProofPhotoId). */}
                  <PhotoImg photoId={detail.paymentProofPhotoId} src={detail.paymentProofUrl} alt="Bukti transfer" className="h-28 object-cover sm:h-36" />
                </button>
              </div>
            ) : (
              /* MA-12: penanda jelas bila belum ada bukti bayar — Admin
                 tidak boleh menyetujui tanpa sadar buktinya kosong. */
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 sm:text-xs">
                <strong>Belum ada bukti bayar</strong> — pendaftaran ini belum melampirkan bukti transfer. Minta bukti bayar kepada pendaftar sebelum menyetujui.
              </div>
            )}
            {detail.status === 'PENDING_VERIFY' && detail.couponId && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-200 bg-gold-50/70 px-3 py-2.5">
                <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-gold-900">
                  Pendaftaran ini mengklaim kupon <strong>{state.coupons.find((c) => c.id === detail.couponId)?.couponCode ?? ''}</strong> — kupon terkunci selama pendaftaran menunggu verifikasi (maks. 48 jam, lalu lepas otomatis). Lepas sekarang bila pendaftar batal.
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    // ADAPTASI PORT (kolisi store, di luar daftar KOLISI tugas):
                    // live releaseCoupon(registrationId) → Promise; lt2
                    // releaseCoupon(couponId) → ActionResult sinkron. Tombol ini
                    // hanya tampil bila detail.couponId ada (guard JSX di atas).
                    const res = await releaseCoupon(detail.couponId ?? '')
                    if (res.ok) { toast('Kupon dilepas — bisa dipakai pendaftaran lain.'); setDetail(null) }
                    else toast(res.message, 'error')
                  }}
                >
                  <TicketX size={14} /> Lepas kupon
                </Button>
              </div>
            )}
            {detail.status === 'PENDING_VERIFY' && (
              <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:items-end">
                <Input className="flex-1" label="Alasan Penolakan" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Isi jika menolak pendaftar" />
                {/* MA-17: Approve & Tolak lewat ConfirmDialog — Tolak
                    menghapus foto + topik Telegram secara permanen. */}
                <div className="flex gap-2"><Button variant="ghost" onClick={() => setDetail(null)}>Batal</Button><Button variant="danger" disabled={busyId === detail.id} onClick={() => { setRejectTarget(detail); setRejectReason(reason) }}>Tolak</Button><Button disabled={busyId === detail.id} onClick={() => setApproveTarget(detail)}><Check size={14} /> {busyId === detail.id ? 'Memproses…' : 'Approve'}</Button></div>
              </div>
            )}
            {detail.status === 'PUBLISHED' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-slate-500">
                  Foto sudah diposting. Bila salah posting, batalkan agar pendaftaran kembali Terdaftar dan tidak tampil di galeri publik — foto di Telegram tetap tersimpan.
                </p>
                <Button size="sm" variant="ghost" disabled={busyId === detail.id} onClick={() => setUnpublishTarget(detail)}><Undo2 size={14} /> Batalkan posting</Button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-slate-500">
                Hapus pendaftaran ini secara permanen beserta foto &amp; notifikasinya. Klaim kupon yang masih dipegang akan dilepas. Pendaftaran yang tercatat sebagai pemenang tidak bisa dihapus — hapus penetapan pemenangnya dulu di Panel Penjurian.
              </p>
              <Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)} aria-label={`Hapus pendaftaran ${detail.childFullName}`}>
                <Trash2 size={14} /> Hapus pendaftaran
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteOpen && !!detail}
        title="Hapus pendaftaran ini?"
        message={detail ? `${detail.childFullName}${detail.participantNumber ? ` (#${padNumber(detail.participantNumber)})` : ''} akan dihapus permanen dari event ini beserta seluruh foto, bukti bayar, dan notifikasinya. Tindakan ini tidak bisa dibatalkan.` : ''}
        confirmLabel={deleting ? 'Menghapus…' : 'Ya, hapus permanen'}
        danger
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          if (!detail || deleting) return
          setDeleting(true)
          const res = await deleteRegistration(detail.id)
          setDeleting(false)
          setDeleteOpen(false)
          if (res.ok) { toast(res.message); setDetail(null) }
          else toast(res.message, 'error')
        }}
      />

      {/* MA-17: konfirmasi Approve — tampilkan nama + nomor + paket. */}
      <ConfirmDialog
        open={!!approveTarget}
        title="Setujui pendaftaran ini?"
        message={approveTarget ? `${approveTarget.childFullName}${approveTarget.participantNumber ? ` (#${padNumber(approveTarget.participantNumber)})` : ''} · Paket ${event?.packages.find((p) => p.id === approveTarget.packageId)?.packageName ?? '-'} akan disetujui dan mendapat nomor peserta. Pastikan foto, bukti bayar, dan klaim kupon sudah diperiksa.` : ''}
        confirmLabel={approveTarget && busyId === approveTarget.id ? 'Memproses…' : 'Ya, setujui'}
        onClose={() => setApproveTarget(null)}
        onConfirm={() => { if (approveTarget) void approve(approveTarget) }}
      />

      {/* MA-17: konfirmasi Reject — alasan WAJIB diisi; tombol konfirmasi
          nonaktif sampai alasan terisi. Menolak menghapus foto + topik
          Telegram peserta secara permanen. */}
      <ConfirmDialog
        open={!!rejectTarget}
        title="Tolak pendaftaran ini?"
        message={rejectTarget ? `${rejectTarget.childFullName}${rejectTarget.participantNumber ? ` (#${padNumber(rejectTarget.participantNumber)})` : ''} akan DITOLAK. Foto peserta dan topik Telegram-nya akan dihapus secara permanen dan tidak bisa dikembalikan — peserta harus mendaftar ulang bila ingin ikut lagi.` : ''}
        confirmLabel={rejectTarget && busyId === rejectTarget.id ? 'Memproses…' : 'Ya, tolak permanen'}
        danger
        confirmDisabled={!rejectReason.trim()}
        onClose={() => { setRejectTarget(null); setRejectReason('') }}
        onConfirm={() => { if (rejectTarget) void reject(rejectTarget, rejectReason) }}
      >
        <div className="mt-3">
          <Input label="Alasan penolakan (wajib)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Contoh: Foto tidak sesuai ketentuan lomba" />
        </div>
      </ConfirmDialog>

      {/* MA-18: konfirmasi batalkan posting — PUBLISHED → REGISTERED. */}
      <ConfirmDialog
        open={!!unpublishTarget}
        title="Batalkan posting ini?"
        message={unpublishTarget ? `${unpublishTarget.childFullName}${unpublishTarget.participantNumber ? ` (#${padNumber(unpublishTarget.participantNumber)})` : ''} tidak lagi berstatus Diposting dan tidak tampil di galeri publik. Foto di Telegram tetap tersimpan, dan pendaftaran bisa ditandai diposting lagi bila perlu.` : ''}
        confirmLabel={unpublishTarget && busyId === unpublishTarget.id ? 'Memproses…' : 'Ya, batalkan posting'}
        onClose={() => setUnpublishTarget(null)}
        onConfirm={() => { if (unpublishTarget) void unpublish(unpublishTarget) }}
      />

      {/* Bilah aksi verifikasi massal: sticky di dalam area scroll,
          di atas navbar bawah (navbar menempati ruang layout sendiri),
          dan konten diberi pb-24 agar baris terakhir tidak tertutup. */}
      {selectMode && selectedRegs.length > 0 && (
        <div className="sticky bottom-2 z-30 rounded-2xl border border-brand-200 bg-white/95 p-2.5 shadow-[0_12px_30px_-12px_rgba(94,20,46,0.45)] backdrop-blur">
          <div className="mb-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-xs font-bold text-slate-800">{selectedRegs.length} terpilih untuk verifikasi massal</p>
            <Button size="sm" variant="ghost" disabled={batchBusy} onClick={exitSelectMode}>Batal pilih</Button>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="danger" className="flex-1" disabled={batchBusy} onClick={() => { setBatchReason(''); setBatchRejectOpen(true) }}>
              <X size={14} /> Tolak terpilih
            </Button>
            <Button size="sm" className="flex-1" disabled={batchBusy} onClick={() => setBatchApproveOpen(true)}>
              <Check size={14} /> {batchBusy ? 'Memproses…' : 'Setujui terpilih'}
            </Button>
          </div>
        </div>
      )}

      {/* Konfirmasi setujui massal — jumlah + nama. */}
      <ConfirmDialog
        open={batchApproveOpen}
        title={`Setujui ${selectedRegs.length} pendaftaran?`}
        message={`${selectedRegs.length} pendaftaran berikut akan disetujui dan mendapat nomor peserta berurutan. Pastikan foto, bukti bayar, dan klaim kupon masing-masing sudah diperiksa.`}
        confirmLabel={batchBusy ? 'Memproses…' : `Ya, setujui ${selectedRegs.length}`}
        onClose={() => setBatchApproveOpen(false)}
        onConfirm={() => void runBatch('APPROVE')}
      >
        <ul className="mt-3 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-slate-700">
          {selectedRegs.map((r) => <li key={r.id}>{r.childFullName}</li>)}
        </ul>
      </ConfirmDialog>

      {/* Konfirmasi tolak massal — satu alasan untuk semua (wajib, sama
          seperti penolakan satuan; foto + topik Telegram dihapus). */}
      <ConfirmDialog
        open={batchRejectOpen}
        title={`Tolak ${selectedRegs.length} pendaftaran?`}
        message={`${selectedRegs.length} pendaftaran berikut akan DITOLAK dengan alasan yang sama. Foto peserta dan topik Telegram mereka dihapus permanen dan tidak bisa dikembalikan; kupon yang terkunci dilepas.`}
        confirmLabel={batchBusy ? 'Memproses…' : `Ya, tolak ${selectedRegs.length}`}
        danger
        confirmDisabled={!batchReason.trim()}
        onClose={() => { setBatchRejectOpen(false); setBatchReason('') }}
        onConfirm={() => void runBatch('REJECT')}
      >
        <ul className="mt-3 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-slate-700">
          {selectedRegs.map((r) => <li key={r.id}>{r.childFullName}</li>)}
        </ul>
        <div className="mt-3">
          <Input label="Alasan penolakan untuk semua (wajib)" value={batchReason} onChange={(e) => setBatchReason(e.target.value)} placeholder="Contoh: Foto tidak sesuai ketentuan lomba" />
        </div>
      </ConfirmDialog>

      {/* Ringkasan hasil verifikasi massal. */}
      <Modal open={!!batchSummary} onClose={() => setBatchSummary(null)} title={batchSummary?.decision === 'APPROVE' ? 'Hasil Setujui Massal' : 'Hasil Tolak Massal'}>
        {batchSummary && (
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-slate-800">{batchSummary.summary.headline}</p>
            {batchSummary.summary.success.length > 0 && (
              <div>
                <p className="label">Berhasil ({batchSummary.summary.successCount})</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {batchSummary.summary.success.map((s) => (
                    <li key={s.registrationId} className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900">
                      <span className="min-w-0 truncate font-semibold">{s.name}</span>
                      {s.participantNumber ? <span className="shrink-0 font-bold">#{padNumber(s.participantNumber)}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {batchSummary.summary.failure.length > 0 && (
              <div>
                <p className="label">Gagal ({batchSummary.summary.failureCount}) — tetap terpilih untuk dicoba lagi</p>
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {batchSummary.summary.failure.map((s) => (
                    <li key={s.registrationId} className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900">
                      <span className="font-semibold">{s.name}</span> — {s.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end"><Button onClick={() => setBatchSummary(null)}>Selesai</Button></div>
          </div>
        )}
      </Modal>

      <Lightbox
        images={detail ? [
          ...(lbPhotos ?? detail.photos).map((p) => ({ src: p.rawPhotoUrl, alt: `Foto ${p.photoIndex} ${detail.childFullName}`, caption: `${detail.childFullName} · Foto ke-${p.photoIndex}` })),
          ...(lbProof ? [{ src: lbProof, alt: 'Bukti transfer', caption: `Bukti transfer · ${detail.childFullName}` }] : []),
        ] : []}
        index={photoIdx}
        onClose={() => setPhotoIdx(null)}
        onIndex={setPhotoIdx}
      />
    </div>
  )
}
