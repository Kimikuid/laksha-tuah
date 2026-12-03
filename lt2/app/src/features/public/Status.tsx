import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, Check, CheckCircle2, Clock3, Copy, Download, Hash, Heart, Loader2, MessageCircle, Search, Sparkles, Truck, XCircle } from 'lucide-react'
import { useStore } from '../../store/store'
import { Badge, Button, Card, EmptyState, Input, useToast } from '../../components/ui'
import { Lightbox } from '../../components/Lightbox'
import { downloadCertificate } from '../../lib/certificate'
import { resolveArtwork } from '../../lib/assetStore'
import { findRegistrationByWa, formatDate, getEvent, isApprovedStatus, OFFICIAL_IG, OFFICIAL_WA, padNumber, REGISTRATION_STAGES, resolveWinnerPhoto, SOP_STATUS_LABELS, stageIndex, totalEngagement, validateWaNumber, validateWinnerAddress, type WinnerAddressInput } from '../../lib/utils'
import type { Registration } from '../../types'

const statusInfo: Record<Registration['status'], { label: string; tone: 'amber' | 'green' | 'red' | 'blue' | 'purple' | 'slate'; icon: typeof Clock3 }> = {
  PENDING_VERIFY: { label: 'Menunggu Verifikasi', tone: 'amber', icon: Clock3 },
  REGISTERED: { label: 'Terdaftar', tone: 'green', icon: CheckCircle2 },
  PUBLISHED: { label: 'Sudah Diposting', tone: 'blue', icon: Camera },
  JUDGED: { label: 'Dinilai', tone: 'purple', icon: Sparkles },
  FULFILLED: { label: 'Selesai / Hadiah Terkirim', tone: 'green', icon: CheckCircle2 },
  REJECTED: { label: 'Ditolak', tone: 'red', icon: XCircle },
}

/** 5 tahap SOP (Bagian II butir 2): Menunggu Verifikasi → Terdaftar → Sudah Diposting → Dinilai → Selesai. */
const timeline = REGISTRATION_STAGES.map((s) => s.label)

const copyText = async (text: string, toast: (msg: string, kind?: 'success' | 'error' | 'info') => void, done: () => void) => {
  try {
    await navigator.clipboard.writeText(text)
    toast('Nomor peserta disalin.')
    done()
  } catch {
    toast('Gagal menyalin nomor.', 'error')
  }
}

function WinnerAddressForm({ winnerId, wa, initial, locked, onSaved }: {
  winnerId: string
  wa: string
  initial: WinnerAddressInput
  locked: boolean
  onSaved: () => void
}) {
  const { submitWinnerAddress } = useStore()
  const toast = useToast()
  const [input, setInput] = useState<WinnerAddressInput>(initial)
  const [addrErrors, setAddrErrors] = useState<Partial<Record<keyof WinnerAddressInput, string>>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const set = (key: keyof WinnerAddressInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setInput((prev) => ({ ...prev, [key]: e.target.value }))

  if (locked) {
    return (
      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle2 size={16} /> Alamat sudah dikirim</p>
        <p className="mt-1 text-xs text-emerald-700">Hadiah sudah terkirim dan alamat tidak bisa diubah lagi.</p>
      </div>
    )
  }

  const onSubmit = () => {
    const check = validateWinnerAddress(input)
    if (!check.ok) { setAddrErrors(check.errors); return }
    setSaving(true)
    const result = submitWinnerAddress(winnerId, wa, input)
    setSaving(false)
    if (!result.ok) {
      if (result.errors) setAddrErrors(result.errors)
      toast(result.message, 'error')
      return
    }
    setSaved(true)
    onSaved()
    toast('Alamat tersimpan — hadiah akan dikirim ke alamat ini.')
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
      <p className="text-sm font-bold text-slate-900">Lengkapi Alamat Pengiriman</p>
      <p className="mt-0.5 text-xs text-slate-500">Isi alamat pengiriman hadiah Anda. Alamat ini hanya terlihat oleh Anda dan panitia.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Input label="Nama penerima *" value={input.recipientName} onChange={set('recipientName')} placeholder="Nama penerima hadiah" error={addrErrors.recipientName} />
        <Input label="No. HP penerima *" value={input.recipientPhone} onChange={set('recipientPhone')} placeholder="08xxxxxxxxxx" inputMode="numeric" error={addrErrors.recipientPhone} />
        <label className="block sm:col-span-2">
          <span className="label">Alamat lengkap *</span>
          <textarea className="input min-h-[70px] resize-y" value={input.addressLine} onChange={set('addressLine')} placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan" />
          {addrErrors.addressLine && <span className="mt-1 block text-[11px] font-medium text-rose-600">{addrErrors.addressLine}</span>}
        </label>
        <Input label="Kecamatan / Kota *" value={input.districtCity} onChange={set('districtCity')} placeholder="Contoh: Sukasari, Bandung" error={addrErrors.districtCity} />
        <Input label="Kode pos *" value={input.postalCode} onChange={set('postalCode')} placeholder="5 digit, contoh: 40151" inputMode="numeric" maxLength={5} error={addrErrors.postalCode} />
      </div>
      {saved && <p className="mt-2 text-xs font-semibold text-emerald-700">Alamat tersimpan — hadiah akan dikirim ke alamat ini.</p>}
      <Button size="sm" className="mt-3" onClick={onSubmit} disabled={saving}>
        {saving ? <Loader2 size={14} className="animate-spin" /> : <Truck size={14} />} {saving ? 'Menyimpan...' : 'Simpan alamat pengiriman'}
      </Button>
    </div>
  )
}

export function Status() {
  const { state, markNotificationRead, markAllNotificationsRead } = useStore()
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [searchError, setSearchError] = useState('')
  const [downloadingId, setDownloadingId] = useState('')
  const [copied, setCopied] = useState(false)
  const [lightbox, setLightbox] = useState<{ photos: { src: string; alt: string }[]; index: number } | null>(null)
  const [, setAddressSavedAt] = useState(0)

  const result = useMemo(() => {
    if (!submitted) return undefined
    return findRegistrationByWa(state.registrations, submitted)
  }, [submitted, state.registrations])

  const onSearch = () => {
    const wa = query.trim()
    const check = validateWaNumber(wa)
    if (!check.ok) { setSearchError(check.message ?? 'Nomor WhatsApp tidak valid.'); setSubmitted(''); return }
    setSearchError('')
    setCopied(false)
    setSubmitted(wa)
  }

  const activeStep = (status: Registration['status']) => status === 'REJECTED' ? 1 : stageIndex(status) + 1

  const onDownload = async (registration: Registration) => {
    setDownloadingId(registration.id)
    try {
      const generated = (state.generatedDesigns ?? []).find((d) => d.templateType === 'E_CERTIFICATE' && d.registrationId === registration.id)
      if (generated) {
        const url = await resolveArtwork(generated.pngKey)
        if (url) {
          const a = document.createElement('a')
          a.href = url
          a.download = `e-sertifikat-${registration.childFullName.replace(/\s+/g, '-')}.png`
          document.body.appendChild(a); a.click(); a.remove()
          toast('E-Sertifikat dari template Owner diunduh.')
          return
        }
      }
      const ok = await downloadCertificate(state, registration, 'Sertifikat Partisipasi', registration.photos[0]?.rawPhotoUrl)
      toast(ok ? 'E-Sertifikat siap cetak (300 DPI) diunduh.' : 'Template sertifikat belum tersedia.', ok ? 'success' : 'error')
    } catch {
      toast('Gagal membuat sertifikat.', 'error')
    } finally { setDownloadingId('') }
  }

  const renderResult = (r: Registration) => {
    const info = statusInfo[r.status]
    const Icon = info.icon
    const event = getEvent(state.events, r.eventId)
    const certificateReleased = event?.status === 'ANNOUNCED' || event?.status === 'ARCHIVED'
    const current = activeStep(r.status)
    const winner = state.winners.find((w) => w.registrationId === r.id)
    const winnerPhotoId = winner ? resolveWinnerPhoto(state.registrations, r.id, winner.selectedPhotoId) : ''
    const winnerPhoto = winner ? r.photos.find((p) => p.id === winnerPhotoId) ?? r.photos[0] : undefined
    const notifications = state.notifications.filter((n) => n.registrationId === r.id)
    const addressLocked = winner?.fulfillmentStatus === 'COMPLETED'
    const addressInitial: WinnerAddressInput = {
      recipientName: winner?.recipientName ?? '',
      addressLine: winner?.addressLine ?? '',
      districtCity: winner?.districtCity ?? '',
      postalCode: winner?.postalCode ?? '',
      recipientPhone: winner?.recipientPhone ?? '',
    }
    return (
      <Card key={r.id} className="!p-5 sm:!p-6">
        {winner && certificateReleased && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-bold text-amber-800"><Sparkles size={16} /> Selamat, Anda pemenang!</p>
            <p className="mt-0.5 text-xs text-amber-800">{winner.awardTitle} — Event Ke-{event?.eventNumber}. {winner.cashPrize > 0 ? `Hadiah ${winner.cashPrize.toLocaleString('id-ID')} rupiah.` : ''}</p>
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 font-display text-lg font-bold text-brand-700">
              {r.childFullName.charAt(0)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold text-slate-900">{r.childFullName}</h3>
                <Badge tone={r.category === 'BABY' ? 'purple' : 'blue'}>{r.category}</Badge>
                {r.isTwin && <Badge tone="amber">Anak kembar · {r.twinName}</Badge>}
              </div>
              <p className="mt-1 text-xs text-slate-500">Event Ke-{event?.eventNumber} · {r.ageDisplay} · {r.domicile} · {r.instagramHandle}</p>
            </div>
          </div>
          <Badge tone={info.tone}><Icon size={13} /> {info.label}</Badge>
        </div>

        {isApprovedStatus(r.status) && (
          <div className="mt-5 rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700"><Hash size={14} /> Nomor Peserta</p>
            <div className="mt-1 flex items-center gap-2">
              <p className="font-display text-4xl font-bold text-slate-900">#{padNumber(r.participantNumber ?? 0)}</p>
              <button
                onClick={() => void copyText(padNumber(r.participantNumber ?? 0), toast, () => { setCopied(true); window.setTimeout(() => setCopied(false), 2000) })}
                className="flex items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700"
              >
                {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />} {copied ? 'Disalin' : 'Salin nomor'}
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">Berlaku untuk seluruh {r.photos.length} foto dalam paket ini.</p>
            {r.status !== 'PENDING_VERIFY' && (
              <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="flex items-center gap-1"><Heart size={13} className="text-rose-500" /> {r.likes ?? 0} like</span>
                <span className="flex items-center gap-1"><MessageCircle size={13} className="text-brand-500" /> {r.comments ?? 0} komentar</span>
                <span>· Total interaksi {totalEngagement(r)} (Best Popular)</span>
              </p>
            )}
            {certificateReleased ? (
              <Button size="sm" className="mt-3 w-full" onClick={() => onDownload(r)} disabled={downloadingId === r.id}>
                {downloadingId === r.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                {downloadingId === r.id ? 'Menyiapkan...' : 'Unduh E-Sertifikat (300 DPI)'}
              </Button>
            ) : (
              <p className="mt-3 text-[11px] text-slate-500">E-Sertifikat tersedia setelah pemenang diumumkan.</p>
            )}
          </div>
        )}

        {r.status === 'REJECTED' && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
            <p className="flex items-center gap-2 text-sm font-bold text-rose-800"><XCircle size={16} /> Pendaftaran ditolak</p>
            <p className="mt-1 text-sm text-rose-700">Alasan: {r.rejectionReason ?? 'Tidak memenuhi ketentuan.'}</p>
            <p className="mt-1 text-xs text-rose-600">Anda dapat mendaftar ulang dengan data dan foto yang sudah diperbaiki.</p>
          </div>
        )}

        {r.status !== 'REJECTED' && (
          <>
            <div className="relative mt-5 grid gap-2 sm:grid-cols-5">
              <div className="pointer-events-none absolute left-6 right-6 top-5 h-0.5 bg-slate-200 sm:left-10 sm:right-10" />
              {timeline.map((stepLabel, i) => {
                const done = i < current
                const active = i === current - 1 && r.status === 'PENDING_VERIFY'
                return (
                  <div key={stepLabel} className={`relative flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${done ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : active ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-400'}`}>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${done ? 'bg-emerald-500 text-white' : active ? 'bg-amber-500 text-white' : 'bg-slate-200'}`}>
                      {done ? <Check size={12} /> : i + 1}
                    </span>
                    {stepLabel}
                  </div>
                )
              })}
            </div>
            <p className="mt-3 text-xs text-slate-500">Tahap saat ini: <strong className="text-slate-700">{SOP_STATUS_LABELS[r.status]}</strong></p>
          </>
        )}

        {notifications.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900">Pemberitahuan</p>
              <button onClick={() => markAllNotificationsRead(r.id)} className="text-xs font-semibold text-brand-600">Tandai semua dibaca</button>
            </div>
            <ul className="mt-2 space-y-2">
              {notifications.map((n) => (
                <li key={n.id} className={`flex items-start gap-2 text-xs leading-relaxed ${n.read ? 'text-slate-500' : 'font-medium text-slate-700'}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-slate-300' : 'bg-brand-500'}`} />
                  <span className="flex-1">{n.message} <span className="text-slate-400">· {formatDate(n.createdAt, true)}</span></span>
                  {!n.read && <button onClick={() => markNotificationRead(n.id)} className="shrink-0 font-semibold text-brand-600">Tandai dibaca</button>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {winner && certificateReleased && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-white px-4 py-3">
            <p className="text-sm font-bold text-slate-900">Status hadiah</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <Truck size={14} className="text-brand-600" />
              {winner.fulfillmentStatus === 'TRANSFERRED' && 'Hadiah sudah ditransfer.'}
              {winner.fulfillmentStatus === 'SHIPPED' && 'Hadiah sedang dikirim.'}
              {winner.fulfillmentStatus === 'COMPLETED' && 'Hadiah sudah diterima (selesai).'}
              {winner.fulfillmentStatus === 'PENDING' && 'Hadiah sedang disiapkan panitia.'}
              {winner.trackingNumber && <span>· No. resi: <strong>{winner.trackingNumber}</strong></span>}
            </p>
            <WinnerAddressForm
              winnerId={winner.id}
              wa={submitted}
              initial={addressInitial}
              locked={addressLocked}
              onSaved={() => setAddressSavedAt(Date.now())}
            />
          </div>
        )}

        <p className="mt-4 text-xs text-slate-500">Didaftarkan {formatDate(r.createdAt, true)}.</p>

        {r.photos.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {r.photos.map((p, i) => {
              const isWinnerPhoto = winner && winnerPhoto?.id === p.id
              return (
                <button
                  key={p.id}
                  onClick={() => setLightbox({ photos: r.photos.map((ph) => ({ src: ph.rawPhotoUrl, alt: `${r.childFullName} — foto ${ph.photoIndex}` })), index: i })}
                  className="relative h-16 w-14 overflow-hidden rounded-lg border border-slate-200"
                  aria-label={`Lihat foto ${p.photoIndex}`}
                >
                  <img src={p.rawPhotoUrl} alt={`Foto ${p.photoIndex}`} className="h-full w-full object-cover" />
                  {isWinnerPhoto && (
                    <span className="absolute inset-x-0 bottom-0 bg-amber-500 px-1 py-0.5 text-center text-[8px] font-bold text-white">PEMENANG</span>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </Card>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-[var(--line)] bg-white px-6 py-7 sm:px-8">
        <Badge tone="amber"><Sparkles size={12} /> Lacak Pendaftaran</Badge>
        <h1 className="mt-3 font-display text-2xl font-bold text-slate-900 sm:text-3xl">Cek Status Pendaftaran</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500">
          Masukkan nomor WhatsApp yang dipakai saat mendaftar. Pencarian memakai kecocokan nomor yang sama persis demi keamanan data Anda.
        </p>
      </div>

      <Card className="!p-5 sm:!p-6">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input className="flex-1" value={query} onChange={(e) => { setQuery(e.target.value); setSearchError('') }} onKeyDown={(e) => e.key === 'Enter' && onSearch()} placeholder="Contoh: 081234567890" inputMode="numeric" error={searchError} />
          <div className="flex items-end"><Button onClick={onSearch} className="w-full sm:w-auto"><Search size={16} /> Cari Status</Button></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => { setQuery('081234567890'); setSearchError(''); setSubmitted('081234567890') }} className="chip bg-slate-100 text-[11px] text-slate-500 transition hover:bg-brand-50 hover:text-brand-600">
            Contoh: 081234567890
          </button>
        </div>
      </Card>

      {submitted && !result && (
        <EmptyState
          icon={<Search size={28} />}
          title="Data tidak ditemukan"
          description="Pastikan nomor WhatsApp sama persis dengan yang dipakai saat mendaftar (awalan 08 atau +62)."
        />
      )}

      {submitted && result && renderResult(result)}

      {!submitted && (
        <Card className="flex flex-wrap items-center justify-between gap-3 !p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Camera size={18} /></span>
            <div>
              <p className="text-sm font-semibold text-slate-800">Belum mendaftar?</p>
              <p className="text-xs text-slate-500">Lengkapi formulir 4 langkah, tanpa perlu scroll panjang.</p>
            </div>
          </div>
          <Link to="/public/daftar" className="btn-primary">Daftar Sekarang <ArrowRight size={15} /></Link>
        </Card>
      )}

      <p className="pb-4 text-center text-xs text-slate-400">
        Ingin tahu pengalaman peserta lain? <Link to="/public/testimoni" className="font-semibold text-brand-600 underline">Baca testimoni</Link>
        {' '}· Butuh bantuan? WA {OFFICIAL_WA} · IG {OFFICIAL_IG}
      </p>

      {lightbox && (
        <Lightbox photos={lightbox.photos} index={lightbox.index} onClose={() => setLightbox(null)} onIndexChange={(i) => setLightbox((prev) => prev ? { ...prev, index: i } : prev)} />
      )}
    </div>
  )
}
